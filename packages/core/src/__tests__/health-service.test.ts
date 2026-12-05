import {
  HealthService,
  LocalDatabase,
  computeSleepQualityScore,
  computeWeightMovingAverage,
  getSleepLogPayload,
  getSupplementMedPayload,
  getWorkoutSetPayload,
  initLocalDatabase,
  isHydrationEscalationDue,
} from "@spine/core";
import { NodeSqliteExecutor } from "@spine/core/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

describe("HealthService & health math", () => {
  let executor: NodeSqliteExecutor;
  let db: LocalDatabase;
  let health: HealthService;

  beforeEach(async () => {
    executor = new NodeSqliteExecutor(":memory:");
    await initLocalDatabase(executor);
    db = new LocalDatabase(executor);
    health = new HealthService(db);
  });

  afterEach(async () => {
    await executor.close();
  });

  it("detects PRs on working sets and ignores warmup sets", async () => {
    const workout = await health.createWorkout({ title: "Push Day" });
    const warmup = await health.logWorkoutSet({
      workout_id: workout.id,
      exercise_name: "Barbell Bench Press",
      set_type: "WARMUP",
      reps: 10,
      weight_kg: 40,
    });
    expect(getWorkoutSetPayload(warmup).is_pr).toBe(false);

    const first = await health.logWorkoutSet({
      workout_id: workout.id,
      exercise_name: "Barbell Bench Press",
      set_type: "WORKING",
      reps: 5,
      weight_kg: 80,
    });
    expect(getWorkoutSetPayload(first).is_pr).toBe(true);

    const lighter = await health.logWorkoutSet({
      workout_id: workout.id,
      exercise_name: "Barbell Bench Press",
      set_type: "WORKING",
      reps: 5,
      weight_kg: 75,
    });
    expect(getWorkoutSetPayload(lighter).is_pr).toBe(false);

    const heavier = await health.logWorkoutSet({
      workout_id: workout.id,
      exercise_name: "Barbell Bench Press",
      set_type: "WORKING",
      reps: 5,
      weight_kg: 85,
    });
    expect(getWorkoutSetPayload(heavier).is_pr).toBe(true);
  });

  it("computes 0-100 sleep quality score and 7-day weight moving average", async () => {
    expect(
      computeSleepQualityScore({
        durationMins: 480,
        targetMins: 480,
        bedtimeHhmm: "23:00",
        targetBedtimeHhmm: "23:00",
        morningRating: 5,
      }),
    ).toBe(100);

    const sleep = await health.upsertSleepLog({
      sleep_date: "2026-12-07",
      bedtime_hhmm: "23:10",
      wake_hhmm: "07:10",
      morning_rating: 4,
    });
    expect(getSleepLogPayload(sleep).duration_mins).toBe(480);
    expect(getSleepLogPayload(sleep).quality_score).toBe(94);

    const avg = computeWeightMovingAverage([
      { metric_date: "2026-12-07", weight_kg: 72.0 },
      { metric_date: "2026-12-06", weight_kg: 72.4 },
      { metric_date: "2026-12-05", weight_kg: 72.2 },
    ]);
    expect(avg).toBe(72.2);
  });

  it("evaluates hydration escalation and toggles supplement check-offs", async () => {
    const now = Date.now();
    expect(
      isHydrationEscalationDue([{ logged_at_ms: now - 4 * 3600 * 1000, amount_ml: 250 }], now, 3),
    ).toBe(true);
    expect(
      isHydrationEscalationDue([{ logged_at_ms: now - 1 * 3600 * 1000, amount_ml: 250 }], now, 3),
    ).toBe(false);

    const supp = await health.createSupplement({ name: "Creatine", dosage: "5 g" });
    const afterOn = await health.toggleSupplementTaken(supp.id, "2026-12-07");
    expect(getSupplementMedPayload(afterOn!).taken_dates).toEqual(["2026-12-07"]);
    const afterOff = await health.toggleSupplementTaken(supp.id, "2026-12-07");
    expect(getSupplementMedPayload(afterOff!).taken_dates).toEqual([]);
  });
});
