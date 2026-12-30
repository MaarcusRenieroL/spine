import { Ionicons } from "@expo/vector-icons";
import {
  type CalendarOccurrence,
  type CalendarOverlayItem,
  type LocalEntityRecord,
  parseDateString,
  toDateString,
} from "@spine/core";
import { useEffect, useMemo, useRef } from "react";
import { Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

const HOUR_HEIGHT = 64;
const TIME_GUTTER_WIDTH = 52;
const HOURS = Array.from({ length: 24 }, (_, i) => i);

function formatHourLabel(hour: number): string {
  if (hour === 0) return "12 AM";
  if (hour < 12) return `${hour} AM`;
  if (hour === 12) return "12 PM";
  return `${hour - 12} PM`;
}

function toMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(":").map(Number);
  return (h ?? 0) * 60 + (m ?? 0);
}

export function format12hRange(startHhmm: string | null, endHhmm: string | null): string {
  const fmt = (hhmm: string) => {
    const [hRaw, mRaw] = hhmm.split(":").map(Number);
    const h = hRaw ?? 0;
    const m = mRaw ?? 0;
    const suffix = h >= 12 ? "PM" : "AM";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return m === 0 ? `${h12} ${suffix}` : `${h12}:${String(m).padStart(2, "0")} ${suffix}`;
  };
  if (!startHhmm) return "All Day";
  if (!endHhmm || endHhmm === startHhmm) return fmt(startHhmm);
  return `${fmt(startHhmm)} – ${fmt(endHhmm)}`;
}

interface PositionedBlock {
  id: string;
  title: string;
  timeLabel: string;
  location: string | null;
  startMins: number;
  durationMins: number;
  accentColor: string;
  isOverlay: boolean;
  isRecurring: boolean;
  isBlocking: boolean;
  record?: LocalEntityRecord;
  overlay?: CalendarOverlayItem;
  lane: number;
  totalLanes: number;
}

function layoutDayBlocks(
  occurrences: readonly CalendarOccurrence[],
  overlays: readonly CalendarOverlayItem[],
): {
  allDayItems: Array<{
    id: string;
    title: string;
    isOverlay: boolean;
    record?: LocalEntityRecord;
    overlay?: CalendarOverlayItem;
  }>;
  timedBlocks: PositionedBlock[];
} {
  const allDayItems: Array<{
    id: string;
    title: string;
    isOverlay: boolean;
    record?: LocalEntityRecord;
    overlay?: CalendarOverlayItem;
  }> = [];
  const rawTimed: Omit<PositionedBlock, "lane" | "totalLanes">[] = [];

  for (const occ of occurrences) {
    const p = occ.payload;
    if (p.is_all_day || !p.start_time_hhmm) {
      allDayItems.push({
        id: occ.occurrenceId,
        title: p.title,
        isOverlay: false,
        record: occ.record,
      });
      continue;
    }
    const startMins = toMinutes(p.start_time_hhmm);
    const endMins = p.end_time_hhmm ? toMinutes(p.end_time_hhmm) : startMins + 60;
    const durationMins = Math.max(30, endMins > startMins ? endMins - startMins : 60);
    rawTimed.push({
      id: occ.occurrenceId,
      title: p.title,
      timeLabel: format12hRange(p.start_time_hhmm, p.end_time_hhmm),
      location: p.location,
      startMins,
      durationMins,
      accentColor: "",
      isOverlay: false,
      isRecurring: p.recurrence_rule !== "NONE",
      isBlocking: p.is_blocking_reminder,
      record: occ.record,
    });
  }

  for (const ov of overlays) {
    if (!ov.time_hhmm) {
      allDayItems.push({ id: ov.id, title: ov.title, isOverlay: true, overlay: ov });
      continue;
    }
    const startMins = toMinutes(ov.time_hhmm);
    rawTimed.push({
      id: ov.id,
      title: ov.title,
      timeLabel: format12hRange(ov.time_hhmm, null),
      location: ov.subtitle,
      startMins,
      durationMins: 35,
      accentColor: "#A1A1AA",
      isOverlay: true,
      isRecurring: false,
      isBlocking: false,
      overlay: ov,
    });
  }

  rawTimed.sort((a, b) => a.startMins - b.startMins || b.durationMins - a.durationMins);

  // Greedy interval lane assignment for overlapping blocks
  const laneEnds: number[] = [];
  const placed: PositionedBlock[] = rawTimed.map((item) => {
    let lane = laneEnds.findIndex((end) => end <= item.startMins);
    if (lane === -1) {
      lane = laneEnds.length;
      laneEnds.push(item.startMins + item.durationMins);
    } else {
      laneEnds[lane] = item.startMins + item.durationMins;
    }
    return { ...item, lane, totalLanes: 1 };
  });

  // Compute concurrent lane count per cluster
  for (let i = 0; i < placed.length; i++) {
    const a = placed[i]!;
    const aEnd = a.startMins + a.durationMins;
    let maxLane = a.lane;
    for (let j = 0; j < placed.length; j++) {
      const b = placed[j]!;
      const bEnd = b.startMins + b.durationMins;
      if (a.startMins < bEnd && b.startMins < aEnd) {
        maxLane = Math.max(maxLane, b.lane);
      }
    }
    a.totalLanes = maxLane + 1;
  }

  return { allDayItems, timedBlocks: placed };
}

export function TeamsTimelineGrid({
  dates,
  occurrencesByDate,
  overlaysByDate,
  onPressEvent,
  onPressOverlay,
  onPressSlot,
}: {
  dates: readonly string[];
  occurrencesByDate: ReadonlyMap<string, CalendarOccurrence[]>;
  overlaysByDate: ReadonlyMap<string, CalendarOverlayItem[]>;
  onPressEvent: (record: LocalEntityRecord) => void;
  onPressOverlay?: (overlay: CalendarOverlayItem) => void;
  onPressSlot: (date: string, startHhmm: string) => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const calendarAccent = getModuleAccent("calendar", palette.isDark);
  const scrollRef = useRef<ScrollView>(null);
  const todayStr = toDateString();
  const now = new Date();
  const nowMins = now.getHours() * 60 + now.getMinutes();

  useEffect(() => {
    const targetHour = Math.max(0, Math.min(18, new Date().getHours() - 1));
    const timer = setTimeout(() => {
      scrollRef.current?.scrollTo({ y: targetHour * HOUR_HEIGHT, animated: false });
    }, 40);
    return () => clearTimeout(timer);
  }, []);

  const layouts = useMemo(
    () =>
      dates.map((date) => ({
        date,
        ...layoutDayBlocks(occurrencesByDate.get(date) ?? [], overlaysByDate.get(date) ?? []),
      })),
    [dates, occurrencesByDate, overlaysByDate],
  );

  const hasAnyAllDay = layouts.some((l) => l.allDayItems.length > 0);
  const compactMode = dates.length >= 3;

  return (
    <View style={styles.root}>
      {/* Multi-day Column Header */}
      {dates.length > 1 ? (
        <View style={styles.colHeaderRow}>
          <View style={{ width: TIME_GUTTER_WIDTH }} />
          {dates.map((date) => {
            const dt = parseDateString(date);
            const isToday = date === todayStr;
            const dayName = dt.toLocaleDateString(undefined, { weekday: "short" });
            return (
              <View key={date} style={styles.colHeaderCell}>
                <RNText style={[styles.colWeekday, isToday && styles.colTodayText]}>
                  {dates.length === 7 ? dayName.slice(0, 1) : dayName}
                </RNText>
                <View style={[styles.colDayCircle, isToday && styles.colDayCircleToday]}>
                  <RNText style={[styles.colDayNum, isToday && styles.colDayNumToday]}>
                    {dt.getDate()}
                  </RNText>
                </View>
              </View>
            );
          })}
        </View>
      ) : null}

      {/* All-Day / Timeless Strip */}
      {hasAnyAllDay ? (
        <View style={styles.allDayStrip}>
          <View style={[styles.allDayGutter, { width: TIME_GUTTER_WIDTH }]}>
            <RNText style={styles.allDayLabel}>ALL DAY</RNText>
          </View>
          <View style={styles.allDayCols}>
            {layouts.map((col) => (
              <View key={col.date} style={styles.allDayCol}>
                {col.allDayItems.map((item) => (
                  <Pressable
                    key={item.id}
                    disabled={!item.record && !(item.overlay && onPressOverlay)}
                    onPress={() => {
                      if (item.record) {
                        onPressEvent(item.record);
                      } else if (item.overlay && onPressOverlay) {
                        onPressOverlay(item.overlay);
                      }
                    }}
                    style={[styles.allDayPill, item.isOverlay && styles.allDayPillOverlay]}
                  >
                    <RNText style={styles.allDayPillText} numberOfLines={1}>
                      {item.title}
                    </RNText>
                  </Pressable>
                ))}
              </View>
            ))}
          </View>
        </View>
      ) : null}

      {/* Scrollable 24-Hour Grid */}
      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.gridRow}>
          {/* Left Time Gutter */}
          <View style={{ width: TIME_GUTTER_WIDTH }}>
            {HOURS.map((h) => (
              <View key={h} style={[styles.gutterHour, { height: HOUR_HEIGHT }]}>
                <RNText style={styles.gutterText}>{h === 0 ? "" : formatHourLabel(h)}</RNText>
              </View>
            ))}
          </View>

          {/* Day Columns */}
          {layouts.map((col) => {
            const isToday = col.date === todayStr;
            return (
              <View key={col.date} style={styles.dayColumn}>
                {HOURS.map((h) => (
                  <Pressable
                    key={h}
                    onPress={() => onPressSlot(col.date, `${String(h).padStart(2, "0")}:00`)}
                    style={[styles.hourSlot, { height: HOUR_HEIGHT }]}
                  />
                ))}

                {/* Current-Time Indicator Line */}
                {isToday ? (
                  <View
                    pointerEvents="none"
                    style={[styles.nowLineWrap, { top: (nowMins / 60) * HOUR_HEIGHT - 4 }]}
                  >
                    <View style={styles.nowDot} />
                    <View style={styles.nowLine} />
                  </View>
                ) : null}

                {/* Positioned Event Blocks */}
                {col.timedBlocks.map((block) => {
                  const top = (block.startMins / 60) * HOUR_HEIGHT;
                  const height = Math.max(28, (block.durationMins / 60) * HOUR_HEIGHT - 2);
                  const widthPct = 100 / block.totalLanes;
                  const leftPct = block.lane * widthPct;

                  return (
                    <Pressable
                      key={block.id}
                      disabled={!block.record && !(block.overlay && onPressOverlay)}
                      onPress={() => {
                        if (block.record) {
                          onPressEvent(block.record);
                        } else if (block.overlay && onPressOverlay) {
                          onPressOverlay(block.overlay);
                        }
                      }}
                      style={[
                        styles.eventBlock,
                        block.isOverlay && styles.eventBlockOverlay,
                        {
                          top,
                          height,
                          left: `${leftPct}%`,
                          width: `${widthPct - 1}%`,
                        },
                      ]}
                    >
                      <View
                        style={[
                          styles.accentBar,
                          {
                            backgroundColor:
                              block.accentColor ||
                              (block.isBlocking ? palette.danger : calendarAccent.fg),
                          },
                        ]}
                      />
                      <View style={styles.blockBody}>
                        <View style={styles.blockTitleRow}>
                          <RNText
                            style={[styles.blockTitle, compactMode && styles.blockTitleCompact]}
                            numberOfLines={height >= 48 ? 2 : 1}
                          >
                            {block.title}
                          </RNText>
                          {!compactMode && block.isRecurring ? (
                            <Ionicons name="repeat" size={11} color={palette.fgMuted} />
                          ) : null}
                          {!compactMode && block.isBlocking ? (
                            <Ionicons name="shield-checkmark" size={11} color={palette.fg} />
                          ) : null}
                        </View>
                        {!compactMode && height >= 42 ? (
                          <RNText style={styles.blockMeta} numberOfLines={1}>
                            {block.timeLabel}
                            {block.location ? ` · ${block.location}` : ""}
                          </RNText>
                        ) : null}
                      </View>
                    </Pressable>
                  );
                })}
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

function createStyles(palette: ThemePalette) {
  const calendarAccent = getModuleAccent("calendar", palette.isDark);
  return StyleSheet.create({
    root: { flex: 1, backgroundColor: palette.bg },
    colHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 8,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      backgroundColor: palette.surface,
    },
    colHeaderCell: { flex: 1, alignItems: "center", gap: 3 },
    colWeekday: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "700",
      letterSpacing: 0.6,
      textTransform: "uppercase",
      color: palette.fgMuted,
    },
    colTodayText: { color: calendarAccent.fg, fontWeight: "800" },
    colDayCircle: {
      width: 26,
      height: 26,
      borderRadius: 13,
      alignItems: "center",
      justifyContent: "center",
    },
    colDayCircleToday: { backgroundColor: calendarAccent.fg },
    colDayNum: { fontSize: 12, fontWeight: "700", color: palette.fg, ...TABULAR_NUMS },
    colDayNumToday: { color: palette.accentFg, fontWeight: "800" },
    allDayStrip: {
      flexDirection: "row",
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      backgroundColor: palette.bgSecondary,
      paddingVertical: 7,
      paddingRight: 8,
    },
    allDayGutter: { alignItems: "center", justifyContent: "center" },
    allDayLabel: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 0.8,
      color: palette.fgMuted,
    },
    allDayCols: { flex: 1, flexDirection: "row", gap: 4 },
    allDayCol: { flex: 1, gap: 4 },
    allDayPill: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderLeftWidth: 3.5,
      borderLeftColor: calendarAccent.fg,
      borderRadius: 8,
      paddingHorizontal: 8,
      paddingVertical: 4,
    },
    allDayPillOverlay: { borderLeftColor: palette.fgSubtle, backgroundColor: palette.bgSecondary },
    allDayPillText: { fontSize: 11.5, fontWeight: "700", color: palette.fg },
    scrollContent: { paddingBottom: 120 },
    gridRow: { flexDirection: "row" },
    gutterHour: { justifyContent: "flex-start", paddingRight: 8, alignItems: "flex-end" },
    gutterText: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "700",
      color: palette.fgSubtle,
      marginTop: -6,
      ...TABULAR_NUMS,
    },
    dayColumn: {
      flex: 1,
      borderLeftWidth: 1,
      borderLeftColor: palette.border,
      position: "relative",
    },
    hourSlot: {
      borderTopWidth: 1,
      borderTopColor: palette.border,
    },
    nowLineWrap: {
      position: "absolute",
      left: -4,
      right: 0,
      flexDirection: "row",
      alignItems: "center",
      zIndex: 15,
    },
    nowDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: palette.danger,
    },
    nowLine: {
      flex: 1,
      height: 1.5,
      backgroundColor: palette.danger,
    },
    eventBlock: {
      position: "absolute",
      flexDirection: "row",
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderTopColor: palette.isDark ? "rgba(255,255,255,0.10)" : palette.border,
      borderRadius: 10,
      overflow: "hidden",
      zIndex: 10,
    },
    eventBlockOverlay: {
      backgroundColor: palette.bgSecondary,
    },
    accentBar: {
      width: 4,
      height: "100%",
      backgroundColor: calendarAccent.fg,
    },
    blockBody: {
      flex: 1,
      paddingHorizontal: 8,
      paddingVertical: 5,
      gap: 2,
    },
    blockTitleRow: { flexDirection: "row", alignItems: "center", gap: 4 },
    blockTitle: { flex: 1, fontSize: 12, fontWeight: "700", color: palette.fg },
    blockTitleCompact: { fontSize: 10.5 },
    blockMeta: { fontSize: 10.5, color: palette.fgMuted, ...TABULAR_NUMS },
  });
}
