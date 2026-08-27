import { useRef } from "react";
import { ActivityIndicator, Animated, Pressable, StyleSheet, Text } from "react-native";
import { BW } from "../../theme/bw";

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
  const scale = useRef(new Animated.Value(1)).current;
  const isDisabled = disabled || loading;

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
          variant === "default" && styles.default,
          variant === "secondary" && styles.secondary,
          variant === "outline" && styles.outline,
          variant === "ghost" && styles.ghost,
          pressed && !isDisabled && styles.pressed,
          loading && styles.loading,
          !loading && disabled && styles.disabled,
        ]}
      >
        {loading ? (
          <ActivityIndicator size="small" color={variant === "default" ? BW.invertedFg : BW.fg} />
        ) : null}
        <Text
          style={[
            styles.text,
            size === "sm" && styles.textSm,
            variant === "default" ? styles.textInverted : styles.textDefault,
          ]}
        >
          {label}
        </Text>
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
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
  default: { backgroundColor: BW.invertedBg, borderColor: BW.invertedBg },
  secondary: { backgroundColor: BW.surfaceAlt, borderColor: BW.surfaceAlt },
  outline: { backgroundColor: BW.surface, borderColor: BW.borderStrong },
  ghost: { backgroundColor: "transparent", borderColor: "transparent", height: 40 },
  pressed: { opacity: 0.72 },
  loading: { opacity: 0.75 },
  disabled: { opacity: 0.35 },
  text: { fontSize: 15, fontWeight: "600" },
  textSm: { fontSize: 13 },
  textInverted: { color: BW.invertedFg },
  textDefault: { color: BW.fg },
});
