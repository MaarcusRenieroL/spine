export interface SeedExercise {
  name: string;
  muscle_group: string;
  equipment: string;
}

export interface SeedFood {
  name: string;
  source: "IFCT" | "USDA";
  serving_label: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

export interface WorkoutSplitTemplate {
  id: string;
  name: string;
  exercises: string[];
}

export const CURATED_EXERCISES: readonly SeedExercise[] = [
  { name: "Barbell Bench Press", muscle_group: "Chest", equipment: "Barbell" },
  { name: "Incline Dumbbell Press", muscle_group: "Chest", equipment: "Dumbbell" },
  { name: "Cable Chest Fly", muscle_group: "Chest", equipment: "Cable" },
  { name: "Push-Up", muscle_group: "Chest", equipment: "Bodyweight" },
  { name: "Pull-Up", muscle_group: "Back", equipment: "Bodyweight" },
  { name: "Barbell Bent-Over Row", muscle_group: "Back", equipment: "Barbell" },
  { name: "Lat Pulldown", muscle_group: "Back", equipment: "Cable" },
  { name: "Seated Cable Row", muscle_group: "Back", equipment: "Cable" },
  { name: "Conventional Deadlift", muscle_group: "Back", equipment: "Barbell" },
  { name: "Barbell Back Squat", muscle_group: "Legs", equipment: "Barbell" },
  { name: "Romanian Deadlift", muscle_group: "Legs", equipment: "Barbell" },
  { name: "Bulgarian Split Squat", muscle_group: "Legs", equipment: "Dumbbell" },
  { name: "Leg Press", muscle_group: "Legs", equipment: "Machine" },
  { name: "Standing Calf Raise", muscle_group: "Legs", equipment: "Machine" },
  { name: "Overhead Barbell Press", muscle_group: "Shoulders", equipment: "Barbell" },
  { name: "Dumbbell Lateral Raise", muscle_group: "Shoulders", equipment: "Dumbbell" },
  { name: "Face Pull", muscle_group: "Shoulders", equipment: "Cable" },
  { name: "Barbell Bicep Curl", muscle_group: "Arms", equipment: "Barbell" },
  { name: "Hammer Curl", muscle_group: "Arms", equipment: "Dumbbell" },
  { name: "Tricep Rope Pushdown", muscle_group: "Arms", equipment: "Cable" },
  { name: "Overhead Tricep Extension", muscle_group: "Arms", equipment: "Dumbbell" },
  { name: "Hanging Leg Raise", muscle_group: "Core", equipment: "Bodyweight" },
  { name: "Plank", muscle_group: "Core", equipment: "Bodyweight" },
  { name: "Zone 2 Run", muscle_group: "Cardio", equipment: "None" },
];

export const CURATED_FOODS: readonly SeedFood[] = [
  {
    name: "Paneer (Indian Cottage Cheese)",
    source: "IFCT",
    serving_label: "100 g",
    calories: 265,
    protein_g: 18,
    carbs_g: 3,
    fat_g: 20,
  },
  {
    name: "Cooked Toor Dal",
    source: "IFCT",
    serving_label: "1 bowl (150 g)",
    calories: 165,
    protein_g: 9,
    carbs_g: 27,
    fat_g: 2,
  },
  {
    name: "Cooked Moong Dal",
    source: "IFCT",
    serving_label: "1 bowl (150 g)",
    calories: 150,
    protein_g: 10,
    carbs_g: 25,
    fat_g: 1,
  },
  {
    name: "Whole Wheat Roti / Chapati",
    source: "IFCT",
    serving_label: "1 medium (40 g)",
    calories: 120,
    protein_g: 4,
    carbs_g: 24,
    fat_g: 1,
  },
  {
    name: "Steamed Basmati Rice",
    source: "IFCT",
    serving_label: "1 cup (150 g)",
    calories: 195,
    protein_g: 4,
    carbs_g: 43,
    fat_g: 0.5,
  },
  {
    name: "Idli (Steamed Rice Cake)",
    source: "IFCT",
    serving_label: "2 pcs (120 g)",
    calories: 156,
    protein_g: 5,
    carbs_g: 32,
    fat_g: 1,
  },
  {
    name: "Plain Dosa",
    source: "IFCT",
    serving_label: "1 dosa (100 g)",
    calories: 168,
    protein_g: 4,
    carbs_g: 29,
    fat_g: 4,
  },
  {
    name: "Curd / Dahi (Whole Milk)",
    source: "IFCT",
    serving_label: "1 cup (150 g)",
    calories: 98,
    protein_g: 5,
    carbs_g: 7,
    fat_g: 5,
  },
  {
    name: "Poha (Flattened Rice)",
    source: "IFCT",
    serving_label: "1 bowl (150 g)",
    calories: 180,
    protein_g: 4,
    carbs_g: 34,
    fat_g: 3,
  },
  {
    name: "Sprouted Moong Salad",
    source: "IFCT",
    serving_label: "1 cup (100 g)",
    calories: 105,
    protein_g: 8,
    carbs_g: 18,
    fat_g: 0.5,
  },
  {
    name: "Rajma (Cooked Kidney Beans)",
    source: "IFCT",
    serving_label: "1 bowl (150 g)",
    calories: 190,
    protein_g: 11,
    carbs_g: 33,
    fat_g: 1,
  },
  {
    name: "Ghee (Clarified Butter)",
    source: "IFCT",
    serving_label: "1 tsp (5 g)",
    calories: 45,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 5,
  },
  {
    name: "Whole Egg (Boiled)",
    source: "USDA",
    serving_label: "1 large (50 g)",
    calories: 78,
    protein_g: 6.3,
    carbs_g: 0.6,
    fat_g: 5.3,
  },
  {
    name: "Egg White",
    source: "USDA",
    serving_label: "1 large (33 g)",
    calories: 17,
    protein_g: 3.6,
    carbs_g: 0.2,
    fat_g: 0,
  },
  {
    name: "Chicken Breast (Grilled)",
    source: "USDA",
    serving_label: "100 g",
    calories: 165,
    protein_g: 31,
    carbs_g: 0,
    fat_g: 3.6,
  },
  {
    name: "Whey Protein Isolate",
    source: "USDA",
    serving_label: "1 scoop (30 g)",
    calories: 120,
    protein_g: 26,
    carbs_g: 2,
    fat_g: 1,
  },
  {
    name: "Rolled Oats",
    source: "USDA",
    serving_label: "50 g dry",
    calories: 190,
    protein_g: 6.5,
    carbs_g: 34,
    fat_g: 3.5,
  },
  {
    name: "Greek Yogurt (Nonfat)",
    source: "USDA",
    serving_label: "150 g",
    calories: 88,
    protein_g: 15,
    carbs_g: 5.5,
    fat_g: 0.5,
  },
  {
    name: "Banana",
    source: "USDA",
    serving_label: "1 medium (118 g)",
    calories: 105,
    protein_g: 1.3,
    carbs_g: 27,
    fat_g: 0.4,
  },
  {
    name: "Almonds",
    source: "USDA",
    serving_label: "28 g (~23 nuts)",
    calories: 164,
    protein_g: 6,
    carbs_g: 6,
    fat_g: 14,
  },
  {
    name: "Peanut Butter",
    source: "USDA",
    serving_label: "1 tbsp (16 g)",
    calories: 94,
    protein_g: 4,
    carbs_g: 3,
    fat_g: 8,
  },
  {
    name: "Olive Oil",
    source: "USDA",
    serving_label: "1 tbsp (14 g)",
    calories: 119,
    protein_g: 0,
    carbs_g: 0,
    fat_g: 13.5,
  },
];

export const DEFAULT_WORKOUT_SPLITS: readonly WorkoutSplitTemplate[] = [
  {
    id: "split-push",
    name: "Push Day",
    exercises: [
      "Barbell Bench Press",
      "Overhead Barbell Press",
      "Incline Dumbbell Press",
      "Dumbbell Lateral Raise",
      "Tricep Rope Pushdown",
    ],
  },
  {
    id: "split-pull",
    name: "Pull Day",
    exercises: [
      "Pull-Up",
      "Barbell Bent-Over Row",
      "Lat Pulldown",
      "Face Pull",
      "Barbell Bicep Curl",
    ],
  },
  {
    id: "split-legs",
    name: "Leg Day",
    exercises: [
      "Barbell Back Squat",
      "Romanian Deadlift",
      "Bulgarian Split Squat",
      "Standing Calf Raise",
      "Hanging Leg Raise",
    ],
  },
  {
    id: "split-full",
    name: "Full Body",
    exercises: [
      "Barbell Back Squat",
      "Barbell Bench Press",
      "Barbell Bent-Over Row",
      "Overhead Barbell Press",
      "Plank",
    ],
  },
];
