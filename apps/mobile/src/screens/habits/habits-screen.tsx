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
  ListGroup,
  ListRow,
  Screen,
  SectionLabel,
  SegmentedControl,
} from "../../components/primitives";
import { Button, Card, ErrorBanner, LoadingState, Text } from "../../components/ui";
import { useHabitsStore } from "../../state/habits-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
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

  const todayStr = toDateString();
  const [stripEndDate, setStripEndDate] = useState(todayStr);

  useEffect(() => {
    void loadHabits();
  }, [loadHabits]);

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
          {/* Daily Progress Hero */}
          <View style={styles.heroCard}>
            <View style={styles.heroLeft}>
              <RNText style={styles.heroKicker}>
                {isViewingToday ? "TODAY'S MOMENTUM" : `BACKFILL · ${selectedDate}`}
              </RNText>
              <RNText style={styles.heroTitle}>
                {routineView.completedCount} of {routineView.scheduledCount} completed
              </RNText>
              <RNText style={styles.heroSub}>
                Top streak {longestActiveStreak}d · 30d avg{" "}
                {insights?.overallCompletionRate30d ?? 0}%
              </RNText>
            </View>
            <ProgressRing
              size={68}
              strokeWidth={6}
              progressPct={routineView.completionPct}
              label={`${routineView.completionPct}%`}
              sublabel="Done"
            />
          </View>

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

              <RNText style={styles.stripTitle}>{isViewingToday ? "Today" : selectedDate}</RNText>

              <View style={styles.stripRight}>
                {!isViewingToday ? (
                  <Pressable
                    onPress={() => {
                      setStripEndDate(todayStr);
                      void setSelectedDate(todayStr);
                    }}
                    hitSlop={6}
                    style={styles.todayPill}
                  >
                    <RNText style={styles.todayPillText}>Today</RNText>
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
                      active && styles.stripDayPillActive,
                      isFuture && { opacity: 0.35 },
                    ]}
                  >
                    <RNText style={[styles.stripDayLbl, active && styles.stripDayTextActive]}>
                      {d.dayLbl}
                    </RNText>
                    <RNText style={[styles.stripDayNum, active && styles.stripDayTextActive]}>
                      {d.dayNum}
                    </RNText>
                  </Pressable>
                );
              })}
            </View>
          </Card>

          {/* Routine Groups */}
          {routineView.groups.length === 0 && !loading ? (
            <Card style={styles.emptyCard}>
              <Text variant="subtitle">No habits yet</Text>
              <Text variant="muted">Tap + in the top right to create your first daily habit.</Text>
            </Card>
          ) : (
            routineView.groups.map((group) => (
              <View key={group.slot} style={styles.groupBlock}>
                <SectionLabel label={group.label} />
                <ListGroup>
                  {group.items.map((item, idx) => (
                    <HabitRow
                      key={item.record.id}
                      item={item}
                      isLast={idx === group.items.length - 1}
                      onToggle={() => void toggleHabit(item.record.id)}
                      onIncrement={(delta) => void incrementHabit(item.record.id, delta)}
                      onOpenDetail={() => openHabitDetail(item.record.id)}
                    />
                  ))}
                </ListGroup>
              </View>
            ))
          )}
        </View>
      ) : null}

      {tab === "insights" ? (
        <View style={styles.sectionStack}>
          <View style={styles.summaryRow}>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{insights?.overallCompletionRate30d ?? 0}%</RNText>
              <RNText style={styles.summaryLbl}>30d Avg</RNText>
            </Card>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{insights?.totalCompletions ?? 0}</RNText>
              <RNText style={styles.summaryLbl}>Check-ins</RNText>
            </Card>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{insights?.activeHabitCount ?? 0}</RNText>
              <RNText style={styles.summaryLbl}>Active</RNText>
            </Card>
          </View>

          {insights && insights.byRoutine.length > 0 ? (
            <>
              <SectionLabel label="Consistency by Routine (30d)" />
              <ListGroup>
                {insights.byRoutine.map((r, idx) => (
                  <ListRow
                    key={r.slot}
                    label={r.label}
                    subtitle={`${r.habitCount} habit${r.habitCount === 1 ? "" : "s"}`}
                    value={`${r.avgRate30d}%`}
                    isLast={idx === insights.byRoutine.length - 1}
                  />
                ))}
              </ListGroup>
            </>
          ) : null}

          {insights && insights.topStreaks.length > 0 ? (
            <>
              <SectionLabel label="Top Active Streaks" />
              <ListGroup>
                {insights.topStreaks.map((s, idx) => (
                  <ListRow
                    key={s.habitId}
                    label={s.title}
                    subtitle={`Best: ${s.longestStreak}d · ${s.habitType}`}
                    value={`${s.currentStreak}d`}
                    chevron
                    isLast={idx === insights.topStreaks.length - 1}
                    onPress={() => openHabitDetail(s.habitId)}
                  />
                ))}
              </ListGroup>
            </>
          ) : null}

          {insights && insights.quitTriggerSummary.length > 0 ? (
            <>
              <SectionLabel label="Top Quit Triggers" />
              <ListGroup>
                {insights.quitTriggerSummary.map((t, idx) => (
                  <ListRow
                    key={t.tag}
                    label={t.tag}
                    value={`${t.count}x`}
                    isLast={idx === insights.quitTriggerSummary.length - 1}
                  />
                ))}
              </ListGroup>
            </>
          ) : null}
        </View>
      ) : null}

      {tab === "all" ? (
        <View style={styles.sectionStack}>
          <View style={styles.filterPillsRow}>
            {(
              [
                { value: "ALL", label: "All" },
                { value: "BUILD", label: "Build" },
                { value: "QUIT", label: "Quit" },
                { value: "ARCHIVED", label: "Archived" },
              ] as const
            ).map((opt) => {
              const active = filter === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => setFilter(opt.value)}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <RNText style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                    {opt.label}
                  </RNText>
                </Pressable>
              );
            })}
            <View style={{ flex: 1 }} />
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
            <Card>
              <Text variant="muted">No habits match this filter.</Text>
            </Card>
          ) : (
            filteredAllHabits.map((h) => {
              const iconName = (h.payload.icon as IoniconName | null) ?? "flame-outline";
              return (
                <Pressable
                  key={h.record.id}
                  onPress={() => openHabitDetail(h.record.id)}
                  style={({ pressed }) => [pressed && { opacity: 0.78 }]}
                >
                  <Card style={styles.allHabitCard}>
                    <View style={styles.allHabitHeader}>
                      <View style={styles.allHabitIcon}>
                        <Ionicons name={iconName} size={18} color={palette.fg} />
                      </View>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text variant="subtitle">{h.payload.title}</Text>
                        <Text variant="muted">
                          {h.payload.habit_type} · {h.payload.routine_slot} ·{" "}
                          {h.stats.completionRate30d}% (30d)
                        </Text>
                      </View>
                      <View style={styles.streakPill}>
                        <Ionicons
                          name={
                            h.payload.habit_type === "QUIT"
                              ? "shield-checkmark-outline"
                              : "flame-outline"
                          }
                          size={12}
                          color={palette.fg}
                        />
                        <RNText style={styles.streakPillText}>{h.stats.currentStreak}d</RNText>
                      </View>
                      <Ionicons name="chevron-forward" size={16} color={palette.fgMuted} />
                    </View>

                    {/* Sleek 7-Day Week Bar */}
                    <View style={styles.weekBarRow}>
                      {h.weekDays.map((wd, idx) => {
                        const dotBg =
                          wd.status === "COMPLETED"
                            ? palette.fg
                            : wd.status === "PARTIAL"
                              ? "#71717A"
                              : wd.status === "SKIPPED"
                                ? "#D4D4D8"
                                : wd.status === "RELAPSED"
                                  ? palette.danger
                                  : palette.surfaceAlt;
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
                  </Card>
                </Pressable>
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
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 6,
      backgroundColor: palette.invertedBg,
    },
    todayPillText: {
      fontSize: 11,
      fontWeight: "700",
      color: palette.invertedFg,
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
      borderRadius: 10,
      backgroundColor: palette.surfaceAlt,
      gap: 2,
    },
    stripDayPillActive: {
      backgroundColor: palette.invertedBg,
    },
    stripDayLbl: {
      fontSize: 10,
      fontWeight: "600",
      color: palette.fgMuted,
    },
    stripDayNum: {
      fontFamily: MONO_FONT,
      fontSize: 13,
      fontWeight: "700",
      color: palette.fg,
    },
    stripDayTextActive: {
      color: palette.invertedFg,
    },
    heroCard: {
      backgroundColor: palette.invertedBg,
      borderRadius: 16,
      padding: 16,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    heroLeft: { flex: 1, gap: 4 },
    heroKicker: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "700",
      color: palette.invertedFgMuted,
      letterSpacing: 0.6,
    },
    heroTitle: { color: palette.invertedFg, fontSize: 18, fontWeight: "700" },
    heroSub: { color: palette.invertedFgMuted, fontSize: 12 },
    summaryRow: { flexDirection: "row", gap: 10 },
    summaryBox: { flex: 1, alignItems: "center", paddingVertical: 12, gap: 3 },
    summaryNum: { fontFamily: MONO_FONT, fontSize: 18, fontWeight: "800", color: palette.fg },
    summaryLbl: { fontSize: 11, color: palette.fgMuted, fontWeight: "600" },
    emptyCard: { gap: 10, alignItems: "flex-start" },
    filterPillsRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    filterPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    filterPillActive: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    filterPillText: {
      fontSize: 12,
      fontWeight: "600",
      color: palette.fgMuted,
    },
    filterPillTextActive: {
      color: palette.invertedFg,
    },
    sortPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
    },
    sortPillText: {
      fontSize: 11,
      fontWeight: "700",
      color: palette.fg,
    },
    allHabitCard: { gap: 12 },
    allHabitHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
    },
    allHabitIcon: {
      width: 36,
      height: 36,
      borderRadius: 10,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    streakPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 8,
      backgroundColor: palette.surfaceAlt,
    },
    streakPillText: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: "700",
      color: palette.fg,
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
