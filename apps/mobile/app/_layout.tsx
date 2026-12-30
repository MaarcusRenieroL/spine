import "../src/lib/crypto-polyfill";

import { Inter_400Regular } from "@expo-google-fonts/inter";
import { JetBrainsMono_400Regular } from "@expo-google-fonts/jetbrains-mono";
import { Lora_400Regular } from "@expo-google-fonts/lora";
import { PlusJakartaSans_400Regular } from "@expo-google-fonts/plus-jakarta-sans";
import { SpaceGrotesk_400Regular } from "@expo-google-fonts/space-grotesk";
import { useFonts } from "expo-font";
import * as Linking from "expo-linking";
import { Stack, usePathname, useRootNavigationState, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect, useRef } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { AppHeader } from "../src/components/app-header";
import { BlockingAlertGate } from "../src/components/blocking-alert-gate";
import { BottomTabBar, shouldShowBottomDock } from "../src/components/bottom-tab-bar";
import { AppErrorBoundary } from "../src/components/error-boundary";
import { JarvisSheet } from "../src/components/jarvis/jarvis-sheet";
import { LiveSurfacePill } from "../src/components/live-surface-pill";
import { ModuleSwitcherModal } from "../src/components/module-switcher";
import { ModuleOnboardingHost } from "../src/components/onboarding/module-onboarding-host";
import { UpdateBanner } from "../src/components/update-banner";
import { XpToastBanner } from "../src/components/xp/xp-toast-banner";
import { resolveRedirect } from "../src/lib/auth-routing";
import { syncBlockerToNative } from "../src/lib/blocker-sync";
import { useLiveSurfaceStore } from "../src/lib/live-surface";
import { connectDaemonWs } from "../src/lib/mac-pilot/ws";
import { startNotificationScheduleSync } from "../src/lib/notification-bootstrap";
import {
  attachNotificationResponseListener,
  configureNotifications,
} from "../src/lib/notifications";
import { setVaultScreenCaptureProtection } from "../src/lib/screen-capture";
import {
  createLiveSystemHookDeps,
  dispatchSystemHook,
  parseSystemHookUrl,
} from "../src/lib/system-hooks";
import { syncWidgetsFromStores } from "../src/lib/widget-sync";
import { useAlertStore } from "../src/state/alert-store";
import { useAuthStore } from "../src/state/auth-store";
import { useDockStore } from "../src/state/dock-store";
import { useFocusStore } from "../src/state/focus-store";
import { useHealthStore } from "../src/state/health-store";
import { useJarvisStore } from "../src/state/jarvis-store";
import { useMacPilotStore } from "../src/state/mac-pilot-store";
import { useOnboardingStore } from "../src/state/onboarding-store";
import { useSyncStore } from "../src/state/sync-store";
import { useThemeStore } from "../src/state/theme-store";
import { useVaultKeyStore } from "../src/state/vault-key-store";
import { useThemePalette } from "../src/theme/bw";

export default function RootLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const rootNavigationState = useRootNavigationState();
  const navReady = Boolean(rootNavigationState?.key);
  useFonts({
    Inter_400Regular,
    PlusJakartaSans_400Regular,
    SpaceGrotesk_400Regular,
    Lora_400Regular,
    JetBrainsMono_400Regular,
  });

  const hydrating = useAuthStore((s) => s.hydrating);
  const user = useAuthStore((s) => s.user);
  const tokens = useAuthStore((s) => s.tokens);
  const locked = useAuthStore((s) => s.locked);
  const onboardingStep = useAuthStore((s) => s.onboardingStep);
  const twoFactorTicket = useAuthStore((s) => s.twoFactorTicket);
  const resetTicket = useAuthStore((s) => s.resetTicket);
  const hydrateSession = useAuthStore((s) => s.hydrateSession);
  const vaultUnlocked = useVaultKeyStore((s) => s.unlocked);
  const recoveryKeyVisible = useVaultKeyStore((s) => s.pendingRecoveryWords.length > 0);
  const preventScreenCapture = useVaultKeyStore((s) => s.preventScreenCapture);
  const recordVaultActivity = useVaultKeyStore((s) => s.recordActivity);
  const hydrateDock = useDockStore((s) => s.hydrateDock);
  const hydrateJarvis = useJarvisStore((s) => s.hydrateJarvis);
  const jarvisHydrated = useJarvisStore((s) => s.hydrated);
  const triggerMorningBriefingIfDue = useJarvisStore((s) => s.triggerMorningBriefingIfDue);
  const hydrateMacPilot = useMacPilotStore((s) => s.hydrate);
  const hydrateOnboarding = useOnboardingStore((s) => s.hydrateOnboarding);
  const hydrateTheme = useThemeStore((s) => s.hydrateTheme);
  const palette = useThemePalette();
  const macPilotDaemonUrl = useMacPilotStore((s) => s.daemonUrl);
  const switcherOpen = useDockStore((s) => s.switcherOpen);
  const setSwitcherOpen = useDockStore((s) => s.setSwitcherOpen);

  const hasSession = Boolean(user && tokens);
  const showChrome =
    hasSession && !locked && onboardingStep === null && shouldShowBottomDock(pathname);
  const redirect = resolveRedirect(pathname, {
    hydrating,
    hasSession,
    locked,
    twoFactorPending: Boolean(twoFactorTicket),
    resetPending: Boolean(resetTicket),
    onboardingStep,
  });

  useEffect(() => {
    void hydrateSession();
    void hydrateDock();
    void hydrateJarvis();
    void hydrateMacPilot();
    void hydrateOnboarding();
    void hydrateTheme();
  }, [
    hydrateSession,
    hydrateDock,
    hydrateJarvis,
    hydrateMacPilot,
    hydrateOnboarding,
    hydrateTheme,
  ]);

  useEffect(() => {
    if (!hasSession || locked || onboardingStep !== null || !macPilotDaemonUrl) {
      useMacPilotStore.getState().setWsConnected(false);
      return;
    }
    let mounted = true;
    let dispose: (() => void) | undefined;
    void connectDaemonWs(
      (evt) => {
        const store = useMacPilotStore.getState();
        if (evt.type === "task.updated") {
          store.upsertTaskInFeed(evt.task);
          useJarvisStore.getState().markAgentTaskUpdated(evt.task);
        } else if (evt.type === "task.log") {
          store.appendTaskLog(evt.taskId, evt.chunk);
          useJarvisStore.getState().appendAgentOutput(evt.taskId, evt.chunk);
        } else if (evt.type === "approval.requested") {
          store.pushApproval(evt.approval);
        }
      },
      (connected) => {
        if (mounted) {
          useMacPilotStore.getState().setWsConnected(connected);
        }
      },
    ).then((cleanup) => {
      if (!mounted) {
        cleanup();
      } else {
        dispose = cleanup;
      }
    });
    return () => {
      mounted = false;
      dispose?.();
    };
  }, [hasSession, locked, onboardingStep, macPilotDaemonUrl]);

  useEffect(() => {
    if (navReady && redirect) {
      router.replace(redirect);
    }
  }, [navReady, redirect, router]);

  const alerts = useAlertStore((s) => s.alerts);
  const activeHardBlock = useAlertStore((s) => s.activeHardBlock);
  const activeFocusSession = useFocusStore((s) => s.activeSession);

  useEffect(() => {
    if (!hasSession || locked || onboardingStep !== null || !jarvisHydrated) return;
    void triggerMorningBriefingIfDue();
  }, [hasSession, locked, onboardingStep, jarvisHydrated, triggerMorningBriefingIfDue]);

  useEffect(() => {
    if (!hasSession || locked || onboardingStep !== null) return;
    void useLiveSurfaceStore.getState().syncFromStores(activeHardBlock, activeFocusSession);
    void syncBlockerToNative();
  }, [activeHardBlock, activeFocusSession, hasSession, locked, onboardingStep]);

  const pendingDeepLinkRef = useRef<string | null>(null);

  useEffect(() => {
    function dispatchOrQueue(url: string) {
      const auth = useAuthStore.getState();
      const ready =
        !auth.hydrating &&
        Boolean(auth.user && auth.tokens) &&
        !auth.locked &&
        auth.onboardingStep === null;
      if (!ready) {
        if (parseSystemHookUrl(url) || url.startsWith("spine://live-action")) {
          pendingDeepLinkRef.current = url;
        }
        return;
      }
      handleDeepLink(url);
    }

    function handleDeepLink(url: string) {
      const systemHook = parseSystemHookUrl(url);
      if (systemHook) {
        void createLiveSystemHookDeps((route) => router.push(route as never)).then((deps) =>
          dispatchSystemHook(systemHook, deps),
        );
        return;
      }
      if (!url.startsWith("spine://live-action")) return;
      const parsed = Linking.parse(url);
      const action =
        typeof parsed.queryParams?.action === "string" ? parsed.queryParams.action : "";
      if (action === "pause") {
        void useFocusStore.getState().pauseSession();
      } else if (action === "resume") {
        void useFocusStore.getState().resumeSession();
      } else if (action === "complete") {
        void useFocusStore.getState().completeSession();
      } else if (action === "skip-rest") {
        void useLiveSurfaceStore.getState().clearGymRestTimer();
      }
    }

    void Linking.getInitialURL().then((url) => {
      if (url) dispatchOrQueue(url);
    });
    const sub = Linking.addEventListener("url", (event) => dispatchOrQueue(event.url));
    return () => sub.remove();
  }, [router]);

  useEffect(() => {
    if (hydrating || !hasSession || locked || onboardingStep !== null) return;
    const queued = pendingDeepLinkRef.current;
    if (!queued) return;
    pendingDeepLinkRef.current = null;
    const systemHook = parseSystemHookUrl(queued);
    if (systemHook) {
      void createLiveSystemHookDeps((route) => router.push(route as never)).then((deps) =>
        dispatchSystemHook(systemHook, deps),
      );
    }
  }, [hydrating, hasSession, locked, onboardingStep, router]);

  useEffect(() => {
    if (!hasSession || locked || onboardingStep !== null || !jarvisHydrated) return;
    void triggerMorningBriefingIfDue();
  }, [hasSession, locked, onboardingStep, jarvisHydrated, triggerMorningBriefingIfDue]);

  useEffect(() => {
    if (!hasSession || locked || onboardingStep !== null) return;
    void useAlertStore.getState().loadAlerts();
    void useHealthStore.getState().loadHealth();
    void syncWidgetsFromStores();
    let cancelled = false;
    let stopScheduleSync: (() => void) | undefined;

    void configureNotifications().then(() => {
      if (cancelled) return;
      // Not the old "session is ready, so schedule" call: that ran before
      // TodayView's loadTasks/loadEvents/loadHabits resolved, so it read empty
      // stores and scheduled nothing on a cold start. This subscribes instead.
      stopScheduleSync = startNotificationScheduleSync();
    });

    return () => {
      cancelled = true;
      stopScheduleSync?.();
    };
  }, [hasSession, locked, onboardingStep]);

  useEffect(() => {
    const detach = attachNotificationResponseListener((route) => {
      if (navReady) {
        router.push(route as never);
      }
    });
    return detach;
  }, [navReady, router]);

  useEffect(() => {
    if (!hasSession || locked) return;
    const nowMs = Date.now();
    const nextSnoozeExpiryMs = alerts
      .filter((a) => a.status === "SNOOZED" && typeof a.snoozed_until_ms === "number")
      .map((a) => a.snoozed_until_ms as number)
      .sort((a, b) => a - b)[0];
    if (!nextSnoozeExpiryMs) return;
    const delayMs = Math.max(250, nextSnoozeExpiryMs - nowMs + 100);
    const timer = setTimeout(() => {
      void useAlertStore.getState().loadAlerts();
    }, delayMs);
    return () => clearTimeout(timer);
  }, [alerts, hasSession, locked]);

  const backgroundedAtRef = useRef<number | null>(null);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background") {
        backgroundedAtRef.current = Date.now();
        if (Date.now() >= useAuthStore.getState().autoLockSuppressedUntilMs) {
          useVaultKeyStore.getState().lockVault();
        }
        void syncBlockerToNative().catch(() => {});
        void syncWidgetsFromStores();
      } else if (nextState === "active") {
        const backgroundedAt = backgroundedAtRef.current;
        backgroundedAtRef.current = null;
        const elapsedMs = backgroundedAt ? Date.now() - backgroundedAt : 0;
        if (
          elapsedMs >= 15_000 &&
          Date.now() >= useAuthStore.getState().autoLockSuppressedUntilMs
        ) {
          useVaultKeyStore.getState().lockVault();
          useAuthStore.getState().lockApp();
        }

        const auth = useAuthStore.getState();
        if (auth.user && auth.tokens && !auth.locked && auth.onboardingStep === null) {
          void useAlertStore.getState().loadAlerts();
          void useHealthStore.getState().loadHealth();
          void useFocusStore.getState().loadFocus();
          void syncWidgetsFromStores();
          void useSyncStore
            .getState()
            .hydrateSyncStatus()
            .then(() => useSyncStore.getState().syncNow());
          // No direct resync here: `startNotificationScheduleSync` already
          // re-runs when the stores these loads touch change. Calling the
          // resync as well made every foreground cost a full
          // getAllScheduledNotificationsAsync pass with no gating.
        }
      }
    });
    return () => sub.remove();
  }, []);

  useEffect(() => {
    void setVaultScreenCaptureProtection(
      preventScreenCapture && (vaultUnlocked || recoveryKeyVisible),
    );
  }, [preventScreenCapture, recoveryKeyVisible, vaultUnlocked]);

  return (
    <SafeAreaProvider>
      <AppErrorBoundary>
        <StatusBar style={palette.isDark ? "light" : "dark"} />
        <View
          style={[styles.appRoot, { backgroundColor: palette.bg }]}
          onTouchStart={recordVaultActivity}
        >
          {showChrome ? <AppHeader /> : null}
          {showChrome ? <UpdateBanner /> : null}
          <Stack
            screenOptions={{
              headerShown: false,
              animation: "fade",
              contentStyle: { backgroundColor: palette.bg },
            }}
          />
          {showChrome ? <BottomTabBar /> : null}
          <ModuleSwitcherModal visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
          {hasSession && !locked && onboardingStep === null ? <LiveSurfacePill /> : null}
          {hasSession && !locked && onboardingStep === null ? <XpToastBanner /> : null}
          {hasSession && !locked && onboardingStep === null ? <ModuleOnboardingHost /> : null}
          {hasSession && !locked && onboardingStep === null ? <JarvisSheet /> : null}
          <BlockingAlertGate />
        </View>
        {hydrating || redirect ? (
          <View style={[styles.splash, styles.splashOverlay, { backgroundColor: palette.bg }]}>
            <View style={[styles.logoBox, { backgroundColor: palette.invertedBg }]}>
              <Text style={[styles.logoText, { color: palette.invertedFg }]}>S</Text>
            </View>
          </View>
        ) : null}
      </AppErrorBoundary>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  appRoot: {
    flex: 1,
  },
  splash: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  splashOverlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 100,
  },
  logoBox: {
    width: 64,
    height: 64,
    borderRadius: 16,
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: { fontSize: 28, fontWeight: "800" },
});
