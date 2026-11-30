import { type HeatmapCell, parseDateString } from "@spine/core";
import { useRef, useState } from "react";
import { Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function cellColor(cell: HeatmapCell, palette: ThemePalette): string {
  if (cell.status === "RELAPSED") return palette.danger;
  switch (cell.level) {
    case 4:
      return palette.fg;
    case 3:
      return "#3F3F46";
    case 2:
      return "#71717A";
    case 1:
      return "#D4D4D8";
    default:
      return palette.surfaceAlt;
  }
}

function formatCellStatus(cell: HeatmapCell, unit?: string | null): string {
  if (!cell.status) return "No check-in";
  if (cell.status === "COMPLETED") {
    return cell.value !== null && unit ? `Completed · ${cell.value} ${unit}` : "Completed";
  }
  if (cell.status === "PARTIAL") {
    return cell.value !== null && unit ? `Partial · ${cell.value} ${unit}` : "Partial";
  }
  if (cell.status === "SKIPPED") return "Skipped (grace day)";
  if (cell.status === "RELAPSED") return "Relapsed";
  return cell.status;
}

export function HabitHeatmap({
  cells,
  cellSize = 12,
  gap = 4,
  unit = null,
}: {
  cells: HeatmapCell[];
  cellSize?: number;
  gap?: number;
  unit?: string | null;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const scrollRef = useRef<ScrollView>(null);
  const [selectedDate, setSelectedDate] = useState<string | null>(null);

  const columns: HeatmapCell[][] = [];
  for (let i = 0; i < cells.length; i += 7) {
    columns.push(cells.slice(i, i + 7));
  }

  const colWidth = cellSize + gap;
  const monthMarkers: Array<{ colIdx: number; label: string }> = [];
  let prevMonth = -1;
  for (let cIdx = 0; cIdx < columns.length; cIdx += 1) {
    const firstDate = columns[cIdx]?.[0]?.date;
    if (!firstDate) continue;
    const month = parseDateString(firstDate).getMonth();
    if (month !== prevMonth) {
      const label = MONTHS[month];
      if (label) {
        monthMarkers.push({ colIdx: cIdx, label });
      }
      prevMonth = month;
    }
  }

  const selectedCell = selectedDate ? (cells.find((c) => c.date === selectedDate) ?? null) : null;

  return (
    <View style={styles.wrapper}>
      <View style={styles.bodyRow}>
        <View style={[styles.weekdayCol, { paddingTop: 18, gap }]}>
          {[
            { row: 0, lbl: "" },
            { row: 1, lbl: "M" },
            { row: 2, lbl: "" },
            { row: 3, lbl: "W" },
            { row: 4, lbl: "" },
            { row: 5, lbl: "F" },
            { row: 6, lbl: "" },
          ].map(({ row, lbl }) => (
            <View key={`wd-row-${row}`} style={{ height: cellSize, justifyContent: "center" }}>
              <RNText style={styles.axisLabel}>{lbl}</RNText>
            </View>
          ))}
        </View>

        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          onContentSizeChange={() => scrollRef.current?.scrollToEnd({ animated: false })}
          contentContainerStyle={styles.scrollContent}
        >
          <View style={styles.gridBlock}>
            <View style={[styles.monthRow, { width: columns.length * colWidth }]}>
              {monthMarkers.map((m) => (
                <RNText
                  key={`${m.colIdx}-${m.label}`}
                  style={[styles.monthLabel, { left: m.colIdx * colWidth }]}
                >
                  {m.label}
                </RNText>
              ))}
            </View>

            <View style={[styles.grid, { gap }]}>
              {columns.map((col, colIdx) => (
                <View key={`col-${col[0]?.date ?? colIdx}`} style={{ gap }}>
                  {col.map((cell) => {
                    const isSelected = cell.date === selectedDate;
                    return (
                      <Pressable
                        key={cell.date}
                        onPress={() =>
                          setSelectedDate((prev) => (prev === cell.date ? null : cell.date))
                        }
                        style={[
                          styles.cell,
                          {
                            width: cellSize,
                            height: cellSize,
                            borderRadius: Math.max(3, Math.round(cellSize * 0.28)),
                            backgroundColor: cellColor(cell, palette),
                          },
                          isSelected && styles.cellSelected,
                        ]}
                      />
                    );
                  })}
                </View>
              ))}
            </View>
          </View>
        </ScrollView>
      </View>

      {selectedCell ? (
        <View style={styles.readoutBar}>
          <RNText style={styles.readoutDate}>{selectedCell.date}</RNText>
          <RNText style={styles.readoutStatus}>{formatCellStatus(selectedCell, unit)}</RNText>
        </View>
      ) : (
        <View style={styles.legendRow}>
          <RNText style={styles.legendText}>Tap any square for details</RNText>
          <View style={styles.legendSpacer} />
          <RNText style={styles.legendText}>Less</RNText>
          {[0, 1, 2, 3, 4].map((lvl) => (
            <View
              key={lvl}
              style={[
                styles.legendBox,
                {
                  backgroundColor: cellColor(
                    {
                      date: "",
                      level: lvl as 0 | 1 | 2 | 3 | 4,
                      status: null,
                      value: null,
                    },
                    palette,
                  ),
                },
              ]}
            />
          ))}
          <RNText style={styles.legendText}>More</RNText>
          <View style={[styles.legendBox, { backgroundColor: palette.danger, marginLeft: 4 }]} />
        </View>
      )}
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    wrapper: { gap: 10 },
    bodyRow: { flexDirection: "row", alignItems: "flex-start", gap: 6 },
    weekdayCol: { width: 14, alignItems: "center" },
    axisLabel: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      color: palette.fgMuted,
      fontWeight: "600",
    },
    scrollContent: { paddingRight: 4 },
    gridBlock: { gap: 4 },
    monthRow: { height: 14, position: "relative" },
    monthLabel: {
      position: "absolute",
      top: 0,
      fontSize: 10,
      color: palette.fgMuted,
      fontWeight: "600",
    },
    grid: {
      flexDirection: "row",
      alignItems: "flex-start",
      paddingVertical: 2,
    },
    cell: {
      borderWidth: 0.5,
      borderColor: "rgba(9, 9, 11, 0.06)",
    },
    cellSelected: {
      borderWidth: 2,
      borderColor: palette.fg,
    },
    readoutBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      backgroundColor: palette.surfaceAlt,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 6,
    },
    readoutDate: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "700",
      color: palette.fg,
    },
    readoutStatus: {
      fontSize: 12,
      fontWeight: "600",
      color: palette.fgMuted,
    },
    legendRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
    },
    legendText: {
      fontSize: 11,
      color: palette.fgMuted,
    },
    legendBox: {
      width: 10,
      height: 10,
      borderRadius: 2,
    },
    legendSpacer: { flex: 1 },
  });
