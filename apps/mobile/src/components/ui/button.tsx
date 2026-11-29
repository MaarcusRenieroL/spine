import { useRef } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text } from "react-native";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

export type ButtonVariant = "default" | "secondary" | "outline" | "ghost";
export type ButtonSize = "default" | "sm";

export function Button({
  label,
  onPress,
  variant = "default",
  size = "default",
  disabled = false,
  loading = false,
}: {
  label: string;
  onPress: () => void;
  variant?: ButtonVariant;
  size?: ButtonSize;
  disabled?: boolean;
  loading?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const scale = useRef(new Animated.Value(1)).current;
  const isDisabled = disabled || loading;

  const containerVariantStyle =
    variant === "default"
      ? { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg }
      : variant === "secondary"
        ? { backgroundColor: palette.elevated, borderColor: palette.border }
        : variant === "outline"
          ? { backgroundColor: palette.card, borderColor: palette.borderStrong }
          : undefined;

  return (
    <Animated.View style={{ transform: [{ scale }] }}>
      <Pressable
        onPress={onPress}
        disabled={isDisabled}
        onPressIn={() => {
          if (isDisabled) return;
          Animated.spring(scale, {
            toValue: 0.97,
            tension: 220,
            friction: 20,
            useNativeDriver: true,
          }).start();
        }}
        onPressOut={() => {
          Animated.spring(scale, {
            toValue: 1,
            tension: 200,
            friction: 16,
            useNativeDriver: true,
          }).start();
        }}
        style={({ pressed }) => [
          styles.base,
          size === "sm" && styles.sm,
          variant === "ghost" && styles.ghost,
          containerVariantStyle,
          pressed && !isDisabled && styles.pressed,
          loading && styles.loading,
          !loading && disabled && styles.disabled,
        ]}
      >
        {loading ? (
          <ActivityIndicator
            size="small"
            color={variant === "default" ? palette.invertedFg : palette.fg}
          />
        ) : null}
        <Text
          style={[
            styles.text,
            size === "sm" && styles.textSm,
            { color: variant === "default" ? palette.invertedFg : palette.fg },
          ]}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    base: {
      height: 48,
      borderRadius: 12,
      paddingHorizontal: 18,
      flexDirection: "row",
      gap: 8,
      alignItems: "center",
      justifyContent: "center",
      borderWidth: 1,
    },
    sm: {
      height: 36,
      paddingHorizontal: 12,
      borderRadius: 9,
    },
    default: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    secondary: { backgroundColor: palette.surfaceAlt, borderColor: palette.surfaceAlt },
    outline: { backgroundColor: palette.surface, borderColor: palette.borderStrong },
    ghost: { backgroundColor: "transparent", borderColor: "transparent", height: 40 },
    pressed: { opacity: 0.72 },
    loading: { opacity: 0.75 },
    disabled: { opacity: 0.35 },
    text: { fontSize: 15, fontWeight: "600" },
    textSm: { fontSize: 13 },
    textInverted: { color: palette.invertedFg },
    textDefault: { color: palette.fg },
  });
