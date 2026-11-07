import { Pressable, StyleSheet, Text, View } from "react-native";
import { useThemedStyles } from "../../theme/bw";

/**
 * Selection checkbox used by bulk mode.
 *
 * Draws at 22×22 but exposes a ≥44×44 touch target via `hitSlop`, matching the
 * target-size rule the rest of the app follows (see UI bug #10). Exposed to
 * screen readers as a toggle button with its state in the accessibility value.
 */
export function SelectionCheckbox({
  selected,
  onToggle,
  label,
  partiallySelected = false,
}: {
  selected: boolean;
  onToggle: () => void;
  label: string;
  partiallySelected?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const filled = selected || partiallySelected;

  return (
    <Pressable
      onPress={onToggle}
      hitSlop={12}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={label}
      accessibilityHint={selected ? "Deselects this row" : "Selects this row"}
      style={styles.target}
    >
      <View style={[styles.box, filled && styles.boxChecked]}>
        {filled && !partiallySelected ? <Text style={styles.mark}>✓</Text> : null}
        {partiallySelected ? <View style={styles.dash} /> : null}
      </View>
    </Pressable>
  );
}

const createStyles = (palette: {
  accent: string;
  accentFg: string;
  border: string;
  borderStrong: string;
  surface: string;
}) =>
  StyleSheet.create({
    target: {
      paddingVertical: 11,
      paddingRight: 4,
    },
    box: {
      width: 22,
      height: 22,
      borderRadius: 6,
      borderWidth: 1.5,
      borderColor: palette.borderStrong,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    boxChecked: {
      backgroundColor: palette.accent,
      borderColor: palette.accent,
    },
    mark: {
      color: palette.accentFg,
      fontSize: 13,
      fontWeight: "700",
      lineHeight: 15,
    },
    dash: {
      width: 10,
      height: 2,
      borderRadius: 1,
      backgroundColor: palette.accentFg,
    },
  });
