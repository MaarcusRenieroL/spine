import {
  HealthService,
  type LocalEntityRecord,
  evaluateHydrationAlert,
  getBodyMetricPayload,
  getExercisePayload,
  getFoodPayload,
  getHydrationLogPayload,
  getNutritionLogPayload,
  getSavedMealPayload,
  getSleepLogPayload,
  getSupplementMedPayload,
  getWorkoutPayload,
  getWorkoutSetPayload,
  resolveActiveHydrationAlerts,
  uuidv7,
} from "@spine/core";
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
import * as SecureStore from "expo-secure-store";
import { create } from "zustand";
import { syncBlockerToNative } from "../lib/blocker-sync";
import { recordDiagnosticError } from "../lib/diagnostics";
import { getLocalDb } from "../lib/local-db";
import { createScopeGuard, triggerBackgroundSync } from "../lib/store-scope";
import { useAlertStore } from "./alert-store";
import { registerPostSyncHook } from "./sync-store";

export interface HealthTargets {
  caloriesTarget: number;
  proteinTargetG: number;
  carbsTargetG: number;
  fatTargetG: number;
  hydrationTargetMl: number;
  sleepTargetMins: number;
  targetBedtimeHhmm: string;
  hydrationAlertEnabled: boolean;
  hydrationAlertEnabledAtMs: number | null;
  bedtimeAlertEnabled: boolean;
}

const DEFAULT_TARGETS: HealthTargets = {
  caloriesTarget: 2200,
  proteinTargetG: 150,
  carbsTargetG: 240,
  fatTargetG: 70,
  hydrationTargetMl: 3000,
  sleepTargetMins: 480,
  targetBedtimeHhmm: "23:00",
  hydrationAlertEnabled: false,
  hydrationAlertEnabledAtMs: null,
  bedtimeAlertEnabled: false,
};

const TARGETS_KEY_PREFIX = "spine_health_targets_v1_";

export interface HealthItem<T> {
  id: string;
  payload: T;
  createdAtMs: number;
  updatedAtMs: number;
}

interface HealthAccountState {
  scopeId: string | null;
  loading: boolean;
  saving: boolean;
  error: string | null;
  targets: HealthTargets;
  customExercises: HealthItem<ExercisePayload>[];
  workouts: HealthItem<WorkoutPayload>[];
  workoutSets: HealthItem<WorkoutSetPayload>[];
  customFoods: HealthItem<FoodPayload>[];
  savedMeals: HealthItem<SavedMealPayload>[];
  nutritionLogs: HealthItem<NutritionLogPayload>[];
  hydrationLogs: HealthItem<HydrationLogPayload>[];
  sleepLogs: HealthItem<SleepLogPayload>[];
  bodyMetrics: HealthItem<BodyMetricPayload>[];
  supplements: HealthItem<SupplementMedPayload>[];
}

export interface HealthState extends HealthAccountState {
  loadHealth: () => Promise<void>;
  resetHealthState: () => void;
  clearError: () => void;
  updateTargets: (patch: Partial<HealthTargets>) => Promise<void>;

  createCustomExercise: (input: {
    name: string;
    muscleGroup: string;
    equipment?: string;
  }) => Promise<void>;
  createWorkout: (input: {
    title: string;
    splitName?: string | null;
    exerciseNames?: string[];
  }) => Promise<string>;
  finishWorkout: (id: string) => Promise<void>;
  deleteWorkout: (id: string) => Promise<void>;
  logWorkoutSet: (input: {
    workoutId: string;
    exerciseName: string;
    setType?: WorkoutSetType;
    reps: number;
    weightKg: number;
    rpe?: number | null;
  }) => Promise<boolean>;
  deleteWorkoutSet: (id: string) => Promise<void>;

  createCustomFood: (input: {
    name: string;
    servingLabel?: string;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }) => Promise<void>;
  createSavedMeal: (input: { name: string; items: SavedMealItem[] }) => Promise<void>;
  deleteSavedMeal: (id: string) => Promise<void>;
  logNutrition: (input: {
    logDate: string;
    slot: MealSlot;
    foodName: string;
    servings?: number;
    calories: number;
    proteinG: number;
    carbsG: number;
    fatG: number;
  }) => Promise<void>;
  logSavedMeal: (mealId: string, logDate: string, slot: MealSlot) => Promise<void>;
  deleteNutritionLog: (id: string) => Promise<void>;

  logHydration: (logDate: string, amountMl: number) => Promise<void>;
  deleteHydrationLog: (id: string) => Promise<void>;

  upsertSleepLog: (input: {
    sleepDate: string;
    bedtimeHhmm: string;
    wakeHhmm: string;
    morningRating: number;
    notes?: string;
  }) => Promise<void>;

  logBodyMetric: (input: {
    metricDate: string;
    weightKg: number;
    waistCm?: number | null;
    bodyFatPct?: number | null;
    photoUri?: string | null;
  }) => Promise<void>;
  deleteBodyMetric: (id: string) => Promise<void>;

  createSupplement: (input: {
    name: string;
    dosage?: string;
    scheduleSlot?: "MORNING" | "AFTERNOON" | "EVENING" | "BEDTIME";
  }) => Promise<void>;
  toggleSupplementTaken: (id: string, dateIso: string) => Promise<void>;
  deleteSupplement: (id: string) => Promise<void>;
}

function emptyHealthState(scopeId: string | null): HealthAccountState {
  return {
    scopeId,
    loading: false,
    saving: false,
    error: null,
    targets: DEFAULT_TARGETS,
    customExercises: [],
    workouts: [],
    workoutSets: [],
    customFoods: [],
    savedMeals: [],
    nutritionLogs: [],
    hydrationLogs: [],
    sleepLogs: [],
    bodyMetrics: [],
    supplements: [],
  };
}

const guard = createScopeGuard<HealthAccountState>(emptyHealthState);

function wrap<T>(rec: LocalEntityRecord, getter: (r: LocalEntityRecord) => T): HealthItem<T> {
  return {
    id: rec.id,
    payload: getter(rec),
    createdAtMs: rec.created_at_ms,
    updatedAtMs: rec.updated_at_ms,
  };
}

export const useHealthStore = create<HealthState>((set, get) => {
  async function mutate<R>(
    fallbackMsg: string,
    defaultReturn: R,
    fn: (service: HealthService, scopeId: string) => Promise<R>,
  ): Promise<R> {
    const op = guard.capture();
    guard.bind(set, get, op.scopeId);
    set({ saving: true, error: null });
    try {
      const db = await getLocalDb(op.scopeId);
      const service = new HealthService(db);
      const res = await fn(service, op.scopeId);
      if (guard.isCurrent(op)) {
        triggerBackgroundSync(op.scopeId);
        await get().loadHealth();
      }
      return res;
    } catch (err) {
      if (guard.isCurrent(op)) {
        set({ error: err instanceof Error ? err.message : fallbackMsg });
      }
      return defaultReturn;
    } finally {
      if (guard.isCurrent(op)) set({ saving: false });
    }
  }

  return {
    ...emptyHealthState(null),

    clearError: () => set({ error: null }),

    resetHealthState: () => {
      guard.bumpEpoch();
      set(emptyHealthState(null));
    },

    loadHealth: async () => {
      const op = guard.capture();
      guard.bind(set, get, op.scopeId);
      set({ loading: true, error: null });
      try {
        const db = await getLocalDb(op.scopeId);
        const service = new HealthService(db);
        const [ex, wk, ws, fd, sm, nl, hl, sl, bm, sp, targetsJson] = await Promise.all([
          service.listCustomExercises(),
          service.listWorkouts(),
          service.listWorkoutSets(),
          service.listCustomFoods(),
          service.listSavedMeals(),
          service.listNutritionLogs(),
          service.listHydrationLogs(),
          service.listSleepLogs(),
          service.listBodyMetrics(),
          service.listSupplements(),
          SecureStore.getItemAsync(`${TARGETS_KEY_PREFIX}${op.scopeId}`).catch(() => null),
        ]);

        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }

        let targets = DEFAULT_TARGETS;
        if (targetsJson) {
          try {
            targets = {
              ...DEFAULT_TARGETS,
              ...(JSON.parse(targetsJson) as Partial<HealthTargets>),
            };
          } catch {
            // keep default
          }
        }

        set({
          loading: false,
          targets,
          customExercises: ex.map((r) => wrap(r, getExercisePayload)),
          workouts: wk.map((r) => wrap(r, getWorkoutPayload)),
          workoutSets: ws.map((r) => wrap(r, getWorkoutSetPayload)),
          customFoods: fd.map((r) => wrap(r, getFoodPayload)),
          savedMeals: sm.map((r) => wrap(r, getSavedMealPayload)),
          nutritionLogs: nl.map((r) => wrap(r, getNutritionLogPayload)),
          hydrationLogs: hl.map((r) => wrap(r, getHydrationLogPayload)),
          sleepLogs: sl.map((r) => wrap(r, getSleepLogPayload)),
          bodyMetrics: bm.map((r) => wrap(r, getBodyMetricPayload)),
          supplements: sp.map((r) => wrap(r, getSupplementMedPayload)),
        });

        const evalRes = await evaluateHydrationAlert(db, {
          enabled: targets.hydrationAlertEnabled,
          enabledAtMs: targets.hydrationAlertEnabledAtMs,
        }).catch(() => ({ createdAlertId: null, deadlineMs: null }));
        if (evalRes.createdAlertId && guard.isCurrent(op)) {
          await useAlertStore.getState().loadAlerts();
        }
        void syncBlockerToNative().catch((err) => recordDiagnosticError("health.syncBlocker", err));
      } catch (err) {
        if (!guard.isCurrent(op)) {
          guard.discardIfStale(op, set, get);
          return;
        }
        set({
          loading: false,
          error: err instanceof Error ? err.message : "Failed to load Health data",
        });
      }
    },

    updateTargets: async (patch) => {
      const prev = get().targets;
      const next: HealthTargets = { ...prev, ...patch };
      if (patch.hydrationAlertEnabled === true && !prev.hydrationAlertEnabled) {
        next.hydrationAlertEnabledAtMs = Date.now();
      } else if (patch.hydrationAlertEnabled === false) {
        next.hydrationAlertEnabledAtMs = null;
      }
      set({ targets: next });
      const op = guard.capture();
      try {
        await SecureStore.setItemAsync(`${TARGETS_KEY_PREFIX}${op.scopeId}`, JSON.stringify(next));
      } catch {
        // non-fatal
      }
      void syncBlockerToNative().catch((err) => recordDiagnosticError("health.syncBlocker", err));
    },

    createCustomExercise: async (input) => {
      await mutate("Failed to save custom exercise", undefined, async (service) => {
        await service.createCustomExercise({
          name: input.name,
          muscle_group: input.muscleGroup,
          equipment: input.equipment,
        });
      });
    },

    createWorkout: async (input) => {
      const id = uuidv7();
      await mutate("Failed to start workout", id, async (service) => {
        await service.createWorkout({
          id,
          title: input.title,
          split_name: input.splitName ?? null,
          exercise_names: input.exerciseNames ?? [],
        });
        return id;
      });
      return id;
    },

    finishWorkout: async (id) => {
      await mutate("Failed to finish workout", undefined, async (service) => {
        await service.updateWorkout(id, { ended_at_ms: Date.now() });
      });
      void Promise.all([import("./xp-store"), import("@spine/core")])
        .then(([{ useXpStore }, { XP_REWARDS }]) =>
          useXpStore.getState().awardXp({
            sourceType: "WORKOUT",
            sourceId: id,
            baseXp: XP_REWARDS.WORKOUT,
            label: "Workout Completed",
          }),
        )
        .catch((err) => recordDiagnosticError("health.awardXp", err));
    },

    deleteWorkout: async (id) => {
      await mutate("Failed to delete workout", undefined, async (service) => {
        await service.deleteWorkout(id);
      });
    },

    logWorkoutSet: async (input) => {
      return mutate("Failed to log set", false, async (service) => {
        const rec = await service.logWorkoutSet({
          workout_id: input.workoutId,
          exercise_name: input.exerciseName,
          set_type: input.setType,
          reps: input.reps,
          weight_kg: input.weightKg,
          rpe: input.rpe,
        });
        return getWorkoutSetPayload(rec).is_pr;
      });
    },

    deleteWorkoutSet: async (id) => {
      await mutate("Failed to delete set", undefined, async (service) => {
        await service.deleteWorkoutSet(id);
      });
    },

    createCustomFood: async (input) => {
      await mutate("Failed to create food", undefined, async (service) => {
        await service.createCustomFood({
          name: input.name,
          serving_label: input.servingLabel,
          calories: input.calories,
          protein_g: input.proteinG,
          carbs_g: input.carbsG,
          fat_g: input.fatG,
        });
      });
    },

    createSavedMeal: async (input) => {
      await mutate("Failed to create saved meal", undefined, async (service) => {
        await service.createSavedMeal(input);
      });
    },

    deleteSavedMeal: async (id) => {
      await mutate("Failed to delete saved meal", undefined, async (service) => {
        await service.deleteSavedMeal(id);
      });
    },

    logNutrition: async (input) => {
      await mutate("Failed to log food", undefined, async (service) => {
        await service.logNutrition({
          log_date: input.logDate,
          slot: input.slot,
          food_name: input.foodName,
          servings: input.servings,
          calories: input.calories,
          protein_g: input.proteinG,
          carbs_g: input.carbsG,
          fat_g: input.fatG,
        });
      });
    },

    logSavedMeal: async (mealId, logDate, slot) => {
      const meal = get().savedMeals.find((m) => m.id === mealId);
      if (!meal) return;
      await mutate("Failed to log saved meal", undefined, async (service) => {
        for (const item of meal.payload.items) {
          await service.logNutrition({
            log_date: logDate,
            slot,
            food_name: item.food_name,
            servings: item.servings,
            calories: item.calories,
            protein_g: item.protein_g,
            carbs_g: item.carbs_g,
            fat_g: item.fat_g,
          });
        }
      });
    },

    deleteNutritionLog: async (id) => {
      await mutate("Failed to delete food log", undefined, async (service) => {
        await service.deleteNutritionLog(id);
      });
    },

    logHydration: async (logDate, amountMl) => {
      await mutate("Failed to log water", undefined, async (service) => {
        await service.logHydration(logDate, amountMl);
        const db = await getLocalDb(guard.capture().scopeId);
        const resolved = await resolveActiveHydrationAlerts(db);
        if (resolved > 0) {
          void useAlertStore.getState().loadAlerts();
        }
      });
      void syncBlockerToNative().catch((err) => recordDiagnosticError("health.syncBlocker", err));
      void Promise.all([import("./xp-store"), import("@spine/core")])
        .then(([{ useXpStore }, { XP_REWARDS }]) =>
          useXpStore.getState().awardXp({
            sourceType: "HYDRATION",
            sourceId: `hydration:${logDate}`,
            baseXp: XP_REWARDS.HYDRATION,
            label: `Hydration (${amountMl} ml)`,
            dateStr: logDate,
          }),
        )
        .catch((err) => recordDiagnosticError("health.awardXp", err));
    },

    deleteHydrationLog: async (id) => {
      await mutate("Failed to delete hydration log", undefined, async (service) => {
        await service.deleteHydrationLog(id);
      });
    },

    upsertSleepLog: async (input) => {
      const targets = get().targets;
      await mutate("Failed to save sleep log", undefined, async (service) => {
        await service.upsertSleepLog({
          sleep_date: input.sleepDate,
          bedtime_hhmm: input.bedtimeHhmm,
          wake_hhmm: input.wakeHhmm,
          morning_rating: input.morningRating,
          target_sleep_mins: targets.sleepTargetMins,
          target_bedtime_hhmm: targets.targetBedtimeHhmm,
          notes: input.notes,
        });
      });
    },

    logBodyMetric: async (input) => {
      await mutate("Failed to log body metric", undefined, async (service) => {
        await service.logBodyMetric({
          metric_date: input.metricDate,
          weight_kg: input.weightKg,
          waist_cm: input.waistCm,
          body_fat_pct: input.bodyFatPct,
          photo_uri: input.photoUri,
        });
      });
    },

    deleteBodyMetric: async (id) => {
      await mutate("Failed to delete body metric", undefined, async (service) => {
        await service.deleteBodyMetric(id);
      });
    },

    createSupplement: async (input) => {
      await mutate("Failed to add supplement", undefined, async (service) => {
        await service.createSupplement({
          name: input.name,
          dosage: input.dosage,
          schedule_slot: input.scheduleSlot,
        });
      });
    },

    toggleSupplementTaken: async (id, dateIso) => {
      await mutate("Failed to toggle supplement", undefined, async (service) => {
        await service.toggleSupplementTaken(id, dateIso);
      });
    },

    deleteSupplement: async (id) => {
      await mutate("Failed to delete supplement", undefined, async (service) => {
        await service.deleteSupplement(id);
      });
    },
  };
});

registerPostSyncHook(() => {
  void useHealthStore.getState().loadHealth();
});
