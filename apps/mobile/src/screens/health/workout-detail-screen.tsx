import { Ionicons } from "@expo/vector-icons";
import { CURATED_EXERCISES, estimate1RM } from "@spine/core";
import type { WorkoutSetType } from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Alert,
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { ModalSafeArea, NavHeader, Screen, SectionLabel } from "../../components/primitives";
import { Badge, Button, Card, ErrorBanner, LoadingState, Text } from "../../components/ui";
import { useHealthStore } from "../../state/health-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

function formatRest(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function WorkoutDetailScreen({ workoutId }: { workoutId: string }) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();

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

  const allExercises = useMemo(() => {
    const custom = customExercises.map((e) => ({
      name: e.payload.name,
      muscle_group: e.payload.muscle_group,
      equipment: e.payload.equipment,
      isCustom: true,
    }));
    const seeded = CURATED_EXERCISES.map((e) => ({ ...e, isCustom: false }));
    return [...custom, ...seeded].filter(
      (e) =>
        !exQuery.trim() ||
        e.name.toLowerCase().includes(exQuery.trim().toLowerCase()) ||
        e.muscle_group.toLowerCase().includes(exQuery.trim().toLowerCase()),
    );
  }, [customExercises, exQuery]);

  if (!workout) {
    return (
      <Screen header={<NavHeader title="Workout" onBack={() => router.back()} />}>
        {loading ? (
          <LoadingState label="Loading workout..." />
        ) : (
          <Card>
            <Text variant="muted">Workout not found.</Text>
          </Card>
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
                <Pressable onPress={() => void finishWorkout(workout.id)} style={styles.finishPill}>
                  <RNText style={styles.finishText}>Finish</RNText>
                </Pressable>
              ) : (
                <Badge label="Done" />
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
        {restSeconds > 0 ? (
          <Card style={styles.restBanner}>
            <View style={styles.rowBetween}>
              <View style={styles.restLeft}>
                <Ionicons name="timer-outline" size={18} color={palette.invertedFg} />
                <RNText style={styles.restLabel}>Rest Timer</RNText>
              </View>
              <RNText style={styles.restTime}>{formatRest(restSeconds)}</RNText>
            </View>
            <View style={styles.restActions}>
              <Pressable onPress={() => setRestSeconds((s) => s + 15)} style={styles.restBtn}>
                <RNText style={styles.restBtnText}>+15s</RNText>
              </Pressable>
              <Pressable onPress={() => setRestSeconds(0)} style={styles.restBtn}>
                <RNText style={styles.restBtnText}>Skip</RNText>
              </Pressable>
            </View>
          </Card>
        ) : null}

        <Card style={styles.loggerCard}>
          <View style={styles.rowBetween}>
            <SectionLabel label="Log Set" />
            <Pressable onPress={() => setPickerOpen(true)} hitSlop={6}>
              <RNText style={styles.inlineLink}>Change Exercise</RNText>
            </Pressable>
          </View>

          <Pressable onPress={() => setPickerOpen(true)} style={styles.exPickerTrigger}>
            <RNText style={styles.exName} numberOfLines={1}>
              {selectedExercise}
            </RNText>
            <Ionicons name="chevron-down" size={16} color={palette.fgMuted} />
          </Pressable>

          <View style={styles.typeRow}>
            {(["WARMUP", "WORKING", "DROP", "FAILURE"] as const).map((t) => {
              const active = setType === t;
              return (
                <Pressable
                  key={t}
                  onPress={() => setSetType(t)}
                  style={[styles.typeChip, active && styles.typeChipActive]}
                >
                  <RNText style={[styles.typeText, active && styles.typeTextActive]}>{t}</RNText>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.inputsRow}>
            <View style={styles.inputCol}>
              <RNText style={styles.inputLabel}>Weight (kg)</RNText>
              <TextInput
                value={weightInput}
                onChangeText={setWeightInput}
                keyboardType="numeric"
                style={styles.numInput}
              />
            </View>
            <View style={styles.inputCol}>
              <RNText style={styles.inputLabel}>Reps</RNText>
              <TextInput
                value={repsInput}
                onChangeText={setRepsInput}
                keyboardType="numeric"
                style={styles.numInput}
              />
            </View>
            <View style={styles.inputCol}>
              <RNText style={styles.inputLabel}>RPE</RNText>
              <TextInput
                value={rpeInput}
                onChangeText={setRpeInput}
                keyboardType="numeric"
                style={styles.numInput}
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
                    style={[styles.presetText, restDuration === sec && styles.typeTextActive]}
                  >
                    {sec}s
                  </RNText>
                </Pressable>
              ))}
            </View>
            <Button label="+ Log Set" size="sm" onPress={() => void handleLogSet()} />
          </View>
        </Card>

        {exerciseNames.map((exName) => {
          const exSets = setsForWorkout.filter((s) => s.payload.exercise_name === exName);
          return (
            <Card key={exName} style={styles.exCard}>
              <View style={styles.rowBetween}>
                <RNText style={styles.exCardTitle}>{exName}</RNText>
                <Pressable onPress={() => setSelectedExercise(exName)} hitSlop={6}>
                  <RNText style={styles.inlineLink}>Select</RNText>
                </Pressable>
              </View>
              {exSets.length === 0 ? (
                <Text variant="caption">No sets logged yet.</Text>
              ) : (
                exSets.map((setRec, idx) => (
                  <View key={setRec.id} style={styles.setRow}>
                    <RNText style={styles.setNum}>#{idx + 1}</RNText>
                    <Badge label={setRec.payload.set_type} />
                    <RNText style={styles.setStats}>
                      {setRec.payload.weight_kg} kg × {setRec.payload.reps}
                      {setRec.payload.rpe ? ` · RPE ${setRec.payload.rpe}` : ""}
                    </RNText>
                    <RNText style={styles.set1RM}>
                      1RM {estimate1RM(setRec.payload.weight_kg, setRec.payload.reps)}
                    </RNText>
                    {setRec.payload.is_pr ? <Badge label="PR" inverted /> : null}
                    <Pressable onPress={() => void deleteWorkoutSet(setRec.id)} hitSlop={6}>
                      <Ionicons name="close" size={15} color={palette.fgMuted} />
                    </Pressable>
                  </View>
                ))
              )}
            </Card>
          );
        })}
      </View>

      <Modal
        visible={pickerOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setPickerOpen(false)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Text variant="subtitle">Select Exercise</Text>
            <Button label="Done" size="sm" onPress={() => setPickerOpen(false)} />
          </View>
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <TextInput
              value={exQuery}
              onChangeText={setExQuery}
              placeholder="Search exercises or muscle group..."
              placeholderTextColor={palette.fgSubtle}
              style={styles.searchInput}
            />
            <Card style={styles.customExCard}>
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
            </Card>
            {allExercises.map((ex) => (
              <Pressable
                key={`${ex.name}-${ex.muscle_group}`}
                onPress={() => {
                  setSelectedExercise(ex.name);
                  setPickerOpen(false);
                }}
              >
                <Card style={styles.exOption}>
                  <RNText style={styles.exOptionName}>{ex.name}</RNText>
                  <RNText style={styles.exOptionMeta}>
                    {ex.muscle_group} · {ex.equipment}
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

function useKnowledgeSafeWorkouts() {
  return useHealthStore((s) => s.workouts);
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    stack: { gap: 14 },
    headerRight: { flexDirection: "row", alignItems: "center", gap: 10 },
    finishPill: {
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: palette.invertedBg,
    },
    finishText: { fontSize: 12, fontWeight: "700", color: palette.invertedFg },
    restBanner: { backgroundColor: palette.invertedBg, gap: 10 },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    restLeft: { flexDirection: "row", alignItems: "center", gap: 6 },
    restLabel: { fontSize: 13.5, fontWeight: "700", color: palette.invertedFg },
    restTime: {
      fontFamily: MONO_FONT,
      fontSize: 22,
      fontWeight: "800",
      color: palette.invertedFg,
      ...TABULAR_NUMS,
    },
    restActions: { flexDirection: "row", gap: 8 },
    restBtn: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 8,
      backgroundColor: palette.invertedSurface,
    },
    restBtnText: { fontSize: 12, fontWeight: "700", color: palette.invertedFg },
    loggerCard: { gap: 12 },
    inlineLink: { fontSize: 12.5, fontWeight: "700", color: palette.accent },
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
    typeRow: { flexDirection: "row", gap: 6 },
    typeChip: {
      flex: 1,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
    },
    typeChipActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    typeText: { fontSize: 11, fontWeight: "700", color: palette.fgMuted },
    typeTextActive: { color: palette.invertedFg },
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
      ...TABULAR_NUMS,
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
    presetText: { fontSize: 11.5, fontWeight: "700", color: palette.fgMuted, ...TABULAR_NUMS },
    exCard: { gap: 8 },
    exCardTitle: { fontSize: 15, fontWeight: "700", color: palette.fg },
    setRow: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 3 },
    setNum: { fontSize: 12, fontWeight: "700", color: palette.fgMuted, width: 22, ...TABULAR_NUMS },
    setStats: { flex: 1, fontSize: 13, fontWeight: "600", color: palette.fg, ...TABULAR_NUMS },
    set1RM: { fontSize: 11.5, color: palette.fgMuted, ...TABULAR_NUMS },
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
    customExCard: { gap: 8 },
    inlineAdd: { flexDirection: "row", alignItems: "center", gap: 6 },
    exOption: { gap: 2, padding: 12 },
    exOptionName: { fontSize: 14, fontWeight: "700", color: palette.fg },
    exOptionMeta: { fontSize: 12, color: palette.fgMuted },
  });
