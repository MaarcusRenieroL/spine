import { StyleSheet, Text, View } from "react-native";
import { useThemePalette } from "../../theme/bw";

export type BadgeTone = "default" | "accent" | "success" | "warning" | "danger";

export function Badge({
  label,
  inverted = false,
  tone = "default",
}: {
  label: string;
  inverted?: boolean;
  tone?: BadgeTone;
}) {
  const palette = useThemePalette();

  const toneColors = (() => {
    if (inverted) {
      return {
        borderColor: palette.invertedBg,
        backgroundColor: palette.invertedBg,
        color: palette.invertedFg,
      };
    }
    switch (tone) {
      case "accent":
        return {
          borderColor: palette.isDark ? "rgba(52, 211, 153, 0.32)" : palette.accent,
          backgroundColor: palette.isDark ? "rgba(52, 211, 153, 0.14)" : palette.elevated,
          color: palette.isDark ? palette.accent : palette.fg,
        };
      case "success":
        return {
          borderColor: "rgba(34, 197, 94, 0.32)",
          backgroundColor: "rgba(34, 197, 94, 0.14)",
          color: palette.success,
        };
      case "warning":
        return {
          borderColor: "rgba(245, 158, 11, 0.32)",
          backgroundColor: "rgba(245, 158, 11, 0.14)",
          color: palette.warning,
        };
      case "danger":
        return {
          borderColor: "rgba(239, 68, 68, 0.35)",
          backgroundColor: palette.dangerSurface,
          color: palette.danger,
        };
      default:
        return {
          borderColor: palette.borderStrong,
          backgroundColor: palette.elevated,
          color: palette.fg,
        };
    }
  })();

  return (
    <View
      style={[
        styles.badge,
        {
          borderColor: toneColors.borderColor,
          backgroundColor: toneColors.backgroundColor,
        },
      ]}
    >
      <Text style={[styles.text, { color: toneColors.color }]}>{label}</Text>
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
    borderRadius: 999,
    paddingHorizontal: 9,
    paddingVertical: 3,
    alignSelf: "flex-start",
  },
  text: { fontSize: 11, fontWeight: "700", letterSpacing: 0.4 },
  separator: { height: 1 },
});
