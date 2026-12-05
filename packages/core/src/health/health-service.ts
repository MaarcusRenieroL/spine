import type {
  BodyMetricPayload,
  ExercisePayload,
  FoodPayload,
  HydrationLogPayload,
  MealSlot,
  NutritionLogPayload,
  SavedMealItem,
  SavedMealPayload,
  SleepLogPayload,
  SupplementMedPayload,
  WorkoutPayload,
  WorkoutSetPayload,
  WorkoutSetType,
} from "@spine/types";
import type { LocalDatabase } from "../sqlite/local-store.js";
import type { LocalEntityRecord } from "../sqlite/registry.js";
import { uuidv7 } from "../utils/index.js";
import {
  computeSleepDurationMins,
  computeSleepQualityScore,
  detectPersonalRecord,
} from "./health-math.js";

export function getExercisePayload(record: LocalEntityRecord): ExercisePayload {
  return record.payload as unknown as ExercisePayload;
}

export function getWorkoutPayload(record: LocalEntityRecord): WorkoutPayload {
  return record.payload as unknown as WorkoutPayload;
}

export function getWorkoutSetPayload(record: LocalEntityRecord): WorkoutSetPayload {
  return record.payload as unknown as WorkoutSetPayload;
}

export function getFoodPayload(record: LocalEntityRecord): FoodPayload {
  return record.payload as unknown as FoodPayload;
}

export function getSavedMealPayload(record: LocalEntityRecord): SavedMealPayload {
  return record.payload as unknown as SavedMealPayload;
}

export function getNutritionLogPayload(record: LocalEntityRecord): NutritionLogPayload {
  return record.payload as unknown as NutritionLogPayload;
}

export function getHydrationLogPayload(record: LocalEntityRecord): HydrationLogPayload {
  return record.payload as unknown as HydrationLogPayload;
}

export function getSleepLogPayload(record: LocalEntityRecord): SleepLogPayload {
  return record.payload as unknown as SleepLogPayload;
}

export function getBodyMetricPayload(record: LocalEntityRecord): BodyMetricPayload {
  return record.payload as unknown as BodyMetricPayload;
}

export function getSupplementMedPayload(record: LocalEntityRecord): SupplementMedPayload {
  return record.payload as unknown as SupplementMedPayload;
}

export class HealthService {
  constructor(private readonly db: LocalDatabase) {}

  // ── Exercises & Workouts ─────────────────────────────────────────────────

  async listCustomExercises(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("exercise");
    return rows.sort((a, b) =>
      getExercisePayload(a).name.localeCompare(getExercisePayload(b).name),
    );
  }

  async createCustomExercise(input: {
    name: string;
    muscle_group: string;
    equipment?: string;
    instructions?: string;
  }): Promise<LocalEntityRecord> {
    return this.db.upsertEntity("exercise", {
      name: input.name.trim(),
      muscle_group: input.muscle_group.trim(),
      equipment: input.equipment?.trim() || "Bodyweight",
      is_custom: true,
      instructions: input.instructions?.trim() || "",
    });
  }

  async listWorkouts(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("workout");
    return rows.sort(
      (a, b) => getWorkoutPayload(b).started_at_ms - getWorkoutPayload(a).started_at_ms,
    );
  }

  async createWorkout(input: {
    id?: string;
    title: string;
    split_name?: string | null;
    exercise_names?: string[];
  }): Promise<LocalEntityRecord> {
    return this.db.upsertEntity(
      "workout",
      {
        title: input.title.trim() || "Workout",
        split_name: input.split_name ?? null,
        started_at_ms: Date.now(),
        ended_at_ms: null,
        notes: "",
        exercise_names: input.exercise_names ?? [],
      },
      { id: input.id ?? uuidv7() },
    );
  }

  async updateWorkout(
    id: string,
    patch: Partial<WorkoutPayload>,
  ): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("workout", id);
    if (!existing) return null;
    const prev = getWorkoutPayload(existing);
    return this.db.upsertEntity("workout", { ...prev, ...patch }, { id });
  }

  async deleteWorkout(id: string): Promise<void> {
    const sets = await this.listWorkoutSets(id);
    for (const s of sets) {
      await this.db.deleteEntity("workout_set", s.id);
    }
    await this.db.deleteEntity("workout", id);
  }

  async listWorkoutSets(workoutId?: string): Promise<LocalEntityRecord[]> {
    const all = await this.db.listEntities("workout_set");
    const filtered = workoutId
      ? all.filter((s) => getWorkoutSetPayload(s).workout_id === workoutId)
      : all;
    return filtered.sort(
      (a, b) => getWorkoutSetPayload(a).logged_at_ms - getWorkoutSetPayload(b).logged_at_ms,
    );
  }

  async logWorkoutSet(input: {
    workout_id: string;
    exercise_name: string;
    set_type?: WorkoutSetType;
    reps: number;
    weight_kg: number;
    rpe?: number | null;
  }): Promise<LocalEntityRecord> {
    const allSets = await this.listWorkoutSets();
    const prevForExercise = allSets
      .map(getWorkoutSetPayload)
      .filter((s) => s.exercise_name.toLowerCase() === input.exercise_name.trim().toLowerCase());

    const isPr =
      input.set_type !== "WARMUP" &&
      detectPersonalRecord(prevForExercise, input.weight_kg, input.reps);

    const workout = await this.db.getEntity("workout", input.workout_id);
    if (workout) {
      const wp = getWorkoutPayload(workout);
      if (!wp.exercise_names.includes(input.exercise_name.trim())) {
        await this.db.upsertEntity(
          "workout",
          { ...wp, exercise_names: [...wp.exercise_names, input.exercise_name.trim()] },
          { id: workout.id },
        );
      }
    }

    return this.db.upsertEntity("workout_set", {
      workout_id: input.workout_id,
      exercise_name: input.exercise_name.trim(),
      set_type: input.set_type ?? "WORKING",
      reps: input.reps,
      weight_kg: input.weight_kg,
      rpe: input.rpe ?? null,
      is_pr: isPr,
      logged_at_ms: Date.now(),
    });
  }

  async deleteWorkoutSet(id: string): Promise<void> {
    await this.db.deleteEntity("workout_set", id);
  }

  // ── Nutrition & My Meals ─────────────────────────────────────────────────

  async listCustomFoods(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("food");
    return rows.sort((a, b) => getFoodPayload(a).name.localeCompare(getFoodPayload(b).name));
  }

  async createCustomFood(input: {
    name: string;
    serving_label?: string;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
  }): Promise<LocalEntityRecord> {
    return this.db.upsertEntity("food", {
      name: input.name.trim(),
      source: "CUSTOM",
      serving_label: input.serving_label?.trim() || "1 serving",
      calories: Math.round(input.calories),
      protein_g: Math.round(input.protein_g),
      carbs_g: Math.round(input.carbs_g),
      fat_g: Math.round(input.fat_g),
    });
  }

  async listSavedMeals(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("saved_meal");
    return rows.sort((a, b) =>
      getSavedMealPayload(a).name.localeCompare(getSavedMealPayload(b).name),
    );
  }

  async createSavedMeal(input: {
    name: string;
    items: SavedMealItem[];
  }): Promise<LocalEntityRecord> {
    return this.db.upsertEntity("saved_meal", {
      name: input.name.trim(),
      items: input.items,
    });
  }

  async deleteSavedMeal(id: string): Promise<void> {
    await this.db.deleteEntity("saved_meal", id);
  }

  async listNutritionLogs(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("nutrition_log");
    return rows.sort((a, b) => b.created_at_ms - a.created_at_ms);
  }

  async logNutrition(input: {
    log_date: string;
    slot: MealSlot;
    food_name: string;
    servings?: number;
    calories: number;
    protein_g: number;
    carbs_g: number;
    fat_g: number;
  }): Promise<LocalEntityRecord> {
    const servings = input.servings ?? 1;
    return this.db.upsertEntity("nutrition_log", {
      log_date: input.log_date,
      slot: input.slot,
      food_name: input.food_name.trim(),
      servings,
      calories: Math.round(input.calories * servings),
      protein_g: Math.round(input.protein_g * servings),
      carbs_g: Math.round(input.carbs_g * servings),
      fat_g: Math.round(input.fat_g * servings),
    });
  }

  async deleteNutritionLog(id: string): Promise<void> {
    await this.db.deleteEntity("nutrition_log", id);
  }

  // ── Hydration ────────────────────────────────────────────────────────────

  async listHydrationLogs(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("hydration_log");
    return rows.sort(
      (a, b) => getHydrationLogPayload(b).logged_at_ms - getHydrationLogPayload(a).logged_at_ms,
    );
  }

  async logHydration(logDate: string, amountMl: number): Promise<LocalEntityRecord> {
    return this.db.upsertEntity("hydration_log", {
      log_date: logDate,
      amount_ml: Math.round(amountMl),
      logged_at_ms: Date.now(),
    });
  }

  async deleteHydrationLog(id: string): Promise<void> {
    await this.db.deleteEntity("hydration_log", id);
  }

  // ── Sleep, Body Metrics & Supplements ────────────────────────────────────

  async listSleepLogs(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("sleep_log");
    return rows.sort((a, b) =>
      getSleepLogPayload(b).sleep_date.localeCompare(getSleepLogPayload(a).sleep_date),
    );
  }

  async upsertSleepLog(input: {
    sleep_date: string;
    bedtime_hhmm: string;
    wake_hhmm: string;
    morning_rating: number;
    target_sleep_mins?: number;
    target_bedtime_hhmm?: string;
    notes?: string;
  }): Promise<LocalEntityRecord> {
    const durationMins = computeSleepDurationMins(input.bedtime_hhmm, input.wake_hhmm);
    const qualityScore = computeSleepQualityScore({
      durationMins,
      targetMins: input.target_sleep_mins,
      bedtimeHhmm: input.bedtime_hhmm,
      targetBedtimeHhmm: input.target_bedtime_hhmm,
      morningRating: input.morning_rating,
    });
    const all = await this.listSleepLogs();
    const existing = all.find((r) => getSleepLogPayload(r).sleep_date === input.sleep_date);
    return this.db.upsertEntity(
      "sleep_log",
      {
        sleep_date: input.sleep_date,
        bedtime_hhmm: input.bedtime_hhmm,
        wake_hhmm: input.wake_hhmm,
        duration_mins: durationMins,
        morning_rating: input.morning_rating,
        quality_score: qualityScore,
        notes: input.notes ?? "",
      },
      existing ? { id: existing.id } : undefined,
    );
  }

  async listBodyMetrics(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("body_metric");
    return rows.sort((a, b) =>
      getBodyMetricPayload(b).metric_date.localeCompare(getBodyMetricPayload(a).metric_date),
    );
  }

  async logBodyMetric(input: {
    metric_date: string;
    weight_kg: number;
    waist_cm?: number | null;
    body_fat_pct?: number | null;
    photo_uri?: string | null;
  }): Promise<LocalEntityRecord> {
    return this.db.upsertEntity("body_metric", {
      metric_date: input.metric_date,
      weight_kg: Math.round(input.weight_kg * 10) / 10,
      waist_cm: input.waist_cm ?? null,
      body_fat_pct: input.body_fat_pct ?? null,
      photo_uri: input.photo_uri ?? null,
    });
  }

  async deleteBodyMetric(id: string): Promise<void> {
    await this.db.deleteEntity("body_metric", id);
  }

  async listSupplements(): Promise<LocalEntityRecord[]> {
    const rows = await this.db.listEntities("supplement_med");
    return rows.sort((a, b) =>
      getSupplementMedPayload(a).name.localeCompare(getSupplementMedPayload(b).name),
    );
  }

  async createSupplement(input: {
    name: string;
    dosage?: string;
    schedule_slot?: "MORNING" | "AFTERNOON" | "EVENING" | "BEDTIME";
  }): Promise<LocalEntityRecord> {
    return this.db.upsertEntity("supplement_med", {
      name: input.name.trim(),
      dosage: input.dosage?.trim() || "1 tab",
      schedule_slot: input.schedule_slot ?? "MORNING",
      taken_dates: [],
    });
  }

  async toggleSupplementTaken(id: string, dateIso: string): Promise<LocalEntityRecord | null> {
    const existing = await this.db.getEntity("supplement_med", id);
    if (!existing) return null;
    const prev = getSupplementMedPayload(existing);
    const has = prev.taken_dates.includes(dateIso);
    const nextDates = has
      ? prev.taken_dates.filter((d) => d !== dateIso)
      : [...prev.taken_dates, dateIso];
    return this.db.upsertEntity("supplement_med", { ...prev, taken_dates: nextDates }, { id });
  }

  async deleteSupplement(id: string): Promise<void> {
    await this.db.deleteEntity("supplement_med", id);
  }
}
