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
import {
  Linking,
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { EventFormModal } from "../../components/calendar/event-form-modal";
import { IcsModal } from "../../components/calendar/ics-modal";
import { TeamsTimelineGrid, format12hRange } from "../../components/calendar/teams-timeline-grid";
import { TimeBlockModal } from "../../components/calendar/time-block-modal";
import { ModalSafeArea, NavHeader, Screen, SwitchRow } from "../../components/primitives";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  LoadingState,
  MarkdownPreview,
  Text,
} from "../../components/ui";
import { useCalendarStore } from "../../state/calendar-store";
import { useFinanceStore } from "../../state/finance-store";
import { useHabitsStore } from "../../state/habits-store";
import { useTasksStore } from "../../state/tasks-store";
import { useThemePalette } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

type CalendarViewMode = "agenda" | "day";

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
  const styles = useMemo(() => createStyles(palette), [palette]);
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
  const [viewMenuOpen, setViewMenuOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);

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
  }, [loadEvents, loadTasks, loadHabits, fetchGcalStatus]);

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
      {/* Teams-style Top Header Bar */}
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
            <RNText style={styles.todayIconText}>{parseDateString(todayStr).getDate()}</RNText>
          </Pressable>

          <Pressable onPress={() => setViewMenuOpen(true)} style={styles.viewDropdownBtn}>
            <RNText style={styles.viewDropdownText}>
              {viewMode === "agenda" ? "Agenda" : "Day"}
            </RNText>
            <Ionicons name="chevron-down" size={13} color={palette.fg} />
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
      ) : (
        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={styles.agendaScroll}
        >
          {allEvents.length === 0 && overlays.length === 0 ? (
            <View style={styles.emptyWrap}>
              <Card style={styles.emptyCard}>
                <Text variant="subtitle">Your Calendar is Clear</Text>
                <Text variant="muted">
                  Tap + to schedule an event or time-block a task on your calendar.
                </Text>
                <Button label="+ New Event" onPress={() => openNewEvent(selectedDate)} />
              </Card>
            </View>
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
                        day === todayStr && styles.agendaDayTitleToday,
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
                    <>
                      {dayOccs.map((occ) => {
                        const p = occ.payload;
                        const duration = formatDurationLabel(p.start_time_hhmm, p.end_time_hhmm);
                        return (
                          <Pressable
                            key={occ.occurrenceId}
                            onPress={() => setDetailEvent(occ.record)}
                            style={styles.agendaItemRow}
                          >
                            <View style={styles.agendaTimeCol}>
                              <RNText style={styles.agendaTimePrimary}>
                                {p.is_all_day ? "All day" : format12hRange(p.start_time_hhmm, null)}
                              </RNText>
                              {duration && !p.is_all_day ? (
                                <RNText style={styles.agendaDuration}>{duration}</RNText>
                              ) : null}
                            </View>
                            <View
                              style={[styles.agendaAccent, { backgroundColor: palette.invertedBg }]}
                            />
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
                                  <Badge label="Time Block" inverted />
                                ) : null}
                                {p.recurrence_rule !== "NONE" ? (
                                  <Badge label={formatRecurrenceLabel(p.recurrence_rule)} />
                                ) : null}
                                {p.is_blocking_reminder ? (
                                  <Badge label="Blocking" inverted />
                                ) : null}
                              </View>
                            </View>
                          </Pressable>
                        );
                      })}

                      {dayOverlays.map((ov) => (
                        <Pressable
                          key={ov.id}
                          onPress={() => openCalendarOverlay(ov)}
                          style={({ pressed }) => [
                            styles.agendaItemRow,
                            pressed && { opacity: 0.72 },
                          ]}
                        >
                          <View style={styles.agendaTimeCol}>
                            <RNText style={styles.agendaTimePrimary}>
                              {ov.time_hhmm ? format12hRange(ov.time_hhmm, null) : "Due"}
                            </RNText>
                          </View>
                          <View style={[styles.agendaAccent, { backgroundColor: "#D4D4D8" }]} />
                          <View style={styles.agendaInfoCol}>
                            <RNText style={styles.agendaItemTitle} numberOfLines={1}>
                              {ov.title}
                            </RNText>
                            <RNText style={styles.agendaItemMeta}>{ov.subtitle}</RNText>
                          </View>
                          <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                        </Pressable>
                      ))}
                    </>
                  )}
                </View>
              );
            })
          )}
        </ScrollView>
      )}

      {/* Teams-style Floating + FAB above BottomTabBar */}
      <Pressable
        onPress={() => openNewEvent(selectedDate)}
        accessibilityLabel="Create calendar event"
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
      >
        <Ionicons name="add" size={26} color={palette.invertedFg} />
      </Pressable>

      {/* Calendar Tools & Overlays Sheet */}
      <Modal
        visible={toolsOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setToolsOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setToolsOpen(false)}>
          <Pressable style={styles.sheetCard} onPress={() => {}}>
            <RNText style={styles.sheetTitle}>Overlays & Tools</RNText>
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
              <Ionicons name="time-outline" size={20} color={palette.fg} />
              <RNText style={styles.sheetOptionTitle}>Time-Block a Task</RNText>
            </Pressable>
            <Pressable
              onPress={() => {
                setToolsOpen(false);
                setTemplatesOpen(true);
              }}
              style={styles.sheetActionRow}
            >
              <Ionicons name="layers-outline" size={20} color={palette.fg} />
              <RNText style={styles.sheetOptionTitle}>Day Routine Templates</RNText>
            </Pressable>
            <Pressable
              onPress={() => {
                setToolsOpen(false);
                setIcsOpen(true);
              }}
              style={styles.sheetActionRow}
            >
              <Ionicons name="share-outline" size={20} color={palette.fg} />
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
                color={palette.fg}
              />
              <RNText style={styles.sheetOptionTitle}>Google Calendar Sync</RNText>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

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
      <Modal
        visible={Boolean(detailEvent)}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setDetailEvent(null)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <NavHeader title="Event Details" onBack={() => setDetailEvent(null)} />
          {detailEvent ? (
            <ScrollView
              style={{ flex: 1 }}
              contentContainerStyle={[styles.modalContent, { flexGrow: 1 }]}
            >
              {(() => {
                const p = getCalendarEventPayload(detailEvent);
                return (
                  <>
                    <Card style={styles.detailCard}>
                      <Text variant="title">{p.title}</Text>
                      <RNText style={styles.detailMeta}>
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
                    </Card>
                    {p.linked_task_id ? (
                      <Button
                        label="Open Linked Task"
                        variant="outline"
                        onPress={() => {
                          const taskId = p.linked_task_id;
                          setDetailEvent(null);
                          if (taskId) {
                            router.push(`/modules/tasks/${taskId}`);
                          }
                        }}
                      />
                    ) : null}
                    <Button
                      label="Edit Event"
                      onPress={() => {
                        const target = detailEvent;
                        setDetailEvent(null);
                        setEditingEvent(target);
                        setFormOpen(true);
                      }}
                    />
                    <Button
                      label="Delete Event"
                      variant="outline"
                      onPress={() => {
                        const id = detailEvent.id;
                        setDetailEvent(null);
                        void deleteEvent(id);
                      }}
                    />
                  </>
                );
              })()}
            </ScrollView>
          ) : null}
        </ModalSafeArea>
      </Modal>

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

      {/* Routine Templates Modal */}
      <Modal
        visible={templatesOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setTemplatesOpen(false)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <NavHeader title="Day Routine Templates" onBack={() => setTemplatesOpen(false)} />
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={[styles.modalContent, { flexGrow: 1 }]}
          >
            <RNText style={styles.detailMeta}>
              Apply a preset time-blocked routine to {selectedDate}:
            </RNText>
            {DAY_ROUTINE_TEMPLATES.map((tpl) => (
              <Card key={tpl.id} style={styles.detailCard}>
                <Text variant="subtitle">{tpl.name}</Text>
                <Text variant="muted">{tpl.subtitle}</Text>
                {tpl.blocks.map((b) => (
                  <RNText key={`${tpl.id}-${b.start_time_hhmm}`} style={styles.detailMeta}>
                    • {b.start_time_hhmm}–{b.end_time_hhmm}: {b.title}
                  </RNText>
                ))}
                <Button
                  label={`Apply to ${selectedDate}`}
                  onPress={() => {
                    void applyTemplate(tpl.id, selectedDate).then(() => setTemplatesOpen(false));
                  }}
                />
              </Card>
            ))}
          </ScrollView>
        </ModalSafeArea>
      </Modal>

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
      <Modal
        visible={gcalOpen}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setGcalOpen(false)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <NavHeader title="Google Calendar Sync" onBack={() => setGcalOpen(false)} />
          <ScrollView
            style={{ flex: 1 }}
            contentContainerStyle={[styles.modalContent, { flexGrow: 1 }]}
          >
            <Card style={styles.detailCard}>
              <View style={styles.gcalHeader}>
                <Text variant="subtitle">Two-Way Incremental Sync</Text>
                <Badge
                  label={gcalStatus?.connected ? "Connected" : "Off"}
                  inverted={Boolean(gcalStatus?.connected)}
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
              {gcalStatus?.connected ? (
                <>
                  <Button
                    label={gcalBusy ? "Syncing..." : "Sync Now"}
                    loading={gcalBusy}
                    disabled={gcalBusy}
                    onPress={() => void handleSyncGcal()}
                  />
                  <Button
                    label="Disconnect Google Calendar"
                    variant="outline"
                    disabled={gcalBusy}
                    onPress={() => void disconnectGcal()}
                  />
                </>
              ) : (
                <Button
                  label="Connect Google Calendar"
                  disabled={gcalStatus?.configured === false || gcalBusy}
                  onPress={() => void handleConnectGcal()}
                />
              )}
            </Card>
          </ScrollView>
        </ModalSafeArea>
      </Modal>
      {/* View Switcher Dropdown Sheet */}
      <Modal
        visible={viewMenuOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setViewMenuOpen(false)}
      >
        <Pressable style={styles.sheetBackdrop} onPress={() => setViewMenuOpen(false)}>
          <View style={styles.sheetCard}>
            <RNText style={styles.sheetTitle}>Calendar View</RNText>
            {(
              [
                {
                  id: "agenda",
                  label: "Agenda",
                  subtitle: "Chronological daily list",
                  icon: "list-outline",
                },
                {
                  id: "day",
                  label: "Day",
                  subtitle: "Single-day hourly timeline",
                  icon: "today-outline",
                },
              ] as const
            ).map((opt) => {
              const active = viewMode === opt.id;
              return (
                <Pressable
                  key={opt.id}
                  onPress={() => {
                    setViewMode(opt.id);
                    setViewMenuOpen(false);
                  }}
                  style={[styles.sheetOption, active && styles.sheetOptionActive]}
                >
                  <Ionicons name={opt.icon} size={20} color={palette.fg} />
                  <View style={styles.flex}>
                    <RNText style={styles.sheetOptionTitle}>{opt.label}</RNText>
                    <RNText style={styles.sheetOptionSub}>{opt.subtitle}</RNText>
                  </View>
                  {active ? <Ionicons name="checkmark" size={20} color={palette.fg} /> : null}
                </Pressable>
              );
            })}
          </View>
        </Pressable>
      </Modal>
    </Screen>
  );
}

function createStyles(palette: ThemePalette) {
  return StyleSheet.create({
    flex: { flex: 1 },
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
    monthHeaderText: { fontSize: 18, fontWeight: "800", color: palette.fg },
    headerActions: { flexDirection: "row", alignItems: "center", gap: 8 },
    todayIconBtn: {
      width: 28,
      height: 28,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: palette.fg,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: palette.surface,
    },
    todayIconText: { fontSize: 11.5, fontWeight: "800", color: palette.fg },
    viewDropdownBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    viewDropdownText: { fontSize: 12.5, fontWeight: "700", color: palette.fg },
    toolsIconBtn: {
      width: 30,
      height: 30,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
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
      fontSize: 11,
      fontWeight: "600",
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
    fullMonthWrap: { padding: 14, borderBottomWidth: 1, borderBottomColor: palette.border, gap: 6 },
    fullDayCell: {
      width: "14.285%",
      aspectRatio: 1,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 10,
      gap: 3,
    },
    dayCellSelected: { backgroundColor: palette.invertedBg },
    dayCellToday: { borderWidth: 1.5, borderColor: palette.fg },
    dayCellText: { fontSize: 13, fontWeight: "600", color: palette.fg },
    dayCellTextSelected: { color: palette.invertedFg, fontWeight: "700" },
    eventDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: palette.fg },
    eventDotSelected: { backgroundColor: palette.invertedFg },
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
    stripWeekday: { fontSize: 10.5, fontWeight: "600", color: palette.fgMuted },
    stripTodayLabel: { color: palette.fg, fontWeight: "800" },
    stripCircle: {
      width: 30,
      height: 30,
      borderRadius: 15,
      alignItems: "center",
      justifyContent: "center",
    },
    stripCircleSelected: { backgroundColor: palette.invertedBg },
    stripCircleToday: { borderWidth: 1.5, borderColor: palette.fg },
    stripDayNum: { fontSize: 13.5, fontWeight: "600", color: palette.fg },
    stripDayNumSelected: { color: palette.invertedFg, fontWeight: "700" },
    stripDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: palette.fg },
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
    agendaScroll: { paddingBottom: 120, backgroundColor: palette.bg },
    emptyWrap: { padding: 16 },
    emptyCard: { gap: 10 },
    agendaDayBlock: { borderBottomWidth: 1, borderBottomColor: palette.border },
    agendaDayHeader: {
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 6,
      backgroundColor: palette.bg,
    },
    agendaDayTitle: { fontSize: 12.5, fontWeight: "700", color: palette.fgMuted },
    agendaDayTitleToday: { color: palette.fg },
    noEventsRow: { paddingHorizontal: 16, paddingBottom: 12, backgroundColor: palette.bg },
    noEventsText: { fontSize: 13, color: palette.fgSubtle },
    agendaItemRow: {
      flexDirection: "row",
      alignItems: "stretch",
      paddingHorizontal: 16,
      paddingVertical: 11,
      backgroundColor: palette.surface,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: palette.border,
      gap: 10,
    },
    agendaTimeCol: { width: 64, justifyContent: "flex-start", gap: 2 },
    agendaTimePrimary: { fontSize: 12, fontWeight: "700", color: palette.fg },
    agendaDuration: { fontSize: 11, color: palette.fgMuted },
    agendaAccent: { width: 3.5, borderRadius: 2 },
    agendaInfoCol: { flex: 1, gap: 3 },
    agendaItemTitle: { fontSize: 14.5, fontWeight: "700", color: palette.fg },
    agendaItemMeta: { fontSize: 12, color: palette.fgMuted },
    agendaPills: { flexDirection: "row", gap: 6, flexWrap: "wrap", marginTop: 2 },
    fab: {
      position: "absolute",
      right: 18,
      bottom: 92,
      width: 52,
      height: 52,
      borderRadius: 26,
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
      shadowColor: "#000000",
      shadowOpacity: 0.18,
      shadowRadius: 10,
      shadowOffset: { width: 0, height: 4 },
      elevation: 8,
    },
    fabPressed: { opacity: 0.8 },
    sheetBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.35)",
      justifyContent: "flex-end",
    },
    sheetCard: {
      backgroundColor: palette.surface,
      borderTopLeftRadius: 20,
      borderTopRightRadius: 20,
      padding: 18,
      paddingBottom: 34,
      gap: 8,
    },
    sheetTitle: { fontSize: 16, fontWeight: "800", color: palette.fg, marginBottom: 4 },
    sheetOption: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      padding: 12,
      borderRadius: 12,
    },
    sheetOptionActive: { backgroundColor: palette.surfaceAlt },
    sheetOptionTitle: { fontSize: 14.5, fontWeight: "700", color: palette.fg },
    sheetOptionSub: { fontSize: 12, color: palette.fgMuted },
    sheetSwitches: { gap: 2 },
    sheetDivider: { height: 1, backgroundColor: palette.border, marginVertical: 4 },
    sheetActionRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 11,
      paddingHorizontal: 6,
    },
    modalRoot: { flex: 1, backgroundColor: palette.bg },
    modalContent: { padding: 16, gap: 14, paddingBottom: 40 },
    detailCard: { gap: 8 },
    detailMeta: { fontSize: 13, color: palette.fgMuted },
    gcalHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    gcalMsg: { fontSize: 13, color: palette.fg, fontWeight: "600" },
  });
}
