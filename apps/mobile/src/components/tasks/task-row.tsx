import { Ionicons } from "@expo/vector-icons";
import type { TaskViewItem } from "@spine/core";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { rarityForPriority, xpBountyForPriority } from "../hud";

function MetaChip({
  icon,
  label,
  color,
}: { icon: keyof typeof Ionicons.glyphMap; label: string; color: string }) {
  return (
    <View style={chipStyles.chip}>
      <Ionicons name={icon} size={11} color={color} />
      <RNText style={[chipStyles.text, { color }, TABULAR_NUMS]} numberOfLines={1}>
        {label}
      </RNText>
    </View>
  );
}

/** Quest-card style task row: rarity rail, orb checkbox, tier tag and meta chips. */
export function TaskRow({
  item,
  onToggle,
  onPress,
  onLongPress,
  selectionMode = false,
  selected = false,
  onSelectToggle,
}: {
  item: TaskViewItem;
  /** Retained for call-site compatibility; cards are spaced, not divided. */
  isLast?: boolean;
  onToggle: () => void;
  onPress: () => void;
  onLongPress?: () => void;
  /** In selection mode the orb selects instead of completing, and the card stops navigating. */
  selectionMode?: boolean;
  selected?: boolean;
  onSelectToggle?: () => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const { payload, subtasksCount, subtasksDoneCount, isBlocked, projectTitle } = item;
  const isDone = payload.status === "DONE";
  const rarity = rarityForPriority(payload.priority, palette.isDark);
  const muted = palette.fgMuted;

  const due = payload.due_date
    ? payload.due_time_hhmm
      ? `${payload.due_date} ${payload.due_time_hhmm}`
      : payload.due_date
    : null;

  return (
    <Pressable
      onPress={selectionMode ? onSelectToggle : onPress}
      onLongPress={selectionMode ? undefined : onLongPress}
      delayLongPress={320}
      style={({ pressed }) => [
        styles.card,
        selected && { borderColor: palette.accent },
        isDone && styles.cardDone,
        pressed && styles.pressed,
      ]}
      accessibilityRole={selectionMode ? "checkbox" : "button"}
      accessibilityState={selectionMode ? { checked: selected } : undefined}
      accessibilityLabel={selectionMode ? `Select ${payload.title}` : undefined}
    >
      <View style={[styles.rail, { backgroundColor: isDone ? palette.border : rarity.color }]} />

      <Pressable
        onPress={(e) => {
          e.stopPropagation();
          if (selectionMode) onSelectToggle?.();
          else onToggle();
        }}
        hitSlop={8}
        style={[
          styles.orb,
          { borderColor: rarity.color, backgroundColor: isDone ? rarity.color : rarity.glow },
          selected && { backgroundColor: palette.accent, borderColor: palette.accent },
        ]}
      >
        {selected ? (
          <Ionicons name="checkmark" size={16} color={palette.accentFg} />
        ) : isDone ? (
          <Ionicons name="checkmark" size={16} color={palette.isDark ? "#07080A" : "#FFFFFF"} />
        ) : null}
      </Pressable>

      <View style={styles.body}>
        <View style={styles.titleRow}>
          <RNText style={[styles.title, isDone && styles.titleDone]} numberOfLines={2}>
            {payload.title}
          </RNText>
        </View>

        <View style={styles.chips}>
          <View style={[styles.tier, { backgroundColor: rarity.glow, borderColor: rarity.color }]}>
            <RNText style={[styles.tierText, { color: rarity.color }]}>
              {payload.priority} · {rarity.label}
            </RNText>
          </View>
          <View
            style={[
              styles.tier,
              {
                backgroundColor: isDone ? palette.bgSecondary : "rgba(0, 240, 255, 0.12)",
                borderColor: isDone ? palette.border : palette.accent,
              },
            ]}
          >
            <RNText
              style={[
                styles.tierText,
                { color: isDone ? palette.fgMuted : palette.accent },
                TABULAR_NUMS,
              ]}
            >
              {isDone ? "✓ CLAIMED" : `+${xpBountyForPriority(payload.priority)} XP`}
            </RNText>
          </View>
          {due ? <MetaChip icon="calendar-outline" label={due} color={muted} /> : null}
          {projectTitle ? (
            <MetaChip icon="folder-outline" label={projectTitle} color={muted} />
          ) : null}
          {subtasksCount > 0 ? (
            <MetaChip
              icon="list-outline"
              label={`${subtasksDoneCount}/${subtasksCount}`}
              color={muted}
            />
          ) : null}
          {payload.estimated_mins ? (
            <MetaChip icon="time-outline" label={`${payload.estimated_mins}m`} color={muted} />
          ) : null}
          {payload.recurrence_rule !== "NONE" ? (
            <MetaChip icon="repeat-outline" label="Repeats" color={muted} />
          ) : null}
          {payload.is_blocking_task ? (
            <MetaChip icon="alarm-outline" label="Gate" color={palette.danger} />
          ) : null}
          {isBlocked ? <MetaChip icon="git-branch-outline" label="Blocked" color={muted} /> : null}
          {payload.tags.map((t) => (
            <RNText key={t} style={styles.tag}>
              #{t}
            </RNText>
          ))}
        </View>
      </View>

      {selectionMode ? null : (
        <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
      )}
    </Pressable>
  );
}

const chipStyles = StyleSheet.create({
  chip: { flexDirection: "row", alignItems: "center", gap: 3 },
  text: { fontSize: 11.5, fontWeight: "600", maxWidth: 120 },
});

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    card: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingVertical: 14,
      paddingRight: 14,
      paddingLeft: 18,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: palette.border,
      borderTopColor: palette.isDark ? "rgba(255,255,255,0.08)" : palette.border,
      backgroundColor: palette.surface,
      overflow: "hidden",
    },
    cardDone: { opacity: 0.62 },
    pressed: { opacity: 0.85, transform: [{ scale: 0.99 }] },
    rail: { position: "absolute", left: 0, top: 0, bottom: 0, width: 4 },
    orb: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 2,
      alignItems: "center",
      justifyContent: "center",
    },
    body: { flex: 1, gap: 8 },
    titleRow: { flexDirection: "row", alignItems: "center" },
    title: {
      flexShrink: 1,
      fontSize: 15.5,
      fontWeight: "700",
      letterSpacing: -0.2,
      color: palette.fg,
    },
    titleDone: { color: palette.fgMuted, textDecorationLine: "line-through" },
    chips: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 },
    tier: {
      paddingHorizontal: 8,
      paddingVertical: 2,
      borderRadius: 999,
      borderWidth: 1,
    },
    tierText: {
      fontFamily: MONO_FONT,
      fontSize: 9.5,
      fontWeight: "800",
      letterSpacing: 0.6,
      textTransform: "uppercase",
    },
    tag: { fontSize: 11.5, fontWeight: "600", color: palette.fgSubtle },
  });
