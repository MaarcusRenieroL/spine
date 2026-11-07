import { Pressable, StyleSheet, Text, View } from "react-native";
import { useThemedStyles } from "../../theme/bw";

export type BulkAction = {
  key: string;
  label: string;
  onPress: () => void;
  /** Destructive actions render in `palette.danger` and must be pre-confirmed by the caller. */
  destructive?: boolean;
  disabled?: boolean;
};

/**
 * Sticky action bar shown while selection mode is active.
 *
 * Deliberately not a modal: the user must still see the rows they are acting
 * on. It sits above the bottom dock (`BOTTOM_DOCK_CLEARANCE`) so it never
 * covers the tab bar.
 */
export function BulkActionBar({
  count,
  actions,
  onExit,
  noun = "item",
}: {
  count: number;
  actions: readonly BulkAction[];
  onExit: () => void;
  noun?: string;
}) {
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.bar} accessibilityRole="toolbar" accessibilityLabel={`${count} selected`}>
      <Pressable
        onPress={onExit}
        hitSlop={8}
        accessibilityRole="button"
        accessibilityLabel="Exit selection mode"
        style={styles.exit}
      >
        <Text style={styles.exitText}>✕</Text>
      </Pressable>

      <Text style={styles.count} numberOfLines={1}>
        {count} {noun}
        {count === 1 ? "" : "s"} selected
      </Text>

      <View style={styles.actions}>
        {actions.map((action) => (
          <Pressable
            key={action.key}
            onPress={action.onPress}
            hitSlop={8}
            disabled={action.disabled || count === 0}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            accessibilityState={{ disabled: action.disabled || count === 0 }}
            style={[styles.action, action.destructive && styles.actionDestructive]}
          >
            <Text
              numberOfLines={1}
              style={[styles.actionText, action.destructive && styles.actionTextDestructive]}
            >
              {action.label}
            </Text>
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const createStyles = (palette: {
  bg: string;
  fg: string;
  fgMuted: string;
  border: string;
  card: string;
  danger: string;
  accent: string;
  accentFg: string;
}) =>
  StyleSheet.create({
    bar: {
      position: "absolute",
      left: 12,
      right: 12,
      bottom: 104,
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.card,
      shadowColor: "#000",
      shadowOpacity: 0.22,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 8,
    },
    exit: {
      width: 28,
      height: 28,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: palette.bg,
    },
    exitText: {
      color: palette.fgMuted,
      fontSize: 13,
      fontWeight: "600",
    },
    count: {
      flex: 1,
      color: palette.fg,
      fontSize: 13.5,
      fontWeight: "600",
    },
    actions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
    },
    action: {
      paddingHorizontal: 11,
      paddingVertical: 8,
      borderRadius: 9,
      backgroundColor: palette.accent,
    },
    actionDestructive: {
      backgroundColor: "transparent",
      borderWidth: 1,
      borderColor: palette.danger,
    },
    actionText: {
      color: palette.accentFg,
      fontSize: 13,
      fontWeight: "600",
      maxWidth: 96,
    },
    actionTextDestructive: {
      color: palette.danger,
    },
  });
