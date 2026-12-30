import { Ionicons } from "@expo/vector-icons";
import {
  type CreateHabitInput,
  type HabitWithStats,
  addDays,
  parseDateString,
  toDateString,
} from "@spine/core";
import { useRouter } from "expo-router";
import { type ComponentProps, useCallback, useEffect, useMemo, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import { HabitFormModal } from "../../components/habits/habit-form-modal";
import { HabitRow } from "../../components/habits/habit-row";
import { ProgressRing } from "../../components/habits/progress-ring";
import {
  CellText,
  ChipRow,
  DataTable,
  HudCard,
  HudEmpty,
  HudHero,
  ProgressBar,
  StatTile,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import { Button, Card, ErrorBanner, LoadingState, Text } from "../../components/ui";
import { useHabitsStore } from "../../state/habits-store";
import { useXpStore } from "../../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type HabitsTab = "today" | "insights" | "all";
type HabitFilter = "ALL" | "BUILD" | "QUIT" | "ARCHIVED";
type HabitSort = "ORDER" | "STREAK" | "RATE" | "NAME";

const SORT_CYCLE: readonly HabitSort[] = ["ORDER", "STREAK", "RATE", "NAME"];
const SORT_LABELS: Record<HabitSort, string> = {
  ORDER: "Order",
  STREAK: "Streak",
  RATE: "30d %",
  NAME: "Name",
};

const SHORT_WEEKDAYS = ["S", "M", "T", "W", "T", "F", "S"];
type IoniconName = ComponentProps<typeof Ionicons>["name"];

export function HabitsScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const {
    loading,
    error,
    selectedDate,
    routineView,
    allHabits,
    archivedHabits,
    insights,
    loadHabits,
    setSelectedDate,
    toggleHabit,
    incrementHabit,
    createHabit,
    updateHabit,
    clearError,
  } = useHabitsStore();

  const [tab, setTab] = useState<HabitsTab>("today");
  const [filter, setFilter] = useState<HabitFilter>("ALL");
  const [sortBy, setSortBy] = useState<HabitSort>("ORDER");
  const [habitFormOpen, setHabitFormOpen] = useState(false);
  const [editingHabit, setEditingHabit] = useState<HabitWithStats | null>(null);
  const [streakDensity, setStreakDensity] = useState<TableDensity>("comfortable");
  const [streakSort, setStreakSort] = useState<TableSort>({ key: "current", dir: "desc" });
  const { summary: xpSummary, loadXp } = useXpStore();

  const accent = getModuleAccent("habits", palette.isDark);

  const todayStr = toDateString();
  const [stripEndDate, setStripEndDate] = useState(todayStr);

  useEffect(() => {
    void loadHabits();
  }, [loadHabits]);

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

  const dateStrip = useMemo(() => {
    const anchor = parseDateString(stripEndDate);
    // Align to Monday..Sunday of the anchor's calendar week (Sun = 0 -> offset 6, Mon = 1 -> 0, ...)
    const mondayOffset = (anchor.getDay() + 6) % 7;
    const monday = addDays(stripEndDate, -mondayOffset);
    const items: Array<{ date: string; dayLbl: string; dayNum: number }> = [];
    for (let i = 0; i < 7; i += 1) {
      const date = addDays(monday, i);
      const d = parseDateString(date);
      items.push({
        date,
        dayLbl: SHORT_WEEKDAYS[d.getDay()] ?? "",
        dayNum: d.getDate(),
      });
    }
    return items;
  }, [stripEndDate]);

  const filteredAllHabits = useMemo(() => {
    const base =
      filter === "ARCHIVED"
        ? archivedHabits
        : filter === "BUILD"
          ? allHabits.filter((h) => h.payload.habit_type === "BUILD")
          : filter === "QUIT"
            ? allHabits.filter((h) => h.payload.habit_type === "QUIT")
            : allHabits;

    if (sortBy === "STREAK") {
      return [...base].sort((a, b) => b.stats.currentStreak - a.stats.currentStreak);
    }
    if (sortBy === "RATE") {
      return [...base].sort((a, b) => b.stats.completionRate30d - a.stats.completionRate30d);
    }
    if (sortBy === "NAME") {
      return [...base].sort((a, b) => a.payload.title.localeCompare(b.payload.title));
    }
    return base;
  }, [filter, sortBy, allHabits, archivedHabits]);

  const handleSaveHabit = useCallback(
    async (input: CreateHabitInput, habitId?: string) => {
      if (habitId) {
        await updateHabit(habitId, input);
      } else {
        await createHabit(input);
      }
    },
    [createHabit, updateHabit],
  );

  const longestActiveStreak = useMemo(
    () => allHabits.reduce((max, h) => Math.max(max, h.stats.currentStreak), 0),
    [allHabits],
  );

  const sortedTopStreaks = useMemo(() => {
    const list = [...(insights?.topStreaks ?? [])];
    list.sort((a, b) => {
      let cmp = 0;
      if (streakSort.key === "title") cmp = a.title.localeCompare(b.title);
      else if (streakSort.key === "best") cmp = a.longestStreak - b.longestStreak;
      else cmp = a.currentStreak - b.currentStreak;
      return streakSort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [insights?.topStreaks, streakSort]);

  const openHabitDetail = useCallback(
    (habitId: string) => {
      router.push(`/modules/habits/${habitId}`);
    },
    [router],
  );

  const isViewingToday = selectedDate === todayStr;

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={() => loadHabits()}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <SegmentedControl
            value={tab}
            onChange={(v) => setTab(v as HabitsTab)}
            options={[
              { value: "today", label: "Today" },
              { value: "insights", label: "Insights" },
              { value: "all", label: "All Habits" },
            ]}
          />
        </View>
        <Button
          label="+ Habit"
          size="sm"
          onPress={() => {
            setEditingHabit(null);
            setHabitFormOpen(true);
          }}
        />
      </View>

      <ErrorBanner message={error} onRetry={() => void loadHabits()} onDismiss={clearError} />

      {loading && allHabits.length === 0 ? <LoadingState label="Loading habits..." /> : null}

      {tab === "today" ? (
        <View style={styles.sectionStack}>
          <HudHero
            kicker={isViewingToday ? "Daily Rituals" : `Backfill · ${selectedDate}`}
            title={`${routineView.completedCount}/${routineView.scheduledCount} Completed`}
            summary={xpSummary}
            accent={accent.fg}
            right={
              <ProgressRing
                size={62}
                strokeWidth={6}
                progressPct={routineView.completionPct}
                label={`${routineView.completionPct}%`}
                sublabel="Done"
                trackColor={palette.border}
                fillColor={accent.fg}
                textColor={palette.fg}
              />
            }
            stats={[
              {
                label: "Done",
                value: `${routineView.completionPct}%`,
                color: accent.fg,
              },
              { label: "Top Streak", value: `${longestActiveStreak}d` },
              { label: "30d Avg", value: `${insights?.overallCompletionRate30d ?? 0}%` },
            ]}
          />

          {/* 7-day Week Strip */}
          <Card style={styles.stripCard}>
            <View style={styles.stripHeader}>
              <Pressable
                onPress={() => setStripEndDate((d) => addDays(d, -7))}
                hitSlop={8}
                style={styles.stripNavBtn}
              >
                <Ionicons name="chevron-back" size={16} color={palette.fg} />
              </Pressable>

              <RNText style={[styles.stripTitle, TABULAR_NUMS]}>
                {isViewingToday ? "Today" : selectedDate}
              </RNText>

              <View style={styles.stripRight}>
                {!isViewingToday ? (
                  <Pressable
                    onPress={() => {
                      setStripEndDate(todayStr);
                      void setSelectedDate(todayStr);
                    }}
                    hitSlop={6}
                    style={[styles.todayPill, { backgroundColor: accent.fg }]}
                  >
                    <RNText style={[styles.todayPillText, { color: palette.accentFg }]}>
                      Today
                    </RNText>
                  </Pressable>
                ) : null}
                <Pressable
                  disabled={dateStrip[6] ? dateStrip[6].date >= todayStr : stripEndDate >= todayStr}
                  onPress={() =>
                    setStripEndDate((d) => {
                      const next = addDays(d, 7);
                      return next > todayStr ? todayStr : next;
                    })
                  }
                  hitSlop={8}
                  style={[
                    styles.stripNavBtn,
                    (dateStrip[6] ? dateStrip[6].date >= todayStr : stripEndDate >= todayStr) && {
                      opacity: 0.3,
                    },
                  ]}
                >
                  <Ionicons name="chevron-forward" size={16} color={palette.fg} />
                </Pressable>
              </View>
            </View>

            <View style={styles.stripDays}>
              {dateStrip.map((d) => {
                const active = d.date === selectedDate;
                const isFuture = d.date > todayStr;
                return (
                  <Pressable
                    key={d.date}
                    disabled={isFuture}
                    onPress={() => void setSelectedDate(d.date)}
                    style={[
                      styles.stripDayPill,
                      active && { backgroundColor: accent.fg, borderColor: accent.fg },
                      isFuture && { opacity: 0.35 },
                    ]}
                  >
                    <RNText style={[styles.stripDayLbl, active && { color: palette.accentFg }]}>
                      {d.dayLbl}
                    </RNText>
                    <RNText
                      style={[
                        styles.stripDayNum,
                        TABULAR_NUMS,
                        active && { color: palette.accentFg },
                      ]}
                    >
                      {d.dayNum}
                    </RNText>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          {/* Routine Groups */}
          {routineView.groups.length === 0 && !loading ? (
            <HudEmpty
              icon="flame-outline"
              title="No habits yet"
              hint="Create your first daily ritual to start building streaks and earning XP."
              action={
                <Button
                  label="+ New Habit"
                  variant="accent"
                  size="sm"
                  onPress={() => {
                    setEditingHabit(null);
                    setHabitFormOpen(true);
                  }}
                />
              }
            />
          ) : (
            routineView.groups.map((group) => (
              <View key={group.slot} style={styles.groupBlock}>
                <SectionLabel label={group.label} />
                <View style={styles.questList}>
                  {group.items.map((item) => (
                    <HabitRow
                      key={item.record.id}
                      item={item}
                      onToggle={() => void toggleHabit(item.record.id)}
                      onIncrement={(delta) => void incrementHabit(item.record.id, delta)}
                      onOpenDetail={() => openHabitDetail(item.record.id)}
                    />
                  ))}
                </View>
              </View>
            ))
          )}
        </View>
      ) : null}

      {tab === "insights" ? (
        <View style={styles.sectionStack}>
          <View style={styles.summaryRow}>
            <StatTile
              label="30d Avg"
              value={`${insights?.overallCompletionRate30d ?? 0}%`}
              icon="pulse-outline"
              color={accent.fg}
            />
            <StatTile
              label="Check-ins"
              value={`${insights?.totalCompletions ?? 0}`}
              icon="checkmark-done-outline"
            />
            <StatTile
              label="Active"
              value={`${insights?.activeHabitCount ?? 0}`}
              icon="flame-outline"
            />
          </View>

          {insights && insights.byRoutine.length > 0 ? (
            <View style={styles.groupBlock}>
              <SectionLabel label="Consistency by Routine (30d)" />
              <View style={styles.questList}>
                {insights.byRoutine.map((r) => (
                  <HudCard key={r.slot} accent={accent.fg}>
                    <View style={styles.routineRow}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text variant="subtitle">{r.label}</Text>
                        <Text variant="muted">
                          {r.habitCount} habit{r.habitCount === 1 ? "" : "s"}
                        </Text>
                      </View>
                      <RNText style={[styles.routinePct, { color: accent.fg }, TABULAR_NUMS]}>
                        {r.avgRate30d}%
                      </RNText>
                    </View>
                    <ProgressBar pct={r.avgRate30d} color={accent.fg} height={6} />
                  </HudCard>
                ))}
              </View>
            </View>
          ) : null}

          {insights && insights.topStreaks.length > 0 ? (
            <View style={styles.groupBlock}>
              <SectionLabel label="Top Active Streaks" />
              <DataTable
                title="Streak Leaderboard"
                rows={sortedTopStreaks}
                rowKey={(s) => s.habitId}
                onRowPress={(s) => openHabitDetail(s.habitId)}
                density={streakDensity}
                onDensityChange={setStreakDensity}
                sort={streakSort}
                onSortChange={setStreakSort}
                emptyLabel="No active streaks yet."
                columns={[
                  {
                    key: "title",
                    label: "Habit",
                    sortable: true,
                    render: (s) => <CellText>{s.title}</CellText>,
                  },
                  {
                    key: "best",
                    label: "Best",
                    width: 68,
                    align: "right",
                    sortable: true,
                    render: (s) => (
                      <CellText mono muted>
                        {s.longestStreak}d
                      </CellText>
                    ),
                  },
                  {
                    key: "current",
                    label: "Streak",
                    width: 74,
                    align: "right",
                    sortable: true,
                    render: (s) => (
                      <CellText mono color={s.currentStreak > 0 ? accent.fg : palette.fgMuted}>
                        {s.currentStreak}d
                      </CellText>
                    ),
                  },
                ]}
              />
            </View>
          ) : null}

          {insights && insights.quitTriggerSummary.length > 0 ? (
            <View style={styles.groupBlock}>
              <SectionLabel label="Top Quit Triggers" />
              <View style={styles.questList}>
                {insights.quitTriggerSummary.map((t) => (
                  <HudCard key={t.tag} accent={palette.danger}>
                    <View style={styles.routineRow}>
                      <Text variant="subtitle">{t.tag}</Text>
                      <RNText style={[styles.routinePct, { color: palette.danger }, TABULAR_NUMS]}>
                        {t.count}x
                      </RNText>
                    </View>
                  </HudCard>
                ))}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      {tab === "all" ? (
        <View style={styles.sectionStack}>
          <View style={styles.filterBar}>
            <View style={{ flex: 1 }}>
              <ChipRow<HabitFilter>
                options={[
                  { value: "ALL", label: "All" },
                  { value: "BUILD", label: "Build" },
                  { value: "QUIT", label: "Quit" },
                  { value: "ARCHIVED", label: "Archived" },
                ]}
                value={filter}
                onChange={setFilter}
                accent={accent.fg}
              />
            </View>
            <Pressable
              onPress={() =>
                setSortBy((prev) => SORT_CYCLE[(SORT_CYCLE.indexOf(prev) + 1) % SORT_CYCLE.length]!)
              }
              style={styles.sortPill}
            >
              <Ionicons name="swap-vertical-outline" size={12} color={palette.fg} />
              <RNText style={styles.sortPillText}>{SORT_LABELS[sortBy]}</RNText>
            </Pressable>
          </View>

          {filteredAllHabits.length === 0 ? (
            <HudEmpty
              icon="filter-outline"
              title="No matching habits"
              hint="Try switching filters or create a new habit."
            />
          ) : (
            filteredAllHabits.map((h) => {
              const iconName = (h.payload.icon as IoniconName | null) ?? "flame-outline";
              const cardAccent = h.payload.habit_type === "QUIT" ? palette.danger : accent.fg;
              return (
                <HudCard
                  key={h.record.id}
                  accent={cardAccent}
                  onPress={() => openHabitDetail(h.record.id)}
                >
                  <View style={styles.allHabitHeader}>
                    <View
                      style={[
                        styles.allHabitIcon,
                        { backgroundColor: accent.bg, borderColor: accent.border },
                      ]}
                    >
                      <Ionicons name={iconName} size={18} color={cardAccent} />
                    </View>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="subtitle">{h.payload.title}</Text>
                      <RNText style={[styles.allHabitMeta, TABULAR_NUMS]}>
                        {h.payload.habit_type} · {h.payload.routine_slot} ·{" "}
                        {h.stats.completionRate30d}% (30d)
                      </RNText>
                    </View>
                    <View
                      style={[
                        styles.streakPill,
                        h.stats.currentStreak > 0 && {
                          backgroundColor: accent.bg,
                          borderColor: accent.border,
                        },
                      ]}
                    >
                      <Ionicons
                        name={
                          h.payload.habit_type === "QUIT"
                            ? "shield-checkmark-outline"
                            : "flame-outline"
                        }
                        size={12}
                        color={h.stats.currentStreak > 0 ? cardAccent : palette.fgMuted}
                      />
                      <RNText
                        style={[
                          styles.streakPillText,
                          h.stats.currentStreak > 0 && { color: cardAccent },
                        ]}
                      >
                        {h.stats.currentStreak}d
                      </RNText>
                    </View>
                    <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                  </View>

                  {/* Sleek 7-Day Week Bar */}
                  <View style={styles.weekBarRow}>
                    {h.weekDays.map((wd, idx) => {
                      const dotBg =
                        wd.status === "COMPLETED"
                          ? cardAccent
                          : wd.status === "PARTIAL"
                            ? accent.border
                            : wd.status === "SKIPPED"
                              ? palette.borderStrong
                              : wd.status === "RELAPSED"
                                ? palette.danger
                                : palette.bgSecondary;
                      return (
                        <View key={wd.date} style={styles.weekBarCol}>
                          <View style={[styles.weekBarPill, { backgroundColor: dotBg }]} />
                          <RNText style={styles.weekBarLbl}>
                            {["M", "T", "W", "T", "F", "S", "S"][idx]}
                          </RNText>
                        </View>
                      );
                    })}
                  </View>
                </HudCard>
              );
            })
          )}
        </View>
      ) : null}

      <HabitFormModal
        visible={habitFormOpen}
        editingHabit={editingHabit}
        onClose={() => setHabitFormOpen(false)}
        onSave={handleSaveHabit}
      />
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    addBtn: {
      width: 32,
      height: 32,
      borderRadius: 9,
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
    },
    sectionStack: { gap: 14 },
    groupBlock: { gap: 8 },
    questList: { gap: 10 },
    errorCard: {
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
    },
    stripCard: { gap: 10, paddingVertical: 12 },
    stripHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    stripTitle: {
      fontFamily: MONO_FONT,
      fontSize: 13,
      fontWeight: "700",
      color: palette.fg,
    },
    stripRight: { flexDirection: "row", alignItems: "center", gap: 8 },
    stripNavBtn: {
      width: 28,
      height: 28,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      alignItems: "center",
      justifyContent: "center",
    },
    todayPill: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
    },
    todayPillText: {
      fontSize: 11,
      fontWeight: "800",
    },
    stripDays: {
      flexDirection: "row",
      justifyContent: "space-between",
      gap: 6,
    },
    stripDayPill: {
      flex: 1,
      alignItems: "center",
      paddingVertical: 8,
      borderRadius: 12,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
      gap: 2,
    },
    stripDayLbl: {
      fontSize: 10,
      fontWeight: "700",
      color: palette.fgMuted,
    },
    stripDayNum: {
      fontFamily: MONO_FONT,
      fontSize: 13,
      fontWeight: "800",
      color: palette.fg,
    },
    summaryRow: { flexDirection: "row", gap: 8 },
    routineRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    routinePct: {
      fontFamily: MONO_FONT,
      fontSize: 16,
      fontWeight: "800",
    },
    filterBar: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    sortPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    sortPillText: {
      fontSize: 12,
      fontWeight: "700",
      color: palette.fg,
    },
    allHabitHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    allHabitIcon: {
      width: 36,
      height: 36,
      borderRadius: 12,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    allHabitMeta: {
      fontSize: 12,
      color: palette.fgMuted,
    },
    streakPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
    },
    streakPillText: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: "800",
      color: palette.fgMuted,
      ...TABULAR_NUMS,
    },
    weekBarRow: {
      flexDirection: "row",
      gap: 6,
    },
    weekBarCol: {
      flex: 1,
      alignItems: "center",
      gap: 4,
    },
    weekBarPill: {
      width: "100%",
      height: 8,
      borderRadius: 4,
      borderWidth: 0.5,
      borderColor: palette.border,
    },
    weekBarLbl: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      color: palette.fgMuted,
      fontWeight: "600",
    },
  });
