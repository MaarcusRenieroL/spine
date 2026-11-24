import { Ionicons } from "@expo/vector-icons";
import type { GoalStatus } from "@spine/types";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { GoalFormModal } from "../../components/goals/goal-form-modal";
import { NavHeader, Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import { Badge, Button, Card, Input, MarkdownPreview, Text } from "../../components/ui";
import { useGoalsStore } from "../../state/goals-store";
import { BW } from "../../theme/bw";

export function GoalDetailScreen({ goalId }: { goalId: string }) {
  const router = useRouter();
  const {
    goals,
    saving,
    updateGoal,
    deleteGoal,
    toggleMilestone,
    addMilestone,
    removeMilestone,
    logNumericProgress,
  } = useGoalsStore();

  const [editOpen, setEditOpen] = useState(false);
  const [newMilestone, setNewMilestone] = useState("");
  const [progressInput, setProgressInput] = useState("");

  const item = useMemo(() => goals.find((g) => g.record.id === goalId) ?? null, [goals, goalId]);

  if (!item) {
    return (
      <Screen header={<NavHeader title="Goal" onBack={() => router.back()} />}>
        <Card>
          <Text variant="muted">Goal not found.</Text>
        </Card>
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
              <Ionicons name="create-outline" size={18} color={BW.fg} />
            </Pressable>
          }
        />
      }
    >
      <View style={styles.stack}>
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
              <Ionicons name="sync-outline" size={13} color={BW.fgMuted} />
              <RNText style={styles.sourceText}>{progress.sourceLabel}</RNText>
            </View>
          ) : null}
        </Card>

        <SectionLabel label="Status" />
        <SegmentedControl<GoalStatus>
          value={p.status}
          onChange={(next) => void updateGoal(goalId, { status: next })}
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
                        color={m.completed ? BW.fgMuted : BW.fg}
                      />
                      <RNText style={[styles.milestoneTitle, m.completed && styles.milestoneDone]}>
                        {m.title}
                      </RNText>
                    </Pressable>
                    <Pressable onPress={() => void removeMilestone(goalId, m.id)} hitSlop={8}>
                      <Ionicons name="trash-outline" size={16} color={BW.fgMuted} />
                    </Pressable>
                  </View>
                ))
              )}
              <View style={styles.inlineAdd}>
                <View style={styles.flex}>
                  <Input
                    value={newMilestone}
                    onChangeText={setNewMilestone}
                    placeholder="Add milestone..."
                  />
                </View>
                <Button
                  label="Add"
                  size="sm"
                  onPress={() => {
                    if (!newMilestone.trim()) return;
                    void addMilestone(goalId, newMilestone).then(() => setNewMilestone(""));
                  }}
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
                  <Input
                    value={progressInput}
                    onChangeText={setProgressInput}
                    placeholder={
                      p.is_currency_paise ? "New total in ₹..." : `New value (${p.unit})...`
                    }
                    keyboardType="numeric"
                  />
                </View>
                <Button
                  label="Update"
                  size="sm"
                  onPress={() => {
                    const num = Number(progressInput);
                    if (Number.isNaN(num)) return;
                    const stored = p.is_currency_paise ? Math.round(num * 100) : num;
                    void logNumericProgress(goalId, stored).then(() => setProgressInput(""));
                  }}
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

const styles = StyleSheet.create({
  flex: { flex: 1 },
  stack: { gap: 14 },
  card: { gap: 10 },
  editBtn: {
    width: 34,
    height: 34,
    borderRadius: 9,
    borderWidth: 1,
    borderColor: BW.border,
    backgroundColor: BW.surface,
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
  percent: { fontSize: 18, fontWeight: "800", color: BW.fg },
  progressTrack: {
    height: 8,
    borderRadius: 999,
    backgroundColor: BW.surfaceAlt,
    overflow: "hidden",
  },
  progressFill: { height: "100%", borderRadius: 999, backgroundColor: BW.invertedBg },
  meta: { fontSize: 12, color: BW.fgMuted, fontWeight: "500" },
  sourcePill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    alignSelf: "flex-start",
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: BW.surfaceAlt,
  },
  sourceText: { fontSize: 11.5, color: BW.fgMuted, fontWeight: "600" },
  milestoneRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 4,
    gap: 10,
  },
  milestoneToggle: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
  milestoneTitle: { fontSize: 14, color: BW.fg, flex: 1 },
  milestoneDone: { textDecorationLine: "line-through", color: BW.fgMuted },
  inlineAdd: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
  antiGoalText: { fontSize: 13.5, color: BW.fgMuted, lineHeight: 20 },
});
