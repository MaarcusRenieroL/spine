import { Ionicons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { HudCard, HudHero } from "../components/hud";
import { NavHeader, Screen } from "../components/primitives";
import { Badge, Button, Text } from "../components/ui";
import { getModuleById } from "../lib/modules";
import { useAuthStore } from "../state/auth-store";
import { useDockStore } from "../state/dock-store";
import { useXpStore } from "../state/xp-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

export function UpcomingModuleScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { moduleId } = useLocalSearchParams<{ moduleId: string }>();
  const setReturnRouteAfterModules = useAuthStore((s) => s.setReturnRouteAfterModules);
  const setSwitcherOpen = useDockStore((s) => s.setSwitcherOpen);
  const { summary: xpSummary, loadXp } = useXpStore();

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

  const id = Array.isArray(moduleId) ? (moduleId[0] ?? "") : (moduleId ?? "");
  const mod = getModuleById(id);
  const accent = getModuleAccent(id || "today", palette.isDark).fg;

  return (
    <Screen
      header={
        <NavHeader
          title={mod?.shortName ?? "Module"}
          onBack={() => (router.canGoBack() ? router.back() : router.replace("/"))}
          right={
            <Pressable
              onPress={() => setSwitcherOpen(true)}
              accessibilityLabel="Switch module"
              hitSlop={8}
              style={styles.switcherBtn}
            >
              <Ionicons name="grid-outline" size={18} color={palette.fg} />
            </Pressable>
          }
        />
      }
    >
      <HudHero
        kicker={mod?.roadmapSlice ?? "Roadmap"}
        title={mod?.name ?? "Module"}
        summary={xpSummary}
        accent={accent}
        stats={[
          { label: "Status", value: "Upcoming", color: accent },
          { label: "Slice", value: mod?.roadmapSlice ?? "TBD" },
        ]}
      />

      <HudCard accent={accent} style={styles.heroCard}>
        <View style={styles.iconRow}>
          <View style={styles.iconWrap}>
            <Ionicons name={mod?.icon ?? "cube-outline"} size={24} color={accent} />
          </View>
          <View style={styles.badgeRow}>
            <Badge label="Upcoming Module" tone="accent" />
            {mod ? <Badge label={mod.roadmapSlice} inverted /> : null}
          </View>
        </View>
        <Text variant="muted">
          {mod?.description ??
            "This module is part of the Spine Personal OS roadmap and is not yet active on mobile."}
        </Text>
      </HudCard>

      <HudCard>
        <Text variant="subtitle">Available Today</Text>
        <Text variant="muted">
          You can capture items into Universal Inbox or manage your zero-knowledge Vault and
          Automations while this module is in development.
        </Text>
        <View style={styles.actions}>
          <Button
            label="Go to Today & Inbox"
            variant="accent"
            onPress={() => router.replace("/")}
          />
          <Button
            label="Customize Modules"
            variant="outline"
            onPress={() => {
              setReturnRouteAfterModules("authenticated");
              router.push("/setup/modules");
            }}
          />
        </View>
      </HudCard>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    switcherBtn: {
      width: 34,
      height: 34,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    heroCard: {
      gap: 12,
    },
    iconRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    iconWrap: {
      width: 48,
      height: 48,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    badgeRow: {
      flexDirection: "row",
      gap: 8,
      flexWrap: "wrap",
      flex: 1,
    },
    actions: {
      gap: 10,
      marginTop: 4,
    },
  });
