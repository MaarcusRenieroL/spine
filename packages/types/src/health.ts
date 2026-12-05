import { z } from "zod";

export const ExercisePayloadSchema = z.object({
  name: z.string().min(1).max(120),
  muscle_group: z.string().min(1).max(40),
  equipment: z.string().max(60).default("Bodyweight"),
  is_custom: z.boolean().default(false),
  instructions: z.string().max(1000).default(""),
});
export type ExercisePayload = z.infer<typeof ExercisePayloadSchema>;

export const WorkoutPayloadSchema = z.object({
  title: z.string().min(1).max(120),
  split_name: z.string().max(60).nullable().default(null),
  started_at_ms: z.number().int(),
  ended_at_ms: z.number().int().nullable().default(null),
  notes: z.string().max(2000).default(""),
  exercise_names: z.array(z.string().max(120)).default([]),
});
export type WorkoutPayload = z.infer<typeof WorkoutPayloadSchema>;

export const WorkoutSetTypeSchema = z.enum(["WARMUP", "WORKING", "DROP", "FAILURE"]);
export type WorkoutSetType = z.infer<typeof WorkoutSetTypeSchema>;

export const WorkoutSetPayloadSchema = z.object({
  workout_id: z.string().min(1),
  exercise_name: z.string().min(1).max(120),
  set_type: WorkoutSetTypeSchema.default("WORKING"),
  reps: z.number().int().min(0).max(500),
  weight_kg: z.number().min(0).max(1500),
  rpe: z.number().min(1).max(10).nullable().default(null),
  is_pr: z.boolean().default(false),
  logged_at_ms: z.number().int(),
});
export type WorkoutSetPayload = z.infer<typeof WorkoutSetPayloadSchema>;

export const FoodPayloadSchema = z.object({
  name: z.string().min(1).max(140),
  source: z.enum(["IFCT", "USDA", "CUSTOM"]).default("CUSTOM"),
  serving_label: z.string().max(60).default("100 g"),
  calories: z.number().min(0).max(5000),
  protein_g: z.number().min(0).max(500),
  carbs_g: z.number().min(0).max(500),
  fat_g: z.number().min(0).max(500),
});
export type FoodPayload = z.infer<typeof FoodPayloadSchema>;

export const SavedMealItemSchema = z.object({
  food_name: z.string().min(1).max(140),
  servings: z.number().positive().max(50).default(1),
  calories: z.number().min(0),
  protein_g: z.number().min(0),
  carbs_g: z.number().min(0),
  fat_g: z.number().min(0),
});
export type SavedMealItem = z.infer<typeof SavedMealItemSchema>;

export const SavedMealPayloadSchema = z.object({
  name: z.string().min(1).max(120),
  items: z.array(SavedMealItemSchema).default([]),
});
export type SavedMealPayload = z.infer<typeof SavedMealPayloadSchema>;

export const MealSlotSchema = z.enum(["BREAKFAST", "LUNCH", "DINNER", "SNACK"]);
export type MealSlot = z.infer<typeof MealSlotSchema>;

export const NutritionLogPayloadSchema = z.object({
  log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  slot: MealSlotSchema.default("LUNCH"),
  food_name: z.string().min(1).max(140),
  servings: z.number().positive().max(50).default(1),
  calories: z.number().min(0),
  protein_g: z.number().min(0),
  carbs_g: z.number().min(0),
  fat_g: z.number().min(0),
});
export type NutritionLogPayload = z.infer<typeof NutritionLogPayloadSchema>;

export const HydrationLogPayloadSchema = z.object({
  log_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  amount_ml: z.number().int().positive().max(5000),
  logged_at_ms: z.number().int(),
});
export type HydrationLogPayload = z.infer<typeof HydrationLogPayloadSchema>;

export const SleepLogPayloadSchema = z.object({
  sleep_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  bedtime_hhmm: z.string().regex(/^\d{2}:\d{2}$/),
  wake_hhmm: z.string().regex(/^\d{2}:\d{2}$/),
  duration_mins: z.number().int().min(0).max(1440),
  morning_rating: z.number().int().min(1).max(5).default(3),
  quality_score: z.number().int().min(0).max(100).default(0),
  notes: z.string().max(1000).default(""),
});
export type SleepLogPayload = z.infer<typeof SleepLogPayloadSchema>;

export const BodyMetricPayloadSchema = z.object({
  metric_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  weight_kg: z.number().positive().max(400),
  waist_cm: z.number().positive().max(300).nullable().default(null),
  body_fat_pct: z.number().min(1).max(80).nullable().default(null),
  photo_uri: z.string().max(2000).nullable().default(null),
});
export type BodyMetricPayload = z.infer<typeof BodyMetricPayloadSchema>;

export const SupplementMedPayloadSchema = z.object({
  name: z.string().min(1).max(100),
  dosage: z.string().max(60).default("1 tab"),
  schedule_slot: z.enum(["MORNING", "AFTERNOON", "EVENING", "BEDTIME"]).default("MORNING"),
  taken_dates: z.array(z.string().regex(/^\d{4}-\d{2}-\d{2}$/)).default([]),
});
export type SupplementMedPayload = z.infer<typeof SupplementMedPayloadSchema>;
