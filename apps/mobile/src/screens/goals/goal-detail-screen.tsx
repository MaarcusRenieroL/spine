import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import type { GoalStatus } from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { GoalFormModal } from "../../components/goals/goal-form-modal";
import {
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudCard,
  ProgressBar,
  StatTile,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { NavHeader, Screen, SectionLabel } from "../../components/primitives";
import {
  Badge,
  Button,
  ErrorBanner,
  Input,
  LoadingState,
  MarkdownPreview,
  Text,
} from "../../components/ui";
import {
  type AddMilestoneValues,
  type NumericProgressValues,
  addMilestoneSchema,
  numericProgressSchema,
} from "../../schemas/app-form-schemas";
import { useGoalsStore } from "../../state/goals-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

const STATUS_OPTIONS: readonly { value: GoalStatus; label: string }[] = [
  { value: "ACTIVE", label: "Active" },
  { value: "PAUSED", label: "Paused" },
  { value: "COMPLETED", label: "Done" },
  { value: "ARCHIVED", label: "Archive" },
];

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
  const [density, setDensity] = useState<TableDensity>("comfortable");
  const [milestoneSort, setMilestoneSort] = useState<TableSort>({ key: "status", dir: "asc" });
  const goalsAccent = getModuleAccent("goals", palette.isDark).fg;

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
      <Screen header={<NavHeader title="Campaign" onBack={() => router.back()} />}>
        {loading ? (
          <LoadingState label="Loading campaign..." />
        ) : (
          <HudCard>
            <Text variant="muted">Goal not found.</Text>
          </HudCard>
        )}
      </Screen>
    );
  }

  const { payload: p, progress } = item;
  const paceColor =
    progress.paceStatus === "AHEAD"
      ? palette.success
      : progress.paceStatus === "ON_TRACK"
        ? goalsAccent
        : progress.paceStatus === "BEHIND"
          ? palette.warning
          : progress.paceStatus === "OVERDUE"
            ? palette.danger
            : palette.fgMuted;

  const displayCurrent = p.is_currency_paise
    ? `₹${Math.round(progress.currentValue / 100).toLocaleString("en-IN")}`
    : `${progress.currentValue} ${p.unit}`;
  const displayTarget = p.is_currency_paise
    ? `₹${Math.round(progress.targetValue / 100).toLocaleString("en-IN")}`
    : `${progress.targetValue} ${p.unit}`;
  const daysLabel =
    progress.daysRemaining >= 0
      ? `${progress.daysRemaining}d left`
      : `${Math.abs(progress.daysRemaining)}d overdue`;

  const sortedMilestones = [...p.milestones].sort((a, b) => {
    let cmp = 0;
    if (milestoneSort.key === "title") {
      cmp = a.title.localeCompare(b.title);
    } else {
      cmp = Number(a.completed) - Number(b.completed);
    }
    return milestoneSort.dir === "asc" ? cmp : -cmp;
  });

  type MilestoneRow = (typeof p.milestones)[number];
  const milestoneColumns: DataColumn<MilestoneRow>[] = [
    {
      key: "status",
      label: "Done",
      width: 52,
      sortable: true,
      align: "center",
      render: (m) => (
        <Ionicons
          name={m.completed ? "checkmark-circle" : "ellipse-outline"}
          size={19}
          color={m.completed ? goalsAccent : palette.fgMuted}
        />
      ),
    },
    {
      key: "title",
      label: "Milestone",
      sortable: true,
      render: (m) => (
        <CellText strike={m.completed} muted={m.completed}>
          {m.title}
        </CellText>
      ),
    },
    {
      key: "actions",
      label: "",
      width: 36,
      align: "right",
      render: (m) => (
        <Pressable
          onPress={(e) => {
            e.stopPropagation();
            Alert.alert("Remove Milestone?", `Delete "${m.title}"?`, [
              { text: "Cancel", style: "cancel" },
              {
                text: "Remove",
                style: "destructive",
                onPress: () => void removeMilestone(goalId, m.id),
              },
            ]);
          }}
          hitSlop={8}
        >
          <Ionicons name="trash-outline" size={16} color={palette.fgMuted} />
        </Pressable>
      ),
    },
  ];

  return (
    <Screen
      header={
        <NavHeader
          title="Campaign"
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
        <HudCard accent={paceColor}>
          <View style={styles.rowBetween}>
            <View style={styles.badges}>
              <Badge label={p.category} />
              <Badge label={p.mode.replace("_", " ")} />
              <Badge
                label={progress.paceStatus.replace("_", " ")}
                inverted={progress.paceStatus === "AHEAD" || progress.paceStatus === "OVERDUE"}
              />
            </View>
            <RNText style={[styles.percent, { color: paceColor }, TABULAR_NUMS]}>
              {progress.percent}%
            </RNText>
          </View>

          <Text variant="title">{p.title}</Text>

          <ProgressBar pct={progress.percent} color={paceColor} height={10} />

          <View style={styles.statsRow}>
            <StatTile
              icon="trophy-outline"
              label="Current"
              value={`${displayCurrent} / ${displayTarget}`}
              color={paceColor}
            />
            <StatTile
              icon="speedometer-outline"
              label="Expected"
              value={`${progress.expectedPercent}%`}
            />
            <StatTile
              icon="time-outline"
              label="Timeline"
              value={daysLabel}
              color={progress.daysRemaining < 0 ? palette.danger : palette.fg}
            />
          </View>

          {progress.sourceLabel ? (
            <View style={styles.sourcePill}>
              <Ionicons name="sync-outline" size={13} color={palette.fgMuted} />
              <RNText style={styles.sourceText}>{progress.sourceLabel}</RNText>
            </View>
          ) : null}
        </HudCard>

        <SectionLabel label="Campaign Status" />
        <ChipRow
          options={STATUS_OPTIONS}
          value={p.status}
          onChange={(next) => void updateGoal(goalId, { status: next })}
          accent={goalsAccent}
        />

        {p.mode === "MILESTONE" ? (
          <>
            <DataTable
              title="Milestones"
              rows={sortedMilestones}
              columns={milestoneColumns}
              rowKey={(m) => m.id}
              onRowPress={(m) => void toggleMilestone(goalId, m.id)}
              density={density}
              onDensityChange={setDensity}
              sort={milestoneSort}
              onSortChange={setMilestoneSort}
              emptyLabel="No milestones yet. Add one below."
            />
            <HudCard>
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
                  variant="accent"
                  loading={saving}
                  onPress={() =>
                    void milestoneForm.handleSubmit(async (values) => {
                      await addMilestone(goalId, values.title);
                      milestoneForm.reset({ title: "" });
                    })()
                  }
                />
              </View>
            </HudCard>
          </>
        ) : p.auto_source === "NONE" ? (
          <>
            <SectionLabel label="Update Progress" />
            <HudCard>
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
                  variant="accent"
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
            </HudCard>
          </>
        ) : null}

        {p.why_md ? (
          <>
            <SectionLabel label="Why This Matters" />
            <HudCard accent={goalsAccent}>
              <MarkdownPreview markdown={p.why_md} />
            </HudCard>
          </>
        ) : null}

        {p.anti_goals.length > 0 ? (
          <>
            <SectionLabel label="Anti-Goals" />
            <HudCard accent={palette.danger}>
              {p.anti_goals.map((ag) => (
                <RNText key={`ag-${ag}`} style={styles.antiGoalText}>
                  ✕ {ag}
                </RNText>
              ))}
            </HudCard>
          </>
        ) : null}

        <Button
          label="Delete Goal"
          variant="danger"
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
    percent: { fontSize: 20, fontWeight: "900", fontFamily: MONO_FONT },
    statsRow: { flexDirection: "row", gap: 8 },
    sourcePill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      alignSelf: "flex-start",
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: palette.bgSecondary,
    },
    sourceText: { fontSize: 11.5, color: palette.fgMuted, fontWeight: "600" },
    inlineAdd: { flexDirection: "row", alignItems: "center", gap: 8 },
    antiGoalText: { fontSize: 13.5, color: palette.fgMuted, lineHeight: 20 },
  });
