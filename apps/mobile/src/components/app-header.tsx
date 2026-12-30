import { Ionicons } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { resolveModuleIdFromPathname } from "../lib/onboarding-catalog";
import { useDockStore } from "../state/dock-store";
import { useOnboardingStore } from "../state/onboarding-store";
import { useThemePalette } from "../theme/bw";
import { SyncStatusPill } from "./ui/system-states";

const APP_HEADER_TITLES: Readonly<Record<string, string>> = {
  "/": "Today",
  "/modules/tasks": "Tasks",
  "/modules/habits": "Habits",
  "/modules/calendar": "Calendar",
  "/modules/goals": "Goals",
  "/modules/finance": "Finance",
  "/modules/focus": "Focus",
  "/modules/knowledge": "Knowledge",
  "/modules/health": "Health",
  "/modules/jobs": "Jobs",
  "/modules/email": "Email",
  "/modules/contacts": "Contacts",
  "/modules/reviews": "Reviews",
  "/modules/mac-pilot": "Remote Mac",
  "/vault": "Vault",
  "/automations": "Automations",
};

export function getAppHeaderTitle(pathname: string): string {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return APP_HEADER_TITLES[normalized] ?? "Spine";
}

export function AppHeader() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const palette = useThemePalette();
  const setSwitcherOpen = useDockStore((s) => s.setSwitcherOpen);
  const openModuleGuide = useOnboardingStore((s) => s.openModuleGuide);

  const title = getAppHeaderTitle(pathname);
  const moduleGuideId = resolveModuleIdFromPathname(pathname);

  return (
    <View
      style={[
        styles.container,
        {
          paddingTop: insets.top,
          backgroundColor: palette.bg,
          borderBottomColor: palette.border,
        },
      ]}
    >
      <View style={styles.bar}>
        <Pressable
          onPress={() => setSwitcherOpen(true)}
          hitSlop={8}
          accessibilityLabel="Open module switcher"
          style={({ pressed }) => [styles.brandBtn, pressed && styles.pressed]}
        >
          <View style={[styles.logoBox, { backgroundColor: palette.invertedBg }]}>
            <RNText style={[styles.logoText, { color: palette.invertedFg }]}>S</RNText>
          </View>
          <RNText style={[styles.title, { color: palette.fg }]} numberOfLines={1}>
            {title}
          </RNText>
          <Ionicons name="chevron-down" size={16} color={palette.fgMuted} />
        </Pressable>

        <View style={styles.rightActions}>
          <SyncStatusPill />
          {moduleGuideId ? (
            <Pressable
              onPress={() => openModuleGuide(moduleGuideId)}
              hitSlop={8}
              accessibilityLabel="Module guide"
              style={({ pressed }) => [styles.settingsBtn, pressed && styles.pressed]}
            >
              <Ionicons name="help-circle-outline" size={20} color={palette.fg} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => router.push("/settings")}
            hitSlop={8}
            accessibilityLabel="Settings"
            style={({ pressed }) => [
              styles.settingsBtn,
              { backgroundColor: palette.surface, borderColor: palette.border },
              pressed && styles.pressed,
            ]}
          >
            <Ionicons name="settings-outline" size={18} color={palette.fg} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  bar: {
    height: 54,
    paddingHorizontal: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  brandBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flexShrink: 1,
  },
  logoBox: {
    width: 30,
    height: 30,
    borderRadius: 10,
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: {
    fontSize: 14,
    fontWeight: "800",
  },
  title: {
    fontSize: 17,
    fontWeight: "700",
    letterSpacing: -0.3,
  },
  rightActions: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  settingsBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  pressed: {
    opacity: 0.65,
  },
});
