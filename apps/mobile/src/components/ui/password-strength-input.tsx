import { StyleSheet, Text, View } from "react-native";
import { MONO_FONT, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { SpringScale } from "../motion";
import { Input } from "./input";

export interface PasswordRequirement {
  id: string;
  label: string;
  met: boolean;
}

export interface PasswordStrengthResult {
  score: number; // 0..5
  label: string;
  requirements: PasswordRequirement[];
}

export function evaluatePasswordStrength(password: string): PasswordStrengthResult {
  const requirements: PasswordRequirement[] = [
    { id: "len", label: "At least 8 characters", met: password.length >= 8 },
    { id: "num", label: "At least 1 number", met: /\d/.test(password) },
    { id: "lower", label: "At least 1 lowercase letter", met: /[a-z]/.test(password) },
    { id: "upper", label: "At least 1 uppercase letter", met: /[A-Z]/.test(password) },
    {
      id: "special",
      label: "At least 1 special character",
      met: /[^A-Za-z0-9]/.test(password),
    },
  ];

  const score = requirements.filter((r) => r.met).length;
  const label =
    password.length === 0
      ? "Enter a password"
      : score <= 1
        ? "Very Weak"
        : score === 2
          ? "Weak"
          : score === 3
            ? "Fair"
            : score === 4
              ? "Good"
              : "Strong";

  return { score, label, requirements };
}

export function PasswordStrengthInput({
  label,
  value,
  onChangeText,
  onBlur,
  placeholder,
  error,
}: {
  label: string;
  value: string;
  onChangeText: (text: string) => void;
  onBlur?: () => void;
  placeholder?: string;
  error?: string;
}) {
  const styles = useThemedStyles(createStyles);
  const { score, label: strengthLabel, requirements } = evaluatePasswordStrength(value);

  return (
    <View style={styles.wrap}>
      <Input
        label={label}
        value={value}
        onChangeText={onChangeText}
        onBlur={onBlur}
        placeholder={placeholder}
        secureTextEntry
        error={error}
      />

      <View style={styles.meterWrap}>
        <View style={styles.barsRow}>
          {[1, 2, 3, 4, 5].map((segment) => {
            const active = score >= segment;
            return (
              <View
                key={`seg-${segment}`}
                style={[styles.barSegment, active && styles.barSegmentActive]}
              />
            );
          })}
        </View>
        <View style={styles.metaRow}>
          <Text style={styles.strengthLabel}>{strengthLabel}</Text>
          <Text style={styles.scoreText}>{score}/5</Text>
        </View>
      </View>

      <View style={styles.checklist}>
        {requirements.map((req) => (
          <View key={req.id} style={styles.reqRow}>
            {req.met ? (
              <SpringScale initialScale={0.6}>
                <View style={[styles.checkCircle, styles.checkCircleMet]}>
                  <Text style={styles.checkIcon}>✓</Text>
                </View>
              </SpringScale>
            ) : (
              <View style={styles.checkCircle} />
            )}
            <Text style={[styles.reqText, req.met && styles.reqTextMet]}>{req.label}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    wrap: { gap: 10 },
    meterWrap: { gap: 6 },
    barsRow: { flexDirection: "row", gap: 5 },
    barSegment: {
      flex: 1,
      height: 5,
      borderRadius: 999,
      backgroundColor: palette.border,
    },
    barSegmentActive: { backgroundColor: palette.fg },
    metaRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
    },
    strengthLabel: { color: palette.fg, fontSize: 12.5, fontWeight: "600" },
    scoreText: { color: palette.fgMuted, fontFamily: MONO_FONT, fontSize: 11.5 },
    checklist: {
      backgroundColor: palette.surfaceAlt,
      borderRadius: 10,
      padding: 12,
      gap: 8,
    },
    reqRow: { flexDirection: "row", alignItems: "center", gap: 9 },
    checkCircle: {
      width: 17,
      height: 17,
      borderRadius: 999,
      borderWidth: 1.5,
      borderColor: palette.borderStrong,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: palette.surface,
    },
    checkCircleMet: {
      backgroundColor: palette.fg,
      borderColor: palette.fg,
    },
    checkIcon: { color: palette.invertedFg, fontSize: 10, fontWeight: "800" },
    reqText: { color: palette.fgMuted, fontSize: 12.5 },
    reqTextMet: { color: palette.fg, fontWeight: "500" },
  });
