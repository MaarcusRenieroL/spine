import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import type { GoalStatus } from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { GoalFormModal } from "../../components/goals/goal-form-modal";
import { NavHeader, Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Input,
  LoadingState,
  MarkdownPreview,
  Select,
  Text,
} from "../../components/ui";
import {
  type AddMilestoneValues,
  type NumericProgressValues,
  addMilestoneSchema,
  numericProgressSchema,
} from "../../schemas/app-form-schemas";
import { useGoalsStore } from "../../state/goals-store";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

export function GoalDetailScreen({ goalId }: { goalId: string }) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const {
    goals,
    loading,
    saving,
    error,
    loadGoals,
    updateGoal,
    deleteGoal,
    toggleMilestone,
    addMilestone,
    removeMilestone,
    logNumericProgress,
    clearError,
  } = useGoalsStore();

  const [editOpen, setEditOpen] = useState(false);

  const milestoneForm = useForm<AddMilestoneValues>({
    resolver: zodResolver(addMilestoneSchema),
    defaultValues: { title: "" },
    mode: "onSubmit",
  });
  const progressForm = useForm<NumericProgressValues>({
    resolver: zodResolver(numericProgressSchema),
    defaultValues: { progressInput: "" },
    mode: "onSubmit",
  });

  const item = useMemo(() => goals.find((g) => g.record.id === goalId) ?? null, [goals, goalId]);

  useEffect(() => {
    if (!item && !loading) {
      void loadGoals();
    }
  }, [item, loading, loadGoals]);

  if (!item) {
    return (
      <Screen header={<NavHeader title="Goal" onBack={() => router.back()} />}>
        {loading ? (
          <LoadingState label="Loading goal..." />
        ) : (
          <Card>
            <Text variant="muted">Goal not found.</Text>
          </Card>
        )}
      </Screen>
    );
  }

  const { payload: p, progress } = item;
  const displayCurrent = p.is_currency_paise
    ? `₹${Math.round(progress.currentValue / 100).toLocaleString("en-IN")}`
    : `${progress.currentValue} ${p.unit}`;
  const displayTarget = p.is_currency_paise
    ? `₹${Math.round(progress.targetValue / 100).toLocaleString("en-IN")}`
    : `${progress.targetValue} ${p.unit}`;

  return (
    <Screen
      header={
        <NavHeader
          title="Goal"
          onBack={() => router.back()}
          right={
            <Pressable onPress={() => setEditOpen(true)} style={styles.editBtn}>
              <Ionicons name="create-outline" size={18} color={palette.fg} />
            </Pressable>
          }
        />
      }
    >
      <View style={styles.stack}>
        <ErrorBanner message={error} onDismiss={clearError} />
        <Card style={styles.card}>
          <View style={styles.rowBetween}>
            <View style={styles.badges}>
              <Badge label={p.category} />
              <Badge label={p.mode.replace("_", " ")} />
              <Badge
                label={progress.paceStatus.replace("_", " ")}
                inverted={progress.paceStatus === "AHEAD" || progress.paceStatus === "OVERDUE"}
              />
            </View>
            <RNText style={styles.percent}>{progress.percent}%</RNText>
          </View>
          <Text variant="title">{p.title}</Text>
          <View style={styles.progressTrack}>
            <View style={[styles.progressFill, { width: `${progress.percent}%` }]} />
          </View>
          <View style={styles.rowBetween}>
            <RNText style={styles.meta}>
              {displayCurrent} / {displayTarget}
            </RNText>
            <RNText style={styles.meta}>
              Expected {progress.expectedPercent}% ·{" "}
              {progress.daysRemaining >= 0
                ? `${progress.daysRemaining}d left`
                : `${Math.abs(progress.daysRemaining)}d overdue`}
            </RNText>
          </View>
          {progress.sourceLabel ? (
            <View style={styles.sourcePill}>
              <Ionicons name="sync-outline" size={13} color={palette.fgMuted} />
              <RNText style={styles.sourceText}>{progress.sourceLabel}</RNText>
            </View>
          ) : null}
        </Card>

        <Select
          label="Status"
          value={p.status}
          onChange={(next) => void updateGoal(goalId, { status: next as GoalStatus })}
          options={[
            { value: "ACTIVE", label: "Active" },
            { value: "PAUSED", label: "Paused" },
            { value: "COMPLETED", label: "Done" },
            { value: "ARCHIVED", label: "Archive" },
          ]}
        />

        {p.mode === "MILESTONE" ? (
          <>
            <SectionLabel label="Milestones" />
            <Card style={styles.card}>
              {p.milestones.length === 0 ? (
                <Text variant="muted">No milestones yet. Add one below.</Text>
              ) : (
                p.milestones.map((m) => (
                  <View key={m.id} style={styles.milestoneRow}>
                    <Pressable
                      onPress={() => void toggleMilestone(goalId, m.id)}
                      style={styles.milestoneToggle}
                    >
                      <Ionicons
                        name={m.completed ? "checkbox" : "square-outline"}
                        size={20}
                        color={m.completed ? palette.fgMuted : palette.fg}
                      />
                      <RNText style={[styles.milestoneTitle, m.completed && styles.milestoneDone]}>
                        {m.title}
                      </RNText>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        Alert.alert("Remove Milestone?", `Delete "${m.title}"?`, [
                          { text: "Cancel", style: "cancel" },
                          {
                            text: "Remove",
                            style: "destructive",
                            onPress: () => void removeMilestone(goalId, m.id),
                          },
                        ])
                      }
                      hitSlop={8}
                    >
                      <Ionicons name="trash-outline" size={16} color={palette.fgMuted} />
                    </Pressable>
                  </View>
                ))
              )}
              <View style={styles.inlineAdd}>
                <View style={styles.flex}>
                  <Controller
                    control={milestoneForm.control}
                    name="title"
                    render={({ field }) => (
                      <Input
                        value={field.value}
                        onChangeText={field.onChange}
                        onBlur={field.onBlur}
                        placeholder="Add milestone..."
                        error={milestoneForm.formState.errors.title?.message}
                      />
                    )}
                  />
                </View>
                <Button
                  label="Add"
                  size="sm"
                  loading={saving}
                  onPress={() =>
                    void milestoneForm.handleSubmit(async (values) => {
                      await addMilestone(goalId, values.title);
                      milestoneForm.reset({ title: "" });
                    })()
                  }
                />
              </View>
            </Card>
          </>
        ) : p.auto_source === "NONE" ? (
          <>
            <SectionLabel label="Update Progress" />
            <Card style={styles.card}>
              <View style={styles.inlineAdd}>
                <View style={styles.flex}>
                  <Controller
                    control={progressForm.control}
                    name="progressInput"
                    render={({ field }) => (
                      <Input
                        value={field.value}
                        onChangeText={field.onChange}
                        onBlur={field.onBlur}
                        placeholder={
                          p.is_currency_paise ? "New total in ₹..." : `New value (${p.unit})...`
                        }
                        keyboardType="numeric"
                        error={progressForm.formState.errors.progressInput?.message}
                      />
                    )}
                  />
                </View>
                <Button
                  label="Update"
                  size="sm"
                  loading={saving}
                  onPress={() =>
                    void progressForm.handleSubmit(async (values) => {
                      const num = Number(values.progressInput);
                      const stored = p.is_currency_paise ? Math.round(num * 100) : num;
                      await logNumericProgress(goalId, stored);
                      progressForm.reset({ progressInput: "" });
                    })()
                  }
                />
              </View>
            </Card>
          </>
        ) : null}

        {p.why_md ? (
          <>
            <SectionLabel label="Why This Matters" />
            <Card>
              <MarkdownPreview markdown={p.why_md} />
            </Card>
          </>
        ) : null}

        {p.anti_goals.length > 0 ? (
          <>
            <SectionLabel label="Anti-Goals" />
            <Card style={styles.card}>
              {p.anti_goals.map((ag) => (
                <RNText key={`ag-${ag}`} style={styles.antiGoalText}>
                  ✕ {ag}
                </RNText>
              ))}
            </Card>
          </>
        ) : null}

        <Button
          label="Delete Goal"
          variant="outline"
          onPress={() => {
            void deleteGoal(goalId).then(() => router.back());
          }}
        />
      </View>

      <GoalFormModal
        visible={editOpen}
        editingGoal={item.record}
        saving={saving}
        onClose={() => setEditOpen(false)}
        onSave={async (patch) => {
          await updateGoal(goalId, patch);
        }}
      />
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    stack: { gap: 14 },
    card: { gap: 10 },
    editBtn: {
      width: 34,
      height: 34,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    badges: { flexDirection: "row", gap: 6, flexWrap: "wrap", flex: 1 },
    percent: { fontSize: 18, fontWeight: "800", color: palette.fg },
    progressTrack: {
      height: 8,
      borderRadius: 999,
      backgroundColor: palette.surfaceAlt,
      overflow: "hidden",
    },
    progressFill: { height: "100%", borderRadius: 999, backgroundColor: palette.invertedBg },
    meta: { fontSize: 12, color: palette.fgMuted, fontWeight: "500" },
    sourcePill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      alignSelf: "flex-start",
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: palette.surfaceAlt,
    },
    sourceText: { fontSize: 11.5, color: palette.fgMuted, fontWeight: "600" },
    milestoneRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingVertical: 4,
      gap: 10,
    },
    milestoneToggle: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
    milestoneTitle: { fontSize: 14, color: palette.fg, flex: 1 },
    milestoneDone: { textDecorationLine: "line-through", color: palette.fgMuted },
    inlineAdd: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
    antiGoalText: { fontSize: 13.5, color: palette.fgMuted, lineHeight: 20 },
  });
