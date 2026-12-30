import { Ionicons } from "@expo/vector-icons";
import { getFocusSessionPayload } from "@spine/core";
import { usePathname, useRouter } from "expo-router";
import { type ComponentProps, useEffect, useRef, useState } from "react";
import {
  Animated,
  Keyboard,
  Platform,
  Pressable,
  Text as RNText,
  StyleSheet,
  View,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { MODULE_CATALOG } from "../lib/modules";
import { useDockStore } from "../state/dock-store";
import { useFocusStore } from "../state/focus-store";
import { useInboxStore } from "../state/inbox-store";
import { useJarvisStore } from "../state/jarvis-store";
import { useMacPilotStore } from "../state/mac-pilot-store";
import { TABULAR_NUMS, useThemePalette } from "../theme/bw";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

export const BOTTOM_DOCK_CLEARANCE = 108;

const PILL_PADDING = 5;
const PILL_GAP = 2;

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
  "/modules/knowledge",
  "/modules/health",
  "/modules/jobs",
  "/modules/email",
  "/modules/contacts",
  "/modules/reviews",
  "/modules/mac-pilot",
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
  const palette = useThemePalette();
  const pathname = usePathname();
  const router = useRouter();
  const starredModules = useDockStore((s) => s.starredModules);
  const setSwitcherOpen = useDockStore((s) => s.setSwitcherOpen);
  const setJarvisOpen = useJarvisStore((s) => s.setOpen);

  const pendingInbox = useInboxStore((s) => s.counts.pending);
  const focusSession = useFocusStore((s) => s.activeSession);
  const focusStatus = focusSession ? getFocusSessionPayload(focusSession)?.status : null;
  const focusActive = focusStatus === "RUNNING" || focusStatus === "PAUSED";

  const macDaemonUrl = useMacPilotStore((s) => s.daemonUrl);
  const macWsConnected = useMacPilotStore((s) => s.wsConnected);
  const macPendingApprovals = useMacPilotStore((s) => s.pendingApprovals.length);

  const starredEntries = starredModules
    .map((id) => MODULE_CATALOG[id])
    .filter((m): m is NonNullable<typeof m> => Boolean(m?.implemented));

  const isTodayActive = pathname === "/";
  const starredActiveIdx = starredEntries.findIndex((m) => m.route === pathname);
  const isAnyStarredActive = starredActiveIdx !== -1;

  const slotCount = 1 + starredEntries.length;
  const activeIndex = isTodayActive ? 0 : isAnyStarredActive ? 1 + starredActiveIdx : -1;

  const [barWidth, setBarWidth] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const pillTranslateX = useRef(new Animated.Value(0)).current;
  const hasMeasuredRef = useRef(false);

  useEffect(() => {
    const showEvent = Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent = Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const subShow = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const subHide = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));
    return () => {
      subShow.remove();
      subHide.remove();
    };
  }, []);

  const slotWidth =
    barWidth > 0
      ? Math.max(0, (barWidth - PILL_PADDING * 2 - PILL_GAP * (slotCount - 1)) / slotCount)
      : 0;

  useEffect(() => {
    if (slotWidth <= 0 || activeIndex < 0) return;
    const targetX = activeIndex * (slotWidth + PILL_GAP);
    if (!hasMeasuredRef.current) {
      hasMeasuredRef.current = true;
      pillTranslateX.setValue(targetX);
      return;
    }
    Animated.spring(pillTranslateX, {
      toValue: targetX,
      useNativeDriver: true,
      tension: 210,
      friction: 22,
    }).start();
  }, [activeIndex, slotWidth, pillTranslateX]);

  function navigateTo(route: string) {
    if (pathname === route) return;
    router.replace(route);
  }

  function renderModuleDot(moduleId: string, active: boolean) {
    if (moduleId === "focus" && focusActive) {
      if (keyboardVisible) return null;

      return (
        <View
          style={[styles.statusDot, { backgroundColor: active ? palette.invertedFg : palette.fg }]}
        />
      );
    }
    if (moduleId === "mac-pilot") {
      if (macPendingApprovals > 0) {
        return <View style={[styles.statusDot, { backgroundColor: palette.danger }]} />;
      }
      if (macWsConnected) {
        return <View style={[styles.statusDot, { backgroundColor: palette.success }]} />;
      }
      if (macDaemonUrl) {
        if (keyboardVisible) return null;

        return (
          <View
            style={[
              styles.statusDotOutline,
              { borderColor: active ? palette.invertedFg : palette.fgSubtle },
            ]}
          />
        );
      }
    }
    return null;
  }

  if (keyboardVisible) return null;

  return (
    <View
      pointerEvents="box-none"
      style={[styles.floatingWrap, { bottom: Math.max(14, insets.bottom + 4) }]}
    >
      <View style={styles.dockRow}>
        <View
          style={[
            styles.pillBar,
            styles.pillBarFlex,
            {
              backgroundColor: palette.isDark ? palette.elevated : palette.surface,
              borderColor: palette.borderStrong,
              borderTopColor: palette.isDark ? "rgba(255,255,255,0.12)" : palette.borderStrong,
            },
          ]}
          onLayout={(e) => {
            const nextWidth = e.nativeEvent.layout.width;
            if (Math.abs(nextWidth - barWidth) > 0.5) {
              setBarWidth(nextWidth);
            }
          }}
        >
          {slotWidth > 0 && activeIndex >= 0 ? (
            <Animated.View
              pointerEvents="none"
              style={[
                styles.slidingPill,
                {
                  backgroundColor: palette.invertedBg,
                  width: slotWidth,
                  transform: [{ translateX: pillTranslateX }],
                },
              ]}
            />
          ) : null}

          {/* Fixed Slot 1: Today */}
          <Pressable
            onPress={() => navigateTo("/")}
            onLongPress={() => setSwitcherOpen(true)}
            style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
          >
            <View style={styles.iconWrap}>
              <Ionicons
                name={isTodayActive ? "sunny" : "sunny-outline"}
                size={20}
                color={isTodayActive ? palette.invertedFg : palette.fgMuted}
              />
              {pendingInbox > 0 ? (
                <View
                  style={[
                    styles.countBadge,
                    { backgroundColor: isTodayActive ? palette.invertedFg : palette.invertedBg },
                  ]}
                >
                  <RNText
                    style={[
                      styles.countBadgeText,
                      { color: isTodayActive ? palette.invertedBg : palette.invertedFg },
                    ]}
                  >
                    {pendingInbox > 9 ? "9+" : String(pendingInbox)}
                  </RNText>
                </View>
              ) : null}
            </View>
            <RNText
              style={[
                styles.label,
                { color: isTodayActive ? palette.invertedFg : palette.fgMuted },
                isTodayActive && styles.labelActive,
              ]}
              numberOfLines={1}
            >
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
                onLongPress={() => setSwitcherOpen(true)}
                style={({ pressed }) => [styles.tab, pressed && styles.pressed]}
              >
                <View style={styles.iconWrap}>
                  <Ionicons
                    name={active ? filledIconFor(mod.icon) : mod.icon}
                    size={20}
                    color={active ? palette.invertedFg : palette.fgMuted}
                  />
                  {renderModuleDot(mod.id, active)}
                </View>
                <RNText
                  style={[
                    styles.label,
                    { color: active ? palette.invertedFg : palette.fgMuted },
                    active && styles.labelActive,
                  ]}
                  numberOfLines={1}
                >
                  {mod.shortName}
                </RNText>
              </Pressable>
            );
          })}
        </View>
        <Pressable
          onPress={() => setJarvisOpen(true)}
          accessibilityLabel="Open Cortex"
          style={({ pressed }) => [
            styles.jarvisOrbOuter,
            { borderColor: palette.accent, shadowColor: palette.accent },
            pressed && styles.pressed,
          ]}
        >
          <View style={[styles.jarvisOrb, { backgroundColor: palette.accent }]}>
            <Ionicons name="sparkles" size={20} color={palette.accentFg} />
          </View>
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
  dockRow: {
    width: "100%",
    maxWidth: 420,
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  pillBarFlex: {
    flex: 1,
  },
  jarvisOrbOuter: {
    width: 56,
    height: 56,
    borderRadius: 28,
    borderWidth: 1.5,
    padding: 3,
    alignItems: "center",
    justifyContent: "center",
    shadowOpacity: 0.42,
    shadowRadius: 16,
    shadowOffset: { width: 0, height: 6 },
    elevation: 12,
  },
  jarvisOrb: {
    width: "100%",
    height: "100%",
    borderRadius: 24,
    alignItems: "center",
    justifyContent: "center",
  },
  pillBar: {
    width: "100%",
    maxWidth: 420,
    flexDirection: "row",
    alignItems: "center",
    borderRadius: 28,
    borderWidth: 1,
    padding: PILL_PADDING,
    gap: PILL_GAP,
    shadowColor: "#000000",
    shadowOpacity: 0.16,
    shadowRadius: 22,
    shadowOffset: { width: 0, height: 10 },
    elevation: 10,
  },
  slidingPill: {
    position: "absolute",
    left: PILL_PADDING,
    top: PILL_PADDING,
    bottom: PILL_PADDING,
    borderRadius: 23,
  },
  tab: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: 8,
    borderRadius: 23,
    gap: 3,
    zIndex: 1,
  },
  iconWrap: {
    position: "relative",
    alignItems: "center",
    justifyContent: "center",
  },
  countBadge: {
    position: "absolute",
    top: -4,
    right: -10,
    minWidth: 15,
    height: 15,
    borderRadius: 8,
    paddingHorizontal: 3,
    alignItems: "center",
    justifyContent: "center",
  },
  countBadgeText: {
    fontSize: 9,
    fontWeight: "800",
    lineHeight: 11,
    ...TABULAR_NUMS,
  },
  statusDot: {
    position: "absolute",
    top: -2,
    right: -5,
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  statusDotOutline: {
    position: "absolute",
    top: -2,
    right: -5,
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1.5,
  },
  pressed: {
    opacity: 0.78,
    transform: [{ scale: 0.96 }],
  },
  label: {
    fontSize: 10.5,
    fontWeight: "600",
    letterSpacing: 0.1,
  },
  labelActive: {
    fontWeight: "700",
  },
});
