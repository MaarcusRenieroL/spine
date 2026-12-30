import { Ionicons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { animateLayout } from "../components/motion";
import { OnboardingProgressBar } from "../components/onboarding/onboarding-progress-bar";
import { NavHeader, Screen, SectionLabel } from "../components/primitives";
import { Button, Text } from "../components/ui";
import {
  ONBOARDING_GOALS,
  type OnboardingGoalId,
  getRecommendedModulesForGoals,
} from "../lib/onboarding-catalog";
import { useAuthStore } from "../state/auth-store";
import { useOnboardingStore } from "../state/onboarding-store";
import { useThemeStore } from "../state/theme-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { FONT_PRESETS, type FontId } from "../theme/fonts";
import type { ThemeId, ThemePalette } from "../theme/themes";

const FOCUS_TARGETS = [25, 50, 90] as const;

const QUICK_THEMES: readonly { id: ThemeId; label: string }[] = [
  { id: "monochrome-light", label: "Light" },
  { id: "monochrome-dark", label: "Dark" },
  { id: "catppuccin-mocha", label: "Mocha" },
  { id: "nord", label: "Nord" },
];

export function RhythmSetupScreen() {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const router = useRouter();

  const onboardingStep = useAuthStore((s) => s.onboardingStep);
  const completeRhythmOnboarding = useAuthStore((s) => s.completeRhythmOnboarding);

  const storedGoals = useOnboardingStore((s) => s.selectedGoals);
  const storedFocusMinutes = useOnboardingStore((s) => s.preferredFocusMinutes);
  const setSelectedGoals = useOnboardingStore((s) => s.setSelectedGoals);
  const setPreferredFocusMinutes = useOnboardingStore((s) => s.setPreferredFocusMinutes);

  const themeId = useThemeStore((s) => s.themeId);
  const fontId = useThemeStore((s) => s.fontId);
  const setTheme = useThemeStore((s) => s.setTheme);
  const setFont = useThemeStore((s) => s.setFont);

  const [goals, setGoals] = useState<string[]>(
    storedGoals.length > 0 ? storedGoals : ["deep_work", "habits_health"],
  );
  const [focusMinutes, setFocusMinutes] = useState<number>(storedFocusMinutes || 25);

  const isReplay = onboardingStep === null;

  function toggleGoal(goalId: OnboardingGoalId) {
    animateLayout();
    setGoals((prev) =>
      prev.includes(goalId) ? prev.filter((id) => id !== goalId) : [...prev, goalId],
    );
  }

  async function handleContinue() {
    await setSelectedGoals(goals);
    await setPreferredFocusMinutes(focusMinutes);
    const recommended = getRecommendedModulesForGoals(goals);
    if (isReplay) {
      router.replace("/setup/modules");
      return;
    }
    completeRhythmOnboarding(recommended);
  }

  return (
    <Screen
      header={<NavHeader title="Your Rhythm" onBack={isReplay ? () => router.back() : undefined} />}
      footer={
        <Button
          label={isReplay ? "Save & Choose Modules" : "Continue"}
          variant="accent"
          disabled={goals.length === 0}
          onPress={() => void handleContinue()}
        />
      }
    >
      <OnboardingProgressBar step={5} totalSteps={6} label="Personalize" />

      <View style={styles.intro}>
        <Text variant="title">What do you want Spine to power?</Text>
        <Text variant="muted">
          Pick your focus areas so we pre-select the right modules and calibrate your daily rhythm.
        </Text>
      </View>

      <SectionLabel label="Focus Areas" />
      <View style={styles.goalGrid}>
        {ONBOARDING_GOALS.map((goal) => {
          const selected = goals.includes(goal.id);
          return (
            <Pressable
              key={goal.id}
              onPress={() => toggleGoal(goal.id)}
              style={[styles.goalCard, selected && styles.goalCardSelected]}
            >
              <View style={styles.goalHeader}>
                <View style={[styles.goalIconWrap, selected && styles.goalIconWrapSelected]}>
                  <Ionicons
                    name={goal.icon as keyof typeof Ionicons.glyphMap}
                    size={18}
                    color={selected ? palette.invertedFg : palette.fg}
                  />
                </View>
                <View style={[styles.checkCircle, selected && styles.checkCircleSelected]}>
                  {selected ? (
                    <Ionicons name="checkmark" size={12} color={palette.invertedFg} />
                  ) : null}
                </View>
              </View>
              <Text style={styles.goalTitle}>{goal.title}</Text>
              <Text style={styles.goalSub}>{goal.subtitle}</Text>
            </Pressable>
          );
        })}
      </View>

      <SectionLabel label="Daily Deep Focus Target" />
      <View style={styles.pillRow}>
        {FOCUS_TARGETS.map((mins) => {
          const active = focusMinutes === mins;
          return (
            <Pressable
              key={mins}
              onPress={() => setFocusMinutes(mins)}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>{mins} min</Text>
            </Pressable>
          );
        })}
      </View>

      <SectionLabel label="Theme & Typography" />
      <View style={styles.pillRow}>
        {QUICK_THEMES.map((t) => {
          const active = themeId === t.id;
          return (
            <Pressable
              key={t.id}
              onPress={() => void setTheme(t.id)}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>{t.label}</Text>
            </Pressable>
          );
        })}
      </View>

      <View style={[styles.pillRow, styles.fontRow]}>
        {(Object.keys(FONT_PRESETS) as FontId[]).map((id) => {
          const active = fontId === id;
          return (
            <Pressable
              key={id}
              onPress={() => void setFont(id)}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {FONT_PRESETS[id].name}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    intro: {
      gap: 6,
      marginBottom: 18,
    },
    goalGrid: {
      gap: 10,
      marginBottom: 18,
    },
    goalCard: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      padding: 14,
      gap: 6,
    },
    goalCardSelected: {
      borderColor: palette.accent,
      backgroundColor: palette.bg,
    },
    goalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 2,
    },
    goalIconWrap: {
      width: 32,
      height: 32,
      borderRadius: 9,
      backgroundColor: palette.bg,
      borderWidth: 1,
      borderColor: palette.border,
      alignItems: "center",
      justifyContent: "center",
    },
    goalIconWrapSelected: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    checkCircle: {
      width: 20,
      height: 20,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      alignItems: "center",
      justifyContent: "center",
    },
    checkCircleSelected: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    goalTitle: {
      color: palette.fg,
      fontSize: 15,
      fontWeight: "600",
    },
    goalSub: {
      color: palette.fgMuted,
      fontSize: 13,
      lineHeight: 18,
    },
    pillRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 8,
      marginBottom: 16,
    },
    fontRow: {
      marginTop: -6,
    },
    pill: {
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 8,
      backgroundColor: palette.surface,
    },
    pillActive: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    pillText: {
      color: palette.fg,
      fontSize: 13,
      fontWeight: "600",
    },
    pillTextActive: {
      color: palette.invertedFg,
    },
  });
