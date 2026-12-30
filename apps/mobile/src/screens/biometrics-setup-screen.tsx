import { useRouter } from "expo-router";
import { useEffect, useRef, useState } from "react";
import { Animated, Easing, Platform, StyleSheet, View } from "react-native";
import { OnboardingProgressBar } from "../components/onboarding/onboarding-progress-bar";
import { NavHeader, Screen } from "../components/primitives";
import { Button, ErrorBanner, Text } from "../components/ui";
import { authenticateBiometric, isBiometricAvailable } from "../lib/biometrics";
import { useAuthStore } from "../state/auth-store";
import { useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";

export function BiometricsSetupScreen() {
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { loading, completeBiometricsSetup } = useAuthStore();
  const biometricLabel = Platform.OS === "ios" ? "Face ID" : "Biometric Unlock";
  const [biometricError, setBiometricError] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<"enable" | "skip" | null>(null);
  const pulse = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1.06,
          duration: 1300,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1300,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulse]);

  return (
    <Screen
      scroll
      contentStyle={styles.container}
      header={<NavHeader title="Biometrics" onBack={() => router.back()} />}
      footer={
        <View style={styles.footerStack}>
          <Button
            label={activeAction === "enable" ? "Saving..." : `Enable ${biometricLabel}`}
            variant="accent"
            loading={activeAction === "enable"}
            disabled={loading}
            onPress={async () => {
              setBiometricError(null);
              setActiveAction("enable");
              try {
                const available = await isBiometricAvailable();
                if (available) {
                  const res = await authenticateBiometric(`Enable ${biometricLabel} for Spine`);
                  if (!res.ok) {
                    setBiometricError(res.error ?? `${biometricLabel} verification failed`);
                    return;
                  }
                }
                await completeBiometricsSetup(true);
              } finally {
                setActiveAction(null);
              }
            }}
          />
          <Button
            label={activeAction === "skip" ? "Continuing..." : "Not Now"}
            variant="ghost"
            loading={activeAction === "skip"}
            disabled={loading}
            onPress={async () => {
              setActiveAction("skip");
              try {
                await completeBiometricsSetup(false);
              } finally {
                setActiveAction(null);
              }
            }}
          />
        </View>
      }
    >
      <OnboardingProgressBar step={4} totalSteps={6} label="Device Lock" />
      <View style={styles.center}>
        <Animated.View style={[styles.faceBox, { transform: [{ scale: pulse }] }]}>
          <View style={styles.cornerTL} />
          <View style={styles.cornerTR} />
          <View style={styles.cornerBL} />
          <View style={styles.cornerBR} />
          <View style={styles.eyesRow}>
            <View style={styles.eye} />
            <View style={styles.eye} />
          </View>
          <View style={styles.smile} />
        </Animated.View>

        <Text variant="title" style={styles.title}>
          Unlock with {biometricLabel}
        </Text>
        <Text variant="muted" style={styles.sub}>
          Use biometrics for instant, hardware-backed access to Spine on this device.
        </Text>
        <ErrorBanner message={biometricError} onDismiss={() => setBiometricError(null)} />
      </View>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    stepText: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "500" },
    container: { flexGrow: 1, justifyContent: "center" },
    center: { alignItems: "center", gap: 14, paddingHorizontal: 12 },
    faceBox: {
      width: 72,
      height: 72,
      borderRadius: 18,
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 8,
      position: "relative",
    },
    cornerTL: {
      position: "absolute",
      top: 14,
      left: 14,
      width: 10,
      height: 10,
      borderTopWidth: 2.5,
      borderLeftWidth: 2.5,
      borderColor: palette.fg,
      borderTopLeftRadius: 3,
    },
    cornerTR: {
      position: "absolute",
      top: 14,
      right: 14,
      width: 10,
      height: 10,
      borderTopWidth: 2.5,
      borderRightWidth: 2.5,
      borderColor: palette.fg,
      borderTopRightRadius: 3,
    },
    cornerBL: {
      position: "absolute",
      bottom: 14,
      left: 14,
      width: 10,
      height: 10,
      borderBottomWidth: 2.5,
      borderLeftWidth: 2.5,
      borderColor: palette.fg,
      borderBottomLeftRadius: 3,
    },
    cornerBR: {
      position: "absolute",
      bottom: 14,
      right: 14,
      width: 10,
      height: 10,
      borderBottomWidth: 2.5,
      borderRightWidth: 2.5,
      borderColor: palette.fg,
      borderBottomRightRadius: 3,
    },
    eyesRow: { flexDirection: "row", gap: 14, marginTop: 2 },
    eye: { width: 3.5, height: 7, borderRadius: 2, backgroundColor: palette.fg },
    smile: {
      width: 14,
      height: 7,
      borderBottomWidth: 2.2,
      borderColor: palette.fg,
      borderBottomLeftRadius: 8,
      borderBottomRightRadius: 8,
      marginTop: 5,
    },
    title: { textAlign: "center" },
    sub: { textAlign: "center", maxWidth: 290 },
    footerStack: { gap: 4 },
  });
