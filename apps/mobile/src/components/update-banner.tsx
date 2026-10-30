import { useEffect, useState } from "react";
import { AppState, Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { currentAppBuild } from "../lib/app-build";
import { type AppRelease, fetchLatestRelease, isUpdateAvailable } from "../lib/app-update";
import { MONO_FONT, useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";

/**
 * Slim notice above the stack when a newer release exists. The check is
 * best-effort: offline, rate-limited or repo-only failures render nothing.
 */
export function UpdateBanner() {
  const styles = useThemedStyles(createStyles);
  const [release, setRelease] = useState<AppRelease | null>(null);
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    let active = true;

    async function check() {
      try {
        const latest = await fetchLatestRelease();
        if (!active || !latest) return;
        if (isUpdateAvailable(latest, currentAppBuild())) setRelease(latest);
      } catch {
        // Update discovery is optional; never surface a network failure.
      }
    }

    void check();
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") void check();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  if (!release || dismissed) return null;

  return (
    <View style={styles.banner}>
      <View style={styles.textBlock}>
        <Text style={styles.title}>Update available</Text>
        <Text style={styles.subtitle}>
          v{release.versionName} build {release.build}
        </Text>
      </View>
      <Pressable
        accessibilityRole="button"
        onPress={() => void Linking.openURL(release.downloadUrl ?? release.htmlUrl)}
        style={styles.action}
      >
        <Text style={styles.actionText}>Get</Text>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Dismiss update notice"
        hitSlop={12}
        onPress={() => setDismissed(true)}
        style={styles.dismiss}
      >
        <Text style={styles.dismissText}>✕</Text>
      </Pressable>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    banner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 10,
      backgroundColor: palette.surface,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    textBlock: { flex: 1 },
    title: { color: palette.fg, fontSize: 13, fontWeight: "600" },
    subtitle: { color: palette.fgMuted, fontFamily: MONO_FONT, fontSize: 11, marginTop: 2 },
    action: {
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 999,
      paddingHorizontal: 14,
      paddingVertical: 6,
    },
    actionText: { color: palette.fg, fontSize: 12, fontWeight: "600" },
    dismiss: { padding: 2 },
    dismissText: { color: palette.fgMuted, fontSize: 14 },
  });
