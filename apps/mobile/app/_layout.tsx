import "../src/lib/crypto-polyfill";

import { Stack, usePathname, useRootNavigationState, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { BlockingAlertGate } from "../src/components/blocking-alert-gate";
import { BottomTabBar, shouldShowBottomDock } from "../src/components/bottom-tab-bar";
import { ModuleSwitcherModal } from "../src/components/module-switcher";
import { resolveRedirect } from "../src/lib/auth-routing";
import { setVaultScreenCaptureProtection } from "../src/lib/screen-capture";
import { useAlertStore } from "../src/state/alert-store";
import { useAuthStore } from "../src/state/auth-store";
import { useDockStore } from "../src/state/dock-store";
import { useVaultKeyStore } from "../src/state/vault-key-store";
import { BW } from "../src/theme/bw";

export default function RootLayout() {
  const router = useRouter();
  const pathname = usePathname();
  const rootNavigationState = useRootNavigationState();
  const navReady = Boolean(rootNavigationState?.key);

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
  const switcherOpen = useDockStore((s) => s.switcherOpen);
  const setSwitcherOpen = useDockStore((s) => s.setSwitcherOpen);

  const hasSession = Boolean(user && tokens);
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
  }, [hydrateSession, hydrateDock]);

  useEffect(() => {
    if (navReady && redirect) {
      router.replace(redirect);
    }
  }, [navReady, redirect, router]);

  useEffect(() => {
    if (hasSession && !locked) {
      void useAlertStore.getState().loadAlerts();
    }
  }, [hasSession, locked]);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "background") {
        useVaultKeyStore.getState().lockVault();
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
      <StatusBar style="dark" />
      <View style={styles.appRoot} onTouchStart={recordVaultActivity}>
        <Stack
          screenOptions={{
            headerShown: false,
            animation: "fade",
            contentStyle: { backgroundColor: BW.bg },
          }}
        />
        {hasSession && !locked && onboardingStep === null && shouldShowBottomDock(pathname) ? (
          <BottomTabBar />
        ) : null}
        <ModuleSwitcherModal visible={switcherOpen} onClose={() => setSwitcherOpen(false)} />
        <BlockingAlertGate />
      </View>
      {hydrating || redirect ? (
        <View style={[styles.splash, styles.splashOverlay]}>
          <View style={styles.logoBox}>
            <Text style={styles.logoText}>S</Text>
          </View>
        </View>
      ) : null}
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  appRoot: {
    flex: 1,
  },
  splash: {
    flex: 1,
    backgroundColor: BW.bg,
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
    backgroundColor: BW.invertedBg,
    alignItems: "center",
    justifyContent: "center",
  },
  logoText: { color: BW.invertedFg, fontSize: 28, fontWeight: "800" },
});
