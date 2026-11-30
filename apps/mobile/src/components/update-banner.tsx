import { useEffect, useRef, useState } from "react";
import { AppState, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import {
  hasNativeApkInstaller,
  openUnknownSourcesSettings,
} from "../../modules/spine-system-hooks";
import { currentAppBuild } from "../lib/app-build";
import { type AppRelease, fetchLatestRelease, isUpdateAvailable } from "../lib/app-update";
import {
  type UpdateInstallState,
  downloadAndInstallRelease,
  resumePendingApkInstall,
} from "../lib/app-updater";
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
  const [installState, setInstallState] = useState<UpdateInstallState>({ status: "idle" });
  const installStateRef = useRef<UpdateInstallState>(installState);
  installStateRef.current = installState;

  useEffect(() => {
    let active = true;

    async function check() {
      try {
        const latest = await fetchLatestRelease();
        if (!active || !latest) return;
        if (isUpdateAvailable(latest, currentAppBuild())) {
          setRelease(latest);
        }
      } catch {
        // Update discovery is optional; never surface a network failure.
      }
    }

    void check();
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") return;
      const current = installStateRef.current;
      if (current.status === "awaiting_permission") {
        void resumePendingApkInstall(current.localUri, setInstallState);
        return;
      }
      void check();
    });
    return () => {
      active = false;
      sub.remove();
    };
  }, []);

  if (__DEV__ || !release || dismissed) return null;

  const canDirectInstall = Platform.OS === "android" && hasNativeApkInstaller();

  let title = "Update available";
  let subtitle = `v${release.versionName} build ${release.build}`;
  let actionLabel = canDirectInstall ? "Update" : "Get";
  let actionDisabled = false;

  if (installState.status === "downloading") {
    title = "Downloading update...";
    subtitle = `v${release.versionName} · ${installState.progress}%`;
    actionLabel = `${installState.progress}%`;
    actionDisabled = true;
  } else if (installState.status === "awaiting_permission") {
    title = "Allow app installs";
    subtitle = "Enable 'Allow from this source', then return";
    actionLabel = "Settings";
  } else if (installState.status === "installing") {
    title = "Ready to install";
    subtitle = "Tap Update in the Android prompt";
    actionLabel = "Install";
  } else if (installState.status === "error") {
    title = "Update failed";
    subtitle = installState.message;
    actionLabel = "Retry";
  }

  function handleAction() {
    if (!release) return;
    if (installState.status === "awaiting_permission") {
      void openUnknownSourcesSettings();
      return;
    }
    if (installState.status === "installing") {
      void resumePendingApkInstall(installState.localUri, setInstallState);
      return;
    }
    void downloadAndInstallRelease(release, setInstallState);
  }

  return (
    <View style={styles.container}>
      <View style={styles.banner}>
        <View style={styles.textBlock}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          disabled={actionDisabled}
          onPress={handleAction}
          style={[styles.action, actionDisabled && styles.actionDisabled]}
        >
          <Text style={styles.actionText}>{actionLabel}</Text>
        </Pressable>
        {installState.status !== "downloading" ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Dismiss update notice"
            hitSlop={12}
            onPress={() => setDismissed(true)}
            style={styles.dismiss}
          >
            <Text style={styles.dismissText}>✕</Text>
          </Pressable>
        ) : null}
      </View>
      {installState.status === "downloading" ? (
        <View style={styles.progressTrack}>
          <View style={[styles.progressFill, { width: `${installState.progress}%` }]} />
        </View>
      ) : null}
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: {
      backgroundColor: palette.surface,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    banner: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
      paddingHorizontal: 16,
      paddingVertical: 10,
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
    actionDisabled: {
      opacity: 0.6,
    },
    actionText: { color: palette.fg, fontSize: 12, fontWeight: "600" },
    dismiss: { padding: 2 },
    dismissText: { color: palette.fgMuted, fontSize: 14 },
    progressTrack: {
      height: 2,
      backgroundColor: palette.border,
      width: "100%",
    },
    progressFill: {
      height: 2,
      backgroundColor: palette.accent,
    },
  });
