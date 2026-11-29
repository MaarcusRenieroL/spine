import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import type { CreateHabitInput, HeatmapCell } from "@spine/core";
import { toDateString } from "@spine/core";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { HabitFormModal } from "../../components/habits/habit-form-modal";
import { HabitHeatmap } from "../../components/habits/habit-heatmap";
import { HabitMonthCalendar } from "../../components/habits/habit-month-calendar";
import {
  ListGroup,
  ListRow,
  NavHeader,
  Screen,
  SectionLabel,
  SegmentedControl,
} from "../../components/primitives";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Input,
  LoadingState,
  Select,
  Text,
} from "../../components/ui";
import {
  type HabitCheckinNoteValues,
  type HabitRelapseValues,
  type HabitSkipValues,
  habitCheckinNoteSchema,
  habitRelapseSchema,
  habitSkipSchema,
} from "../../schemas/app-form-schemas";
import { type RecentCheckinEntry, useHabitsStore } from "../../state/habits-store";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

type HeatmapRange = "1M" | "3M" | "6M" | "1Y";

const RANGE_CONFIG: Record<HeatmapRange, { days: number; cellSize: number; gap: number }> = {
  "1M": { days: 31, cellSize: 14, gap: 4 },
  "3M": { days: 91, cellSize: 14, gap: 4 },
  "6M": { days: 182, cellSize: 12, gap: 3 },
  "1Y": { days: 365, cellSize: 11, gap: 3 },
};

export function HabitDetailScreen({ habitId }: { habitId: string }) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const {
    allHabits,
    archivedHabits,
    selectedDate,
    loading,
    saving,
    error,
    loadHabits,
    toggleHabit,
    incrementHabit,
    skipHabit,
    saveCheckinNote,
    logRelapse,
    deleteCheckin,
    updateHabit,
    moveHabitOrder,
    archiveHabit,
    deleteHabit,
    getHabitHeatmap,
    getRecentCheckins,
    clearError,
  } = useHabitsStore();

  const now = new Date();
  const [hydrated, setHydrated] = useState(() => allHabits.length > 0 || archivedHabits.length > 0);
  const [range, setRange] = useState<HeatmapRange>("6M");
  const [calYear, setCalYear] = useState(now.getFullYear());
  const [calMonth, setCalMonth] = useState(now.getMonth());
  const [heatmap, setHeatmap] = useState<HeatmapCell[]>([]);
  const [recentCheckins, setRecentCheckins] = useState<RecentCheckinEntry[]>([]);
  const [showAllCheckins, setShowAllCheckins] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [noteOpen, setNoteOpen] = useState(false);
  const [skipOpen, setSkipOpen] = useState(false);
  const [relapseOpen, setRelapseOpen] = useState(false);

  const noteForm = useForm<HabitCheckinNoteValues>({
    resolver: zodResolver(habitCheckinNoteSchema),
    defaultValues: { note: "" },
    mode: "onTouched",
  });
  const skipForm = useForm<HabitSkipValues>({
    resolver: zodResolver(habitSkipSchema),
    defaultValues: { skipNote: "" },
    mode: "onTouched",
  });
  const relapseForm = useForm<HabitRelapseValues>({
    resolver: zodResolver(habitRelapseSchema),
    defaultValues: { triggerTag: "", relapseNote: "" },
    mode: "onTouched",
  });

  useEffect(() => {
    if (allHabits.length > 0 || archivedHabits.length > 0) {
      setHydrated(true);
      return;
    }
    let active = true;
    void loadHabits().finally(() => {
      if (active) setHydrated(true);
    });
    return () => {
      active = false;
    };
  }, [allHabits.length, archivedHabits.length, loadHabits]);

  const habit = useMemo(() => {
    return (
      allHabits.find((h) => h.record.id === habitId) ??
      archivedHabits.find((h) => h.record.id === habitId) ??
      null
    );
  }, [habitId, allHabits, archivedHabits]);

  const refreshDetails = useCallback(async () => {
    if (!habitId) return;
    const cfg = RANGE_CONFIG[range];
    const [hm, recent] = await Promise.all([
      getHabitHeatmap(habitId, cfg.days),
      getRecentCheckins(habitId, 14),
    ]);
    setHeatmap(hm);
    setRecentCheckins(recent);
  }, [habitId, range, getHabitHeatmap, getRecentCheckins]);

  useEffect(() => {
    void refreshDetails();
  }, [refreshDetails]);

  if (!habit) {
    return (
      <Screen header={<NavHeader title="Habit" onBack={() => router.back()} />}>
        {loading || !hydrated ? (
          <LoadingState label="Loading habit..." />
        ) : (
          <Card>
            <Text variant="muted">Habit not found.</Text>
          </Card>
        )}
      </Screen>
    );
  }

  const { payload, stats } = habit;
  const todayStatus = stats.todayCheckin?.payload.status ?? null;
  const isCompleted = todayStatus === "COMPLETED";
  const isNumeric = payload.habit_type === "BUILD" && payload.measurement_type === "NUMERIC";
  const cfg = RANGE_CONFIG[range];
  const habitIdx = allHabits.findIndex((h) => h.record.id === habitId);

  async function handleSaveEdit(input: CreateHabitInput, id?: string) {
    if (!id) return;
    await updateHabit(id, input);
    await refreshDetails();
  }

  async function handleSubmitNote(values: HabitCheckinNoteValues) {
    await saveCheckinNote(habitId, values.note.trim() || null);
    setNoteOpen(false);
    noteForm.reset({ note: "" });
    await refreshDetails();
  }

  async function handleSubmitSkip(values: HabitSkipValues) {
    await skipHabit(habitId, values.skipNote.trim() || null);
    setSkipOpen(false);
    skipForm.reset({ skipNote: "" });
    await refreshDetails();
  }

  async function handleSubmitRelapse(values: HabitRelapseValues) {
    await logRelapse(habitId, values.triggerTag.trim() || null, values.relapseNote.trim() || null);
    setRelapseOpen(false);
    relapseForm.reset({ triggerTag: "", relapseNote: "" });
    await refreshDetails();
  }

  return (
    <Screen
      header={
        <NavHeader
          title={payload.title}
          onBack={() => router.back()}
          right={
            <Pressable onPress={() => setFormOpen(true)} hitSlop={8}>
              <RNText style={styles.editLink}>Edit</RNText>
            </Pressable>
          }
        />
      }
    >
      <View style={styles.stack}>
        {/* Quick Manage Bar */}
        <View style={styles.manageRow}>
          <Button
            label={payload.is_archived ? "Unarchive" : "Archive"}
            variant="outline"
            size="sm"
            onPress={() => {
              void archiveHabit(habitId, !payload.is_archived).then(() => router.back());
            }}
          />
          <Button
            label="Delete"
            variant="ghost"
            size="sm"
            onPress={() => {
              Alert.alert(
                "Delete Habit?",
                "This will permanently delete this habit and its check-in history.",
                [
                  { text: "Cancel", style: "cancel" },
                  {
                    text: "Delete",
                    style: "destructive",
                    onPress: () => void deleteHabit(habitId).then(() => router.back()),
                  },
                ],
              );
            }}
          />
        </View>

        {/* Inverted Hero Streak Card */}
        <View style={styles.heroCard}>
          <View style={styles.heroTop}>
            <View style={styles.heroStreakBlock}>
              <RNText style={styles.heroKicker}>
                {payload.habit_type === "QUIT" ? "CLEAN STREAK" : "CURRENT STREAK"}
              </RNText>
              <View style={styles.heroNumberRow}>
                <RNText style={styles.heroStreakNum}>{stats.currentStreak}</RNText>
                <RNText style={styles.heroStreakUnit}>days</RNText>
              </View>
            </View>
            <View style={styles.heroRightStats}>
              <View style={styles.heroMiniStat}>
                <RNText style={styles.heroMiniVal}>{stats.longestStreak}d</RNText>
                <RNText style={styles.heroMiniLbl}>Best</RNText>
              </View>
              <View style={styles.heroMiniStat}>
                <RNText style={styles.heroMiniVal}>{stats.completionRate30d}%</RNText>
                <RNText style={styles.heroMiniLbl}>30d</RNText>
              </View>
              <View style={styles.heroMiniStat}>
                <RNText style={styles.heroMiniVal}>{stats.totalCompletions}</RNText>
                <RNText style={styles.heroMiniLbl}>Total</RNText>
              </View>
            </View>
          </View>

          <View style={styles.heroBadges}>
            <View style={styles.heroBadge}>
              <RNText style={styles.heroBadgeText}>{payload.habit_type}</RNText>
            </View>
            <View style={styles.heroBadge}>
              <RNText style={styles.heroBadgeText}>{payload.routine_slot}</RNText>
            </View>
            <View style={styles.heroBadge}>
              <RNText style={styles.heroBadgeText}>
                {payload.frequency_type.replaceAll("_", " ")}
              </RNText>
            </View>
            {payload.blocking_alert_enabled && payload.cutoff_time_hhmm ? (
              <View style={styles.heroBadge}>
                <Ionicons name="alarm-outline" size={11} color={palette.invertedFg} />
                <RNText style={styles.heroBadgeText}>{payload.cutoff_time_hhmm}</RNText>
              </View>
            ) : null}
          </View>
        </View>

        {payload.description ? <Text variant="muted">{payload.description}</Text> : null}

        {/* Quick Actions for Selected Date */}
        <Card style={styles.actionCard}>
          <View style={styles.actionHeader}>
            <View style={{ flex: 1, gap: 2 }}>
              <RNText style={styles.actionTitle}>Check-In ({selectedDate})</RNText>
              <Text variant="muted">
                {isNumeric
                  ? `${stats.todayCheckin?.payload.value ?? 0} / ${payload.target_value ?? 1} ${payload.unit ?? ""}`
                  : todayStatus
                    ? `Status: ${todayStatus}`
                    : "Not logged yet"}
              </Text>
            </View>
            <View style={styles.actionBtns}>
              {isNumeric ? (
                <Button
                  label={`+${payload.unit === "ml" ? 250 : payload.unit === "mins" ? 30 : 5}`}
                  size="sm"
                  onPress={() =>
                    void incrementHabit(
                      habitId,
                      payload.unit === "ml" ? 250 : payload.unit === "mins" ? 30 : 5,
                    ).then(refreshDetails)
                  }
                />
              ) : (
                <Button
                  label={isCompleted ? "Undo" : "Done"}
                  size="sm"
                  variant={isCompleted ? "outline" : undefined}
                  onPress={() => void toggleHabit(habitId).then(refreshDetails)}
                />
              )}
              <Button
                label={noteOpen ? "Close" : "Note"}
                size="sm"
                variant="outline"
                onPress={() => {
                  noteForm.setValue("note", stats.todayCheckin?.payload.note ?? "");
                  setNoteOpen((v) => !v);
                  setSkipOpen(false);
                  setRelapseOpen(false);
                }}
              />
              {payload.habit_type === "BUILD" ? (
                <Button
                  label={skipOpen ? "Cancel" : "Skip"}
                  size="sm"
                  variant="outline"
                  onPress={() => {
                    setSkipOpen((v) => !v);
                    setNoteOpen(false);
                  }}
                />
              ) : (
                <Button
                  label={relapseOpen ? "Cancel" : "Relapse"}
                  size="sm"
                  variant="outline"
                  onPress={() => {
                    setRelapseOpen((v) => !v);
                    setNoteOpen(false);
                  }}
                />
              )}
            </View>
          </View>

          {noteOpen ? (
            <View style={styles.expandForm}>
              <ErrorBanner message={error} onDismiss={clearError} />
              <Controller
                control={noteForm.control}
                name="note"
                render={({ field }) => (
                  <Input
                    label={`Reflection Note (${selectedDate})`}
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="How did it go?"
                    error={noteForm.formState.errors.note?.message}
                  />
                )}
              />
              <Button
                label={saving ? "Saving..." : "Save Note"}
                loading={saving}
                onPress={() => void noteForm.handleSubmit(handleSubmitNote)()}
              />
            </View>
          ) : null}

          {skipOpen ? (
            <View style={styles.expandForm}>
              <Controller
                control={skipForm.control}
                name="skipNote"
                render={({ field }) => (
                  <Input
                    label="Grace Day Note (optional)"
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="e.g. Traveling, Rest day"
                    error={skipForm.formState.errors.skipNote?.message}
                  />
                )}
              />
              <Button
                label={saving ? "Saving..." : "Confirm Skip Day"}
                loading={saving}
                onPress={() => void skipForm.handleSubmit(handleSubmitSkip)()}
              />
            </View>
          ) : null}

          {relapseOpen ? (
            <View style={styles.expandForm}>
              <Controller
                control={relapseForm.control}
                name="triggerTag"
                render={({ field }) => (
                  <Input
                    label="Trigger"
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="e.g. Late night boredom, Stress"
                    error={relapseForm.formState.errors.triggerTag?.message}
                  />
                )}
              />
              <Controller
                control={relapseForm.control}
                name="relapseNote"
                render={({ field }) => (
                  <Input
                    label="Reflection Note"
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="What led up to it?"
                    error={relapseForm.formState.errors.relapseNote?.message}
                  />
                )}
              />
              <Button
                label={saving ? "Saving..." : "Save Relapse & Reset Streak"}
                loading={saving}
                onPress={() => void relapseForm.handleSubmit(handleSubmitRelapse)()}
              />
            </View>
          ) : null}
        </Card>

        {/* Interactive Activity: Month Calendar or 3M / 6M / 1Y Heatmap */}
        <View style={styles.heatmapHeader}>
          <SectionLabel label="Activity" />
          <View style={styles.rangeWrap}>
            <Select
              value={range}
              onChange={(v) => setRange(v as HeatmapRange)}
              options={[
                { value: "1M", label: "Month" },
                { value: "3M", label: "3 Months" },
                { value: "6M", label: "6 Months" },
                { value: "1Y", label: "1 Year" },
              ]}
            />
          </View>
        </View>
        <Card>
          {range === "1M" ? (
            <HabitMonthCalendar
              year={calYear}
              month={calMonth}
              cells={heatmap}
              canGoPrev={(() => {
                const dates = heatmap.map((c) => c.date).sort();
                const [minYear = 0, minMonth = 1] = (dates[0] ?? "").split("-").map(Number);
                return Number.isFinite(minYear) && minYear > 0
                  ? calYear > minYear || (calYear === minYear && calMonth > minMonth - 1)
                  : false;
              })()}
              onPrevMonth={() => {
                const dates = heatmap.map((c) => c.date).sort();
                const [minYear = 0, minMonth = 1] = (dates[0] ?? "").split("-").map(Number);
                const canGoPrev =
                  minYear > 0 &&
                  (calYear > minYear || (calYear === minYear && calMonth > minMonth - 1));
                if (!canGoPrev) return;
                if (calMonth === 0) {
                  setCalMonth(11);
                  setCalYear((y) => y - 1);
                } else {
                  setCalMonth((m) => m - 1);
                }
              }}
              onNextMonth={() => {
                if (calMonth === 11) {
                  setCalMonth(0);
                  setCalYear((y) => y + 1);
                } else {
                  setCalMonth((m) => m + 1);
                }
              }}
              onToggleDate={(dStr) => void toggleHabit(habitId, dStr).then(refreshDetails)}
            />
          ) : (
            <HabitHeatmap
              cells={heatmap}
              cellSize={cfg.cellSize}
              gap={cfg.gap}
              unit={payload.unit}
            />
          )}
        </Card>

        {/* Quit Triggers */}
        {payload.habit_type === "QUIT" && stats.topTriggers.length > 0 ? (
          <>
            <SectionLabel label={`Relapse Triggers (${stats.relapsesCount} total)`} />
            <Card>
              <View style={styles.triggersList}>
                {stats.topTriggers.map((t) => (
                  <Badge key={t.tag} label={`${t.tag} (${t.count})`} />
                ))}
              </View>
            </Card>
          </>
        ) : null}

        {/* Recent History */}
        <SectionLabel label="Recent Check-In History" />
        {recentCheckins.length === 0 ? (
          <Card>
            <Text variant="muted">No check-ins recorded yet.</Text>
          </Card>
        ) : (
          <View style={styles.historyWrap}>
            <ListGroup>
              {(showAllCheckins ? recentCheckins : recentCheckins.slice(0, 5)).map(
                (entry, idx, arr) => {
                  const cp = entry.payload;
                  const detailParts = [
                    cp.value !== null && payload.measurement_type === "NUMERIC"
                      ? `${cp.value}${payload.unit ? ` ${payload.unit}` : ""}`
                      : null,
                    cp.trigger_tag ? `Trigger: ${cp.trigger_tag}` : null,
                    cp.note,
                  ]
                    .filter(Boolean)
                    .join(" · ");
                  return (
                    <ListRow
                      key={entry.id}
                      label={`${cp.checkin_date} · ${cp.status}`}
                      subtitle={detailParts || `Source: ${cp.source}`}
                      right={
                        <Pressable
                          onPress={() => void deleteCheckin(entry.id).then(refreshDetails)}
                          hitSlop={8}
                        >
                          <RNText style={styles.removeText}>Remove</RNText>
                        </Pressable>
                      }
                      isLast={idx === arr.length - 1}
                    />
                  );
                },
              )}
            </ListGroup>
            {recentCheckins.length > 5 ? (
              <Button
                label={showAllCheckins ? "Show less" : `Show all (${recentCheckins.length})`}
                variant="ghost"
                size="sm"
                onPress={() => setShowAllCheckins((prev) => !prev)}
              />
            ) : null}
          </View>
        )}

        {/* Order */}
        {!payload.is_archived && habitIdx >= 0 ? (
          <>
            <SectionLabel label="Order" />
            <View style={styles.manageRow}>
              <Button
                label="Move Up"
                variant="outline"
                disabled={habitIdx <= 0}
                onPress={() => void moveHabitOrder(habitId, "up")}
              />
              <Button
                label="Move Down"
                variant="outline"
                disabled={habitIdx >= allHabits.length - 1}
                onPress={() => void moveHabitOrder(habitId, "down")}
              />
            </View>
          </>
        ) : null}
      </View>

      <HabitFormModal
        visible={formOpen}
        editingHabit={habit}
        onClose={() => setFormOpen(false)}
        onSave={handleSaveEdit}
      />
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    stack: { gap: 14, paddingBottom: 24 },
    editLink: { fontSize: 15, fontWeight: "600", color: palette.fg },
    heroCard: {
      backgroundColor: palette.invertedBg,
      borderRadius: 16,
      padding: 16,
      gap: 14,
    },
    heroTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    heroStreakBlock: { gap: 2 },
    heroKicker: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "700",
      color: palette.invertedFgMuted,
      letterSpacing: 0.6,
    },
    heroNumberRow: { flexDirection: "row", alignItems: "baseline", gap: 6 },
    heroStreakNum: {
      fontFamily: MONO_FONT,
      fontSize: 34,
      fontWeight: "800",
      color: palette.invertedFg,
    },
    heroStreakUnit: {
      fontSize: 14,
      fontWeight: "600",
      color: palette.invertedFgMuted,
    },
    heroRightStats: { flexDirection: "row", gap: 14 },
    heroMiniStat: { alignItems: "center", gap: 2 },
    heroMiniVal: {
      fontFamily: MONO_FONT,
      fontSize: 15,
      fontWeight: "700",
      color: palette.invertedFg,
    },
    heroMiniLbl: {
      fontSize: 10,
      color: palette.invertedFgMuted,
      fontWeight: "600",
    },
    heroBadges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    heroBadge: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      backgroundColor: palette.invertedSurface,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
    },
    heroBadgeText: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "700",
      color: palette.invertedFg,
    },
    actionCard: { gap: 12 },
    actionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    actionTitle: { fontSize: 15, fontWeight: "600", color: palette.fg },
    actionBtns: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
    expandForm: { gap: 10 },
    heatmapHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    rangeWrap: { width: 215 },
    triggersList: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    removeText: { fontSize: 12, fontWeight: "600", color: palette.danger },
    historyWrap: { gap: 8 },
    manageRow: { flexDirection: "row", gap: 10 },
  });
