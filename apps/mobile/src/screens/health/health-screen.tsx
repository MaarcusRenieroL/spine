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
import {
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import {
  ModalSafeArea,
  Screen,
  SectionLabel,
  SegmentedControl,
  SwitchRow,
} from "../../components/primitives";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  HeroBanner,
  LoadingState,
  Text,
  TimePicker,
} from "../../components/ui";
import { setBedtimeReminder, setHydrationReminder } from "../../lib/notifications";
import { useAlertStore } from "../../state/alert-store";
import { useHealthStore } from "../../state/health-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type HealthTab = "WORKOUTS" | "NUTRITION" | "HYDRATION" | "RECOVERY";

function ProgressBar({
  label,
  current,
  target,
  unit,
}: {
  label: string;
  current: number;
  target: number;
  unit: string;
}) {
  const styles = useThemedStyles(createStyles);
  const pct = target > 0 ? Math.min(100, Math.round((current / target) * 100)) : 0;
  return (
    <View style={styles.macroRow}>
      <View style={styles.rowBetween}>
        <RNText style={styles.macroLabel}>{label}</RNText>
        <RNText style={styles.macroVal}>
          {Math.round(current)} / {target} {unit}
        </RNText>
      </View>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${pct}%` }]} />
      </View>
    </View>
  );
}

export function HealthScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();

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

  const [tab, setTab] = useState<HealthTab>("WORKOUTS");
  const [foodPickerOpen, setFoodPickerOpen] = useState(false);
  const [foodQuery, setFoodQuery] = useState("");
  const [selectedSlot, setSelectedSlot] = useState<MealSlot>("LUNCH");
  const [customFoodName, setCustomFoodName] = useState("");
  const [customFoodCal, setCustomFoodCal] = useState("200");
  const [customFoodPro, setCustomFoodPro] = useState("15");
  const [customFoodCarb, setCustomFoodCarb] = useState("0");
  const [customFoodFat, setCustomFoodFat] = useState("0");

  const [bedtime, setBedtime] = useState("23:00");
  const [wakeTime, setWakeTime] = useState("07:00");
  const [morningRating, setMorningRating] = useState(4);
  const [weightDraft, setWeightDraft] = useState("");
  const [suppNameDraft, setSuppNameDraft] = useState("");
  const [suppDosageDraft, setSuppDosageDraft] = useState("");

  useEffect(() => {
    void loadHealth();
  }, [loadHealth]);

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

  const allFoods = useMemo(() => {
    const custom = customFoods.map((f) => ({
      name: f.payload.name,
      source: "CUSTOM" as const,
      serving_label: f.payload.serving_label,
      calories: f.payload.calories,
      protein_g: f.payload.protein_g,
      carbs_g: f.payload.carbs_g,
      fat_g: f.payload.fat_g,
    }));
    return [...custom, ...CURATED_FOODS].filter(
      (f) => !foodQuery.trim() || f.name.toLowerCase().includes(foodQuery.trim().toLowerCase()),
    );
  }, [customFoods, foodQuery]);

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
      onRefresh={loadHealth}
    >
      <View style={styles.container}>
        <HeroBanner
          kicker="Health & Fitness"
          title={`${Math.round(totals.calories)} kcal · ${totalWaterMl} ml`}
          accentColor={getModuleAccent("health", palette.isDark).fg}
          right={
            <Pressable
              onPress={() => void handleStartWorkout("Quick Workout")}
              style={styles.heroAddBtn}
              hitSlop={8}
            >
              <Ionicons name="add" size={20} color={palette.invertedBg} />
            </Pressable>
          }
          metrics={[
            { label: "Protein", value: `${Math.round(totals.protein)}g` },
            { label: "Water", value: `${totalWaterMl}ml` },
            { label: "Sleep", value: latestSleep ? `${latestSleep.payload.quality_score}` : "—" },
          ]}
        />

        <ErrorBanner message={error} onRetry={() => void loadHealth()} onDismiss={clearError} />

        <SegmentedControl<HealthTab>
          value={tab}
          onChange={setTab}
          options={[
            { value: "WORKOUTS", label: "Workouts" },
            { value: "NUTRITION", label: "Nutrition" },
            { value: "HYDRATION", label: "Water" },
            { value: "RECOVERY", label: "Recovery" },
          ]}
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
                <Pressable
                  key={sp.id}
                  onPress={() => void handleStartWorkout(sp.name, sp.name, sp.exercises)}
                >
                  <Card style={styles.splitCard}>
                    <Ionicons name="barbell-outline" size={18} color={palette.accent} />
                    <RNText style={styles.splitTitle}>{sp.name}</RNText>
                    <RNText style={styles.splitSub}>{sp.exercises.length} exercises</RNText>
                  </Card>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.rowBetween}>
              <SectionLabel label="Recent Workouts" />
              <Button
                label="+ Empty Workout"
                size="sm"
                onPress={() => void handleStartWorkout("Freestyle Session")}
              />
            </View>

            {workouts.length === 0 ? (
              <Card>
                <Text variant="muted">
                  No workouts logged yet. Tap a split template above to start logging sets & PRs.
                </Text>
              </Card>
            ) : (
              workouts.map((wk) => {
                const setsCount = workoutSets.filter((s) => s.payload.workout_id === wk.id).length;
                const prCount = workoutSets.filter(
                  (s) => s.payload.workout_id === wk.id && s.payload.is_pr,
                ).length;
                return (
                  <Pressable
                    key={wk.id}
                    onPress={() => router.push(`/modules/health/workout/${wk.id}`)}
                  >
                    <Card style={styles.itemCard}>
                      <View style={styles.rowBetween}>
                        <RNText style={styles.itemTitle}>{wk.payload.title}</RNText>
                        <View style={styles.badgeRow}>
                          {prCount > 0 ? <Badge label={`${prCount} PR`} inverted /> : null}
                          <Badge label={wk.payload.ended_at_ms ? "Done" : "Active"} />
                        </View>
                      </View>
                      <RNText style={styles.itemMeta}>
                        {new Date(wk.payload.started_at_ms).toLocaleDateString()} · {setsCount} sets
                      </RNText>
                    </Card>
                  </Pressable>
                );
              })
            )}
          </View>
        ) : null}

        {tab === "NUTRITION" ? (
          <View style={styles.stack}>
            <Card style={styles.macroCard}>
              <ProgressBar
                label="Calories"
                current={totals.calories}
                target={targets.caloriesTarget}
                unit="kcal"
              />
              <ProgressBar
                label="Protein"
                current={totals.protein}
                target={targets.proteinTargetG}
                unit="g"
              />
              <ProgressBar
                label="Carbs"
                current={totals.carbs}
                target={targets.carbsTargetG}
                unit="g"
              />
              <ProgressBar label="Fat" current={totals.fat} target={targets.fatTargetG} unit="g" />
            </Card>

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
                <RNText style={styles.inlineLink}>Save Today as Meal</RNText>
              </Pressable>
            </View>

            {savedMeals.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.hStrip}
              >
                {savedMeals.map((meal) => (
                  <Pressable
                    key={meal.id}
                    onPress={() => void logSavedMeal(meal.id, todayIso, selectedSlot)}
                  >
                    <Card style={styles.mealChipCard}>
                      <RNText style={styles.splitTitle}>{meal.payload.name}</RNText>
                      <RNText style={styles.splitSub}>
                        {meal.payload.items.length} items · +Log
                      </RNText>
                    </Card>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}

            <View style={styles.rowBetween}>
              <SectionLabel label="Today's Food Log" />
              <Button label="+ Log Food" size="sm" onPress={() => setFoodPickerOpen(true)} />
            </View>

            {todayNutrition.length === 0 ? (
              <Card>
                <Text variant="muted">Nothing logged today. Tap + Log Food (IFCT + USDA).</Text>
              </Card>
            ) : (
              todayNutrition.map((log) => (
                <Card key={log.id} style={styles.itemCard}>
                  <View style={styles.rowBetween}>
                    <View style={styles.flex}>
                      <RNText style={styles.itemTitle}>{log.payload.food_name}</RNText>
                      <RNText style={styles.itemMeta}>
                        {log.payload.slot} · {log.payload.calories} kcal · P {log.payload.protein_g}
                        g · C {log.payload.carbs_g}g · F {log.payload.fat_g}g
                      </RNText>
                    </View>
                    <Pressable onPress={() => void deleteNutritionLog(log.id)} hitSlop={6}>
                      <Ionicons name="close" size={16} color={palette.fgMuted} />
                    </Pressable>
                  </View>
                </Card>
              ))
            )}
          </View>
        ) : null}

        {tab === "HYDRATION" ? (
          <View style={styles.stack}>
            <Card style={styles.macroCard}>
              <ProgressBar
                label="Today's Hydration"
                current={totalWaterMl}
                target={targets.hydrationTargetMl}
                unit="ml"
              />
              <View style={styles.waterBtnRow}>
                {[250, 500, 1000].map((ml) => (
                  <Button
                    key={ml}
                    label={`+${ml} ml`}
                    size="sm"
                    onPress={() => void logHydration(todayIso, ml)}
                  />
                ))}
              </View>
            </Card>

            <Card style={styles.macroCard}>
              <SwitchRow
                label="3-Hour 0 ml Escalation Alert"
                description="Triggers a Blocking Alert if no water is logged for 3+ hours."
                value={targets.hydrationAlertEnabled}
                onValueChange={(v) => {
                  void updateTargets({ hydrationAlertEnabled: v });
                  void setHydrationReminder(v);
                }}
              />
            </Card>

            <SectionLabel label={`Today's Logs (${todayHydration.length})`} />
            {todayHydration.map((h) => (
              <Card key={h.id} style={styles.itemCard}>
                <View style={styles.rowBetween}>
                  <RNText style={styles.itemTitle}>+{h.payload.amount_ml} ml</RNText>
                  <View style={styles.badgeRow}>
                    <RNText style={styles.itemMeta}>
                      {new Date(h.payload.logged_at_ms).toLocaleTimeString([], {
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </RNText>
                    <Pressable onPress={() => void deleteHydrationLog(h.id)} hitSlop={6}>
                      <Ionicons name="close" size={16} color={palette.fgMuted} />
                    </Pressable>
                  </View>
                </View>
              </Card>
            ))}
          </View>
        ) : null}

        {tab === "RECOVERY" ? (
          <View style={styles.stack}>
            <SectionLabel label="Sleep & 0–100 Quality Score" />
            <Card style={styles.macroCard}>
              <View style={styles.rowBetween}>
                <RNText style={styles.itemTitle}>
                  Latest Score: {latestSleep ? `${latestSleep.payload.quality_score}/100` : "—"}
                </RNText>
                <Badge
                  label={
                    latestSleep
                      ? `${Math.floor(latestSleep.payload.duration_mins / 60)}h ${latestSleep.payload.duration_mins % 60}m`
                      : "No Log"
                  }
                />
              </View>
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
                        style={[styles.scoreText, morningRating === n && styles.filterTextActive]}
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
                onPress={() =>
                  void upsertSleepLog({
                    sleepDate: todayIso,
                    bedtimeHhmm: bedtime,
                    wakeHhmm: wakeTime,
                    morningRating,
                  })
                }
              />
            </Card>

            <SectionLabel label="Body Weight (7-Day Moving Avg)" />
            <Card style={styles.macroCard}>
              <View style={styles.rowBetween}>
                <RNText style={styles.itemTitle}>
                  7-Day Avg: {weightAvg7d !== null ? `${weightAvg7d} kg` : "—"}
                </RNText>
                <Badge label={`${bodyMetrics.length} logs`} />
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
            </Card>

            <SectionLabel label="Supplements & Medications" />
            <Card style={styles.macroCard}>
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
              {supplements.map((s) => {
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
                        color={taken ? palette.fgMuted : palette.fg}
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
              })}
            </Card>
          </View>
        ) : null}
      </View>

      <Modal
        visible={foodPickerOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setFoodPickerOpen(false)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Text variant="subtitle">Log Food (IFCT + USDA)</Text>
            <Button label="Done" size="sm" onPress={() => setFoodPickerOpen(false)} />
          </View>
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <View style={styles.slotRow}>
              {(["BREAKFAST", "LUNCH", "DINNER", "SNACK"] as const).map((slot) => (
                <Pressable
                  key={slot}
                  onPress={() => setSelectedSlot(slot)}
                  style={[styles.slotChip, selectedSlot === slot && styles.slotChipActive]}
                >
                  <RNText
                    style={[styles.slotText, selectedSlot === slot && styles.filterTextActive]}
                  >
                    {slot}
                  </RNText>
                </Pressable>
              ))}
            </View>
            <TextInput
              value={foodQuery}
              onChangeText={setFoodQuery}
              placeholder="Search Indian (IFCT) & USDA foods..."
              placeholderTextColor={palette.fgSubtle}
              style={styles.textInput}
            />
            <Card style={styles.macroCard}>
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
                  keyboardType="numeric"
                  style={[styles.textInput, { width: 58 }]}
                />
                <TextInput
                  value={customFoodPro}
                  onChangeText={setCustomFoodPro}
                  placeholder="P(g)"
                  keyboardType="numeric"
                  style={[styles.textInput, { width: 52 }]}
                />
              </View>
              <View style={[styles.inlineAdd, { marginTop: 8 }]}>
                <TextInput
                  value={customFoodCarb}
                  onChangeText={setCustomFoodCarb}
                  placeholder="C(g)"
                  keyboardType="numeric"
                  style={[styles.textInput, styles.flex]}
                />
                <TextInput
                  value={customFoodFat}
                  onChangeText={setCustomFoodFat}
                  placeholder="F(g)"
                  keyboardType="numeric"
                  style={[styles.textInput, styles.flex]}
                />
                <Button
                  label="Add"
                  size="sm"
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
            </Card>
            {allFoods.map((food) => (
              <Pressable
                key={`${food.source}-${food.name}`}
                onPress={() => {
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
              >
                <Card style={styles.itemCard}>
                  <View style={styles.rowBetween}>
                    <RNText style={styles.itemTitle}>{food.name}</RNText>
                    <Badge label={food.source} />
                  </View>
                  <RNText style={styles.itemMeta}>
                    {food.serving_label} · {food.calories} kcal · P {food.protein_g}g · C{" "}
                    {food.carbs_g}g · F {food.fat_g}g
                  </RNText>
                </Card>
              </Pressable>
            ))}
          </ScrollView>
        </ModalSafeArea>
      </Modal>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    container: { gap: 14 },
    stack: { gap: 12 },
    heroAddBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: palette.invertedFg,
      alignItems: "center",
      justifyContent: "center",
    },
    hStrip: { gap: 10, paddingRight: 4 },
    splitCard: { width: 138, padding: 12, gap: 6 },
    mealChipCard: { width: 150, padding: 12, gap: 4 },
    splitTitle: { fontSize: 13.5, fontWeight: "700", color: palette.fg },
    splitSub: { fontSize: 11.5, color: palette.fgMuted, ...TABULAR_NUMS },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    badgeRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    inlineLink: { fontSize: 12.5, fontWeight: "700", color: palette.accent },
    itemCard: { gap: 4 },
    itemTitle: { fontSize: 14.5, fontWeight: "700", color: palette.fg },
    itemMeta: { fontSize: 12, color: palette.fgMuted, ...TABULAR_NUMS },
    macroCard: { gap: 10 },
    macroRow: { gap: 4 },
    macroLabel: { fontSize: 12.5, fontWeight: "700", color: palette.fg },
    macroVal: { fontSize: 12, color: palette.fgMuted, ...TABULAR_NUMS },
    track: {
      height: 7,
      borderRadius: 999,
      backgroundColor: palette.surfaceAlt,
      overflow: "hidden",
    },
    fill: { height: "100%", borderRadius: 999, backgroundColor: palette.invertedBg },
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
    scoreText: { fontSize: 12.5, fontWeight: "700", color: palette.fg, ...TABULAR_NUMS },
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
    modalRoot: { flex: 1, backgroundColor: palette.bg },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
      backgroundColor: palette.surface,
    },
    modalBody: { padding: 16, gap: 10 },
    slotRow: { flexDirection: "row", gap: 6 },
    slotChip: {
      flex: 1,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
    },
    slotChipActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    slotText: { fontSize: 11, fontWeight: "700", color: palette.fgMuted },
  });
