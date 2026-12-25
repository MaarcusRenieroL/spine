import {
  BlockingAlertService,
  HYDRATION_ACTION_TYPE,
  HYDRATION_ESCALATION_MS,
  HealthService,
  LocalDatabase,
  computeHydrationDeadlineMs,
  computeSleepQualityScore,
  computeWeightMovingAverage,
  evaluateHydrationAlert,
  getSleepLogPayload,
  getSupplementMedPayload,
  getWorkoutSetPayload,
  initLocalDatabase,
  isHydrationEscalationDue,
  resolveActiveHydrationAlerts,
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

  it("computes hydration deadline and creates/dedupes/resolves HARD_BLOCK alerts", async () => {
    const baseMs = 1_700_000_000_000;
    expect(
      computeHydrationDeadlineMs({
        enabled: false,
        enabledAtMs: baseMs,
        latestLogMs: null,
        nowMs: baseMs,
      }),
    ).toBeNull();

    expect(
      computeHydrationDeadlineMs({
        enabled: true,
        enabledAtMs: baseMs,
        latestLogMs: null,
        nowMs: baseMs + 1000,
      }),
    ).toBe(baseMs + HYDRATION_ESCALATION_MS);

    expect(
      computeHydrationDeadlineMs({
        enabled: true,
        enabledAtMs: baseMs,
        latestLogMs: baseMs + 60_000,
        nowMs: baseMs + 120_000,
      }),
    ).toBe(baseMs + 60_000 + HYDRATION_ESCALATION_MS);

    // Before 3h passes: no alert created
    const early = await evaluateHydrationAlert(db, {
      enabled: true,
      enabledAtMs: baseMs,
      nowMs: baseMs + HYDRATION_ESCALATION_MS - 1_000,
    });
    expect(early.createdAlertId).toBeNull();
    expect(early.deadlineMs).toBe(baseMs + HYDRATION_ESCALATION_MS);

    // At 3h+: creates HARD_BLOCK alert
    const dueNow = baseMs + HYDRATION_ESCALATION_MS;
    const created = await evaluateHydrationAlert(db, {
      enabled: true,
      enabledAtMs: baseMs,
      nowMs: dueNow,
    });
    expect(created.createdAlertId).toBeTruthy();

    const alertService = new BlockingAlertService(db);
    const active = await alertService.getActiveBlockingAlert(dueNow);
    expect(active?.id).toBe(created.createdAlertId);
    expect(active?.required_action_type).toBe(HYDRATION_ACTION_TYPE);
    expect(active?.severity).toBe("HARD_BLOCK");

    // Deduplicates while active or snoozed
    const dup = await evaluateHydrationAlert(db, {
      enabled: true,
      enabledAtMs: baseMs,
      nowMs: dueNow + 60_000,
    });
    expect(dup.createdAlertId).toBeNull();

    await alertService.snooze(created.createdAlertId!, 10, dueNow + 60_000);
    const dupSnoozed = await evaluateHydrationAlert(db, {
      enabled: true,
      enabledAtMs: baseMs,
      nowMs: dueNow + 120_000,
    });
    expect(dupSnoozed.createdAlertId).toBeNull();

    // Resolves when water is logged
    const resolvedCount = await resolveActiveHydrationAlerts(db, dueNow + 180_000);
    expect(resolvedCount).toBe(1);
    const afterResolve = await alertService.getActiveBlockingAlert(dueNow + 180_000);
    expect(afterResolve).toBeNull();
  });
});
