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
import { BW, MONO_FONT } from "../../theme/bw";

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
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const isSecret = Boolean(secureTextEntry);
  const showClear = clearable && typeof props.value === "string" && props.value.length > 0;

  return (
    <View style={[styles.wrap, containerStyle]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.box,
          focused && styles.boxFocused,
          error ? styles.boxError : null,
          props.multiline && styles.boxMultiline,
        ]}
      >
        {leftIcon ? <View style={styles.leftIcon}>{leftIcon}</View> : null}
        <TextInput
          placeholderTextColor={BW.fgSubtle}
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
            <Ionicons name="close-circle" size={16} color={BW.fgSubtle} />
          </Pressable>
        ) : null}
        {isSecret ? (
          <Pressable onPress={() => setRevealed((v) => !v)} hitSlop={8} style={styles.revealBtn}>
            <Text style={styles.revealText}>{revealed ? "Hide" : "Show"}</Text>
          </Pressable>
        ) : null}
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: "100%", gap: 5 },
  label: { color: BW.fgMuted, fontSize: 12.5, fontWeight: "500" },
  box: {
    flexDirection: "row",
    alignItems: "center",
    minHeight: 44,
    backgroundColor: BW.surfaceAlt,
    borderWidth: 1,
    borderColor: "transparent",
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  boxFocused: { backgroundColor: BW.surface, borderColor: BW.fg },
  boxError: { backgroundColor: BW.dangerSurface, borderColor: BW.danger },
  boxMultiline: { alignItems: "flex-start", paddingVertical: 8 },
  leftIcon: { marginRight: 8 },
  field: {
    flex: 1,
    color: BW.fg,
    paddingVertical: 10,
    fontSize: 15,
    letterSpacing: 0,
    includeFontPadding: false,
  },
  multiline: { minHeight: 84, textAlignVertical: "top", paddingVertical: 4 },
  mono: { fontFamily: MONO_FONT, fontSize: 13 },
  clearBtn: { paddingLeft: 8, paddingVertical: 6 },
  revealBtn: { paddingLeft: 10, paddingVertical: 6 },
  revealText: { color: BW.fgMuted, fontSize: 12.5, fontWeight: "600" },
  errorText: { color: BW.danger, fontSize: 12, fontWeight: "500", marginTop: 1 },
});
