import { StyleSheet, Text, View } from "react-native";
import { useThemePalette } from "../../theme/bw";

export function Badge({
  label,
  inverted = false,
}: {
  label: string;
  inverted?: boolean;
}) {
  const palette = useThemePalette();
  return (
    <View
      style={[
        styles.badge,
        {
          borderColor: inverted ? palette.invertedBg : palette.borderStrong,
          backgroundColor: inverted ? palette.invertedBg : palette.elevated,
        },
      ]}
    >
      <Text style={[styles.text, { color: inverted ? palette.invertedFg : palette.fg }]}>
        {label}
      </Text>
    </View>
  );
}

export function Separator() {
  const palette = useThemePalette();
  return <View style={[styles.separator, { backgroundColor: palette.border }]} />;
}

const styles = StyleSheet.create({
  badge: {
    borderWidth: 1,
    borderRadius: 6,
    paddingHorizontal: 7,
    paddingVertical: 2,
    alignSelf: "flex-start",
  },
  text: { fontSize: 11, fontWeight: "600", letterSpacing: 0.3 },
  separator: { height: 1 },
});
