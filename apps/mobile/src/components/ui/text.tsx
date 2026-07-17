import { Text as RNText, StyleSheet, type TextProps } from "react-native";
import { BW, MONO_FONT } from "../../theme/bw";

export type UiTextVariant = "default" | "title" | "subtitle" | "muted" | "caption" | "mono";

export function Text({
  variant = "default",
  style,
  ...props
}: TextProps & { variant?: UiTextVariant }) {
  return <RNText {...props} style={[styles.base, styles[variant], style]} />;
}

const styles = StyleSheet.create({
  base: { color: BW.fg, fontSize: 15 },
  default: {},
  title: { fontSize: 24, fontWeight: "700", letterSpacing: -0.5 },
  subtitle: { fontSize: 16, fontWeight: "600", letterSpacing: -0.2 },
  muted: { color: BW.fgMuted, fontSize: 14, lineHeight: 20 },
  caption: { color: BW.fgSubtle, fontSize: 12 },
  mono: { fontFamily: MONO_FONT, fontSize: 13 },
});
