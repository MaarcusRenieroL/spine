import { useState } from "react";
import { Pressable, StyleSheet, Text, TextInput, type TextInputProps, View } from "react-native";
import { BW, MONO_FONT } from "../../theme/bw";

export function Input({
  label,
  error,
  mono = false,
  secureTextEntry,
  ...props
}: TextInputProps & {
  label?: string;
  error?: string;
  mono?: boolean;
}) {
  const [focused, setFocused] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const isSecret = Boolean(secureTextEntry);

  return (
    <View style={styles.wrap}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <View
        style={[
          styles.box,
          focused && styles.boxFocused,
          error ? styles.boxError : null,
          props.multiline && styles.boxMultiline,
        ]}
      >
        <TextInput
          placeholderTextColor={BW.fgSubtle}
          autoCapitalize="none"
          autoCorrect={false}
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
  wrap: { gap: 6 },
  label: { color: BW.fgMuted, fontSize: 12.5, fontWeight: "500" },
  box: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: BW.surfaceAlt,
    borderWidth: 1,
    borderColor: "transparent",
    borderRadius: 10,
    paddingHorizontal: 12,
  },
  boxFocused: { backgroundColor: BW.surface, borderColor: BW.fg },
  boxError: { backgroundColor: BW.dangerSurface, borderColor: BW.danger },
  boxMultiline: { alignItems: "flex-start", paddingVertical: 8 },
  field: { flex: 1, color: BW.fg, paddingVertical: 11, fontSize: 15 },
  multiline: { minHeight: 88, textAlignVertical: "top", paddingVertical: 4 },
  mono: { fontFamily: MONO_FONT, fontSize: 13 },
  revealBtn: { paddingLeft: 10, paddingVertical: 6 },
  revealText: { color: BW.fgMuted, fontSize: 12.5, fontWeight: "600" },
  errorText: { color: BW.danger, fontSize: 12, fontWeight: "500", marginTop: 1 },
});
