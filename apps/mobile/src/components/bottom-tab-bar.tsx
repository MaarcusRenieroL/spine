import { Ionicons } from "@expo/vector-icons";
import { usePathname, useRouter } from "expo-router";
import type { ComponentProps } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MODULE_CATALOG } from "../lib/modules";
import { useDockStore } from "../state/dock-store";
import { BW } from "../theme/bw";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

const TOP_LEVEL_DOCK_ROUTES = new Set([
  "/",
  "/vault",
  "/automations",
  "/modules/tasks",
  "/modules/calendar",
  "/modules/goals",
  "/modules/habits",
  "/modules/finance",
  "/modules/focus",
]);

export function shouldShowBottomDock(pathname: string): boolean {
  const normalized =
    pathname.length > 1 && pathname.endsWith("/") ? pathname.slice(0, -1) : pathname;
  return TOP_LEVEL_DOCK_ROUTES.has(normalized);
}

function filledIconFor(outline: IoniconName): IoniconName {
  if (outline.endsWith("-outline")) {
    return outline.slice(0, -"-outline".length) as IoniconName;
  }
  return outline;
}

export function BottomTabBar() {
  const insets = useSafeAreaInsets();
  const pathname = usePathname();
  const router = useRouter();
  const starredModules = useDockStore((s) => s.starredModules);
  const setSwitcherOpen = useDockStore((s) => s.setSwitcherOpen);

  const starredEntries = starredModules
    .map((id) => MODULE_CATALOG[id])
    .filter((m): m is NonNullable<typeof m> => Boolean(m?.implemented));

  const isTodayActive = pathname === "/";
  const isAnyStarredActive = starredEntries.some((m) => m.route === pathname);
  const isModulesActive = !isTodayActive && !isAnyStarredActive;

  function navigateTo(route: string) {
    if (pathname === route) return;
    router.replace(route);
  }

  return (
    <View
      pointerEvents="box-none"
      style={[styles.floatingWrap, { bottom: Math.max(14, insets.bottom + 4) }]}
    >
      <View style={styles.pillBar}>
        {/* Fixed Slot 1: Today */}
        <Pressable
          onPress={() => navigateTo("/")}
          style={({ pressed }) => [
            styles.tab,
            isTodayActive && styles.tabActive,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name={isTodayActive ? "sunny" : "sunny-outline"}
            size={20}
            color={isTodayActive ? BW.invertedFg : BW.fgMuted}
          />
          <RNText style={[styles.label, isTodayActive && styles.labelActive]} numberOfLines={1}>
            Today
          </RNText>
        </Pressable>

        {/* Middle Slots: Starred Modules (up to 3) */}
        {starredEntries.map((mod) => {
          const active = pathname === mod.route;
          return (
            <Pressable
              key={mod.id}
              onPress={() => navigateTo(mod.route)}
              style={({ pressed }) => [
                styles.tab,
                active && styles.tabActive,
                pressed && styles.pressed,
              ]}
            >
              <Ionicons
                name={active ? filledIconFor(mod.icon) : mod.icon}
                size={20}
                color={active ? BW.invertedFg : BW.fgMuted}
              />
              <RNText style={[styles.label, active && styles.labelActive]} numberOfLines={1}>
                {mod.shortName}
              </RNText>
            </Pressable>
          );
        })}

        {/* Last Fixed Slot: Modules Switcher */}
        <Pressable
          onPress={() => setSwitcherOpen(true)}
          style={({ pressed }) => [
            styles.tab,
            isModulesActive && styles.tabActive,
            pressed && styles.pressed,
          ]}
        >
          <Ionicons
            name={isModulesActive ? "grid" : "grid-outline"}
            size={20}
            color={isModulesActive ? BW.invertedFg : BW.fgMuted}
          />
          <RNText style={[styles.label, isModulesActive && styles.labelActive]} numberOfLines={1}>
            Modules
          </RNText>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  floatingWrap: {
    position: "absolute",
    left: 16,
    right: 16,
    alignItems: "center",
    zIndex: 50,
  },
  pillBar: {
    width: "100%",
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: BW.surface,
    borderRadius: 28,
    borderWidth: 1,
    borderColor: BW.border,
    padding: 6,
    gap: 2,
    shadowColor: "#000000",
    shadowOpacity: 0.12,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: 8 },
    elevation: 10,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 7,
    borderRadius: 22,
    gap: 2,
  },
  tabActive: {
    backgroundColor: BW.invertedBg,
  },
  pressed: { opacity: 0.72 },
  label: {
    fontSize: 10,
    fontWeight: "600",
    color: BW.fgMuted,
  },
  labelActive: {
    fontWeight: "700",
    color: BW.invertedFg,
  },
});
