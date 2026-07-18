import { useEffect } from "react";
import { Text as RNText, StyleSheet, View } from "react-native";
import { Screen } from "../components/primitives";
import { Button, Text } from "../components/ui";
import { useAuthStore } from "../state/auth-store";
import { BW } from "../theme/bw";

export function BiometricLockScreen() {
  const { displayName, email, loading, apiError, unlockBiometric, signOut } = useAuthStore();

  useEffect(() => {
    void unlockBiometric();
  }, [unlockBiometric]);

  return (
    <Screen
      scroll={false}
      contentStyle={styles.container}
      footer={
        <View style={styles.footerStack}>
          <Button
            label={loading ? "Unlocking..." : "Unlock with Face ID"}
            disabled={loading}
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

const styles = StyleSheet.create({
  container: { justifyContent: "center" },
  center: { alignItems: "center", gap: 12, paddingHorizontal: 16 },
  logoBox: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: BW.invertedBg,
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 4,
  },
  logoText: { color: BW.invertedFg, fontSize: 24, fontWeight: "800" },
  sub: { textAlign: "center" },
  errorBanner: {
    width: "100%",
    backgroundColor: BW.dangerSurface,
    borderWidth: 1,
    borderColor: BW.danger,
    borderRadius: 10,
    padding: 12,
    marginTop: 8,
  },
  errorBannerText: { color: BW.danger, fontSize: 13, fontWeight: "500", textAlign: "center" },
  footerStack: { gap: 8 },
});
