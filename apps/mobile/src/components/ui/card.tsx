import type { ReactNode } from "react";
import { StyleSheet, View, type ViewStyle } from "react-native";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { Text } from "./text";

export type CardVariant = "default" | "elevated" | "accent";

export function Card({
  children,
  variant = "default",
  style,
}: {
  children: ReactNode;
  variant?: CardVariant;
  style?: ViewStyle;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();

  const variantStyle: ViewStyle =
    variant === "elevated"
      ? {
          backgroundColor: palette.elevated,
          borderColor: palette.borderStrong,
          shadowOpacity: palette.isDark ? 0.24 : 0.08,
          shadowRadius: 16,
          elevation: 4,
        }
      : variant === "accent"
        ? {
            backgroundColor: palette.elevated,
            borderColor: palette.accent,
            borderWidth: 1.5,
            shadowColor: palette.accent,
            shadowOpacity: palette.isDark ? 0.18 : 0.08,
            shadowRadius: 16,
            elevation: 4,
          }
        : {
            backgroundColor: palette.surface,
            borderColor: palette.border,
            borderTopColor: palette.isDark ? "rgba(255,255,255,0.08)" : palette.border,
          };

  return <View style={[styles.card, variantStyle, style]}>{children}</View>;
}

export function CardHeader({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(createStyles);
  return <View style={styles.header}>{children}</View>;
}

export function CardTitle({ children }: { children: ReactNode }) {
  return <Text variant="subtitle">{children}</Text>;
}

export function CardDescription({ children }: { children: ReactNode }) {
  return <Text variant="muted">{children}</Text>;
}

export function CardContent({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(createStyles);
  return <View style={styles.content}>{children}</View>;
}

export function CardFooter({ children }: { children: ReactNode }) {
  const styles = useThemedStyles(createStyles);
  return <View style={styles.footer}>{children}</View>;
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    card: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderTopColor: palette.isDark ? "rgba(255,255,255,0.08)" : palette.border,
      borderRadius: 20,
      padding: 18,
      gap: 14,
      shadowColor: "#000000",
      shadowOpacity: palette.isDark ? 0.28 : 0.06,
      shadowRadius: 16,
      shadowOffset: { width: 0, height: 6 },
      elevation: 3,
    },
    header: { gap: 4 },
    content: { gap: 12 },
    footer: { flexDirection: "row", alignItems: "center", gap: 10 },
  });
