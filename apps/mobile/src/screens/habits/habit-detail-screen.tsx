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
  BottomSheet,
  CellText,
  DataTable,
  HudCard,
  HudEmpty,
  HudHero,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { NavHeader, Screen, SectionLabel } from "../../components/primitives";
import { Badge, Button, ErrorBanner, Input, LoadingState, Select, Text } from "../../components/ui";
import {
  type HabitCheckinNoteValues,
  type HabitRelapseValues,
  type HabitSkipValues,
  habitCheckinNoteSchema,
  habitRelapseSchema,
  habitSkipSchema,
} from "../../schemas/app-form-schemas";
import { type RecentCheckinEntry, useHabitsStore } from "../../state/habits-store";
import { useXpStore } from "../../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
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
  const [historyDensity, setHistoryDensity] = useState<TableDensity>("comfortable");
  const [historySort, setHistorySort] = useState<TableSort>({ key: "date", dir: "desc" });
  const { summary: xpSummary, loadXp } = useXpStore();
  const accent = getModuleAccent("habits", palette.isDark);

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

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

  const sortedCheckins = useMemo(() => {
    const visible = showAllCheckins ? recentCheckins : recentCheckins.slice(0, 5);
    const list = [...visible];
    list.sort((a, b) => {
      let cmp = 0;
      if (historySort.key === "status") {
        cmp = a.payload.status.localeCompare(b.payload.status);
      } else {
        cmp = a.payload.checkin_date.localeCompare(b.payload.checkin_date);
      }
      return historySort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [recentCheckins, showAllCheckins, historySort]);

  if (!habit) {
    return (
      <Screen header={<NavHeader title="Habit" onBack={() => router.back()} />}>
        {loading || !hydrated ? (
          <LoadingState label="Loading habit..." />
        ) : (
          <HudEmpty
            icon="alert-circle-outline"
            title="Habit not found"
            hint="This habit may have been deleted or archived."
          />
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

        <HudHero
          kicker={payload.habit_type === "QUIT" ? "Clean Streak" : "Current Streak"}
          title={`${stats.currentStreak}d · ${payload.title}`}
          summary={xpSummary}
          accent={payload.habit_type === "QUIT" ? palette.danger : accent.fg}
          stats={[
            { label: "Best", value: `${stats.longestStreak}d` },
            { label: "30d Rate", value: `${stats.completionRate30d}%`, color: accent.fg },
            { label: "Total", value: `${stats.totalCompletions}` },
          ]}
        />

        <View style={styles.heroBadges}>
          <Badge label={payload.habit_type} />
          <Badge label={payload.routine_slot} />
          <Badge label={payload.frequency_type.replaceAll("_", " ")} />
          {payload.blocking_alert_enabled && payload.cutoff_time_hhmm ? (
            <Badge label={`Gate ${payload.cutoff_time_hhmm}`} />
          ) : null}
        </View>

        {payload.description ? <Text variant="muted">{payload.description}</Text> : null}

        {/* Quick Actions for Selected Date */}
        <HudCard accent={accent.fg}>
          <View style={styles.actionHeader}>
            <View style={{ flex: 1, gap: 2 }}>
              <RNText style={[styles.actionTitle, TABULAR_NUMS]}>Check-In ({selectedDate})</RNText>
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
                  variant="accent"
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
                  variant={isCompleted ? "outline" : "accent"}
                  onPress={() => void toggleHabit(habitId).then(refreshDetails)}
                />
              )}
              <Button
                label="Note"
                size="sm"
                variant="outline"
                onPress={() => {
                  noteForm.setValue("note", stats.todayCheckin?.payload.note ?? "");
                  setNoteOpen(true);
                }}
              />
              {payload.habit_type === "BUILD" ? (
                <Button
                  label="Skip"
                  size="sm"
                  variant="outline"
                  onPress={() => setSkipOpen(true)}
                />
              ) : (
                <Button
                  label="Relapse"
                  size="sm"
                  variant="outline"
                  onPress={() => setRelapseOpen(true)}
                />
              )}
            </View>
          </View>
        </HudCard>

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
        <HudCard>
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
        </HudCard>

        {/* Quit Triggers */}
        {payload.habit_type === "QUIT" && stats.topTriggers.length > 0 ? (
          <>
            <SectionLabel label={`Relapse Triggers (${stats.relapsesCount} total)`} />
            <HudCard accent={palette.danger}>
              <View style={styles.triggersList}>
                {stats.topTriggers.map((t) => (
                  <Badge key={t.tag} label={`${t.tag} (${t.count})`} />
                ))}
              </View>
            </HudCard>
          </>
        ) : null}

        {/* Recent History */}
        <SectionLabel label="Recent Check-In History" />
        <View style={styles.historyWrap}>
          <DataTable<RecentCheckinEntry>
            title="Check-In Log"
            rows={sortedCheckins}
            rowKey={(entry) => entry.id}
            density={historyDensity}
            onDensityChange={setHistoryDensity}
            sort={historySort}
            onSortChange={setHistorySort}
            emptyLabel="No check-ins recorded yet."
            columns={[
              {
                key: "date",
                label: "Date",
                width: 96,
                sortable: true,
                render: (entry) => <CellText mono>{entry.payload.checkin_date}</CellText>,
              },
              {
                key: "status",
                label: "Status",
                width: 92,
                sortable: true,
                render: (entry) => {
                  const st = entry.payload.status;
                  const color =
                    st === "COMPLETED"
                      ? accent.fg
                      : st === "RELAPSED"
                        ? palette.danger
                        : palette.fgMuted;
                  return (
                    <CellText mono color={color}>
                      {st}
                    </CellText>
                  );
                },
              },
              {
                key: "detail",
                label: "Detail",
                render: (entry) => {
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
                  return <CellText muted>{detailParts || cp.source}</CellText>;
                },
              },
              {
                key: "action",
                label: "",
                width: 40,
                align: "right",
                render: (entry) => (
                  <Pressable
                    onPress={() => void deleteCheckin(entry.id).then(refreshDetails)}
                    hitSlop={8}
                    accessibilityLabel="Remove check-in"
                  >
                    <Ionicons name="trash-outline" size={15} color={palette.danger} />
                  </Pressable>
                ),
              },
            ]}
          />
          {recentCheckins.length > 5 ? (
            <Button
              label={showAllCheckins ? "Show less" : `Show all (${recentCheckins.length})`}
              variant="ghost"
              size="sm"
              onPress={() => setShowAllCheckins((prev) => !prev)}
            />
          ) : null}
        </View>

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

      <BottomSheet
        visible={noteOpen}
        title="Reflection Note"
        subtitle={`Check-in for ${selectedDate}`}
        onClose={() => setNoteOpen(false)}
        footer={
          <Button
            label={saving ? "Saving..." : "Save Note"}
            variant="accent"
            loading={saving}
            onPress={() => void noteForm.handleSubmit(handleSubmitNote)()}
          />
        }
      >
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
      </BottomSheet>

      <BottomSheet
        visible={skipOpen}
        title="Skip Day"
        subtitle="Log a grace day without breaking your streak."
        onClose={() => setSkipOpen(false)}
        footer={
          <Button
            label={saving ? "Saving..." : "Confirm Skip Day"}
            variant="accent"
            loading={saving}
            onPress={() => void skipForm.handleSubmit(handleSubmitSkip)()}
          />
        }
      >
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
      </BottomSheet>

      <BottomSheet
        visible={relapseOpen}
        title="Log Relapse"
        subtitle="Record the trigger and reset your clean streak."
        onClose={() => setRelapseOpen(false)}
        footer={
          <Button
            label={saving ? "Saving..." : "Save Relapse & Reset Streak"}
            variant="accent"
            loading={saving}
            onPress={() => void relapseForm.handleSubmit(handleSubmitRelapse)()}
          />
        }
      >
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
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    stack: { gap: 14, paddingBottom: 24 },
    editLink: { fontSize: 15, fontWeight: "600", color: palette.fg },
    heroBadges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    actionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    actionTitle: { fontSize: 15, fontWeight: "700", color: palette.fg },
    actionBtns: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
    heatmapHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    rangeWrap: { width: 215 },
    triggersList: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    historyWrap: { gap: 8 },
    manageRow: { flexDirection: "row", gap: 10 },
  });
