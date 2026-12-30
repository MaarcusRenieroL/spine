import { StyleSheet, Text, View } from "react-native";
import { MONO_FONT, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

interface OnboardingProgressBarProps {
  step: number;
  totalSteps: number;
  label?: string;
}

export function OnboardingProgressBar({ step, totalSteps, label }: OnboardingProgressBarProps) {
  const styles = useThemedStyles(createStyles);
  const clampedStep = Math.max(1, Math.min(step, totalSteps));

  return (
    <View style={styles.wrap}>
      <View style={styles.topRow}>
        <Text style={styles.stepText}>
          STEP {clampedStep} OF {totalSteps}
        </Text>
        {label ? <Text style={styles.label}>{label}</Text> : null}
      </View>
      <View style={styles.track}>
        {Array.from({ length: totalSteps }, (_, n) => n + 1).map((stepNum) => {
          const active = stepNum <= clampedStep;
          return (
            <View
              key={`step-${stepNum}`}
              style={[styles.segment, active ? styles.segmentActive : styles.segmentInactive]}
            />
          );
        })}
      </View>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    wrap: {
      gap: 6,
      marginBottom: 12,
    },
    topRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    stepText: {
      color: palette.fgMuted,
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "600",
      letterSpacing: 0.6,
    },
    label: {
      color: palette.fgMuted,
      fontSize: 12,
      fontWeight: "500",
    },
    track: {
      flexDirection: "row",
      gap: 6,
    },
    segment: {
      flex: 1,
      height: 4,
      borderRadius: 999,
    },
    segmentActive: {
      backgroundColor: palette.accent,
      shadowColor: palette.accent,
      shadowOpacity: 0.75,
      shadowRadius: 6,
      shadowOffset: { width: 0, height: 0 },
    },
    segmentInactive: {
      backgroundColor: palette.border,
    },
  });
