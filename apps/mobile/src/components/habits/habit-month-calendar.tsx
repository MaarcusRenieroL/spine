import { Ionicons } from "@expo/vector-icons";
import { type HeatmapCell, toDateString } from "@spine/core";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { monthCellColors } from "./day-cell-colors";

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function dayBgColor(cell: HeatmapCell | undefined, palette: ThemePalette): string {
  if (!cell || !cell.status) return palette.surfaceAlt;
  if (cell.status === "COMPLETED") return palette.fg;
  if (cell.status === "RELAPSED") return palette.danger;
  // PARTIAL / SKIPPED derive from the palette (see day-cell-colors.ts) so the
  // day number stays legible on both light and dark themes.
  const solved = monthCellColors(palette);
  return cell.status === "PARTIAL" ? solved.partial : solved.skipped;
}

function dayTextColor(cell: HeatmapCell | undefined, palette: ThemePalette): string {
  if (!cell || !cell.status) return palette.fg;
  if (cell.status === "SKIPPED") return palette.invertedFg;
  if (cell.status === "COMPLETED" || cell.status === "PARTIAL" || cell.status === "RELAPSED") {
    return palette.invertedFg;
  }
  return palette.fg;
}

export function HabitMonthCalendar({
  year,
  month,
  cells,
  canGoPrev = true,
  onPrevMonth,
  onNextMonth,
  onToggleDate,
}: {
  year: number;
  month: number; // 0..11
  cells: HeatmapCell[];
  /** When false, the back chevron is disabled (no earlier check-ins exist). */
  canGoPrev?: boolean;
  onPrevMonth: () => void;
  onNextMonth: () => void;
  onToggleDate: (dateStr: string) => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const todayStr = toDateString();
  const todayDate = new Date();
  const isCurrentMonth = year === todayDate.getFullYear() && month === todayDate.getMonth();

  const cellByDate = new Map(cells.map((c) => [c.date, c]));
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  // Convert JS getDay() (0=Sun..6=Sat) to Mon=0..Sun=6
  const firstDow = (new Date(year, month, 1).getDay() + 6) % 7;

  const gridSlots: Array<{ key: string; dayNum: number | null; dateStr: string | null }> = [];
  for (let i = 0; i < firstDow; i += 1) {
    gridSlots.push({ key: `pad-${i}`, dayNum: null, dateStr: null });
  }
  for (let d = 1; d <= daysInMonth; d += 1) {
    const dateStr = `${year}-${pad2(month + 1)}-${pad2(d)}`;
    gridSlots.push({ key: dateStr, dayNum: d, dateStr });
  }

  const weeks: (typeof gridSlots)[] = [];
  for (let i = 0; i < gridSlots.length; i += 7) {
    const row = gridSlots.slice(i, i + 7);
    while (row.length < 7) {
      row.push({ key: `tail-${i}-${row.length}`, dayNum: null, dateStr: null });
    }
    weeks.push(row);
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable
          disabled={!canGoPrev}
          onPress={onPrevMonth}
          hitSlop={8}
          style={[styles.navBtn, !canGoPrev && { opacity: 0.3 }]}
        >
          <Ionicons name="chevron-back" size={16} color={palette.fg} />
        </Pressable>
        <RNText style={styles.monthTitle}>
          {MONTH_NAMES[month]} {year}
        </RNText>
        <Pressable
          disabled={isCurrentMonth}
          onPress={onNextMonth}
          hitSlop={8}
          style={[styles.navBtn, isCurrentMonth && { opacity: 0.3 }]}
        >
          <Ionicons name="chevron-forward" size={16} color={palette.fg} />
        </Pressable>
      </View>

      <View style={styles.dowRow}>
        {[
          { k: "m", l: "M" },
          { k: "t1", l: "T" },
          { k: "w", l: "W" },
          { k: "t2", l: "T" },
          { k: "f", l: "F" },
          { k: "s1", l: "S" },
          { k: "s2", l: "S" },
        ].map((d) => (
          <RNText key={d.k} style={styles.dowText}>
            {d.l}
          </RNText>
        ))}
      </View>

      <View style={styles.weeksCol}>
        {weeks.map((week, wIdx) => (
          <View key={`wk-${week[0]?.key ?? wIdx}`} style={styles.weekRow}>
            {week.map((slot) => {
              if (!slot.dayNum || !slot.dateStr) {
                return <View key={slot.key} style={styles.dayCellEmpty} />;
              }
              const isFuture = slot.dateStr > todayStr;
              const isToday = slot.dateStr === todayStr;
              const cell = cellByDate.get(slot.dateStr);
              return (
                <Pressable
                  key={slot.key}
                  disabled={isFuture}
                  onPress={() => onToggleDate(slot.dateStr!)}
                  style={[
                    styles.dayCell,
                    { backgroundColor: dayBgColor(cell, palette) },
                    isToday && styles.dayCellToday,
                    isFuture && { opacity: 0.35 },
                  ]}
                >
                  <RNText style={[styles.dayNum, { color: dayTextColor(cell, palette) }]}>
                    {slot.dayNum}
                  </RNText>
                </Pressable>
              );
            })}
          </View>
        ))}
      </View>

      <RNText style={styles.hint}>Tap any past or current day to toggle completion</RNText>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { gap: 10 },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    navBtn: {
      width: 28,
      height: 28,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      alignItems: "center",
      justifyContent: "center",
    },
    monthTitle: {
      fontSize: 14,
      fontWeight: "700",
      color: palette.fg,
    },
    dowRow: {
      flexDirection: "row",
      gap: 6,
    },
    dowText: {
      flex: 1,
      textAlign: "center",
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "600",
      color: palette.fgMuted,
    },
    weeksCol: { gap: 6 },
    weekRow: { flexDirection: "row", gap: 6 },
    dayCellEmpty: { flex: 1, height: 34 },
    dayCell: {
      flex: 1,
      height: 34,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    dayCellToday: {
      borderWidth: 1.5,
      borderColor: palette.fg,
    },
    dayNum: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: "700",
    },
    hint: {
      fontSize: 11,
      color: palette.fgMuted,
      textAlign: "center",
    },
  });
