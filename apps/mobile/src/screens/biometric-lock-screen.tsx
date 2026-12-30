import { useEffect } from "react";
import {
  AppState,
  InteractionManager,
  Platform,
  Text as RNText,
  StyleSheet,
  View,
} from "react-native";
import { Screen } from "../components/primitives";
import { Button, Text } from "../components/ui";
import { useAuthStore } from "../state/auth-store";
import { useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";

export function BiometricLockScreen() {
  const styles = useThemedStyles(createStyles);
  const { displayName, email, loading, apiError, unlockBiometric, signOut } = useAuthStore();

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const interaction = InteractionManager.runAfterInteractions(() => {
      timer = setTimeout(() => {
        if (!active || AppState.currentState !== "active") return;
        void unlockBiometric();
      }, 350);
    });
    return () => {
      active = false;
      interaction.cancel();
      if (timer) clearTimeout(timer);
    };
  }, [unlockBiometric]);

  const unlockLabel = Platform.OS === "ios" ? "Unlock with Face ID" : "Unlock with Biometrics";

  return (
    <Screen
      scroll={false}
      contentStyle={styles.container}
      footer={
        <View style={styles.footerStack}>
          <Button
            label={loading ? "Unlocking..." : unlockLabel}
            variant="accent"
            loading={loading}
            onPress={() => void unlockBiometric()}
          />
          <Button label="Sign Out" variant="ghost" onPress={() => void signOut()} />
        </View>
      }
    >
      <View style={styles.center}>
        <View style={styles.logoBox}>
          <RNText style={styles.logoText}>S</RNText>
        </View>
        <Text variant="title">Spine Locked</Text>
        <Text variant="muted" style={styles.sub}>
          Signed in as {displayName || "Owner"} ({email})
        </Text>
        {apiError ? (
          <View style={styles.errorBanner}>
            <RNText style={styles.errorBannerText}>{apiError}</RNText>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { justifyContent: "center" },
    center: { alignItems: "center", gap: 12, paddingHorizontal: 16 },
    logoBox: {
      width: 56,
      height: 56,
      borderRadius: 16,
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
      marginBottom: 4,
    },
    logoText: { color: palette.invertedFg, fontSize: 24, fontWeight: "800" },
    sub: { textAlign: "center" },
    errorBanner: {
      width: "100%",
      backgroundColor: palette.dangerSurface,
      borderWidth: 1,
      borderColor: palette.danger,
      borderRadius: 10,
      padding: 12,
      marginTop: 8,
    },
    errorBannerText: {
      color: palette.danger,
      fontSize: 13,
      fontWeight: "500",
      textAlign: "center",
    },
    footerStack: { gap: 8 },
  });
