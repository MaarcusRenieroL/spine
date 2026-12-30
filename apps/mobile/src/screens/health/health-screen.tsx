import { Ionicons } from "@expo/vector-icons";
import {
  CURATED_FOODS,
  DEFAULT_WORKOUT_SPLITS,
  computeWeightMovingAverage,
  toDateString,
} from "@spine/core";
import type { MealSlot } from "@spine/types";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text as RNText, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import {
  BottomSheet,
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudCard,
  HudEmpty,
  HudHero,
  ProgressBar,
  StatTile,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { Screen, SectionLabel, SwitchRow } from "../../components/primitives";
import { Badge, Button, ErrorBanner, LoadingState, TimePicker } from "../../components/ui";
import { setBedtimeReminder, setHydrationReminder } from "../../lib/notifications";
import { useHealthStore } from "../../state/health-store";
import { useXpStore } from "../../state/xp-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type HealthTab = "WORKOUTS" | "NUTRITION" | "HYDRATION" | "RECOVERY";

interface FoodCatalogRow {
  name: string;
  source: "CUSTOM" | "IFCT" | "USDA";
  serving_label: string;
  calories: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
}

const HEALTH_TABS: readonly { value: HealthTab; label: string }[] = [
  { value: "WORKOUTS", label: "Workouts" },
  { value: "NUTRITION", label: "Nutrition" },
  { value: "HYDRATION", label: "Water" },
  { value: "RECOVERY", label: "Recovery" },
];

const MEAL_SLOTS: readonly { value: MealSlot; label: string }[] = [
  { value: "BREAKFAST", label: "Breakfast" },
  { value: "LUNCH", label: "Lunch" },
  { value: "DINNER", label: "Dinner" },
  { value: "SNACK", label: "Snack" },
];

function MacroMeter({
  label,
  current,
  target,
  unit,
  color,
}: {
  label: string;
  current: number;
  target: number;
  unit: string;
  color: string;
}) {
  const styles = useThemedStyles(createStyles);
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  return (
    <View style={styles.macroRow}>
      <View style={styles.rowBetween}>
        <RNText style={styles.macroLabel}>{label}</RNText>
        <RNText style={[styles.macroVal, TABULAR_NUMS]}>
          {Math.round(current)} / {target} {unit}
        </RNText>
      </View>
      <ProgressBar pct={pct} color={color} />
    </View>
  );
}

export function HealthScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const healthAccent = getModuleAccent("health", palette.isDark);

  const {
    loading,
    error,
    targets,
    workouts,
    workoutSets,
    customFoods,
    savedMeals,
    nutritionLogs,
    hydrationLogs,
    sleepLogs,
    bodyMetrics,
    supplements,
    loadHealth,
    clearError,
    updateTargets,
    createWorkout,
    createCustomFood,
    createSavedMeal,
    logNutrition,
    logSavedMeal,
    deleteNutritionLog,
    logHydration,
    deleteHydrationLog,
    upsertSleepLog,
    logBodyMetric,
    createSupplement,
    toggleSupplementTaken,
    deleteSupplement,
  } = useHealthStore();

  const { summary: xpSummary, loadXp } = useXpStore();

  const [tab, setTab] = useState<HealthTab>("WORKOUTS");
  const [foodPickerOpen, setFoodPickerOpen] = useState(false);
  const [foodQuery, setFoodQuery] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<MealSlot>("LUNCH");
  const [customFoodName, setCustomFoodName] = useState("");
  const [customFoodCal, setCustomFoodCal] = useState("200");
  const [customFoodPro, setCustomFoodPro] = useState("15");
  const [customFoodCarb, setCustomFoodCarb] = useState("0");
  const [customFoodFat, setCustomFoodFat] = useState("0");

  const [foodDensity, setFoodDensity] = useState<TableDensity>("compact");
  const [foodSort, setFoodSort] = useState<TableSort>({ key: "calories", dir: "desc" });
  const [hydrationDensity, setHydrationDensity] = useState<TableDensity>("compact");
  const [hydrationSort, setHydrationSort] = useState<TableSort>({ key: "time", dir: "desc" });

  const [bedtime, setBedtime] = useState("23:00");
  const [wakeTime, setWakeTime] = useState("07:00");
  const [morningRating, setMorningRating] = useState(4);
  const [weightDraft, setWeightDraft] = useState("");
  const [suppNameDraft, setSuppNameDraft] = useState("");
  const [suppDosageDraft, setSuppDosageDraft] = useState("");

  useEffect(() => {
    void loadHealth();
    void loadXp();
  }, [loadHealth, loadXp]);

  const todayIso = toDateString();

  const todayNutrition = useMemo(
    () => nutritionLogs.filter((n) => n.payload.log_date === todayIso),
    [nutritionLogs, todayIso],
  );
  const totals = useMemo(() => {
    return todayNutrition.reduce(
      (acc, n) => ({
        calories: acc.calories + n.payload.calories,
        protein: acc.protein + n.payload.protein_g,
        carbs: acc.carbs + n.payload.carbs_g,
        fat: acc.fat + n.payload.fat_g,
      }),
      { calories: 0, protein: 0, carbs: 0, fat: 0 },
    );
  }, [todayNutrition]);

  const todayHydration = useMemo(
    () => hydrationLogs.filter((h) => h.payload.log_date === todayIso),
    [hydrationLogs, todayIso],
  );
  const sortedHydration = useMemo(() => {
    const list = [...todayHydration];
    list.sort((a, b) => {
      const cmp =
        hydrationSort.key === "amount"
          ? a.payload.amount_ml - b.payload.amount_ml
          : a.payload.logged_at_ms - b.payload.logged_at_ms;
      return hydrationSort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [todayHydration, hydrationSort]);

  const totalWaterMl = useMemo(
    () => todayHydration.reduce((acc, h) => acc + h.payload.amount_ml, 0),
    [todayHydration],
  );

  const latestSleep = sleepLogs[0] ?? null;
  const weightAvg7d = useMemo(
    () =>
      computeWeightMovingAverage(
        bodyMetrics.map((m) => m.payload),
        7,
      ),
    [bodyMetrics],
  );

  const allFoods = useMemo((): FoodCatalogRow[] => {
    const custom: FoodCatalogRow[] = customFoods.map((f) => ({
      name: f.payload.name,
      source: "CUSTOM",
      serving_label: f.payload.serving_label,
      calories: f.payload.calories,
      protein_g: f.payload.protein_g,
      carbs_g: f.payload.carbs_g,
      fat_g: f.payload.fat_g,
    }));
    const filtered = [...custom, ...CURATED_FOODS].filter(
      (f) => !foodQuery.trim() || f.name.toLowerCase().includes(foodQuery.trim().toLowerCase()),
    );
    filtered.sort((a, b) => {
      let cmp = 0;
      if (foodSort.key === "name") cmp = a.name.localeCompare(b.name);
      else if (foodSort.key === "protein") cmp = a.protein_g - b.protein_g;
      else cmp = a.calories - b.calories;
      return foodSort.dir === "asc" ? cmp : -cmp;
    });
    return filtered;
  }, [customFoods, foodQuery, foodSort]);

  const foodColumns = useMemo<readonly DataColumn<FoodCatalogRow>[]>(
    () => [
      {
        key: "name",
        label: "Food",
        sortable: true,
        render: (row) => (
          <View style={styles.foodCell}>
            <CellText>{row.name}</CellText>
            <CellText muted>{row.serving_label}</CellText>
          </View>
        ),
      },
      {
        key: "source",
        label: "Src",
        width: 68,
        render: (row) => <Badge label={row.source} />,
      },
      {
        key: "calories",
        label: "kcal",
        width: 60,
        align: "right",
        sortable: true,
        render: (row) => <CellText mono>{row.calories}</CellText>,
      },
      {
        key: "protein",
        label: "P",
        width: 48,
        align: "right",
        sortable: true,
        render: (row) => (
          <CellText mono color={healthAccent.fg}>
            {row.protein_g}g
          </CellText>
        ),
      },
    ],
    [healthAccent.fg, styles.foodCell],
  );

  const hydrationColumns = useMemo<readonly DataColumn<(typeof todayHydration)[number]>[]>(
    () => [
      {
        key: "amount",
        label: "Amount",
        sortable: true,
        render: (row) => (
          <CellText mono color={palette.accent}>
            +{row.payload.amount_ml} ml
          </CellText>
        ),
      },
      {
        key: "time",
        label: "Time",
        width: 90,
        align: "right",
        sortable: true,
        render: (row) => (
          <CellText muted mono>
            {new Date(row.payload.logged_at_ms).toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
            })}
          </CellText>
        ),
      },
      {
        key: "remove",
        label: "",
        width: 36,
        align: "right",
        render: (row) => (
          <Pressable onPress={() => void deleteHydrationLog(row.id)} hitSlop={8}>
            <Ionicons name="close" size={16} color={palette.fgMuted} />
          </Pressable>
        ),
      },
    ],
    [deleteHydrationLog, palette.accent, palette.fgMuted],
  );

  async function handleStartWorkout(title: string, splitName?: string, exercises?: string[]) {
    const id = await createWorkout({
      title,
      splitName: splitName ?? null,
      exerciseNames: exercises ?? [],
    });
    router.push(`/modules/health/workout/${id}`);
  }

  async function handleAttachProgressPhoto() {
    const w = Number(weightDraft);
    if (!w || w <= 0) return;
    const res = await DocumentPicker.getDocumentAsync({
      type: ["image/*"],
      copyToCacheDirectory: true,
    });
    const photoUri = !res.canceled && res.assets?.[0] ? res.assets[0].uri : null;
    await logBodyMetric({ metricDate: todayIso, weightKg: w, photoUri });
    setWeightDraft("");
  }

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={() => {
        void loadHealth();
        void loadXp();
      }}
    >
      <View style={styles.container}>
        <HudHero
          kicker="Health & Fitness"
          title="Vitality & Training"
          summary={xpSummary}
          accent={healthAccent.fg}
          right={
            <Pressable
              onPress={() => void handleStartWorkout("Quick Workout")}
              style={[styles.heroAddBtn, { backgroundColor: healthAccent.fg }]}
              hitSlop={8}
              accessibilityLabel="Start quick workout"
            >
              <Ionicons name="add" size={20} color={palette.accentFg} />
            </Pressable>
          }
          stats={[
            { label: "Calories", value: `${Math.round(totals.calories)}`, color: healthAccent.fg },
            { label: "Protein", value: `${Math.round(totals.protein)}g` },
            { label: "Water", value: `${totalWaterMl}ml` },
            {
              label: "Sleep",
              value: latestSleep ? `${latestSleep.payload.quality_score}` : "—",
            },
          ]}
        />

        <ErrorBanner message={error} onRetry={() => void loadHealth()} onDismiss={clearError} />

        <ChipRow<HealthTab>
          options={HEALTH_TABS}
          value={tab}
          onChange={setTab}
          accent={healthAccent.fg}
        />

        {loading && workouts.length === 0 && nutritionLogs.length === 0 ? (
          <LoadingState label="Loading Health & Fitness..." />
        ) : null}

        {tab === "WORKOUTS" ? (
          <View style={styles.stack}>
            <SectionLabel label="Start From Split Template" />
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.hStrip}
            >
              {DEFAULT_WORKOUT_SPLITS.map((sp) => (
                <HudCard
                  key={sp.id}
                  accent={healthAccent.fg}
                  onPress={() => void handleStartWorkout(sp.name, sp.name, sp.exercises)}
                  style={styles.splitCard}
                >
                  <Ionicons name="barbell-outline" size={18} color={healthAccent.fg} />
                  <RNText style={styles.splitTitle} numberOfLines={1}>
                    {sp.name}
                  </RNText>
                  <RNText style={[styles.splitSub, TABULAR_NUMS]}>
                    {sp.exercises.length} exercises
                  </RNText>
                </HudCard>
              ))}
            </ScrollView>

            <View style={styles.rowBetween}>
              <SectionLabel label="Recent Workouts" />
              <Button
                label="+ Empty Workout"
                size="sm"
                variant="accent"
                onPress={() => void handleStartWorkout("Freestyle Session")}
              />
            </View>

            {workouts.length === 0 ? (
              <HudEmpty
                icon="barbell-outline"
                title="No workouts logged yet"
                hint="Tap a split template above or start a freestyle session to log sets & PRs."
                action={
                  <Button
                    label="Start Freestyle Workout"
                    size="sm"
                    variant="accent"
                    onPress={() => void handleStartWorkout("Freestyle Session")}
                  />
                }
              />
            ) : (
              workouts.map((wk) => {
                const setsCount = workoutSets.filter((s) => s.payload.workout_id === wk.id).length;
                const prCount = workoutSets.filter(
                  (s) => s.payload.workout_id === wk.id && s.payload.is_pr,
                ).length;
                const isDone = Boolean(wk.payload.ended_at_ms);
                return (
                  <HudCard
                    key={wk.id}
                    accent={isDone ? palette.success : healthAccent.fg}
                    onPress={() => router.push(`/modules/health/workout/${wk.id}`)}
                  >
                    <View style={styles.rowBetween}>
                      <RNText style={styles.itemTitle} numberOfLines={1}>
                        {wk.payload.title}
                      </RNText>
                      <View style={styles.badgeRow}>
                        {prCount > 0 ? <Badge label={`${prCount} PR`} tone="warning" /> : null}
                        <Badge
                          label={isDone ? "Done" : "Active"}
                          tone={isDone ? "success" : "accent"}
                        />
                      </View>
                    </View>
                    <View style={styles.tileRow}>
                      <StatTile
                        label="Date"
                        value={new Date(wk.payload.started_at_ms).toLocaleDateString()}
                        icon="calendar-outline"
                      />
                      <StatTile label="Sets" value={`${setsCount}`} icon="layers-outline" />
                      <StatTile
                        label="PRs"
                        value={`${prCount}`}
                        icon="trophy-outline"
                        color={prCount > 0 ? palette.warning : undefined}
                      />
                    </View>
                  </HudCard>
                );
              })
            )}
          </View>
        ) : null}

        {tab === "NUTRITION" ? (
          <View style={styles.stack}>
            <HudCard accent={healthAccent.fg}>
              <View style={styles.tileRow}>
                <StatTile
                  label="Calories"
                  value={`${Math.round(totals.calories)}`}
                  color={healthAccent.fg}
                />
                <StatTile
                  label="Protein"
                  value={`${Math.round(totals.protein)}g`}
                  color={palette.accent}
                />
                <StatTile label="Carbs" value={`${Math.round(totals.carbs)}g`} />
                <StatTile label="Fat" value={`${Math.round(totals.fat)}g`} />
              </View>
              <MacroMeter
                label="Calories"
                current={totals.calories}
                target={targets.caloriesTarget}
                unit="kcal"
                color={healthAccent.fg}
              />
              <MacroMeter
                label="Protein"
                current={totals.protein}
                target={targets.proteinTargetG}
                unit="g"
                color={palette.accent}
              />
              <MacroMeter
                label="Carbs"
                current={totals.carbs}
                target={targets.carbsTargetG}
                unit="g"
                color={palette.warning}
              />
              <MacroMeter
                label="Fat"
                current={totals.fat}
                target={targets.fatTargetG}
                unit="g"
                color={palette.fgMuted}
              />
            </HudCard>

            <View style={styles.rowBetween}>
              <SectionLabel label="My Meals (1-Tap)" />
              <Pressable
                onPress={() => {
                  if (todayNutrition.length === 0) return;
                  void createSavedMeal({
                    name: `Saved ${selectedSlot.toLowerCase()}`,
                    items: todayNutrition.map((n) => ({
                      food_name: n.payload.food_name,
                      servings: n.payload.servings,
                      calories: n.payload.calories,
                      protein_g: n.payload.protein_g,
                      carbs_g: n.payload.carbs_g,
                      fat_g: n.payload.fat_g,
                    })),
                  });
                }}
                hitSlop={6}
              >
                <RNText style={[styles.inlineLink, { color: healthAccent.fg }]}>
                  Save Today as Meal
                </RNText>
              </Pressable>
            </View>

            {savedMeals.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.hStrip}
              >
                {savedMeals.map((meal) => (
                  <HudCard
                    key={meal.id}
                    accent={healthAccent.fg}
                    onPress={() => void logSavedMeal(meal.id, todayIso, selectedSlot)}
                    style={styles.mealChipCard}
                  >
                    <RNText style={styles.splitTitle} numberOfLines={1}>
                      {meal.payload.name}
                    </RNText>
                    <RNText style={[styles.splitSub, TABULAR_NUMS]}>
                      {meal.payload.items.length} items · +Log
                    </RNText>
                  </HudCard>
                ))}
              </ScrollView>
            ) : null}

            <View style={styles.rowBetween}>
              <SectionLabel label="Today's Food Log" />
              <Button
                label="+ Log Food"
                size="sm"
                variant="accent"
                onPress={() => setFoodPickerOpen(true)}
              />
            </View>

            {todayNutrition.length === 0 ? (
              <HudEmpty
                icon="restaurant-outline"
                title="Nothing logged today"
                hint="Search Indian (IFCT) & USDA foods or log a quick custom entry."
                action={
                  <Button
                    label="+ Log Food"
                    size="sm"
                    variant="accent"
                    onPress={() => setFoodPickerOpen(true)}
                  />
                }
              />
            ) : (
              todayNutrition.map((log) => (
                <HudCard key={log.id} accent={healthAccent.fg}>
                  <View style={styles.rowBetween}>
                    <View style={styles.mealHeader}>
                      <RNText style={styles.itemTitle} numberOfLines={1}>
                        {log.payload.food_name}
                      </RNText>
                      <Badge label={log.payload.slot} />
                    </View>
                    <Pressable onPress={() => void deleteNutritionLog(log.id)} hitSlop={8}>
                      <Ionicons name="close" size={16} color={palette.fgMuted} />
                    </Pressable>
                  </View>
                  <View style={styles.tileRow}>
                    <StatTile
                      label="kcal"
                      value={`${Math.round(log.payload.calories)}`}
                      color={healthAccent.fg}
                    />
                    <StatTile label="Protein" value={`${log.payload.protein_g}g`} />
                    <StatTile label="Carbs" value={`${log.payload.carbs_g}g`} />
                    <StatTile label="Fat" value={`${log.payload.fat_g}g`} />
                  </View>
                </HudCard>
              ))
            )}
          </View>
        ) : null}

        {tab === "HYDRATION" ? (
          <View style={styles.stack}>
            <HudCard accent={palette.accent}>
              <View style={styles.tileRow}>
                <StatTile
                  label="Logged"
                  value={`${totalWaterMl} ml`}
                  icon="water-outline"
                  color={palette.accent}
                />
                <StatTile
                  label="Target"
                  value={`${targets.hydrationTargetMl} ml`}
                  icon="flag-outline"
                />
              </View>
              <MacroMeter
                label="Daily Hydration"
                current={totalWaterMl}
                target={targets.hydrationTargetMl}
                unit="ml"
                color={palette.accent}
              />
              <View style={styles.waterBtnRow}>
                {[250, 500, 1000].map((ml) => (
                  <View key={ml} style={styles.flex}>
                    <Button
                      label={`+${ml} ml`}
                      size="sm"
                      variant="accent"
                      onPress={() => void logHydration(todayIso, ml)}
                    />
                  </View>
                ))}
              </View>
            </HudCard>

            <HudCard>
              <SwitchRow
                label="3-Hour 0 ml Escalation Alert"
                description="Triggers a Blocking Alert if no water is logged for 3+ hours."
                value={targets.hydrationAlertEnabled}
                onValueChange={(v) => {
                  void updateTargets({ hydrationAlertEnabled: v });
                  void setHydrationReminder(v);
                }}
              />
            </HudCard>

            {todayHydration.length === 0 ? (
              <HudEmpty
                icon="water-outline"
                title="No water logged today"
                hint="Tap one of the quick-add buttons above to track hydration."
              />
            ) : (
              <DataTable
                title="Today's Hydration Logs"
                rows={sortedHydration}
                columns={hydrationColumns}
                rowKey={(row) => row.id}
                density={hydrationDensity}
                onDensityChange={setHydrationDensity}
                sort={hydrationSort}
                onSortChange={setHydrationSort}
              />
            )}
          </View>
        ) : null}

        {tab === "RECOVERY" ? (
          <View style={styles.stack}>
            <SectionLabel label="Sleep & 0–100 Quality Score" />
            <HudCard accent={healthAccent.fg}>
              <View style={styles.tileRow}>
                <StatTile
                  label="Sleep Score"
                  value={latestSleep ? `${latestSleep.payload.quality_score}/100` : "—"}
                  icon="moon-outline"
                  color={healthAccent.fg}
                />
                <StatTile
                  label="Duration"
                  value={
                    latestSleep
                      ? `${Math.floor(latestSleep.payload.duration_mins / 60)}h ${latestSleep.payload.duration_mins % 60}m`
                      : "—"
                  }
                  icon="time-outline"
                />
              </View>
              <ProgressBar
                pct={latestSleep ? latestSleep.payload.quality_score : 0}
                color={healthAccent.fg}
              />
              <View style={styles.timeRow}>
                <View style={styles.flex}>
                  <TimePicker
                    label="Bedtime"
                    value={bedtime}
                    onChange={(v) => {
                      if (v) setBedtime(v);
                    }}
                  />
                </View>
                <View style={styles.flex}>
                  <TimePicker
                    label="Wake"
                    value={wakeTime}
                    onChange={(v) => {
                      if (v) setWakeTime(v);
                    }}
                  />
                </View>
              </View>
              <View style={styles.rowBetween}>
                <RNText style={styles.macroLabel}>Morning Check-In</RNText>
                <View style={styles.scoreRow}>
                  {[1, 2, 3, 4, 5].map((n) => (
                    <Pressable
                      key={`sr-${n}`}
                      onPress={() => setMorningRating(n)}
                      style={[styles.scoreBtn, morningRating === n && styles.scoreBtnActive]}
                    >
                      <RNText
                        style={[
                          styles.scoreText,
                          TABULAR_NUMS,
                          morningRating === n && styles.filterTextActive,
                        ]}
                      >
                        {n}
                      </RNText>
                    </Pressable>
                  ))}
                </View>
              </View>
              <SwitchRow
                label="Bedtime Reminder"
                description={`Daily nudge at ${targets.targetBedtimeHhmm} to wind down for sleep.`}
                value={targets.bedtimeAlertEnabled}
                onValueChange={(v) => {
                  void updateTargets({ bedtimeAlertEnabled: v });
                  void setBedtimeReminder(v, targets.targetBedtimeHhmm);
                }}
              />
              <Button
                label="Log Sleep"
                size="sm"
                variant="accent"
                onPress={() =>
                  void upsertSleepLog({
                    sleepDate: todayIso,
                    bedtimeHhmm: bedtime,
                    wakeHhmm: wakeTime,
                    morningRating,
                  })
                }
              />
            </HudCard>

            <SectionLabel label="Body Weight (7-Day Moving Avg)" />
            <HudCard accent={palette.accent}>
              <View style={styles.tileRow}>
                <StatTile
                  label="7-Day Avg"
                  value={weightAvg7d !== null ? `${weightAvg7d} kg` : "—"}
                  icon="scale-outline"
                  color={palette.accent}
                />
                <StatTile label="Total Logs" value={`${bodyMetrics.length}`} icon="stats-chart" />
              </View>
              <View style={styles.inlineAdd}>
                <TextInput
                  value={weightDraft}
                  onChangeText={setWeightDraft}
                  placeholder="Weight (kg)"
                  placeholderTextColor={palette.fgSubtle}
                  keyboardType="numeric"
                  style={[styles.textInput, styles.flex]}
                />
                <Button
                  label="Log"
                  size="sm"
                  variant="accent"
                  onPress={() => {
                    const w = Number(weightDraft);
                    if (!w || w <= 0) return;
                    void logBodyMetric({ metricDate: todayIso, weightKg: w });
                    setWeightDraft("");
                  }}
                />
                <Button
                  label="+ Photo"
                  size="sm"
                  variant="outline"
                  onPress={() => void handleAttachProgressPhoto()}
                />
              </View>
            </HudCard>

            <SectionLabel label="Supplements & Medications" />
            <HudCard accent={palette.success}>
              <View style={styles.inlineAdd}>
                <TextInput
                  value={suppNameDraft}
                  onChangeText={setSuppNameDraft}
                  placeholder="Supplement / Med"
                  placeholderTextColor={palette.fgSubtle}
                  style={[styles.textInput, styles.flex]}
                />
                <TextInput
                  value={suppDosageDraft}
                  onChangeText={setSuppDosageDraft}
                  placeholder="Dosage"
                  placeholderTextColor={palette.fgSubtle}
                  style={[styles.textInput, { width: 88 }]}
                />
                <Button
                  label="Add"
                  size="sm"
                  variant="accent"
                  onPress={() => {
                    if (!suppNameDraft.trim()) return;
                    void createSupplement({
                      name: suppNameDraft.trim(),
                      dosage: suppDosageDraft.trim() || "1 tab",
                    });
                    setSuppNameDraft("");
                    setSuppDosageDraft("");
                  }}
                />
              </View>
              {supplements.length === 0 ? (
                <HudEmpty
                  icon="medkit-outline"
                  title="No supplements tracked"
                  hint="Add daily vitamins or medications above."
                />
              ) : (
                supplements.map((s) => {
                  const taken = s.payload.taken_dates.includes(todayIso);
                  return (
                    <View key={s.id} style={styles.suppRow}>
                      <Pressable
                        onPress={() => void toggleSupplementTaken(s.id, todayIso)}
                        style={styles.suppToggle}
                      >
                        <Ionicons
                          name={taken ? "checkbox" : "square-outline"}
                          size={19}
                          color={taken ? palette.success : palette.fg}
                        />
                        <RNText style={[styles.itemTitle, taken && styles.suppDone]}>
                          {s.payload.name} ({s.payload.dosage})
                        </RNText>
                      </Pressable>
                      <Pressable onPress={() => void deleteSupplement(s.id)} hitSlop={6}>
                        <Ionicons name="trash-outline" size={16} color={palette.fgMuted} />
                      </Pressable>
                    </View>
                  );
                })
              )}
            </HudCard>
          </View>
        ) : null}
      </View>

      <BottomSheet
        visible={foodPickerOpen}
        tall
        title="Log Food"
        subtitle="Indian (IFCT) & USDA food dataset"
        onClose={() => setFoodPickerOpen(false)}
        footer={<Button label="Done" variant="accent" onPress={() => setFoodPickerOpen(false)} />}
      >
        <ChipRow<MealSlot>
          options={MEAL_SLOTS}
          value={selectedSlot}
          onChange={setSelectedSlot}
          accent={healthAccent.fg}
        />

        <TextInput
          value={foodQuery}
          onChangeText={setFoodQuery}
          placeholder="Search Indian (IFCT) & USDA foods..."
          placeholderTextColor={palette.fgSubtle}
          style={styles.textInput}
        />

        <HudCard accent={healthAccent.fg}>
          <SectionLabel label="Quick Custom Food" />
          <View style={styles.inlineAdd}>
            <TextInput
              value={customFoodName}
              onChangeText={setCustomFoodName}
              placeholder="Name"
              placeholderTextColor={palette.fgSubtle}
              style={[styles.textInput, styles.flex]}
            />
            <TextInput
              value={customFoodCal}
              onChangeText={setCustomFoodCal}
              placeholder="kcal"
              placeholderTextColor={palette.fgSubtle}
              keyboardType="numeric"
              style={[styles.textInput, { width: 58 }]}
            />
            <TextInput
              value={customFoodPro}
              onChangeText={setCustomFoodPro}
              placeholder="P(g)"
              placeholderTextColor={palette.fgSubtle}
              keyboardType="numeric"
              style={[styles.textInput, { width: 52 }]}
            />
          </View>
          <View style={styles.inlineAdd}>
            <TextInput
              value={customFoodCarb}
              onChangeText={setCustomFoodCarb}
              placeholder="C(g)"
              placeholderTextColor={palette.fgSubtle}
              keyboardType="numeric"
              style={[styles.textInput, styles.flex]}
            />
            <TextInput
              value={customFoodFat}
              onChangeText={setCustomFoodFat}
              placeholder="F(g)"
              placeholderTextColor={palette.fgSubtle}
              keyboardType="numeric"
              style={[styles.textInput, styles.flex]}
            />
            <Button
              label="Add"
              size="sm"
              variant="accent"
              onPress={() => {
                if (!customFoodName.trim()) return;
                void createCustomFood({
                  name: customFoodName.trim(),
                  calories: Number(customFoodCal) || 0,
                  proteinG: Number(customFoodPro) || 0,
                  carbsG: Number(customFoodCarb) || 0,
                  fatG: Number(customFoodFat) || 0,
                });
                setCustomFoodName("");
              }}
            />
          </View>
        </HudCard>

        <DataTable
          title="Food Catalog (Tap to Log)"
          rows={allFoods}
          columns={foodColumns}
          rowKey={(food) => `${food.source}-${food.name}`}
          density={foodDensity}
          onDensityChange={setFoodDensity}
          sort={foodSort}
          onSortChange={setFoodSort}
          emptyLabel="No matching foods found."
          onRowPress={(food) => {
            void logNutrition({
              logDate: todayIso,
              slot: selectedSlot,
              foodName: food.name,
              calories: food.calories,
              proteinG: food.protein_g,
              carbsG: food.carbs_g,
              fatG: food.fat_g,
            });
            setFoodPickerOpen(false);
          }}
        />
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    container: { gap: 14 },
    stack: { gap: 12 },
    heroAddBtn: {
      width: 36,
      height: 36,
      borderRadius: 18,
      alignItems: "center",
      justifyContent: "center",
    },
    hStrip: { gap: 10, paddingRight: 4 },
    splitCard: { width: 146, padding: 14, gap: 6 },
    mealChipCard: { width: 156, padding: 14, gap: 4 },
    splitTitle: { fontSize: 13.5, fontWeight: "700", color: palette.fg },
    splitSub: { fontSize: 11.5, color: palette.fgMuted },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    badgeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    tileRow: { flexDirection: "row", gap: 8 },
    mealHeader: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
    inlineLink: { fontSize: 12.5, fontWeight: "700" },
    itemTitle: { fontSize: 14.5, fontWeight: "700", color: palette.fg, flexShrink: 1 },
    macroRow: { gap: 5 },
    macroLabel: { fontSize: 12.5, fontWeight: "700", color: palette.fg },
    macroVal: { fontSize: 12, color: palette.fgMuted },
    waterBtnRow: { flexDirection: "row", gap: 8 },
    timeRow: { flexDirection: "row", gap: 10 },
    scoreRow: { flexDirection: "row", gap: 6 },
    scoreBtn: {
      width: 30,
      height: 28,
      borderRadius: 7,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    scoreBtnActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    scoreText: { fontSize: 12.5, fontWeight: "700", color: palette.fg },
    filterTextActive: { color: palette.invertedFg },
    inlineAdd: { flexDirection: "row", alignItems: "center", gap: 6 },
    textInput: {
      height: 38,
      paddingHorizontal: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      fontSize: 13.5,
      color: palette.fg,
    },
    suppRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    suppToggle: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
    suppDone: { textDecorationLine: "line-through", color: palette.fgMuted },
    foodCell: { gap: 1, minWidth: 0 },
  });
