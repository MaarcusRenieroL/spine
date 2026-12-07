import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { exportEncryptedSpineBackup, restoreEncryptedSpineBackup } from "@spine/core";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  Text as RNText,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { z } from "zod";
import {
  ListGroup,
  ListRow,
  NavHeader,
  Screen,
  SectionLabel,
  SegmentedControl,
  SwitchRow,
} from "../components/primitives";
import { Button, Card, ErrorBanner, HeroBanner, Input, Select, Text } from "../components/ui";
import { getLocalDb, getLocalDbScopeId } from "../lib/local-db";
import { macPilotApi, normalizeDaemonUrl } from "../lib/mac-pilot/api";
import type { AgentId } from "../lib/mac-pilot/types";
import {
  getNotificationPermissionStatus,
  requestNotificationPermissions,
  resyncScheduledNotificationsFromStores,
  sendTestNotification,
} from "../lib/notifications";
import {
  type DisplayNameValues,
  type PasswordConfirmValues,
  displayNameSchema,
  passwordConfirmSchema,
} from "../schemas/app-form-schemas";
import { useAuthStore } from "../state/auth-store";
import { useMacPilotStore } from "../state/mac-pilot-store";
import { useSyncStore } from "../state/sync-store";
import { useThemeStore } from "../state/theme-store";
import { useVaultKeyStore } from "../state/vault-key-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";
import { THEME_LIST } from "../theme/themes";

const AGENT_CHOICES: Array<{ value: string; label: string }> = [
  { value: "auto", label: "Auto" },
  { value: "agy", label: "agy" },
  { value: "opencode", label: "opencode" },
  { value: "gemini", label: "gemini" },
  { value: "ollama", label: "ollama" },
];

const daemonUrlFormSchema = z.object({
  daemonUrl: z
    .string()
    .trim()
    .min(1, "Enter your Mac IP or Tailscale URL")
    .refine((val) => {
      const normalized = normalizeDaemonUrl(val);
      if (!normalized) return false;
      try {
        new URL(normalized);
        return true;
      } catch {
        return false;
      }
    }, "Enter a valid IP, hostname, or http(s) URL"),
});

type DaemonUrlFormValues = z.infer<typeof daemonUrlFormSchema>;

export function SettingsScreen() {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const themeId = useThemeStore((s) => s.themeId);
  const setTheme = useThemeStore((s) => s.setTheme);

  const {
    displayName,
    email,
    serverUrl,
    serverReachable,
    biometricEnabled,
    twoFactorEnabled,
    enabledModules,
    loading,
    apiError,
    clearError,
    setReturnRouteAfterModules,
    updateSettings,
    deleteAccount,
    signOut,
  } = useAuthStore();
  const router = useRouter();
  const vaultDek = useVaultKeyStore((s) => s.dek);
  const [backupStatus, setBackupStatus] = useState<string | null>(null);
  const [backupBusy, setBackupBusy] = useState(false);
  const {
    status: syncStatus,
    pendingCount,
    lastSyncedAtMs,
    lastError: syncError,
    syncNow,
  } = useSyncStore();

  const savedDaemonUrl = useMacPilotStore((s) => s.daemonUrl);
  const macWsConnected = useMacPilotStore((s) => s.wsConnected);
  const preferredAgent = useMacPilotStore((s) => s.preferredAgent);
  const saveDaemonUrl = useMacPilotStore((s) => s.saveDaemonUrl);
  const clearDaemonConnection = useMacPilotStore((s) => s.clearDaemonConnection);
  const setPreferredAgent = useMacPilotStore((s) => s.setPreferredAgent);

  const [editingName, setEditingName] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notifPerm, setNotifPerm] = useState<string>("checking");
  const [notifStatusMsg, setNotifStatusMsg] = useState<string | null>(null);
  const [testingMac, setTestingMac] = useState(false);
  const [macTestMsg, setMacTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);

  useEffect(() => {
    void getNotificationPermissionStatus().then(setNotifPerm);
  }, []);

  const {
    control: nameControl,
    handleSubmit: handleNameSubmit,
    reset: resetNameForm,
    formState: { errors: nameErrors, isValid: isNameValid },
  } = useForm<DisplayNameValues>({
    resolver: zodResolver(displayNameSchema),
    defaultValues: { displayName },
    mode: "onTouched",
  });

  const {
    control: deleteControl,
    handleSubmit: handleDeleteSubmit,
    reset: resetDeleteForm,
    formState: {
      errors: deleteErrors,
      isValid: isDeleteValid,
      touchedFields: deleteTouched,
      isSubmitted: isDeleteSubmitted,
    },
  } = useForm<PasswordConfirmValues>({
    resolver: zodResolver(passwordConfirmSchema),
    defaultValues: { password: "" },
    mode: "onTouched",
  });

  const {
    control: daemonControl,
    handleSubmit: handleDaemonSubmit,
    watch: watchDaemon,
    reset: resetDaemonForm,
    formState: { errors: daemonErrors },
  } = useForm<DaemonUrlFormValues>({
    resolver: zodResolver(daemonUrlFormSchema),
    defaultValues: { daemonUrl: savedDaemonUrl },
  });

  useEffect(() => {
    resetDaemonForm({ daemonUrl: savedDaemonUrl });
  }, [savedDaemonUrl, resetDaemonForm]);

  const watchedDaemonUrl = watchDaemon("daemonUrl");
  const normalizedDaemonPreview = normalizeDaemonUrl(watchedDaemonUrl || "");

  async function onSaveName(values: DisplayNameValues) {
    const ok = await updateSettings({ name: values.displayName });
    if (ok) setEditingName(false);
  }

  const onSaveDaemon = handleDaemonSubmit(async (values) => {
    setTestingMac(true);
    setMacTestMsg(null);
    const normalized = await saveDaemonUrl(values.daemonUrl);
    resetDaemonForm({ daemonUrl: normalized });
    try {
      const m = await macPilotApi.getMonitor();
      setMacTestMsg({ ok: true, text: `Connected to ${m.hostname}` });
    } catch (err) {
      setMacTestMsg({
        ok: false,
        text: err instanceof Error ? err.message : `Could not reach ${normalized}`,
      });
    } finally {
      setTestingMac(false);
    }
  });

  return (
    <Screen header={<NavHeader title="Settings" onBack={() => router.back()} />}>
      {apiError ? (
        <View style={styles.errorBanner}>
          <RNText style={styles.errorBannerText}>{apiError}</RNText>
        </View>
      ) : null}

      <HeroBanner
        kicker={serverReachable ? "Owner · Connected" : "Owner · Offline"}
        title={displayName || "Owner"}
        subtitle={email}
        metrics={[
          { label: "2FA", value: twoFactorEnabled ? "On" : "Off" },
          { label: "Biometrics", value: biometricEnabled ? "On" : "Off" },
          { label: "Modules", value: `${enabledModules.length}` },
        ]}
      />

      <SectionLabel label="Theme Studio" />
      <Card>
        <Select
          label="Active Theme"
          value={themeId}
          options={THEME_LIST.map((preset) => ({
            value: preset.id,
            label: preset.name,
          }))}
          onChange={(nextId) => {
            void setTheme(nextId);
            const preset = THEME_LIST.find((t) => t.id === nextId);
            if (preset) {
              void updateSettings({ appearance_theme: preset.isDark ? "dark" : "light" });
            }
          }}
        />
        <View style={styles.themeTopRow}>
          <View style={styles.swatchRow}>
            {palette.previewColors.map((hex) => (
              <View
                key={hex}
                style={[
                  styles.swatchDot,
                  { backgroundColor: hex, borderColor: palette.borderStrong },
                ]}
              />
            ))}
          </View>
          <RNText style={[styles.themeSub, { color: palette.fgMuted }]} numberOfLines={1}>
            {palette.subtitle}
          </RNText>
        </View>
      </Card>

      <SectionLabel label="Remote Mac Companion" />
      <Card>
        <View style={styles.macStatusHeader}>
          <View style={styles.macStatusLeft}>
            <View
              style={[
                styles.statusDot,
                macWsConnected
                  ? styles.dotOnline
                  : savedDaemonUrl
                    ? styles.dotOffline
                    : styles.dotSetup,
              ]}
            />
            <RNText style={[styles.macStatusTitle, { color: palette.fg }]}>
              {macWsConnected
                ? "Daemon Online"
                : savedDaemonUrl
                  ? "Daemon Offline"
                  : "Not Connected"}
            </RNText>
          </View>
        </View>

        <Controller
          control={daemonControl}
          name="daemonUrl"
          render={({ field: { onChange, onBlur, value } }) => (
            <Input
              label="Mac IP or Tailscale URL (e.g. 100.115.157.19)"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              placeholder="100.x.y.z"
              error={daemonErrors.daemonUrl?.message}
              autoCapitalize="none"
              autoCorrect={false}
              mono
            />
          )}
        />
        {normalizedDaemonPreview ? (
          <RNText style={[styles.previewUrl, { color: palette.fgMuted }]}>
            Normalized: {normalizedDaemonPreview}
          </RNText>
        ) : null}

        <View style={styles.btnRow}>
          <View style={styles.flex}>
            <Button
              label="Save & Test"
              size="sm"
              loading={testingMac}
              onPress={() => void onSaveDaemon()}
            />
          </View>
          {savedDaemonUrl ? (
            <Button
              label="Disconnect"
              variant="outline"
              size="sm"
              onPress={() => {
                setMacTestMsg(null);
                void clearDaemonConnection();
              }}
            />
          ) : null}
        </View>

        {macTestMsg ? (
          macTestMsg.ok ? (
            <RNText style={styles.successText}>{macTestMsg.text}</RNText>
          ) : (
            <ErrorBanner message={macTestMsg.text} onDismiss={() => setMacTestMsg(null)} />
          )
        ) : null}

        <View style={styles.agentPrefBlock}>
          <RNText style={[styles.agentPrefLabel, { color: palette.fgMuted }]}>
            Default Remote Agent
          </RNText>
          <SegmentedControl<string>
            value={preferredAgent ?? "auto"}
            onChange={(val) => setPreferredAgent(val === "auto" ? null : (val as AgentId))}
            options={AGENT_CHOICES}
          />
        </View>

        <Pressable onPress={() => setGuideOpen((v) => !v)} style={styles.guideToggle}>
          <RNText style={[styles.guideLink, { color: palette.fg }]}>
            {guideOpen ? "▾ Hide Tailscale Setup Guide" : "▸ How to connect from anywhere"}
          </RNText>
        </Pressable>
        {guideOpen ? (
          <View
            style={[
              styles.guideBox,
              { backgroundColor: palette.surfaceAlt, borderColor: palette.border },
            ]}
          >
            <RNText style={[styles.guideText, { color: palette.fgMuted }]}>
              1. Install &amp; sign in to Tailscale on your Mac and phone using the same account.
              {"\n"}
              2. Ensure the standalone Remote Mac daemon is running on port 8787.{"\n"}
              3. Paste your Mac’s Tailscale IP above and tap Save &amp; Test.
            </RNText>
          </View>
        ) : null}
      </Card>

      <SectionLabel label="Account & Sync" />
      <ListGroup>
        <ListRow
          label="Display Name"
          value={displayName || "Owner"}
          left={<Ionicons name="person-outline" size={18} color={palette.fgMuted} />}
          chevron
          onPress={() => {
            resetNameForm({ displayName });
            setEditingName(true);
          }}
        />
        <ListRow
          label="Email"
          value={email}
          left={<Ionicons name="mail-outline" size={18} color={palette.fgMuted} />}
        />
        <ListRow
          label="Server"
          subtitle={serverReachable ? "Connected" : "Offline"}
          value={serverUrl}
          left={<Ionicons name="server-outline" size={18} color={palette.fgMuted} />}
          mono
        />
        <ListRow
          label="Sync Status"
          subtitle={
            syncError
              ? syncError
              : lastSyncedAtMs
                ? `Last synced ${new Date(lastSyncedAtMs).toLocaleTimeString()}`
                : "Not synced yet"
          }
          value={
            syncStatus === "syncing"
              ? "Syncing..."
              : pendingCount > 0
                ? `${pendingCount} pending`
                : "Up to date"
          }
          left={<Ionicons name="cloud-done-outline" size={18} color={palette.fgMuted} />}
        />
        <ListRow
          label="Sync Now"
          subtitle="Push local outbox & pull server updates"
          left={<Ionicons name="sync-outline" size={18} color={palette.fgMuted} />}
          chevron
          onPress={() => void syncNow()}
        />
        <ListRow
          label="Offline Queue Diagnostics"
          subtitle={syncError ? `Last error: ${syncError}` : "Review outbox & sync conflicts"}
          value={`${pendingCount} queued`}
          left={<Ionicons name="pulse-outline" size={18} color={palette.fgMuted} />}
          chevron
          onPress={() => router.push("/sync-conflicts")}
        />
        <ListRow
          label="Active Modules"
          subtitle="Choose which modules appear in Spine"
          value={`${enabledModules.length} active`}
          left={<Ionicons name="grid-outline" size={18} color={palette.fgMuted} />}
          chevron
          isLast
          onPress={() => {
            setReturnRouteAfterModules("settings");
            router.push("/setup/modules");
          }}
        />
      </ListGroup>

      <SectionLabel label="Notifications" />
      <Card>
        <ListRow
          label="OS Alert Permission"
          value={notifPerm}
          left={<Ionicons name="notifications-outline" size={18} color={palette.fgMuted} />}
          isLast
        />
        <View style={styles.btnRow}>
          <View style={styles.flex}>
            <Button
              label={notifPerm === "granted" ? "Resync Alerts" : "Enable Alerts"}
              variant="outline"
              size="sm"
              onPress={async () => {
                const granted = await requestNotificationPermissions();
                const next = await getNotificationPermissionStatus();
                setNotifPerm(next);
                if (granted) {
                  await resyncScheduledNotificationsFromStores();
                  setNotifStatusMsg("Notifications enabled and scheduled from local data.");
                } else {
                  setNotifStatusMsg("Permission not granted. Enable in system settings.");
                }
              }}
            />
          </View>
          <View style={styles.flex}>
            <Button
              label="Test Alert"
              variant="outline"
              size="sm"
              onPress={async () => {
                const ok = await sendTestNotification();
                setNotifStatusMsg(
                  ok
                    ? "Test alert sent."
                    : "Could not send test alert (check notification permissions or dev build).",
                );
              }}
            />
          </View>
        </View>
        {notifStatusMsg ? <Text variant="muted">{notifStatusMsg}</Text> : null}
      </Card>

      <SectionLabel label="Security & Zero-Knowledge Vault" />
      <Card>
        <SwitchRow
          label="Face ID Unlock"
          description="Use biometrics on this device"
          value={biometricEnabled}
          onValueChange={(val) => void updateSettings({ biometric_enabled: val })}
        />
      </Card>
      <ListGroup>
        <ListRow
          label="Two-Factor Auth"
          value={twoFactorEnabled ? "Enabled" : "Off"}
          left={<Ionicons name="key-outline" size={18} color={palette.fgMuted} />}
          chevron
          onPress={() => router.push("/settings/two-factor")}
        />
        <ListRow
          label="Vault Master Password"
          subtitle="Zero-knowledge DEK & 24-word recovery"
          left={<Ionicons name="shield-checkmark-outline" size={18} color={palette.fgMuted} />}
          chevron
          onPress={() => router.push("/settings/vault")}
        />
        <ListRow
          label="Change Password"
          left={<Ionicons name="lock-closed-outline" size={18} color={palette.fgMuted} />}
          chevron
          onPress={() => router.push("/settings/password")}
        />
        <ListRow
          label="Change Master Password"
          left={<Ionicons name="refresh-circle-outline" size={18} color={palette.fgMuted} />}
          chevron
          onPress={() => router.push("/settings/master-password")}
        />
        <ListRow
          label="Active Sessions"
          left={<Ionicons name="phone-portrait-outline" size={18} color={palette.fgMuted} />}
          chevron
          isLast
          onPress={() => router.push("/settings/sessions")}
        />
      </ListGroup>

      <SectionLabel label="Backup & Disaster Recovery (.spinebackup)" />
      <Card style={{ gap: 10 }}>
        <Text variant="muted">
          Export or restore an encrypted archive of all Spine modules using your Vault DEK.
        </Text>
        {backupStatus ? <Text variant="caption">{backupStatus}</Text> : null}
        <View style={{ flexDirection: "row", gap: 8 }}>
          <Button
            label="Export .spinebackup"
            size="sm"
            loading={backupBusy}
            onPress={() => {
              if (!vaultDek) {
                setBackupStatus("Unlock Vault first to encrypt .spinebackup.");
                return;
              }
              setBackupBusy(true);
              void (async () => {
                try {
                  const db = await getLocalDb(getLocalDbScopeId());
                  const { archiveText, totalRecords } = await exportEncryptedSpineBackup(
                    db,
                    vaultDek,
                  );
                  const dateTag = new Date().toISOString().slice(0, 10);
                  const path = `${FileSystem.cacheDirectory ?? ""}spine-${dateTag}.spinebackup`;
                  await FileSystem.writeAsStringAsync(path, archiveText);
                  if (await Sharing.isAvailableAsync()) {
                    await Sharing.shareAsync(path);
                  }
                  setBackupStatus(`Exported ${totalRecords} encrypted records.`);
                } catch (err) {
                  setBackupStatus(err instanceof Error ? err.message : "Export failed");
                } finally {
                  setBackupBusy(false);
                }
              })();
            }}
          />
          <Button
            label="Restore"
            size="sm"
            variant="outline"
            loading={backupBusy}
            onPress={() => {
              if (!vaultDek) {
                setBackupStatus("Unlock Vault first to decrypt .spinebackup.");
                return;
              }
              setBackupBusy(true);
              void (async () => {
                try {
                  const picked = await DocumentPicker.getDocumentAsync({
                    type: ["*/*"],
                    copyToCacheDirectory: true,
                  });
                  if (picked.canceled || !picked.assets?.[0]) return;
                  const archiveText = await FileSystem.readAsStringAsync(picked.assets[0].uri);
                  const db = await getLocalDb(getLocalDbScopeId());
                  const { restoredCount } = await restoreEncryptedSpineBackup(
                    db,
                    vaultDek,
                    archiveText,
                  );
                  setBackupStatus(`Restored ${restoredCount} records into local SQLite.`);
                } catch (err) {
                  setBackupStatus(err instanceof Error ? err.message : "Restore failed");
                } finally {
                  setBackupBusy(false);
                }
              })();
            }}
          />
        </View>
      </Card>

      <View style={styles.actions}>
        <Button label="Sign Out" variant="outline" onPress={() => void signOut()} />
        <Pressable
          onPress={() => setConfirmDelete(true)}
          style={({ pressed }) => [styles.deleteBtn, pressed && styles.deleteBtnPressed]}
        >
          <RNText style={styles.deleteBtnText}>Delete Account</RNText>
        </Pressable>
      </View>

      <Modal visible={editingName} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={[styles.modalSafe, { backgroundColor: palette.bg }]}>
          <NavHeader
            title="Display Name"
            right={
              <Button
                label="Cancel"
                variant="ghost"
                size="sm"
                onPress={() => setEditingName(false)}
              />
            }
          />
          <View style={styles.modalBody}>
            <Card>
              <Controller
                control={nameControl}
                name="displayName"
                render={({ field }) => (
                  <Input
                    label="Name"
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="Your name"
                    error={nameErrors.displayName?.message}
                  />
                )}
              />
              <Button
                label={loading ? "Saving..." : "Save"}
                loading={loading}
                disabled={!isNameValid || loading}
                onPress={() => void handleNameSubmit(onSaveName)()}
              />
            </Card>
          </View>
        </SafeAreaView>
      </Modal>

      <Modal visible={confirmDelete} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={[styles.modalSafe, { backgroundColor: palette.bg }]}>
          <NavHeader
            title="Delete Account"
            right={
              <Button
                label="Cancel"
                variant="ghost"
                size="sm"
                onPress={() => {
                  clearError();
                  resetDeleteForm({ password: "" });
                  setConfirmDelete(false);
                }}
              />
            }
          />
          <View style={styles.modalBody}>
            <Card>
              <Text variant="subtitle">Delete your Spine account?</Text>
              <Text variant="muted">
                This permanently removes your owner account, sessions, and 2FA configuration from
                the server. Enter your current password to confirm.
              </Text>
              {apiError ? (
                <View style={styles.errorBanner}>
                  <RNText style={styles.errorBannerText}>{apiError}</RNText>
                </View>
              ) : null}
              <Controller
                control={deleteControl}
                name="password"
                render={({ field: { value, onChange, onBlur } }) => (
                  <Input
                    label="Current Password"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="Enter your password"
                    secureTextEntry
                    error={
                      deleteTouched.password || isDeleteSubmitted
                        ? deleteErrors.password?.message
                        : undefined
                    }
                  />
                )}
              />
              <Pressable
                disabled={!isDeleteValid || loading}
                onPress={handleDeleteSubmit(async (vals) => {
                  const ok = await deleteAccount(vals.password);
                  if (ok) {
                    resetDeleteForm({ password: "" });
                    setConfirmDelete(false);
                  }
                })}
                style={({ pressed }) => [
                  styles.deleteConfirmBtn,
                  loading && { opacity: 0.75 },
                  !loading && !isDeleteValid && { opacity: 0.45 },
                  pressed && styles.deleteBtnPressed,
                ]}
              >
                {loading ? <ActivityIndicator size="small" color={palette.invertedFg} /> : null}
                <RNText style={styles.deleteConfirmText}>
                  {loading ? "Deleting..." : "Delete Permanently"}
                </RNText>
              </Pressable>
            </Card>
          </View>
        </SafeAreaView>
      </Modal>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    pressed: { opacity: 0.75 },
    themeGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    themeCard: {
      flexBasis: "47%",
      flexGrow: 1,
      borderRadius: 16,
      padding: 13,
      gap: 5,
    },
    themeTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 2,
    },
    swatchRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
    },
    swatchDot: {
      width: 14,
      height: 14,
      borderRadius: 7,
      borderWidth: 1,
    },
    themeName: {
      fontSize: 13.5,
      fontWeight: "700",
    },
    themeSub: {
      fontSize: 11.5,
    },
    macStatusHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    macStatusLeft: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
    },
    statusDot: { width: 8, height: 8, borderRadius: 4 },
    dotOnline: { backgroundColor: "#16A34A" },
    dotOffline: { backgroundColor: palette.danger },
    dotSetup: { backgroundColor: palette.fgSubtle },
    macStatusTitle: { fontSize: 13.5, fontWeight: "700" },
    linkText: { fontSize: 12.5, fontWeight: "600" },
    previewUrl: {
      fontFamily: MONO_FONT,
      fontSize: 11.5,
      ...TABULAR_NUMS,
    },
    btnRow: {
      flexDirection: "row",
      gap: 8,
      alignItems: "center",
    },
    successText: {
      fontSize: 13,
      fontWeight: "600",
      color: "#16A34A",
    },
    agentPrefBlock: {
      gap: 8,
      paddingTop: 4,
    },
    agentPrefLabel: {
      fontSize: 12,
      fontWeight: "600",
    },
    guideToggle: { paddingTop: 2 },
    guideLink: { fontSize: 13, fontWeight: "600" },
    guideBox: {
      borderWidth: 1,
      borderRadius: 10,
      padding: 11,
    },
    guideText: { fontSize: 12.5, lineHeight: 19 },
    errorBanner: {
      backgroundColor: palette.dangerSurface,
      borderWidth: 1,
      borderColor: palette.danger,
      borderRadius: 10,
      padding: 12,
    },
    errorBannerText: { color: palette.danger, fontSize: 13, fontWeight: "500" },
    actions: { marginTop: 8, gap: 10 },
    deleteBtn: {
      height: 48,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
      alignItems: "center",
      justifyContent: "center",
    },
    deleteBtnPressed: { opacity: 0.72 },
    deleteBtnText: { color: palette.danger, fontSize: 15, fontWeight: "600" },
    deleteConfirmBtn: {
      height: 48,
      borderRadius: 12,
      backgroundColor: palette.danger,
      flexDirection: "row",
      gap: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    deleteConfirmText: { color: palette.invertedFg, fontSize: 15, fontWeight: "600" },
    modalSafe: { flex: 1, backgroundColor: palette.bg },
    modalBody: { padding: 20, gap: 16 },
  });
