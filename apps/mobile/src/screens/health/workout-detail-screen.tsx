import { Ionicons } from "@expo/vector-icons";
import { CURATED_EXERCISES, estimate1RM } from "@spine/core";
import type { WorkoutSetType } from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, Text as RNText, StyleSheet, TextInput, View } from "react-native";
import {
  BottomSheet,
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudCard,
  HudEmpty,
  ProgressBar,
  StatTile,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { NavHeader, Screen, SectionLabel } from "../../components/primitives";
import { Badge, Button, ErrorBanner, LoadingState } from "../../components/ui";
import { useHealthStore } from "../../state/health-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

interface ExerciseCatalogRow {
  name: string;
  muscle_group: string;
  equipment: string;
  isCustom: boolean;
}

const SET_TYPES: readonly { value: WorkoutSetType; label: string }[] = [
  { value: "WARMUP", label: "Warmup" },
  { value: "WORKING", label: "Working" },
  { value: "DROP", label: "Drop" },
  { value: "FAILURE", label: "Failure" },
];

function formatRest(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function WorkoutDetailScreen({ workoutId }: { workoutId: string }) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const healthAccent = getModuleAccent("health", palette.isDark);

  const workouts = useKnowledgeSafeWorkouts();
  const loading = useHealthStore((s) => s.loading);
  const healthError = useHealthStore((s) => s.error);
  const clearHealthError = useHealthStore((s) => s.clearError);
  const loadHealth = useHealthStore((s) => s.loadHealth);
  const workout = useMemo(
    () => workouts.find((w) => w.id === workoutId) ?? null,
    [workouts, workoutId],
  );

  useEffect(() => {
    if (!workout && !loading) {
      void loadHealth();
    }
  }, [workout, loading, loadHealth]);
  const workoutSets = useHealthStore((s) => s.workoutSets);
  const customExercises = useHealthStore((s) => s.customExercises);
  const logWorkoutSet = useHealthStore((s) => s.logWorkoutSet);
  const deleteWorkoutSet = useHealthStore((s) => s.deleteWorkoutSet);
  const finishWorkout = useHealthStore((s) => s.finishWorkout);
  const deleteWorkout = useHealthStore((s) => s.deleteWorkout);
  const createCustomExercise = useHealthStore((s) => s.createCustomExercise);

  const [selectedExercise, setSelectedExercise] = useState<string>(
    () => workout?.payload.exercise_names[0] ?? "Barbell Bench Press",
  );
  const [setType, setSetType] = useState<WorkoutSetType>("WORKING");
  const [weightInput, setWeightInput] = useState("60");
  const [repsInput, setRepsInput] = useState("8");
  const [rpeInput, setRpeInput] = useState("8");
  const [restSeconds, setRestSeconds] = useState(0);
  const [restDuration, setRestDuration] = useState(90);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [exQuery, setExQuery] = useState("");
  const [newExName, setNewExName] = useState("");
  const [newExMuscle, setNewExMuscle] = useState("Chest");
  const [exDensity, setExDensity] = useState<TableDensity>("compact");
  const [exSort, setExSort] = useState<TableSort>({ key: "name", dir: "asc" });

  useEffect(() => {
    const first = workout?.payload.exercise_names[0];
    if (first && !workout.payload.exercise_names.includes(selectedExercise)) {
      setSelectedExercise(first);
    }
  }, [workout?.payload.exercise_names, selectedExercise]);

  useEffect(() => {
    if (restSeconds <= 0) return;
    const t = setInterval(() => {
      setRestSeconds((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => clearInterval(t);
  }, [restSeconds]);

  const setsForWorkout = useMemo(
    () => workoutSets.filter((s) => s.payload.workout_id === workoutId),
    [workoutSets, workoutId],
  );

  const totalVolume = useMemo(
    () => setsForWorkout.reduce((acc, s) => acc + s.payload.weight_kg * s.payload.reps, 0),
    [setsForWorkout],
  );

  const prTotal = useMemo(
    () => setsForWorkout.filter((s) => s.payload.is_pr).length,
    [setsForWorkout],
  );

  const allExercises = useMemo((): ExerciseCatalogRow[] => {
    const custom = customExercises.map((e) => ({
      name: e.payload.name,
      muscle_group: e.payload.muscle_group,
      equipment: e.payload.equipment,
      isCustom: true,
    }));
    const seeded = CURATED_EXERCISES.map((e) => ({ ...e, isCustom: false }));
    const filtered = [...custom, ...seeded].filter(
      (e) =>
        !exQuery.trim() ||
        e.name.toLowerCase().includes(exQuery.trim().toLowerCase()) ||
        e.muscle_group.toLowerCase().includes(exQuery.trim().toLowerCase()),
    );
    filtered.sort((a, b) => {
      const cmp =
        exSort.key === "muscle"
          ? a.muscle_group.localeCompare(b.muscle_group)
          : a.name.localeCompare(b.name);
      return exSort.dir === "asc" ? cmp : -cmp;
    });
    return filtered;
  }, [customExercises, exQuery, exSort]);

  const exerciseColumns = useMemo<readonly DataColumn<ExerciseCatalogRow>[]>(
    () => [
      {
        key: "name",
        label: "Exercise",
        sortable: true,
        render: (row) => <CellText>{row.name}</CellText>,
      },
      {
        key: "muscle",
        label: "Muscle",
        width: 96,
        sortable: true,
        render: (row) => <CellText color={healthAccent.fg}>{row.muscle_group}</CellText>,
      },
      {
        key: "equipment",
        label: "Equip",
        width: 78,
        align: "right",
        render: (row) => <CellText muted>{row.equipment}</CellText>,
      },
    ],
    [healthAccent.fg],
  );

  if (!workout) {
    return (
      <Screen header={<NavHeader title="Workout" onBack={() => router.back()} />}>
        {loading ? (
          <LoadingState label="Loading workout..." />
        ) : (
          <HudEmpty
            icon="barbell-outline"
            title="Workout not found"
            hint="This workout may have been deleted."
          />
        )}
      </Screen>
    );
  }

  const exerciseNames = Array.from(
    new Set([
      ...workout.payload.exercise_names,
      ...setsForWorkout.map((s) => s.payload.exercise_name),
    ]),
  );

  async function handleLogSet() {
    const weightKg = Number(weightInput) || 0;
    const reps = Math.max(0, Math.round(Number(repsInput) || 0));
    const rpe = rpeInput.trim() ? Math.min(10, Math.max(1, Number(rpeInput))) : null;
    await logWorkoutSet({
      workoutId,
      exerciseName: selectedExercise,
      setType,
      reps,
      weightKg,
      rpe,
    });
    setRestSeconds(restDuration);
  }

  return (
    <Screen
      header={
        <NavHeader
          title={workout.payload.title}
          onBack={() => router.back()}
          right={
            <View style={styles.headerRight}>
              {!workout.payload.ended_at_ms ? (
                <Pressable
                  onPress={() => void finishWorkout(workout.id)}
                  style={[styles.finishPill, { backgroundColor: healthAccent.fg }]}
                >
                  <RNText style={[styles.finishText, { color: palette.accentFg }]}>Finish</RNText>
                </Pressable>
              ) : (
                <Badge label="Done" tone="success" />
              )}
              <Pressable
                onPress={() =>
                  Alert.alert(
                    "Delete Workout?",
                    "Permanently delete this workout and all its sets?",
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Delete",
                        style: "destructive",
                        onPress: () => void deleteWorkout(workout.id).then(() => router.back()),
                      },
                    ],
                  )
                }
                hitSlop={8}
              >
                <Ionicons name="trash-outline" size={18} color={palette.danger} />
              </Pressable>
            </View>
          }
        />
      }
    >
      <View style={styles.stack}>
        <ErrorBanner message={healthError} onDismiss={clearHealthError} />

        <View style={styles.tileRow}>
          <StatTile
            label="Sets"
            value={`${setsForWorkout.length}`}
            icon="layers-outline"
            color={healthAccent.fg}
          />
          <StatTile label="Volume" value={`${Math.round(totalVolume)} kg`} icon="barbell-outline" />
          <StatTile
            label="PRs"
            value={`${prTotal}`}
            icon="trophy-outline"
            color={prTotal > 0 ? palette.warning : undefined}
          />
        </View>

        {restSeconds > 0 ? (
          <HudCard accent={palette.warning}>
            <View style={styles.rowBetween}>
              <View style={styles.restLeft}>
                <Ionicons name="timer-outline" size={18} color={palette.warning} />
                <RNText style={styles.restLabel}>Rest Timer</RNText>
              </View>
              <RNText style={[styles.restTime, { color: palette.warning }, TABULAR_NUMS]}>
                {formatRest(restSeconds)}
              </RNText>
            </View>
            <ProgressBar
              pct={restDuration > 0 ? Math.round((restSeconds / restDuration) * 100) : 0}
              color={palette.warning}
            />
            <View style={styles.restActions}>
              <Pressable onPress={() => setRestSeconds((s) => s + 15)} style={styles.restBtn}>
                <RNText style={styles.restBtnText}>+15s</RNText>
              </Pressable>
              <Pressable onPress={() => setRestSeconds(0)} style={styles.restBtn}>
                <RNText style={styles.restBtnText}>Skip</RNText>
              </Pressable>
            </View>
          </HudCard>
        ) : null}

        <HudCard accent={healthAccent.fg}>
          <View style={styles.rowBetween}>
            <SectionLabel label="Log Set" />
            <Pressable onPress={() => setPickerOpen(true)} hitSlop={6}>
              <RNText style={[styles.inlineLink, { color: healthAccent.fg }]}>
                Change Exercise
              </RNText>
            </Pressable>
          </View>

          <Pressable onPress={() => setPickerOpen(true)} style={styles.exPickerTrigger}>
            <RNText style={styles.exName} numberOfLines={1}>
              {selectedExercise}
            </RNText>
            <Ionicons name="chevron-down" size={16} color={palette.fgMuted} />
          </Pressable>

          <ChipRow<WorkoutSetType>
            options={SET_TYPES}
            value={setType}
            onChange={setSetType}
            accent={healthAccent.fg}
          />

          <View style={styles.inputsRow}>
            <View style={styles.inputCol}>
              <RNText style={styles.inputLabel}>Weight (kg)</RNText>
              <TextInput
                value={weightInput}
                onChangeText={setWeightInput}
                keyboardType="numeric"
                style={[styles.numInput, TABULAR_NUMS]}
              />
            </View>
            <View style={styles.inputCol}>
              <RNText style={styles.inputLabel}>Reps</RNText>
              <TextInput
                value={repsInput}
                onChangeText={setRepsInput}
                keyboardType="numeric"
                style={[styles.numInput, TABULAR_NUMS]}
              />
            </View>
            <View style={styles.inputCol}>
              <RNText style={styles.inputLabel}>RPE</RNText>
              <TextInput
                value={rpeInput}
                onChangeText={setRpeInput}
                keyboardType="numeric"
                style={[styles.numInput, TABULAR_NUMS]}
              />
            </View>
          </View>

          <View style={styles.rowBetween}>
            <View style={styles.restPresets}>
              {[60, 90, 120].map((sec) => (
                <Pressable
                  key={sec}
                  onPress={() => setRestDuration(sec)}
                  style={[styles.presetChip, restDuration === sec && styles.presetChipActive]}
                >
                  <RNText
                    style={[
                      styles.presetText,
                      TABULAR_NUMS,
                      restDuration === sec && styles.typeTextActive,
                    ]}
                  >
                    {sec}s
                  </RNText>
                </Pressable>
              ))}
            </View>
            <Button
              label="+ Log Set"
              size="sm"
              variant="accent"
              onPress={() => void handleLogSet()}
            />
          </View>
        </HudCard>

        {exerciseNames.length === 0 ? (
          <HudEmpty
            icon="barbell-outline"
            title="No exercises yet"
            hint="Tap Change Exercise above to pick an exercise and log your first set."
            action={
              <Button
                label="Pick Exercise"
                size="sm"
                variant="accent"
                onPress={() => setPickerOpen(true)}
              />
            }
          />
        ) : (
          exerciseNames.map((exName) => {
            const exSets = setsForWorkout.filter((s) => s.payload.exercise_name === exName);
            const hasPr = exSets.some((s) => s.payload.is_pr);
            return (
              <HudCard key={exName} accent={hasPr ? palette.warning : healthAccent.fg}>
                <View style={styles.rowBetween}>
                  <RNText style={styles.exCardTitle}>{exName}</RNText>
                  <Pressable onPress={() => setSelectedExercise(exName)} hitSlop={6}>
                    <RNText style={[styles.inlineLink, { color: healthAccent.fg }]}>Select</RNText>
                  </Pressable>
                </View>
                {exSets.length === 0 ? (
                  <RNText style={styles.emptySetsText}>No sets logged yet.</RNText>
                ) : (
                  exSets.map((setRec, idx) => (
                    <View key={setRec.id} style={styles.setRow}>
                      <RNText style={[styles.setNum, TABULAR_NUMS]}>#{idx + 1}</RNText>
                      <Badge label={setRec.payload.set_type} />
                      <RNText style={[styles.setStats, TABULAR_NUMS]}>
                        {setRec.payload.weight_kg} kg × {setRec.payload.reps}
                        {setRec.payload.rpe ? ` · RPE ${setRec.payload.rpe}` : ""}
                      </RNText>
                      <RNText style={[styles.set1RM, TABULAR_NUMS]}>
                        1RM {estimate1RM(setRec.payload.weight_kg, setRec.payload.reps)}
                      </RNText>
                      {setRec.payload.is_pr ? <Badge label="PR" tone="warning" /> : null}
                      <Pressable onPress={() => void deleteWorkoutSet(setRec.id)} hitSlop={6}>
                        <Ionicons name="close" size={15} color={palette.fgMuted} />
                      </Pressable>
                    </View>
                  ))
                )}
              </HudCard>
            );
          })
        )}
      </View>

      <BottomSheet
        visible={pickerOpen}
        tall
        title="Select Exercise"
        subtitle="Curated exercises & custom library"
        onClose={() => setPickerOpen(false)}
        footer={<Button label="Done" variant="accent" onPress={() => setPickerOpen(false)} />}
      >
        <TextInput
          value={exQuery}
          onChangeText={setExQuery}
          placeholder="Search exercises or muscle group..."
          placeholderTextColor={palette.fgSubtle}
          style={styles.searchInput}
        />

        <HudCard accent={healthAccent.fg}>
          <SectionLabel label="Add Custom Exercise" />
          <View style={styles.inlineAdd}>
            <TextInput
              value={newExName}
              onChangeText={setNewExName}
              placeholder="Exercise name"
              placeholderTextColor={palette.fgSubtle}
              style={[styles.searchInput, styles.flex]}
            />
            <TextInput
              value={newExMuscle}
              onChangeText={setNewExMuscle}
              placeholder="Muscle"
              placeholderTextColor={palette.fgSubtle}
              style={[styles.searchInput, { width: 92 }]}
            />
            <Button
              label="Add"
              size="sm"
              variant="accent"
              onPress={() => {
                if (!newExName.trim()) return;
                void createCustomExercise({
                  name: newExName.trim(),
                  muscleGroup: newExMuscle.trim() || "Other",
                });
                setSelectedExercise(newExName.trim());
                setNewExName("");
                setPickerOpen(false);
              }}
            />
          </View>
        </HudCard>

        <DataTable
          title="Exercise Library (Tap to Select)"
          rows={allExercises}
          columns={exerciseColumns}
          rowKey={(ex) => `${ex.name}-${ex.muscle_group}`}
          density={exDensity}
          onDensityChange={setExDensity}
          sort={exSort}
          onSortChange={setExSort}
          emptyLabel="No matching exercises found."
          onRowPress={(ex) => {
            setSelectedExercise(ex.name);
            setPickerOpen(false);
          }}
        />
      </BottomSheet>
    </Screen>
  );
}

function useKnowledgeSafeWorkouts() {
  return useHealthStore((s) => s.workouts);
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    stack: { gap: 14 },
    tileRow: { flexDirection: "row", gap: 8 },
    headerRight: { flexDirection: "row", alignItems: "center", gap: 10 },
    finishPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
    },
    finishText: { fontSize: 12, fontWeight: "700" },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    restLeft: { flexDirection: "row", alignItems: "center", gap: 6 },
    restLabel: { fontSize: 13.5, fontWeight: "700", color: palette.fg },
    restTime: {
      fontFamily: MONO_FONT,
      fontSize: 22,
      fontWeight: "800",
    },
    restActions: { flexDirection: "row", gap: 8 },
    restBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
    },
    restBtnText: { fontSize: 12, fontWeight: "700", color: palette.fg },
    inlineLink: { fontSize: 12.5, fontWeight: "700" },
    exPickerTrigger: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
    },
    exName: { fontSize: 15, fontWeight: "700", color: palette.fg, flex: 1 },
    inputsRow: { flexDirection: "row", gap: 8 },
    inputCol: { flex: 1, gap: 4 },
    inputLabel: { fontSize: 11.5, fontWeight: "600", color: palette.fgMuted },
    numInput: {
      height: 40,
      paddingHorizontal: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      fontSize: 15,
      fontWeight: "700",
      color: palette.fg,
    },
    restPresets: { flexDirection: "row", gap: 6 },
    presetChip: {
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
    },
    presetChipActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    presetText: { fontSize: 11.5, fontWeight: "700", color: palette.fgMuted },
    typeTextActive: { color: palette.invertedFg },
    exCardTitle: { fontSize: 15, fontWeight: "700", color: palette.fg },
    emptySetsText: { fontSize: 12.5, color: palette.fgMuted },
    setRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 3 },
    setNum: { fontSize: 12, fontWeight: "700", color: palette.fgMuted, width: 22 },
    setStats: { flex: 1, fontSize: 13, fontWeight: "600", color: palette.fg },
    set1RM: { fontSize: 11.5, color: palette.fgMuted },
    searchInput: {
      height: 40,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      fontSize: 14,
      color: palette.fg,
    },
    inlineAdd: { flexDirection: "row", alignItems: "center", gap: 6 },
  });
