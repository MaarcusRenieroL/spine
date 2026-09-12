import "../src/lib/crypto-polyfill";

import { Stack, usePathname, useRootNavigationState, useRouter } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { useEffect } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { BlockingAlertGate } from "../src/components/blocking-alert-gate";
import { resolveRedirect } from "../src/lib/auth-routing";
import { useAlertStore } from "../src/state/alert-store";
import { useAuthStore } from "../src/state/auth-store";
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
  }, [hydrateSession]);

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

  return (
    <SafeAreaProvider>
      <StatusBar style="dark" />
      <Stack
        screenOptions={{
          headerShown: false,
          animation: "fade",
          contentStyle: { backgroundColor: BW.bg },
        }}
      />
      <BlockingAlertGate />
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
