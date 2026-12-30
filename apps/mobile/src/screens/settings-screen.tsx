import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { exportEncryptedSpineBackup, restoreEncryptedSpineBackup, toDateString } from "@spine/core";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import type { ComponentProps } from "react";
import { useEffect, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { AppState, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { z } from "zod";
import { openUnknownSourcesSettings } from "../../modules/spine-system-hooks";
import { BottomSheet, HudCard, HudHero } from "../components/hud";
import {
  ListGroup,
  ListRow,
  NavHeader,
  Screen,
  SectionLabel,
  SwitchRow,
} from "../components/primitives";
import { Button, Card, ErrorBanner, Input, Select, Text } from "../components/ui";
import { currentAppBuild } from "../lib/app-build";
import { type AppRelease, fetchLatestRelease, isUpdateAvailable } from "../lib/app-update";
import {
  type UpdateInstallState,
  downloadAndInstallRelease,
  resumePendingApkInstall,
} from "../lib/app-updater";
import {
  NVIDIA_DEFAULT_MODELS,
  fetchNvidiaModels,
  fetchOllamaModels,
} from "../lib/jarvis/llm-client";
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
import { useJarvisStore } from "../state/jarvis-store";
import { useMacPilotStore } from "../state/mac-pilot-store";
import { useOnboardingStore } from "../state/onboarding-store";
import { useSyncStore } from "../state/sync-store";
import { useThemeStore } from "../state/theme-store";
import { useVaultKeyStore } from "../state/vault-key-store";
import { useXpStore } from "../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../theme/bw";
import { FONT_LIST, FONT_PRESETS } from "../theme/fonts";
import { type ModuleAccent, getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";
import { THEME_LIST } from "../theme/themes";

type IoniconName = ComponentProps<typeof Ionicons>["name"];

function SettingsRow({
  icon,
  accent,
  label,
  subtitle,
  value,
  chevron = false,
  mono = false,
  isLast = false,
  onPress,
}: {
  icon: IoniconName;
  accent: ModuleAccent;
  label: string;
  subtitle?: string;
  value?: string;
  chevron?: boolean;
  mono?: boolean;
  isLast?: boolean;
  onPress?: () => void;
}) {
  const palette = useThemePalette();
  const content = (
    <View
      style={[
        rowStyles.row,
        !isLast && {
          borderBottomWidth: StyleSheet.hairlineWidth,
          borderBottomColor: palette.border,
        },
      ]}
    >
      <View
        style={[rowStyles.squircle, { backgroundColor: accent.bg, borderColor: accent.border }]}
      >
        <Ionicons name={icon} size={18} color={accent.fg} />
      </View>
      <View style={rowStyles.copy}>
        <RNText style={[rowStyles.label, { color: palette.fg }]} numberOfLines={1}>
          {label}
        </RNText>
        {subtitle ? (
          <RNText style={[rowStyles.subtitle, { color: palette.fgMuted }]} numberOfLines={1}>
            {subtitle}
          </RNText>
        ) : null}
      </View>
      {value ? (
        <RNText
          style={[
            rowStyles.value,
            { color: palette.fgMuted },
            mono && { fontFamily: MONO_FONT, fontSize: 12 },
            TABULAR_NUMS,
          ]}
          numberOfLines={1}
        >
          {value}
        </RNText>
      ) : null}
      {chevron ? <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} /> : null}
    </View>
  );

  if (!onPress) return content;
  return (
    <Pressable onPress={onPress} style={({ pressed }) => [pressed && { opacity: 0.72 }]}>
      {content}
    </Pressable>
  );
}

const rowStyles = StyleSheet.create({
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 13,
  },
  squircle: {
    width: 36,
    height: 36,
    borderRadius: 11,
    borderWidth: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  copy: { flex: 1, gap: 2, minWidth: 0 },
  label: { fontSize: 15, fontWeight: "700", letterSpacing: -0.2 },
  subtitle: { fontSize: 12.5 },
  value: { fontSize: 13, fontWeight: "600", maxWidth: 120 },
});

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

export type SettingsSection =
  | "appearance"
  | "remote-mac"
  | "jarvis"
  | "account"
  | "notifications"
  | "backup";

const SECTION_TITLES: Record<SettingsSection, string> = {
  appearance: "Appearance & Fonts",
  "remote-mac": "Remote Mac",
  jarvis: "Cortex & AI",
  account: "Account & Sync",
  notifications: "Notifications",
  backup: "Backup & Recovery",
};

export function SettingsScreen({ section }: { section?: SettingsSection } = {}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const themeId = useThemeStore((s) => s.themeId);
  const setTheme = useThemeStore((s) => s.setTheme);
  const fontId = useThemeStore((s) => s.fontId);
  const setFont = useThemeStore((s) => s.setFont);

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
  const jarvisConfig = useJarvisStore((s) => s.config);
  const availableVoices = useJarvisStore((s) => s.availableVoices);
  const loadAvailableVoices = useJarvisStore((s) => s.loadAvailableVoices);
  const speakReply = useJarvisStore((s) => s.speakReply);
  const updateJarvisConfig = useJarvisStore((s) => s.updateConfig);
  const setJarvisOpen = useJarvisStore((s) => s.setOpen);

  const [editingName, setEditingName] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [notifPerm, setNotifPerm] = useState<string>("checking");
  const [notifStatusMsg, setNotifStatusMsg] = useState<string | null>(null);
  const [testingMac, setTestingMac] = useState(false);
  const [macTestMsg, setMacTestMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [guideOpen, setGuideOpen] = useState(false);
  const [guidesResetNote, setGuidesResetNote] = useState<string | null>(null);
  const [jarvisModels, setJarvisModels] = useState<string[]>([]);
  const [fetchingJarvisModels, setFetchingJarvisModels] = useState(false);
  const [jarvisModelNote, setJarvisModelNote] = useState<string | null>(null);
  const resetAllModuleGuides = useOnboardingStore((s) => s.resetAllModuleGuides);
  const completedGuidesCount = useOnboardingStore((s) => s.completedModules.length);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [availableRelease, setAvailableRelease] = useState<AppRelease | null>(null);
  const [updateCheckNote, setUpdateCheckNote] = useState<string | null>(null);
  const [installState, setInstallState] = useState<UpdateInstallState>({ status: "idle" });
  const installStateRef = useRef<UpdateInstallState>(installState);
  installStateRef.current = installState;
  const currentBuild = currentAppBuild();
  const { summary: xpSummary, loadXp } = useXpStore();

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

  useEffect(() => {
    void getNotificationPermissionStatus().then(setNotifPerm);
  }, []);

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState !== "active") return;
      const current = installStateRef.current;
      if (current.status === "awaiting_permission") {
        void resumePendingApkInstall(current.localUri, setInstallState);
      }
    });
    return () => sub.remove();
  }, []);

  async function handleAppUpdatePress() {
    if (installState.status === "downloading" || checkingUpdate) return;
    if (installState.status === "awaiting_permission") {
      await openUnknownSourcesSettings();
      return;
    }
    if (installState.status === "installing") {
      await resumePendingApkInstall(installState.localUri, setInstallState);
      return;
    }
    if (availableRelease) {
      await downloadAndInstallRelease(availableRelease, setInstallState);
      return;
    }
    setCheckingUpdate(true);
    setUpdateCheckNote(null);
    try {
      const latest = await fetchLatestRelease();
      if (!latest) {
        setUpdateCheckNote("No published APK release found.");
        return;
      }
      if (!isUpdateAvailable(latest, currentBuild)) {
        setUpdateCheckNote("You are on the latest version.");
        return;
      }
      setAvailableRelease(latest);
      await downloadAndInstallRelease(latest, setInstallState);
    } catch {
      setUpdateCheckNote("Unable to check for updates right now.");
    } finally {
      setCheckingUpdate(false);
    }
  }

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

  const [notifBusy, setNotifBusy] = useState(false);
  const title = section ? SECTION_TITLES[section] : "Settings";

  return (
    <Screen header={<NavHeader title={title} onBack={() => router.back()} />}>
      <ErrorBanner message={apiError} onDismiss={clearError} />

      {!section ? (
        <>
          <HudHero
            kicker={serverReachable ? "Owner · Connected" : "Owner · Offline"}
            title={displayName || "Owner"}
            summary={xpSummary}
            accent={getModuleAccent("settings", palette.isDark).fg}
            stats={[
              {
                label: "2FA",
                value: twoFactorEnabled ? "On" : "Off",
                color: twoFactorEnabled ? palette.accent : palette.fgMuted,
              },
              {
                label: "Biometrics",
                value: biometricEnabled ? "On" : "Off",
                color: biometricEnabled ? palette.accent : palette.fgMuted,
              },
              { label: "Modules", value: `${enabledModules.length}` },
            ]}
          />

          <SectionLabel label="Preferences & System" />
          <HudCard style={styles.groupCard}>
            <SettingsRow
              icon="color-palette-outline"
              accent={getModuleAccent("reviews", palette.isDark)}
              label="Appearance & Fonts"
              subtitle={palette.subtitle}
              value={FONT_PRESETS[fontId].name}
              chevron
              onPress={() => router.push("/settings/appearance")}
            />
            <SettingsRow
              icon="terminal-outline"
              accent={getModuleAccent("mac-pilot", palette.isDark)}
              label="Remote Mac Companion"
              subtitle={savedDaemonUrl ? "Daemon URL configured" : "Not configured"}
              value={macWsConnected ? "Online" : savedDaemonUrl ? "Offline" : "Setup"}
              chevron
              onPress={() => router.push("/settings/remote-mac")}
            />
            <SettingsRow
              icon="sparkles-outline"
              accent={getModuleAccent("knowledge", palette.isDark)}
              label="Cortex & AI"
              subtitle="Voice, NVIDIA NIM, Ollama & 3-tier approvals"
              value={
                jarvisConfig.provider === "nvidia"
                  ? "NVIDIA"
                  : jarvisConfig.provider === "ollama"
                    ? "Ollama"
                    : "Offline"
              }
              chevron
              onPress={() => router.push("/settings/jarvis")}
            />
            <SettingsRow
              icon="cloud-done-outline"
              accent={getModuleAccent("tasks", palette.isDark)}
              label="Account & Sync"
              subtitle={serverReachable ? email : `${email} · Offline`}
              value={
                syncStatus === "syncing"
                  ? "Syncing..."
                  : pendingCount > 0
                    ? `${pendingCount} pending`
                    : "Synced"
              }
              chevron
              onPress={() => router.push("/settings/account")}
            />
            <SettingsRow
              icon="notifications-outline"
              accent={getModuleAccent("automations", palette.isDark)}
              label="Notifications"
              subtitle="Reminders & Blocking Alert schedule"
              value={notifPerm}
              chevron
              onPress={() => router.push("/settings/notifications")}
            />
            <SettingsRow
              icon="archive-outline"
              accent={getModuleAccent("vault", palette.isDark)}
              label="Backup & Recovery"
              subtitle=".spinebackup encrypted local archive"
              value={vaultDek ? "Ready" : "Locked"}
              chevron
              isLast
              onPress={() => router.push("/settings/backup")}
            />
          </HudCard>
        </>
      ) : null}

      {section === "appearance" ? (
        <>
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
            <Select
              label="App Font"
              value={fontId}
              options={FONT_LIST.map((preset) => ({
                value: preset.id,
                label: preset.name,
                subtitle: preset.description,
              }))}
              onChange={(nextFont) => void setFont(nextFont)}
            />
            <Text variant="muted" style={{ fontSize: 13 }}>
              {FONT_PRESETS[fontId].description} — &ldquo;Focus on what matters today.&rdquo;
            </Text>
          </Card>

          <SectionLabel label="Onboarding & Guides" />
          <ListGroup>
            <ListRow
              label="Replay Setup Wizard"
              subtitle="Re-pick focus goals, daily target, and modules"
              left={<Ionicons name="sparkles-outline" size={18} color={palette.fgMuted} />}
              chevron
              onPress={() => router.push("/setup/rhythm")}
            />
            <ListRow
              label="Reset Module Steppers"
              subtitle={guidesResetNote ?? `${completedGuidesCount} module guides completed`}
              left={<Ionicons name="refresh-outline" size={18} color={palette.fgMuted} />}
              chevron
              isLast
              onPress={() => {
                void resetAllModuleGuides().then(() => {
                  setGuidesResetNote("All module steppers reset — they will appear on next visit.");
                });
              }}
            />
          </ListGroup>
        </>
      ) : null}

      {section === "jarvis" ? (
        <>
          <SectionLabel label="Cortex AI Provider" />
          <Card>
            <Select
              label="Active Provider"
              value={jarvisConfig.provider}
              options={[
                { value: "nvidia", label: "NVIDIA NIM", subtitle: "BYOK cloud models" },
                { value: "ollama", label: "Ollama", subtitle: "Local network model" },
                { value: "offline", label: "Offline Rules", subtitle: "No network required" },
              ]}
              onChange={(provider) => void updateJarvisConfig({ provider })}
            />
            {jarvisConfig.provider === "nvidia" ? (
              <>
                <Input
                  label="NVIDIA NIM API Key"
                  value={jarvisConfig.nvidiaApiKey}
                  onChangeText={(nvidiaApiKey) => void updateJarvisConfig({ nvidiaApiKey })}
                  placeholder="nvapi-..."
                  secureTextEntry
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Select
                  label="NVIDIA Model"
                  value={jarvisConfig.nvidiaModel}
                  options={(jarvisModels.length > 0 ? jarvisModels : [...NVIDIA_DEFAULT_MODELS])
                    .filter((v, i, arr) => arr.indexOf(v) === i)
                    .map((m) => ({ value: m, label: m }))}
                  onChange={(nvidiaModel) => void updateJarvisConfig({ nvidiaModel })}
                />
                <Button
                  label={fetchingJarvisModels ? "Fetching..." : "Fetch Live Models"}
                  variant="outline"
                  size="sm"
                  loading={fetchingJarvisModels}
                  onPress={() => {
                    void (async () => {
                      setFetchingJarvisModels(true);
                      setJarvisModelNote(null);
                      try {
                        const models = await fetchNvidiaModels(jarvisConfig.nvidiaApiKey);
                        setJarvisModels(models);
                        setJarvisModelNote(`Loaded ${models.length} live models.`);
                        if (models[0] && !models.includes(jarvisConfig.nvidiaModel)) {
                          await updateJarvisConfig({ nvidiaModel: models[0] });
                        }
                      } catch (err) {
                        setJarvisModelNote(
                          err instanceof Error ? err.message : "Failed to fetch models.",
                        );
                      } finally {
                        setFetchingJarvisModels(false);
                      }
                    })();
                  }}
                />
                {jarvisModelNote ? <Text variant="muted">{jarvisModelNote}</Text> : null}
              </>
            ) : null}
            {jarvisConfig.provider === "ollama" ? (
              <>
                <Input
                  label="Ollama URL"
                  value={jarvisConfig.ollamaUrl}
                  onChangeText={(ollamaUrl) => void updateJarvisConfig({ ollamaUrl })}
                  placeholder="Leave default to proxy via Remote Mac"
                  autoCapitalize="none"
                  autoCorrect={false}
                />
                <Select
                  label="Ollama Model"
                  value={jarvisConfig.ollamaModel}
                  options={(jarvisModels.length > 0
                    ? jarvisModels
                    : [jarvisConfig.ollamaModel || "llama3.2", "qwen2.5-coder:7b", "mistral"]
                  )
                    .filter((v, i, arr) => arr.indexOf(v) === i)
                    .map((m) => ({ value: m, label: m }))}
                  onChange={(ollamaModel) => void updateJarvisConfig({ ollamaModel })}
                />
                <Button
                  label={fetchingJarvisModels ? "Fetching..." : "Fetch Mac Ollama Models"}
                  variant="outline"
                  size="sm"
                  loading={fetchingJarvisModels}
                  onPress={() => {
                    void (async () => {
                      setFetchingJarvisModels(true);
                      setJarvisModelNote(null);
                      try {
                        const models = await fetchOllamaModels(
                          jarvisConfig.ollamaUrl,
                          savedDaemonUrl,
                        );
                        setJarvisModels(models);
                        setJarvisModelNote(`Loaded ${models.length} Mac Ollama models.`);
                        if (models[0] && !models.includes(jarvisConfig.ollamaModel)) {
                          await updateJarvisConfig({ ollamaModel: models[0] });
                        }
                      } catch (err) {
                        setJarvisModelNote(
                          err instanceof Error ? err.message : "Failed to fetch models.",
                        );
                      } finally {
                        setFetchingJarvisModels(false);
                      }
                    })();
                  }}
                />
                {jarvisModelNote ? <Text variant="muted">{jarvisModelNote}</Text> : null}
              </>
            ) : null}
          </Card>

          <SectionLabel label="Voice & Approvals" />
          <Card>
            <Select
              label="Cortex Voice"
              value={jarvisConfig.voiceId}
              options={[
                { value: "", label: "System Default" },
                ...availableVoices.map((v) => ({ value: v.id, label: v.name })),
              ]}
              onChange={(voiceId) => void updateJarvisConfig({ voiceId })}
            />
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                label="Load Voices"
                variant="outline"
                size="sm"
                onPress={() => void loadAvailableVoices()}
              />
              <Button
                label="Preview Voice"
                variant="outline"
                size="sm"
                onPress={() => void speakReply("Hi, I'm Cortex. Ready whenever you are.")}
              />
            </View>
          </Card>

          <ListGroup>
            <SwitchRow
              label="Auto-approve Tier 2 actions"
              description="Tier 1 reads auto-run; Tier 3 shell & AppleScript always prompt"
              value={jarvisConfig.autoApproveTier2}
              onValueChange={(autoApproveTier2) => void updateJarvisConfig({ autoApproveTier2 })}
            />
            <ListRow
              label="Open Cortex Voice"
              subtitle="Launch the voice assistant orb now"
              left={<Ionicons name="sparkles-outline" size={18} color={palette.fgMuted} />}
              chevron
              isLast
              onPress={() => setJarvisOpen(true)}
            />
          </ListGroup>
        </>
      ) : null}

      {section === "remote-mac" ? (
        <>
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
                  editable={!testingMac && !loading}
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
                  disabled={testingMac || loading}
                  onPress={() => void onSaveDaemon()}
                />
              </View>
              {savedDaemonUrl ? (
                <Button
                  label="Disconnect"
                  variant="outline"
                  size="sm"
                  disabled={testingMac || loading}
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

            <Select
              label="Default Remote Agent"
              value={preferredAgent ?? "auto"}
              onChange={(val) => setPreferredAgent(val === "auto" ? null : (val as AgentId))}
              options={AGENT_CHOICES}
            />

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
                  1. Install &amp; sign in to Tailscale on your Mac and phone using the same
                  account.
                  {"\n"}
                  2. Ensure the standalone Remote Mac daemon is running on port 8787.{"\n"}
                  3. Paste your Mac’s Tailscale IP above and tap Save &amp; Test.
                </RNText>
              </View>
            ) : null}
          </Card>
        </>
      ) : null}

      {section === "account" ? (
        <>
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

          <SectionLabel label="App Updates" />
          <ListGroup>
            <ListRow
              label="App Version"
              value={`v${currentBuild.versionName} (build ${currentBuild.build})`}
              left={
                <Ionicons name="information-circle-outline" size={18} color={palette.fgMuted} />
              }
              mono
            />
            <ListRow
              label={
                installState.status === "downloading"
                  ? "Downloading Update..."
                  : installState.status === "awaiting_permission"
                    ? "Allow App Installs"
                    : installState.status === "installing"
                      ? "Ready to Install"
                      : availableRelease
                        ? `Install v${availableRelease.versionName}`
                        : "Check for Updates"
              }
              subtitle={
                installState.status === "downloading"
                  ? `Downloading ${installState.progress}%`
                  : installState.status === "awaiting_permission"
                    ? "Enable 'Allow from this source' in Settings"
                    : installState.status === "installing"
                      ? "Tap Update in the Android prompt"
                      : installState.status === "error"
                        ? installState.message
                        : (updateCheckNote ??
                          (availableRelease
                            ? `Build ${availableRelease.build} ready to download`
                            : "Download & install directly from GitHub Releases"))
              }
              value={
                checkingUpdate
                  ? "Checking..."
                  : installState.status === "downloading"
                    ? `${installState.progress}%`
                    : availableRelease
                      ? `b${availableRelease.build}`
                      : undefined
              }
              left={<Ionicons name="download-outline" size={18} color={palette.fgMuted} />}
              chevron={installState.status !== "downloading" && !checkingUpdate}
              isLast
              onPress={() => void handleAppUpdatePress()}
            />
          </ListGroup>
        </>
      ) : null}

      {section === "notifications" ? (
        <>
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
                  loading={notifBusy}
                  disabled={notifBusy}
                  onPress={async () => {
                    setNotifBusy(true);
                    try {
                      const granted = await requestNotificationPermissions();
                      const next = await getNotificationPermissionStatus();
                      setNotifPerm(next);
                      if (granted) {
                        await resyncScheduledNotificationsFromStores();
                        setNotifStatusMsg("Notifications enabled and scheduled from local data.");
                      } else {
                        setNotifStatusMsg("Permission not granted. Enable in system settings.");
                      }
                    } finally {
                      setNotifBusy(false);
                    }
                  }}
                />
              </View>
              <View style={styles.flex}>
                <Button
                  label="Test Alert"
                  variant="outline"
                  size="sm"
                  disabled={notifBusy}
                  onPress={async () => {
                    setNotifBusy(true);
                    try {
                      const ok = await sendTestNotification();
                      setNotifStatusMsg(
                        ok
                          ? "Test alert sent."
                          : "Could not send test alert (check notification permissions or dev build).",
                      );
                    } finally {
                      setNotifBusy(false);
                    }
                  }}
                />
              </View>
            </View>
            {notifStatusMsg ? <Text variant="muted">{notifStatusMsg}</Text> : null}
          </Card>
        </>
      ) : null}

      {!section ? (
        <>
          <SectionLabel label="Security & Zero-Knowledge Vault" />
          <HudCard style={styles.groupCard}>
            <View style={styles.switchWrap}>
              <SwitchRow
                label="Face ID Unlock"
                description="Use biometrics on this device"
                value={biometricEnabled}
                onValueChange={(val) => void updateSettings({ biometric_enabled: val })}
              />
            </View>
            <SettingsRow
              icon="key-outline"
              accent={getModuleAccent("vault", palette.isDark)}
              label="Two-Factor Auth"
              value={twoFactorEnabled ? "Enabled" : "Off"}
              chevron
              onPress={() => router.push("/settings/two-factor")}
            />
            <SettingsRow
              icon="shield-checkmark-outline"
              accent={getModuleAccent("vault", palette.isDark)}
              label="Vault Master Password"
              subtitle="Zero-knowledge DEK & 24-word recovery"
              chevron
              onPress={() => router.push("/settings/vault")}
            />
            <SettingsRow
              icon="lock-closed-outline"
              accent={getModuleAccent("settings", palette.isDark)}
              label="Change Password"
              chevron
              onPress={() => router.push("/settings/password")}
            />
            <SettingsRow
              icon="refresh-circle-outline"
              accent={getModuleAccent("settings", palette.isDark)}
              label="Change Master Password"
              chevron
              onPress={() => router.push("/settings/master-password")}
            />
            <SettingsRow
              icon="phone-portrait-outline"
              accent={getModuleAccent("today", palette.isDark)}
              label="Active Sessions"
              chevron
              isLast
              onPress={() => router.push("/settings/sessions")}
            />
          </HudCard>
        </>
      ) : null}

      {section === "backup" ? (
        <>
          <SectionLabel label="Backup & Disaster Recovery (.spinebackup)" />
          <Card style={{ gap: 10 }}>
            <Text variant="muted">
              Export or restore an encrypted archive of all Spine modules using your Vault DEK.
            </Text>
            {!vaultDek ? (
              <ErrorBanner message="Unlock your Vault first to export or restore an encrypted .spinebackup." />
            ) : null}
            {backupStatus ? <Text variant="caption">{backupStatus}</Text> : null}
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Button
                label="Export .spinebackup"
                size="sm"
                loading={backupBusy}
                disabled={!vaultDek || backupBusy}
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
                      const dateTag = toDateString();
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
                disabled={!vaultDek || backupBusy}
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
        </>
      ) : null}

      {!section ? (
        <View style={styles.actions}>
          <Button
            label="Sign Out"
            variant="outline"
            disabled={loading}
            onPress={() => void signOut()}
          />
          <Pressable
            disabled={loading}
            onPress={() => setConfirmDelete(true)}
            style={({ pressed }) => [styles.deleteBtn, pressed && styles.deleteBtnPressed]}
          >
            <RNText style={styles.deleteBtnText}>Delete Account</RNText>
          </Pressable>
        </View>
      ) : null}

      <BottomSheet
        visible={editingName}
        title="Display Name"
        subtitle="Update the owner name shown across Spine."
        onClose={() => setEditingName(false)}
        footer={
          <Button
            label={loading ? "Saving..." : "Save"}
            variant="accent"
            loading={loading}
            disabled={!isNameValid || loading}
            onPress={() => void handleNameSubmit(onSaveName)()}
          />
        }
      >
        <Controller
          control={nameControl}
          name="displayName"
          render={({ field }) => (
            <Input
              label="Name"
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              editable={!loading}
              placeholder="Your name"
              error={nameErrors.displayName?.message}
            />
          )}
        />
      </BottomSheet>

      <BottomSheet
        visible={confirmDelete}
        title="Delete Account"
        subtitle="This permanently removes your owner account, sessions, and 2FA configuration."
        onClose={() => {
          clearError();
          resetDeleteForm({ password: "" });
          setConfirmDelete(false);
        }}
        footer={
          <>
            <Button
              label={loading ? "Deleting..." : "Delete Permanently"}
              variant="accent"
              loading={loading}
              disabled={!isDeleteValid || loading}
              onPress={handleDeleteSubmit(async (vals) => {
                const ok = await deleteAccount(vals.password);
                if (ok) {
                  resetDeleteForm({ password: "" });
                  setConfirmDelete(false);
                }
              })}
            />
            <Button
              label="Cancel"
              variant="outline"
              onPress={() => {
                clearError();
                resetDeleteForm({ password: "" });
                setConfirmDelete(false);
              }}
            />
          </>
        }
      >
        <ErrorBanner message={apiError} onDismiss={clearError} />
        <Controller
          control={deleteControl}
          name="password"
          render={({ field: { value, onChange, onBlur } }) => (
            <Input
              label="Current Password"
              value={value}
              onChangeText={onChange}
              onBlur={onBlur}
              editable={!loading}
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
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    groupCard: {
      padding: 0,
      gap: 0,
    },
    switchWrap: {
      paddingHorizontal: 16,
      paddingVertical: 6,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    pressed: { opacity: 0.75 },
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
