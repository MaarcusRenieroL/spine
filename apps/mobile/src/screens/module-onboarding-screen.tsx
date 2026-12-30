import { useRouter } from "expo-router";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { SpringScale, animateLayout } from "../components/motion";
import { OnboardingProgressBar } from "../components/onboarding/onboarding-progress-bar";
import { NavHeader, Screen, SectionLabel } from "../components/primitives";
import { Badge, Button, Text } from "../components/ui";
import { MODULE_GROUPS } from "../lib/modules";
import { getRecommendedModulesForGoals } from "../lib/onboarding-catalog";
import { useAuthStore } from "../state/auth-store";
import { useOnboardingStore } from "../state/onboarding-store";
import { useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";

const ALL_MODULE_IDS = MODULE_GROUPS.flatMap((g) => g.items.map((i) => i.id));
const STARTER_IDS = ["today", "tasks", "calendar", "habits", "knowledge", "finance"];
const MINIMAL_IDS = ["today", "tasks", "knowledge"];

export function ModuleOnboardingScreen() {
  const styles = useThemedStyles(createStyles);
  const {
    enabledModules,
    loading,
    returnRouteAfterModules,
    toggleModule,
    setEnabledModules,
    completeModuleOnboarding,
  } = useAuthStore();
  const router = useRouter();
  const selectedGoals = useOnboardingStore((s) => s.selectedGoals);
  const recommendedSet = new Set(
    selectedGoals.length > 0 ? getRecommendedModulesForGoals(selectedGoals) : [],
  );

  return (
    <Screen
      header={
        <NavHeader
          title="Personalize Spine"
          onBack={returnRouteAfterModules === "settings" ? () => router.back() : undefined}
          right={<Badge label={`${enabledModules.length} selected`} />}
        />
      }
      footer={
        <Button
          label={
            loading
              ? "Saving..."
              : returnRouteAfterModules === "settings"
                ? "Save Modules"
                : "Continue to Spine"
          }
          variant="accent"
          loading={loading}
          disabled={enabledModules.length === 0}
          onPress={() =>
            void completeModuleOnboarding().then(() =>
              router.replace(returnRouteAfterModules === "settings" ? "/settings" : "/"),
            )
          }
        />
      }
    >
      {returnRouteAfterModules !== "settings" ? (
        <OnboardingProgressBar step={6} totalSteps={6} label="Modules" />
      ) : null}
      <View style={styles.intro}>
        <Text variant="title">Choose your modules</Text>
        <Text variant="muted">
          Enable only what you want on your home screen. You can add or hide modules anytime.
        </Text>
      </View>

      <View style={styles.presets}>
        <Button
          label="Starter"
          variant="outline"
          size="sm"
          onPress={() => {
            animateLayout();
            setEnabledModules(STARTER_IDS);
          }}
        />
        <Button
          label="All Modules"
          variant="outline"
          size="sm"
          onPress={() => {
            animateLayout();
            setEnabledModules(ALL_MODULE_IDS);
          }}
        />
        <Button
          label="Minimal"
          variant="outline"
          size="sm"
          onPress={() => {
            animateLayout();
            setEnabledModules(MINIMAL_IDS);
          }}
        />
      </View>

      {MODULE_GROUPS.map((group) => (
        <View key={group.group} style={styles.groupWrap}>
          <SectionLabel label={group.group} />
          <View style={styles.listGroup}>
            {group.items.map((item, idx) => {
              const selected = enabledModules.includes(item.id);
              const isLast = idx === group.items.length - 1;
              return (
                <Pressable
                  key={item.id}
                  onPress={() => toggleModule(item.id)}
                  style={({ pressed }) => [
                    styles.row,
                    !isLast && styles.rowBorder,
                    pressed && styles.rowPressed,
                  ]}
                >
                  <View style={styles.flex}>
                    <View style={styles.nameRow}>
                      <RNText style={styles.name}>{item.name}</RNText>
                      {recommendedSet.has(item.id) ? <Badge label="Recommended" /> : null}
                    </View>
                    <RNText style={styles.desc}>{item.description}</RNText>
                  </View>
                  <View style={[styles.checkCircle, selected && styles.checkCircleActive]}>
                    {selected ? (
                      <SpringScale initialScale={0.5}>
                        <RNText style={styles.checkMark}>✓</RNText>
                      </SpringScale>
                    ) : null}
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>
      ))}
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    nameRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
    intro: { gap: 4 },
    presets: { flexDirection: "row", gap: 8, flexWrap: "wrap" },
    groupWrap: { gap: 12 },
    listGroup: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      overflow: "hidden",
    },
    row: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 13,
    },
    rowBorder: { borderBottomWidth: 1, borderBottomColor: palette.border },
    rowPressed: { backgroundColor: palette.surfaceAlt },
    name: { color: palette.fg, fontSize: 15, fontWeight: "600" },
    desc: { color: palette.fgMuted, fontSize: 12.5, marginTop: 2 },
    checkCircle: {
      width: 22,
      height: 22,
      borderRadius: 999,
      borderWidth: 1.5,
      borderColor: palette.borderStrong,
      alignItems: "center",
      justifyContent: "center",
      backgroundColor: palette.surface,
    },
    checkCircleActive: {
      backgroundColor: palette.fg,
      borderColor: palette.fg,
    },
    checkMark: { color: palette.invertedFg, fontSize: 12, fontWeight: "800" },
  });
