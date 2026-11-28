import { Text as RNText, StyleSheet, type TextProps } from "react-native";
import { MONO_FONT, useFontFamily, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

export type UiTextVariant =
  | "default"
  | "title"
  | "subtitle"
  | "kicker"
  | "muted"
  | "caption"
  | "mono";

export function Text({
  variant = "default",
  style,
  ...props
}: TextProps & { variant?: UiTextVariant }) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const fontFamily = useFontFamily();
  const variantColor =
    variant === "muted"
      ? palette.fgMuted
      : variant === "caption" || variant === "kicker"
        ? palette.fgSubtle
        : palette.fg;
  return (
    <RNText
      {...props}
      style={[
        styles.base,
        variant !== "mono" && fontFamily ? { fontFamily } : null,
        styles[variant],
        { color: variantColor },
        style,
      ]}
    />
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    base: { color: palette.fg, fontSize: 15 },
    default: {},
    title: { fontSize: 26, fontWeight: "800", letterSpacing: -0.7, lineHeight: 31 },
    subtitle: { fontSize: 16, fontWeight: "700", letterSpacing: -0.25 },
    kicker: {
      fontSize: 10.5,
      fontWeight: "700",
      letterSpacing: 0.9,
      textTransform: "uppercase",
      color: palette.fgSubtle,
    },
    muted: { color: palette.fgMuted, fontSize: 14, lineHeight: 20 },
    caption: { color: palette.fgSubtle, fontSize: 12 },
    mono: { fontFamily: MONO_FONT, fontSize: 13 },
  });
