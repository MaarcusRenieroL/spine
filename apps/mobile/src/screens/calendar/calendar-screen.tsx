import { Ionicons } from "@expo/vector-icons";
import {
  type CalendarOccurrence,
  type CalendarOverlayItem,
  DAY_ROUTINE_TEMPLATES,
  type LocalEntityRecord,
  addDays,
  buildCalendarOverlays,
  expandOccurrencesForRange,
  formatRecurrenceLabel,
  getCalendarEventPayload,
  getMonthRange,
  parseDateString,
  toDateString,
} from "@spine/core";
import { useRouter } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Linking, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import { EventFormModal } from "../../components/calendar/event-form-modal";
import { IcsModal } from "../../components/calendar/ics-modal";
import { TeamsTimelineGrid, format12hRange } from "../../components/calendar/teams-timeline-grid";
import { TimeBlockModal } from "../../components/calendar/time-block-modal";
import {
  BottomSheet,
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudCard,
  HudEmpty,
  HudHero,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { Screen, SwitchRow } from "../../components/primitives";
import {
  Badge,
  Button,
  ErrorBanner,
  LoadingState,
  MarkdownPreview,
  Text,
} from "../../components/ui";
import { useCalendarStore } from "../../state/calendar-store";
import { useFinanceStore } from "../../state/finance-store";
import { useHabitsStore } from "../../state/habits-store";
import { useTasksStore } from "../../state/tasks-store";
import { useXpStore } from "../../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type CalendarViewMode = "agenda" | "day" | "records";

const VIEW_OPTIONS: readonly { value: CalendarViewMode; label: string }[] = [
  { value: "agenda", label: "Agenda" },
  { value: "day", label: "Day Grid" },
  { value: "records", label: "Records" },
];

function getWeekDates(anchorDate: string): string[] {
  const dt = parseDateString(anchorDate);
  const sunday = addDays(anchorDate, -dt.getDay());
  return Array.from({ length: 7 }, (_, i) => addDays(sunday, i));
}

function formatDaySectionHeader(dateStr: string, todayStr: string): string {
  const formatted = parseDateString(dateStr).toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
  });
  if (dateStr === todayStr) return `Today · ${formatted}`;
  if (dateStr === addDays(todayStr, 1)) return `Tomorrow · ${formatted}`;
  return formatted;
}

function formatDurationLabel(startHhmm: string | null, endHhmm: string | null): string {
  if (!startHhmm || !endHhmm) return "";
  const [sh, sm] = startHhmm.split(":").map(Number);
  const [eh, em] = endHhmm.split(":").map(Number);
  const mins = (eh ?? 0) * 60 + (em ?? 0) - ((sh ?? 0) * 60 + (sm ?? 0));
  if (mins <= 0) return "";
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  if (h > 0 && m > 0) return `${h}h ${m}m`;
  if (h > 0) return `${h}h`;
  return `${m}m`;
}

function addOneHour(hhmm: string): string {
  const [h, m] = hhmm.split(":").map(Number);
  const nextH = Math.min(23, (h ?? 0) + 1);
  return `${String(nextH).padStart(2, "0")}:${String(m ?? 0).padStart(2, "0")}`;
}

export function CalendarScreen() {
  const router = useRouter();
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const calendarAccent = getModuleAccent("calendar", palette.isDark);
  const { summary: xpSummary, loadXp } = useXpStore();
  const {
    allEvents,
    overlaysEnabled,
    gcalStatus,
    gcalBusy,
    loading,
    saving,
    error,
    loadEvents,
    clearError,
    toggleOverlay,
    createEvent,
    updateEvent,
    deleteEvent,
    scheduleTaskBlock,
    applyTemplate,
    importIcsText,
    exportIcsText,
    fetchGcalStatus,
    getGcalAuthUrl,
    syncGcalNow,
    disconnectGcal,
  } = useCalendarStore();

  const allTasks = useTasksStore((s) => s.allTasks);
  const loadTasks = useTasksStore((s) => s.loadTasks);
  const habits = useHabitsStore((s) => s.allHabits);
  const loadHabits = useHabitsStore((s) => s.loadHabits);
  const accounts = useFinanceStore((s) => s.accounts);
  const creditCards = useFinanceStore((s) => s.creditCards);
  const loans = useFinanceStore((s) => s.loans);

  const todayStr = toDateString();
  const [viewMode, setViewMode] = useState<CalendarViewMode>("agenda");
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [miniMonthOpen, setMiniMonthOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [tableDensity, setTableDensity] = useState<TableDensity>("comfortable");
  const [tableSort, setTableSort] = useState<TableSort>({ key: "date", dir: "asc" });

  const [formOpen, setFormOpen] = useState(false);
  const [slotStartTime, setSlotStartTime] = useState<string | undefined>(undefined);
  const [slotEndTime, setSlotEndTime] = useState<string | undefined>(undefined);
  const [editingEvent, setEditingEvent] = useState<LocalEntityRecord | null>(null);
  const [detailEvent, setDetailEvent] = useState<LocalEntityRecord | null>(null);
  const [timeBlockOpen, setTimeBlockOpen] = useState(false);
  const [templatesOpen, setTemplatesOpen] = useState(false);
  const [icsOpen, setIcsOpen] = useState(false);
  const [gcalOpen, setGcalOpen] = useState(false);
  const [gcalMessage, setGcalMessage] = useState<string | null>(null);

  useEffect(() => {
    void loadEvents();
    void loadTasks();
    void loadHabits();
    void fetchGcalStatus();
    void loadXp();
  }, [loadEvents, loadTasks, loadHabits, fetchGcalStatus, loadXp]);

  const weekDates = useMemo(() => getWeekDates(selectedDate), [selectedDate]);

  // Expand occurrences for the visible range plus the current month (for dots on strip/mini-cal)
  const { rangeStart, rangeEnd, timelineDates } = useMemo(() => {
    const month = getMonthRange(selectedDate);
    if (viewMode === "day") {
      return {
        rangeStart: month.startDate < selectedDate ? month.startDate : selectedDate,
        rangeEnd: month.endDate > selectedDate ? month.endDate : selectedDate,
        timelineDates: [selectedDate],
      };
    }
    const agendaEnd = addDays(selectedDate, 13);
    return {
      rangeStart: month.startDate < selectedDate ? month.startDate : selectedDate,
      rangeEnd: month.endDate > agendaEnd ? month.endDate : agendaEnd,
      timelineDates: [selectedDate],
    };
  }, [viewMode, selectedDate]);

  const occurrences = useMemo(
    () => expandOccurrencesForRange(allEvents, rangeStart, rangeEnd),
    [allEvents, rangeStart, rangeEnd],
  );

  const accountNamesById = useMemo(
    () => new Map(accounts.map((a) => [a.id, a.payload.name])),
    [accounts],
  );

  const overlays = useMemo(
    () =>
      buildCalendarOverlays({
        startDate: rangeStart,
        endDate: rangeEnd,
        tasks: allTasks,
        habits: habits.map((h) => h.record),
        creditCards: creditCards as unknown as LocalEntityRecord[],
        loans: loans as unknown as LocalEntityRecord[],
        accountNamesById,
        enabled: overlaysEnabled,
      }),
    [rangeStart, rangeEnd, allTasks, habits, creditCards, loans, accountNamesById, overlaysEnabled],
  );

  const occurrencesByDate = useMemo(() => {
    const map = new Map<string, CalendarOccurrence[]>();
    for (const occ of occurrences) {
      const arr = map.get(occ.occurrenceDate) ?? [];
      arr.push(occ);
      map.set(occ.occurrenceDate, arr);
    }
    return map;
  }, [occurrences]);

  const overlaysByDate = useMemo(() => {
    const map = new Map<string, CalendarOverlayItem[]>();
    for (const ov of overlays) {
      const arr = map.get(ov.date) ?? [];
      arr.push(ov);
      map.set(ov.date, arr);
    }
    return map;
  }, [overlays]);

  const monthGridCells = useMemo(() => {
    const { startDate, endDate } = getMonthRange(selectedDate);
    const firstDt = parseDateString(startDate);
    const leadingBlanks = firstDt.getDay();
    const cells: Array<{ id: string; date: string | null; dayNum: number | null }> = [];
    for (let i = 0; i < leadingBlanks; i++) {
      cells.push({ id: `blank-${startDate}-${i}`, date: null, dayNum: null });
    }
    let cursor = startDate;
    while (cursor <= endDate) {
      cells.push({ id: cursor, date: cursor, dayNum: Number(cursor.slice(8, 10)) });
      cursor = addDays(cursor, 1);
    }
    return cells;
  }, [selectedDate]);

  const agendaDays = useMemo(() => {
    return Array.from({ length: 7 }, (_, i) => addDays(selectedDate, i));
  }, [selectedDate]);

  const todayEventsCount = useMemo(
    () => (occurrencesByDate.get(todayStr) ?? []).length,
    [occurrencesByDate, todayStr],
  );

  const todayBlocksCount = useMemo(
    () =>
      (occurrencesByDate.get(todayStr) ?? []).filter((o) => o.payload.kind === "TIME_BLOCK").length,
    [occurrencesByDate, todayStr],
  );

  const todayTasksCount = useMemo(
    () => (overlaysByDate.get(todayStr) ?? []).filter((ov) => ov.kind === "TASK_DUE").length,
    [overlaysByDate, todayStr],
  );

  const sortedOccurrences = useMemo(() => {
    const list = [...occurrences];
    list.sort((a, b) => {
      let cmp = 0;
      if (tableSort.key === "date") {
        cmp = a.occurrenceDate.localeCompare(b.occurrenceDate);
        if (cmp === 0) {
          cmp = (a.payload.start_time_hhmm ?? "").localeCompare(b.payload.start_time_hhmm ?? "");
        }
      } else if (tableSort.key === "time") {
        cmp = (a.payload.start_time_hhmm ?? "").localeCompare(b.payload.start_time_hhmm ?? "");
      } else if (tableSort.key === "title") {
        cmp = a.payload.title.localeCompare(b.payload.title);
      } else if (tableSort.key === "kind") {
        cmp = a.payload.kind.localeCompare(b.payload.kind);
      }
      return tableSort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [occurrences, tableSort]);

  const recordColumns = useMemo<DataColumn<CalendarOccurrence>[]>(
    () => [
      {
        key: "date",
        label: "Date",
        width: 96,
        sortable: true,
        render: (occ) => <CellText mono>{occ.occurrenceDate}</CellText>,
      },
      {
        key: "time",
        label: "Time",
        width: 74,
        sortable: true,
        render: (occ) => (
          <CellText mono muted>
            {occ.payload.is_all_day ? "All day" : (occ.payload.start_time_hhmm ?? "—")}
          </CellText>
        ),
      },
      {
        key: "title",
        label: "Event",
        sortable: true,
        render: (occ) => <CellText>{occ.payload.title}</CellText>,
      },
      {
        key: "kind",
        label: "Type",
        width: 78,
        align: "right",
        sortable: true,
        render: (occ) => (
          <CellText
            mono
            color={
              occ.payload.is_blocking_reminder
                ? palette.danger
                : occ.payload.kind === "TIME_BLOCK"
                  ? palette.accent
                  : calendarAccent.fg
            }
          >
            {occ.payload.kind === "TIME_BLOCK"
              ? "BLOCK"
              : occ.payload.kind === "REMINDER"
                ? "REMIND"
                : "EVENT"}
          </CellText>
        ),
      },
    ],
    [calendarAccent.fg, palette.accent, palette.danger],
  );

  const monthLabel = parseDateString(selectedDate).toLocaleDateString(undefined, {
    month: "long",
    year: "numeric",
  });

  const openCalendarOverlay = useCallback(
    (ov: CalendarOverlayItem) => {
      if (ov.kind === "TASK_DUE") {
        router.push(`/modules/tasks/${ov.entityId}`);
      } else if (ov.kind === "HABIT") {
        router.push(`/modules/habits/${ov.entityId}`);
      } else {
        router.push("/modules/finance");
      }
    },
    [router],
  );

  function openNewEvent(date = selectedDate, startTime?: string) {
    setEditingEvent(null);
    setSelectedDate(date);
    setSlotStartTime(startTime);
    setSlotEndTime(startTime ? addOneHour(startTime) : undefined);
    setFormOpen(true);
  }

  async function handleConnectGcal() {
    setGcalMessage(null);
    const url = await getGcalAuthUrl();
    if (url) {
      await Linking.openURL(url);
    }
  }

  async function handleSyncGcal() {
    const res = await syncGcalNow();
    setGcalMessage(res.message);
  }

  return (
    <Screen
      scroll={false}
      contentStyle={{ paddingHorizontal: 0, paddingTop: 0, paddingBottom: 0, flex: 1 }}
    >
      {/* Top Header Bar */}
      <View style={styles.topHeader}>
        <Pressable onPress={() => setMiniMonthOpen((v) => !v)} style={styles.monthDropdownBtn}>
          <RNText style={styles.monthHeaderText}>{monthLabel}</RNText>
          <Ionicons
            name={miniMonthOpen ? "chevron-up" : "chevron-down"}
            size={16}
            color={palette.fg}
          />
        </Pressable>

        <View style={styles.headerActions}>
          <Pressable
            onPress={() => setSelectedDate(todayStr)}
            accessibilityLabel="Jump to Today"
            style={styles.todayIconBtn}
          >
            <RNText style={[styles.todayIconText, TABULAR_NUMS]}>
              {parseDateString(todayStr).getDate()}
            </RNText>
          </Pressable>

          <Pressable
            onPress={() => setToolsOpen(true)}
            accessibilityLabel="Calendar tools and overlays"
            style={styles.toolsIconBtn}
          >
            <Ionicons name="ellipsis-horizontal" size={18} color={palette.fg} />
          </Pressable>
        </View>
      </View>

      {/* View Switcher */}
      <View style={styles.viewChipBar}>
        <ChipRow
          options={VIEW_OPTIONS}
          value={viewMode}
          onChange={setViewMode}
          accent={calendarAccent.fg}
        />
      </View>

      {/* Collapsible Mini Month Drawer (Teams-style) */}
      <ErrorBanner message={error} onRetry={() => void loadEvents()} onDismiss={clearError} />
      {loading && allEvents.length === 0 ? (
        <LoadingState compact label="Loading calendar..." />
      ) : null}
      {miniMonthOpen ? (
        <View style={styles.miniMonthDrawer}>
          <View style={styles.miniMonthNav}>
            <Pressable
              onPress={() => {
                const dt = parseDateString(selectedDate);
                dt.setMonth(dt.getMonth() - 1);
                setSelectedDate(toDateString(dt));
              }}
              hitSlop={8}
            >
              <Ionicons name="chevron-back" size={18} color={palette.fg} />
            </Pressable>
            <RNText style={styles.miniMonthTitle}>Select Day</RNText>
            <Pressable
              onPress={() => {
                const dt = parseDateString(selectedDate);
                dt.setMonth(dt.getMonth() + 1);
                setSelectedDate(toDateString(dt));
              }}
              hitSlop={8}
            >
              <Ionicons name="chevron-forward" size={18} color={palette.fg} />
            </Pressable>
          </View>
          <View style={styles.weekHeaderRow}>
            {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
              <RNText
                key={`mh-${d}-${i === 0 ? "sun" : i === 6 ? "sat" : i}`}
                style={styles.weekHeaderCell}
              >
                {d}
              </RNText>
            ))}
          </View>
          <View style={styles.monthGrid}>
            {monthGridCells.map((cell) => {
              if (!cell.date) {
                return <View key={cell.id} style={styles.miniDayCell} />;
              }
              const isSelected = cell.date === selectedDate;
              const isToday = cell.date === todayStr;
              const hasItems =
                (occurrencesByDate.get(cell.date)?.length ?? 0) +
                  (overlaysByDate.get(cell.date)?.length ?? 0) >
                0;
              return (
                <Pressable
                  key={cell.id}
                  onPress={() => {
                    setSelectedDate(cell.date!);
                    setMiniMonthOpen(false);
                  }}
                  style={[
                    styles.miniDayCell,
                    isSelected && styles.dayCellSelected,
                    !isSelected && isToday && styles.dayCellToday,
                  ]}
                >
                  <RNText style={[styles.dayCellText, isSelected && styles.dayCellTextSelected]}>
                    {cell.dayNum}
                  </RNText>
                  {hasItems ? (
                    <View style={[styles.eventDot, isSelected && styles.eventDotSelected]} />
                  ) : null}
                </Pressable>
              );
            })}
          </View>
        </View>
      ) : null}

      {/* Pinned 7-Day Horizontal Week Strip (hidden while month drawer is open) */}
      {!miniMonthOpen ? (
        <View style={styles.weekStrip}>
          <Pressable
            onPress={() => setSelectedDate((d) => addDays(d, -7))}
            hitSlop={8}
            style={styles.stripArrow}
          >
            <Ionicons name="chevron-back" size={15} color={palette.fgMuted} />
          </Pressable>

          {weekDates.map((date) => {
            const dt = parseDateString(date);
            const weekday = dt.toLocaleDateString(undefined, { weekday: "narrow" });
            const isSelected = date === selectedDate;
            const isToday = date === todayStr;
            const hasItems =
              (occurrencesByDate.get(date)?.length ?? 0) + (overlaysByDate.get(date)?.length ?? 0) >
              0;
            return (
              <Pressable
                key={date}
                onPress={() => setSelectedDate(date)}
                style={styles.stripDayCol}
              >
                <RNText style={[styles.stripWeekday, isToday && styles.stripTodayLabel]}>
                  {weekday}
                </RNText>
                <View
                  style={[
                    styles.stripCircle,
                    isSelected && styles.stripCircleSelected,
                    !isSelected && isToday && styles.stripCircleToday,
                  ]}
                >
                  <RNText style={[styles.stripDayNum, isSelected && styles.stripDayNumSelected]}>
                    {dt.getDate()}
                  </RNText>
                </View>
                <View style={[styles.stripDot, !hasItems && styles.stripDotHidden]} />
              </Pressable>
            );
          })}

          <Pressable
            onPress={() => setSelectedDate((d) => addDays(d, 7))}
            hitSlop={8}
            style={styles.stripArrow}
          >
            <Ionicons name="chevron-forward" size={15} color={palette.fgMuted} />
          </Pressable>
        </View>
      ) : null}

      {error ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorText}>{error}</RNText>
        </View>
      ) : null}

      {/* Main View Canvas */}
      {viewMode === "day" ? (
        <TeamsTimelineGrid
          dates={timelineDates}
          occurrencesByDate={occurrencesByDate}
          overlaysByDate={overlaysByDate}
          onPressEvent={(rec) => setDetailEvent(rec)}
          onPressOverlay={openCalendarOverlay}
          onPressSlot={(date, hhmm) => openNewEvent(date, hhmm)}
        />
      ) : viewMode === "records" ? (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.recordsScroll}
        >
          <HudHero
            kicker="Time Grid"
            title={monthLabel}
            summary={xpSummary}
            accent={calendarAccent.fg}
            stats={[
              { label: "Today Events", value: `${todayEventsCount}` },
              { label: "Time Blocks", value: `${todayBlocksCount}`, color: calendarAccent.fg },
              { label: "Tasks Due", value: `${todayTasksCount}` },
            ]}
          />
          <DataTable
            title="Scheduled Events & Blocks"
            rows={sortedOccurrences}
            columns={recordColumns}
            rowKey={(occ) => occ.occurrenceId}
            onRowPress={(occ) => setDetailEvent(occ.record)}
            density={tableDensity}
            onDensityChange={setTableDensity}
            sort={tableSort}
            onSortChange={setTableSort}
            emptyLabel="No events in this date range."
          />
        </ScrollView>
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.agendaScroll}
        >
          <View style={styles.heroWrap}>
            <HudHero
              kicker="Time Grid"
              title={formatDaySectionHeader(selectedDate, todayStr)}
              summary={xpSummary}
              accent={calendarAccent.fg}
              stats={[
                { label: "Today Events", value: `${todayEventsCount}` },
                { label: "Time Blocks", value: `${todayBlocksCount}`, color: calendarAccent.fg },
                { label: "Tasks Due", value: `${todayTasksCount}` },
              ]}
            />
          </View>

          {allEvents.length === 0 && overlays.length === 0 ? (
            <HudEmpty
              icon="calendar-outline"
              title="Your Calendar is Clear"
              hint="Tap + to schedule an event or time-block a task on your calendar."
              action={
                <Button
                  label="+ New Event"
                  variant="accent"
                  onPress={() => openNewEvent(selectedDate)}
                />
              }
            />
          ) : (
            agendaDays.map((day) => {
              const dayOccs = occurrencesByDate.get(day) ?? [];
              const dayOverlays = overlaysByDate.get(day) ?? [];
              return (
                <View key={day} style={styles.agendaDayBlock}>
                  <View style={styles.agendaDayHeader}>
                    <RNText
                      style={[
                        styles.agendaDayTitle,
                        day === todayStr && { color: calendarAccent.fg },
                      ]}
                    >
                      {formatDaySectionHeader(day, todayStr)}
                    </RNText>
                  </View>

                  {dayOccs.length === 0 && dayOverlays.length === 0 ? (
                    <Pressable onPress={() => openNewEvent(day)} style={styles.noEventsRow}>
                      <RNText style={styles.noEventsText}>No events · Tap to add</RNText>
                    </Pressable>
                  ) : (
                    <View style={styles.agendaCardList}>
                      {dayOccs.map((occ) => {
                        const p = occ.payload;
                        const duration = formatDurationLabel(p.start_time_hhmm, p.end_time_hhmm);
                        const railColor = p.is_blocking_reminder
                          ? palette.danger
                          : p.kind === "TIME_BLOCK"
                            ? palette.accent
                            : calendarAccent.fg;
                        return (
                          <HudCard
                            key={occ.occurrenceId}
                            accent={railColor}
                            onPress={() => setDetailEvent(occ.record)}
                          >
                            <View style={styles.questRow}>
                              <View style={styles.agendaTimeCol}>
                                <RNText style={[styles.agendaTimePrimary, TABULAR_NUMS]}>
                                  {p.is_all_day
                                    ? "All day"
                                    : format12hRange(p.start_time_hhmm, null)}
                                </RNText>
                                {duration && !p.is_all_day ? (
                                  <RNText style={[styles.agendaDuration, TABULAR_NUMS]}>
                                    {duration}
                                  </RNText>
                                ) : null}
                              </View>
                              <View style={styles.agendaInfoCol}>
                                <RNText style={styles.agendaItemTitle} numberOfLines={2}>
                                  {p.title}
                                </RNText>
                                {p.location ? (
                                  <RNText style={styles.agendaItemMeta} numberOfLines={1}>
                                    {p.location}
                                  </RNText>
                                ) : null}
                                <View style={styles.agendaPills}>
                                  {p.kind === "TIME_BLOCK" ? (
                                    <Badge label="Time Block" tone="accent" />
                                  ) : null}
                                  {p.kind === "REMINDER" ? (
                                    <Badge label="Reminder" tone="warning" />
                                  ) : null}
                                  {p.recurrence_rule !== "NONE" ? (
                                    <Badge label={formatRecurrenceLabel(p.recurrence_rule)} />
                                  ) : null}
                                  {p.is_blocking_reminder ? (
                                    <Badge label="Blocking" tone="danger" />
                                  ) : null}
                                </View>
                              </View>
                              <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                            </View>
                          </HudCard>
                        );
                      })}

                      {dayOverlays.map((ov) => (
                        <HudCard
                          key={ov.id}
                          accent={palette.fgSubtle}
                          onPress={() => openCalendarOverlay(ov)}
                        >
                          <View style={styles.questRow}>
                            <View style={styles.agendaTimeCol}>
                              <RNText style={[styles.agendaTimePrimary, TABULAR_NUMS]}>
                                {ov.time_hhmm ? format12hRange(ov.time_hhmm, null) : "Due"}
                              </RNText>
                            </View>
                            <View style={styles.agendaInfoCol}>
                              <RNText style={styles.agendaItemTitle} numberOfLines={1}>
                                {ov.title}
                              </RNText>
                              <RNText style={styles.agendaItemMeta}>{ov.subtitle}</RNText>
                            </View>
                            <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                          </View>
                        </HudCard>
                      ))}
                    </View>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      {/* Floating + FAB above BottomTabBar */}
      <Pressable
        onPress={() => openNewEvent(selectedDate)}
        accessibilityLabel="Create calendar event"
        style={({ pressed }) => [
          styles.fab,
          { backgroundColor: calendarAccent.fg },
          pressed && styles.fabPressed,
        ]}
      >
        <Ionicons name="add" size={26} color={palette.accentFg} />
      </Pressable>

      {/* Calendar Tools & Overlays Sheet */}
      <BottomSheet
        visible={toolsOpen}
        title="Overlays & Tools"
        subtitle="Toggle cross-module overlays and calendar utilities"
        onClose={() => setToolsOpen(false)}
      >
        <View style={styles.sheetSwitches}>
          <SwitchRow
            label="Tasks & Deadlines"
            value={overlaysEnabled.tasks}
            onValueChange={() => toggleOverlay("tasks")}
          />
          <SwitchRow
            label="Habit Cutoffs"
            value={overlaysEnabled.habits}
            onValueChange={() => toggleOverlay("habits")}
          />
          <SwitchRow
            label="EMIs & Credit Card Bills"
            value={overlaysEnabled.finance}
            onValueChange={() => toggleOverlay("finance")}
          />
        </View>
        <View style={styles.sheetDivider} />
        <Pressable
          onPress={() => {
            setToolsOpen(false);
            setTimeBlockOpen(true);
          }}
          style={styles.sheetActionRow}
        >
          <Ionicons name="time-outline" size={20} color={calendarAccent.fg} />
          <RNText style={styles.sheetOptionTitle}>Time-Block a Task</RNText>
        </Pressable>
        <Pressable
          onPress={() => {
            setToolsOpen(false);
            setTemplatesOpen(true);
          }}
          style={styles.sheetActionRow}
        >
          <Ionicons name="layers-outline" size={20} color={calendarAccent.fg} />
          <RNText style={styles.sheetOptionTitle}>Day Routine Templates</RNText>
        </Pressable>
        <Pressable
          onPress={() => {
            setToolsOpen(false);
            setIcsOpen(true);
          }}
          style={styles.sheetActionRow}
        >
          <Ionicons name="share-outline" size={20} color={calendarAccent.fg} />
          <RNText style={styles.sheetOptionTitle}>.ics Import & Share</RNText>
        </Pressable>
        <Pressable
          onPress={() => {
            setToolsOpen(false);
            setGcalOpen(true);
          }}
          style={styles.sheetActionRow}
        >
          <Ionicons
            name={gcalStatus?.connected ? "cloud-done-outline" : "sync-outline"}
            size={20}
            color={calendarAccent.fg}
          />
          <RNText style={styles.sheetOptionTitle}>Google Calendar Sync</RNText>
        </Pressable>
      </BottomSheet>

      {/* Event Form */}
      <EventFormModal
        visible={formOpen}
        editingEvent={editingEvent}
        defaultDate={selectedDate}
        defaultStartTime={slotStartTime}
        defaultEndTime={slotEndTime}
        saving={saving}
        onClose={() => {
          setFormOpen(false);
          setEditingEvent(null);
        }}
        onSave={async (input) => {
          if (editingEvent) {
            await updateEvent(editingEvent.id, input);
          } else {
            await createEvent(input);
          }
        }}
      />

      {/* Event Detail Sheet */}
      <BottomSheet
        visible={Boolean(detailEvent)}
        title="Event Details"
        onClose={() => setDetailEvent(null)}
        tall
        footer={
          detailEvent ? (
            <View style={styles.sheetFooterActions}>
              {getCalendarEventPayload(detailEvent).linked_task_id ? (
                <Button
                  label="Open Linked Task"
                  variant="outline"
                  onPress={() => {
                    const taskId = getCalendarEventPayload(detailEvent).linked_task_id;
                    setDetailEvent(null);
                    if (taskId) {
                      router.push(`/modules/tasks/${taskId}`);
                    }
                  }}
                />
              ) : null}
              <Button
                label="Edit Event"
                variant="accent"
                onPress={() => {
                  const target = detailEvent;
                  setDetailEvent(null);
                  setEditingEvent(target);
                  setFormOpen(true);
                }}
              />
              <Button
                label="Delete Event"
                variant="danger"
                onPress={() => {
                  const id = detailEvent.id;
                  setDetailEvent(null);
                  void deleteEvent(id);
                }}
              />
            </View>
          ) : undefined
        }
      >
        {detailEvent
          ? (() => {
              const p = getCalendarEventPayload(detailEvent);
              return (
                <HudCard accent={p.is_blocking_reminder ? palette.danger : calendarAccent.fg}>
                  <Text variant="title">{p.title}</Text>
                  <RNText style={[styles.detailMeta, TABULAR_NUMS]}>
                    {p.start_date}
                    {p.end_date !== p.start_date ? ` → ${p.end_date}` : ""}
                    {p.is_all_day
                      ? " · All Day"
                      : ` · ${format12hRange(p.start_time_hhmm, p.end_time_hhmm)}`}
                  </RNText>
                  {p.location ? (
                    <RNText style={styles.detailMeta}>Location: {p.location}</RNText>
                  ) : null}
                  {p.description_md ? <MarkdownPreview markdown={p.description_md} /> : null}
                </HudCard>
              );
            })()
          : null}
      </BottomSheet>

      {/* Time-Block Modal */}
      <TimeBlockModal
        visible={timeBlockOpen}
        defaultDate={selectedDate}
        saving={saving}
        onClose={() => setTimeBlockOpen(false)}
        onSchedule={async (params) => {
          await scheduleTaskBlock(params);
        }}
      />

      {/* Routine Templates Sheet */}
      <BottomSheet
        visible={templatesOpen}
        title="Day Routine Templates"
        subtitle={`Apply a preset time-blocked routine to ${selectedDate}`}
        onClose={() => setTemplatesOpen(false)}
        tall
      >
        <View style={styles.templateList}>
          {DAY_ROUTINE_TEMPLATES.map((tpl) => (
            <HudCard key={tpl.id} accent={calendarAccent.fg}>
              <Text variant="subtitle">{tpl.name}</Text>
              <Text variant="muted">{tpl.subtitle}</Text>
              {tpl.blocks.map((b) => (
                <RNText
                  key={`${tpl.id}-${b.start_time_hhmm}`}
                  style={[styles.detailMeta, TABULAR_NUMS]}
                >
                  • {b.start_time_hhmm}–{b.end_time_hhmm}: {b.title}
                </RNText>
              ))}
              <Button
                label={`Apply to ${selectedDate}`}
                variant="accent"
                onPress={() => {
                  void applyTemplate(tpl.id, selectedDate).then(() => setTemplatesOpen(false));
                }}
              />
            </HudCard>
          ))}
        </View>
      </BottomSheet>

      {/* .ics Import/Export */}
      <IcsModal
        visible={icsOpen}
        eventCount={allEvents.length}
        saving={saving}
        onClose={() => setIcsOpen(false)}
        onImportIcs={importIcsText}
        onExportIcs={exportIcsText}
      />

      {/* Google Calendar Two-Way Sync */}
      <BottomSheet
        visible={gcalOpen}
        title="Google Calendar Sync"
        subtitle="Two-way incremental sync"
        onClose={() => setGcalOpen(false)}
        footer={
          gcalStatus?.connected ? (
            <View style={styles.sheetFooterActions}>
              <Button
                label={gcalBusy ? "Syncing..." : "Sync Now"}
                variant="accent"
                loading={gcalBusy}
                disabled={gcalBusy}
                onPress={() => void handleSyncGcal()}
              />
              <Button
                label="Disconnect Google Calendar"
                variant="danger"
                disabled={gcalBusy}
                onPress={() => void disconnectGcal()}
              />
            </View>
          ) : (
            <Button
              label="Connect Google Calendar"
              variant="accent"
              disabled={gcalStatus?.configured === false || gcalBusy}
              onPress={() => void handleConnectGcal()}
            />
          )
        }
      >
        <HudCard accent={gcalStatus?.connected ? palette.accent : palette.fgSubtle}>
          <View style={styles.gcalHeader}>
            <Text variant="subtitle">Two-Way Incremental Sync</Text>
            <Badge
              label={gcalStatus?.connected ? "Connected" : "Off"}
              tone={gcalStatus?.connected ? "success" : "default"}
            />
          </View>
          <Text variant="muted">
            {gcalStatus?.connected
              ? `Connected as ${gcalStatus.email ?? "Google User"}. Uses incremental syncToken pull & pushes local events.`
              : gcalStatus?.configured === false
                ? "Set SPINE_GCAL_CLIENT_ID & SPINE_GCAL_CLIENT_SECRET (or GMAIL_CLIENT_ID/SECRET) on your Spine server."
                : "Connect your Google account via self-hosted OAuth2 to sync events two-way."}
          </Text>
          {gcalMessage ? <RNText style={styles.gcalMsg}>{gcalMessage}</RNText> : null}
        </HudCard>
      </BottomSheet>
    </Screen>
  );
}

function createStyles(palette: ThemePalette) {
  const calendarAccent = getModuleAccent("calendar", palette.isDark);
  return StyleSheet.create({
    topHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 10,
      backgroundColor: palette.surface,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    monthDropdownBtn: { flexDirection: "row", alignItems: "center", gap: 5 },
    monthHeaderText: { fontSize: 18, fontWeight: "800", letterSpacing: -0.3, color: palette.fg },
    headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
    todayIconBtn: {
      width: 28,
      height: 28,
      borderRadius: 8,
      borderWidth: 1.5,
      borderColor: calendarAccent.fg,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: calendarAccent.bg,
    },
    todayIconText: { fontSize: 11.5, fontWeight: "800", color: calendarAccent.fg },
    toolsIconBtn: {
      width: 32,
      height: 32,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
      alignItems: "center",
      justifyContent: "center",
    },
    viewChipBar: {
      paddingHorizontal: 16,
      paddingVertical: 8,
      backgroundColor: palette.surface,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    miniMonthDrawer: {
      backgroundColor: palette.surface,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      paddingHorizontal: 14,
      paddingVertical: 10,
      gap: 6,
    },
    miniMonthNav: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 6,
    },
    miniMonthTitle: { fontSize: 13.5, fontWeight: "700", color: palette.fg },
    weekHeaderRow: { flexDirection: "row" },
    weekHeaderCell: {
      flex: 1,
      textAlign: "center",
      fontFamily: MONO_FONT,
      fontSize: 10.5,
      fontWeight: "700",
      color: palette.fgMuted,
    },
    monthGrid: { flexDirection: "row", flexWrap: "wrap" },
    miniDayCell: {
      width: "14.285%",
      height: 36,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 8,
      gap: 2,
    },
    dayCellSelected: { backgroundColor: calendarAccent.fg },
    dayCellToday: { borderWidth: 1.5, borderColor: calendarAccent.fg },
    dayCellText: { fontSize: 13, fontWeight: "600", color: palette.fg, ...TABULAR_NUMS },
    dayCellTextSelected: { color: palette.accentFg, fontWeight: "800" },
    eventDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: calendarAccent.fg },
    eventDotSelected: { backgroundColor: palette.accentFg },
    weekStrip: {
      flexDirection: "row",
      alignItems: "center",
      backgroundColor: palette.surface,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      paddingVertical: 8,
      paddingHorizontal: 4,
    },
    stripArrow: { paddingHorizontal: 4, paddingVertical: 8 },
    stripDayCol: { flex: 1, alignItems: "center", gap: 4 },
    stripWeekday: {
      fontFamily: MONO_FONT,
      fontSize: 10.5,
      fontWeight: "700",
      color: palette.fgMuted,
    },
    stripTodayLabel: { color: calendarAccent.fg, fontWeight: "800" },
    stripCircle: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
    },
    stripCircleSelected: { backgroundColor: calendarAccent.fg },
    stripCircleToday: { borderWidth: 1.5, borderColor: calendarAccent.fg },
    stripDayNum: { fontSize: 13.5, fontWeight: "700", color: palette.fg, ...TABULAR_NUMS },
    stripDayNumSelected: { color: palette.accentFg, fontWeight: "800" },
    stripDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: calendarAccent.fg },
    stripDotHidden: { opacity: 0 },
    errorBanner: {
      margin: 12,
      padding: 10,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.surface,
    },
    errorText: { fontSize: 12.5, color: palette.danger, fontWeight: "600" },
    heroWrap: { paddingHorizontal: 16, paddingTop: 14, paddingBottom: 4 },
    agendaScroll: { paddingBottom: BOTTOM_DOCK_CLEARANCE + 24, backgroundColor: palette.bg },
    recordsScroll: {
      padding: 16,
      gap: 14,
      paddingBottom: BOTTOM_DOCK_CLEARANCE + 24,
      backgroundColor: palette.bg,
    },
    agendaDayBlock: { gap: 8, paddingTop: 12 },
    agendaDayHeader: {
      paddingHorizontal: 16,
    },
    agendaDayTitle: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 0.9,
      textTransform: "uppercase",
      color: palette.fgMuted,
    },
    noEventsRow: { paddingHorizontal: 16, paddingBottom: 6 },
    noEventsText: { fontSize: 12.5, color: palette.fgSubtle },
    agendaCardList: { paddingHorizontal: 16, gap: 10 },
    questRow: { flexDirection: "row", alignItems: "center", gap: 12 },
    agendaTimeCol: { width: 72, justifyContent: "center", gap: 2 },
    agendaTimePrimary: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: "800",
      color: palette.fg,
    },
    agendaDuration: { fontFamily: MONO_FONT, fontSize: 11, color: palette.fgMuted },
    agendaInfoCol: { flex: 1, gap: 4 },
    agendaItemTitle: { fontSize: 15, fontWeight: "700", color: palette.fg },
    agendaItemMeta: { fontSize: 12, color: palette.fgMuted },
    agendaPills: { flexDirection: "row", gap: 6, flexWrap: "wrap", marginTop: 2 },
    fab: {
      position: "absolute",
      right: 18,
      bottom: BOTTOM_DOCK_CLEARANCE,
      width: 54,
      height: 54,
      borderRadius: 27,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000000",
      shadowOpacity: 0.28,
      shadowRadius: 12,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
    },
    fabPressed: { opacity: 0.85, transform: [{ scale: 0.96 }] },
    sheetOptionTitle: { fontSize: 14.5, fontWeight: "700", color: palette.fg },
    sheetSwitches: { gap: 2 },
    sheetDivider: { height: 1, backgroundColor: palette.border, marginVertical: 4 },
    sheetActionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 11,
      paddingHorizontal: 6,
    },
    sheetFooterActions: { gap: 10 },
    templateList: { gap: 12 },
    detailMeta: { fontSize: 13, color: palette.fgMuted },
    gcalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    gcalMsg: { fontSize: 13, color: palette.fg, fontWeight: "600" },
  });
}
