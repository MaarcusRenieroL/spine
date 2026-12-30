import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

export type TableDensity = "compact" | "comfortable";

export interface DataColumn<T> {
  key: string;
  label: string;
  /** Fixed pixel width. Omit on exactly one column to let it flex. */
  width?: number;
  align?: "left" | "right" | "center";
  sortable?: boolean;
  render: (row: T) => ReactNode;
}

export interface TableSort {
  key: string;
  dir: "asc" | "desc";
}

/** Renders a plain table cell string with the table's typography. */
export function CellText({
  children,
  muted = false,
  mono = false,
  strike = false,
  color,
}: {
  children: ReactNode;
  muted?: boolean;
  mono?: boolean;
  strike?: boolean;
  color?: string;
}) {
  const palette = useThemePalette();
  return (
    <RNText
      numberOfLines={1}
      style={[
        {
          fontSize: 13.5,
          fontWeight: "600",
          color: color ?? (muted ? palette.fgMuted : palette.fg),
        },
        mono && { fontFamily: MONO_FONT, fontSize: 12, ...TABULAR_NUMS },
        strike && { textDecorationLine: "line-through" },
      ]}
    >
      {children}
    </RNText>
  );
}

/**
 * Phone-first data table: a header row with sortable columns, zebra rows,
 * a density toggle and a row-count footer.
 */
export function DataTable<T>({
  title,
  rows,
  columns,
  rowKey,
  onRowPress,
  density,
  onDensityChange,
  sort,
  onSortChange,
  emptyLabel = "Nothing here yet.",
}: {
  title?: string;
  rows: readonly T[];
  columns: readonly DataColumn<T>[];
  rowKey: (row: T) => string;
  onRowPress?: (row: T) => void;
  density: TableDensity;
  onDensityChange?: (next: TableDensity) => void;
  sort?: TableSort;
  onSortChange?: (next: TableSort) => void;
  emptyLabel?: string;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const rowPad = density === "compact" ? 8 : 14;

  return (
    <View style={styles.wrap}>
      <View style={styles.toolbar}>
        <RNText style={styles.title}>{title ?? "Records"}</RNText>
        {onDensityChange ? (
          <View style={styles.densityGroup}>
            {(["compact", "comfortable"] as const).map((d) => (
              <Pressable
                key={d}
                onPress={() => onDensityChange(d)}
                accessibilityLabel={`${d} rows`}
                style={[styles.densityBtn, density === d && styles.densityBtnActive]}
              >
                <Ionicons
                  name={d === "compact" ? "reorder-four-outline" : "reorder-three-outline"}
                  size={16}
                  color={density === d ? palette.accentFg : palette.fgMuted}
                />
              </Pressable>
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.headerRow}>
        {columns.map((col) => {
          const active = sort?.key === col.key;
          const content = (
            <View style={[styles.headerCell, alignStyle(col.align)]}>
              <RNText style={[styles.headerText, active && { color: palette.accent }]}>
                {col.label}
              </RNText>
              {col.sortable && active ? (
                <Ionicons
                  name={sort?.dir === "asc" ? "arrow-up" : "arrow-down"}
                  size={11}
                  color={palette.accent}
                />
              ) : null}
            </View>
          );
          return (
            <View key={col.key} style={cellSizing(col)}>
              {col.sortable && onSortChange ? (
                <Pressable
                  onPress={() =>
                    onSortChange({
                      key: col.key,
                      dir: active && sort?.dir === "desc" ? "asc" : "desc",
                    })
                  }
                >
                  {content}
                </Pressable>
              ) : (
                content
              )}
            </View>
          );
        })}
      </View>

      {rows.length === 0 ? (
        <View style={styles.empty}>
          <Ionicons name="file-tray-outline" size={22} color={palette.fgSubtle} />
          <RNText style={styles.emptyText}>{emptyLabel}</RNText>
        </View>
      ) : (
        rows.map((row, idx) => (
          <Pressable
            key={rowKey(row)}
            disabled={!onRowPress}
            onPress={() => onRowPress?.(row)}
            style={({ pressed }) => [
              styles.row,
              { paddingVertical: rowPad },
              idx % 2 === 1 && styles.rowZebra,
              pressed && styles.rowPressed,
            ]}
          >
            {columns.map((col) => (
              <View key={col.key} style={[cellSizing(col), alignStyle(col.align)]}>
                {col.render(row)}
              </View>
            ))}
          </Pressable>
        ))
      )}

      <View style={styles.footer}>
        <RNText style={[styles.footerText, TABULAR_NUMS]}>
          {rows.length} {rows.length === 1 ? "record" : "records"}
        </RNText>
      </View>
    </View>
  );
}

function cellSizing<T>(col: DataColumn<T>) {
  return col.width ? { width: col.width } : { flex: 1, minWidth: 0 };
}

function alignStyle(align: DataColumn<unknown>["align"]) {
  if (align === "right")
    return { alignItems: "flex-end" as const, justifyContent: "flex-end" as const };
  if (align === "center")
    return { alignItems: "center" as const, justifyContent: "center" as const };
  return { alignItems: "flex-start" as const };
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    wrap: {
      borderRadius: 20,
      borderWidth: 1,
      borderColor: palette.border,
      borderTopColor: palette.isDark ? "rgba(255,255,255,0.08)" : palette.border,
      backgroundColor: palette.surface,
      overflow: "hidden",
    },
    toolbar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
    },
    title: { fontSize: 15, fontWeight: "800", letterSpacing: -0.2, color: palette.fg },
    densityGroup: {
      flexDirection: "row",
      padding: 3,
      gap: 2,
      borderRadius: 11,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
    },
    densityBtn: {
      width: 32,
      height: 26,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    densityBtnActive: { backgroundColor: palette.accent },
    headerRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 16,
      paddingVertical: 9,
      backgroundColor: palette.bgSecondary,
      borderTopWidth: 1,
      borderBottomWidth: 1,
      borderColor: palette.border,
    },
    headerCell: { flexDirection: "row", alignItems: "center", gap: 4 },
    headerText: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 0.9,
      textTransform: "uppercase",
      color: palette.fgMuted,
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingHorizontal: 16,
    },
    rowZebra: { backgroundColor: palette.isDark ? "rgba(255,255,255,0.025)" : palette.bgSecondary },
    rowPressed: { backgroundColor: palette.surfaceAlt },
    empty: { alignItems: "center", gap: 8, paddingVertical: 28 },
    emptyText: { fontSize: 13, color: palette.fgMuted },
    footer: {
      paddingHorizontal: 16,
      paddingVertical: 10,
      borderTopWidth: 1,
      borderTopColor: palette.border,
    },
    footerText: { fontFamily: MONO_FONT, fontSize: 11, color: palette.fgSubtle },
  });
