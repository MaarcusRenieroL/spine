import { Ionicons } from "@expo/vector-icons";
import { type ReactNode, useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  type TextInputProps,
  View,
  type ViewStyle,
} from "react-native";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

export function Input({
  label,
  error,
  mono = false,
  secureTextEntry,
  leftIcon,
  clearable = false,
  onClear,
  containerStyle,
  ...props
}: TextInputProps & {
  label?: string;
  error?: string;
  mono?: boolean;
  leftIcon?: ReactNode;
  clearable?: boolean;
  onClear?: () => void;
  containerStyle?: ViewStyle;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const isSecret = Boolean(secureTextEntry);
  const showClear = clearable && typeof props.value === "string" && props.value.length > 0;

  return (
    <View style={[styles.wrap, containerStyle]}>
      {label ? <Text style={[styles.label, { color: palette.fgMuted }]}>{label}</Text> : null}
      <View
        style={[
          styles.box,
          { backgroundColor: palette.elevated, borderColor: palette.border },
          focused && { backgroundColor: palette.card, borderColor: palette.fg },
          error ? { borderColor: palette.danger } : null,
          props.multiline && styles.boxMultiline,
        ]}
      >
        {leftIcon ? <View style={styles.leftIcon}>{leftIcon}</View> : null}
        <TextInput
          placeholderTextColor={palette.fgSubtle}
          autoCapitalize="none"
          autoCorrect={false}
          numberOfLines={props.multiline ? undefined : 1}
          {...props}
          secureTextEntry={isSecret && !revealed}
          onFocus={(e) => {
            setFocused(true);
            props.onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            props.onBlur?.(e);
          }}
          style={[
            styles.field,
            { color: palette.fg },
            mono && styles.mono,
            props.multiline && styles.multiline,
            props.style,
          ]}
        />
        {showClear ? (
          <Pressable
            onPress={() => {
              onClear?.();
              props.onChangeText?.("");
            }}
            hitSlop={8}
            accessibilityLabel="Clear text"
            style={styles.clearBtn}
          >
            <Ionicons name="close-circle" size={16} color={palette.fgSubtle} />
          </Pressable>
        ) : null}
        {isSecret ? (
          <Pressable onPress={() => setRevealed((v) => !v)} hitSlop={8} style={styles.revealBtn}>
            <Text style={[styles.revealText, { color: palette.fgMuted }]}>
              {revealed ? "Hide" : "Show"}
            </Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={[styles.errorText, { color: palette.danger }]}>{error}</Text> : null}
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    wrap: { width: "100%", gap: 5 },
    label: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "500" },
    box: {
      flexDirection: "row",
      alignItems: "center",
      minHeight: 44,
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: "transparent",
      borderRadius: 10,
      paddingHorizontal: 12,
    },
    boxFocused: { backgroundColor: palette.surface, borderColor: palette.fg },
    boxError: { backgroundColor: palette.dangerSurface, borderColor: palette.danger },
    boxMultiline: { alignItems: "flex-start", paddingVertical: 8 },
    leftIcon: { marginRight: 8 },
    field: {
      flex: 1,
      color: palette.fg,
      paddingVertical: 10,
      fontSize: 15,
      letterSpacing: 0,
      includeFontPadding: false,
    },
    multiline: { minHeight: 84, textAlignVertical: "top", paddingVertical: 4 },
    mono: { fontFamily: MONO_FONT, fontSize: 13 },
    clearBtn: { paddingLeft: 8, paddingVertical: 6 },
    revealBtn: { paddingLeft: 10, paddingVertical: 6 },
    revealText: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "600" },
    errorText: { color: palette.danger, fontSize: 12, fontWeight: "500", marginTop: 1 },
  });
