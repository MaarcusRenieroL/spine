import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  SAFETY_WHITELIST_APPS,
  UNLOCK_PASS_CATALOG,
  type UnlockPassCatalogItem,
  getAppUnlockPassPayload,
  getBlockerRulePayload,
  getFocusSessionPayload,
  getXpEventPayload,
} from "@spine/core";
import type { FocusMode } from "@spine/types";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  Alert,
  AppState,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import {
  type BlockerPermissionsStatus,
  getBlockerPermissionsStatus,
  openAccessibilitySettings,
  openAppDetailsSettings,
  openOverlaySettings,
  openUsageAccessSettings,
  requestDeviceAdmin,
  startDnsVpn,
  stopDnsVpn,
} from "../../../modules/spine-blocker";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import { InstalledAppPickerModal } from "../../components/focus/installed-app-picker-modal";
import { type PickedTask, TaskPickerModal } from "../../components/focus/task-picker";
import { ProgressRing } from "../../components/habits/progress-ring";
import {
  ListGroup,
  ListRow,
  ModalSafeArea,
  NavHeader,
  Screen,
  SectionLabel,
  SegmentedControl,
  SwitchRow,
} from "../../components/primitives";
import { Badge, Button, Card, ErrorBanner, Input, LoadingState, Text } from "../../components/ui";
import { XpHudCard } from "../../components/xp/xp-hud-card";
import {
  type BlockerKeywordValues,
  type FocusSessionStartValues,
  blockerKeywordSchema,
  focusSessionStartSchema,
} from "../../schemas/app-form-schemas";
import {
  type AppLimitRuleValues,
  appLimitRuleSchema,
  submitAppLimitRuleForm,
  useFocusStore,
} from "../../state/focus-store";
import { useXpStore } from "../../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

type FocusTab = "timer" | "lockdown" | "shop" | "history";

const PRESETS: ReadonlyArray<{ id: string; label: string; mode: FocusMode; sec: number }> = [
  { id: "pomo25", label: "Pomodoro 25m", mode: "POMODORO", sec: 1500 },
  { id: "deep50", label: "Deep 50m", mode: "CUSTOM", sec: 3000 },
  { id: "sprint15", label: "Sprint 15m", mode: "CUSTOM", sec: 900 },
  { id: "stopwatch", label: "Stopwatch", mode: "STOPWATCH", sec: 0 },
];

function formatMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export function FocusScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const {
    error,
    loading,
    saving,
    activeSession,
    elapsedSec,
    sessions,
    stats,
    blocker,
    loadFocus,
    tick,
    startSession,
    pauseSession,
    resumeSession,
    completeSession,
    cancelSession,
    toggleRule,
    spendGrace,
    resetGrace,
    incrementReelsBlocked,
    enableAntiTamper,
    addKeyword,
    removeKeyword,
    addAppLimit,
    deleteRule,
    setEarnToUnlock,
    setFullPhoneLockdown,
    updateAllowedApps,
    clearError,
  } = useFocusStore();
  const {
    summary: xpSummary,
    saving: xpSaving,
    error: xpError,
    loadXp,
    purchasePass,
    revokePass,
    clearError: clearXpError,
  } = useXpStore();

  const [tab, setTab] = useState<FocusTab>(() => {
    if (params.tab === "lockdown" || params.tab === "blocker") return "lockdown";
    if (params.tab === "shop") return "shop";
    if (params.tab === "history") return "history";
    return "timer";
  });
  const [presetId, setPresetId] = useState("pomo25");
  const [addRuleOpen, setAddRuleOpen] = useState(false);
  const [taskPickerOpen, setTaskPickerOpen] = useState(false);
  const [allowPickerOpen, setAllowPickerOpen] = useState(false);
  const [pendingPassItem, setPendingPassItem] = useState<UnlockPassCatalogItem | null>(null);
  const [schedStart, setSchedStart] = useState("22:00");
  const [schedEnd, setSchedEnd] = useState("07:00");
  const [nowTickMs, setNowTickMs] = useState(() => Date.now());
  const [osPerms, setOsPerms] = useState<BlockerPermissionsStatus>(() =>
    getBlockerPermissionsStatus(),
  );

  useEffect(() => {
    if (params.tab === "lockdown" || params.tab === "blocker") setTab("lockdown");
    else if (params.tab === "shop") setTab("shop");
    else if (params.tab === "history") setTab("history");
  }, [params.tab]);

  useEffect(() => {
    if (blocker?.lockdownScheduleStartHHMM) setSchedStart(blocker.lockdownScheduleStartHHMM);
    if (blocker?.lockdownScheduleEndHHMM) setSchedEnd(blocker.lockdownScheduleEndHHMM);
  }, [blocker?.lockdownScheduleStartHHMM, blocker?.lockdownScheduleEndHHMM]);

  const refreshOsPerms = () => setOsPerms(getBlockerPermissionsStatus());

  useEffect(() => {
    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        setOsPerms(getBlockerPermissionsStatus());
      }
    });
    return () => sub.remove();
  }, []);

  const osActiveCount = [
    osPerms.accessibilityEnabled,
    osPerms.overlayEnabled,
    osPerms.usageStatsEnabled,
    osPerms.deviceAdminEnabled,
    osPerms.dnsVpnActive,
  ].filter(Boolean).length;
  const [boundTask, setBoundTask] = useState<PickedTask | null>(null);

  const {
    control: sessionControl,
    handleSubmit: handleStartSubmit,
    watch: watchSession,
    setValue: setSessionValue,
    formState: { errors: sessionErrors },
  } = useForm<FocusSessionStartValues>({
    resolver: zodResolver(focusSessionStartSchema),
    defaultValues: { sessionLabel: "Deep Work", strictLock: true },
    mode: "onTouched",
  });

  const {
    control: keywordControl,
    handleSubmit: handleKeywordSubmit,
    reset: resetKeywordForm,
    formState: { errors: keywordErrors },
  } = useForm<BlockerKeywordValues>({
    resolver: zodResolver(blockerKeywordSchema),
    defaultValues: { keyword: "" },
    mode: "onSubmit",
  });

  const {
    control: appLimitControl,
    handleSubmit: handleAppLimitSubmit,
    reset: resetAppLimitForm,
    formState: { errors: appLimitErrors },
  } = useForm<AppLimitRuleValues>({
    resolver: zodResolver(appLimitRuleSchema),
    defaultValues: { name: "", packageOrDomain: "", dailyCapMins: "" },
    mode: "onSubmit",
  });

  const sessionLabel = watchSession("sessionLabel");

  function handleTaskPicked(picked: PickedTask) {
    setBoundTask(picked);
    // The bound task's title becomes the session label so it survives reloads.
    setSessionValue("sessionLabel", picked.taskTitle, { shouldValidate: true });
  }

  useEffect(() => {
    if (!addRuleOpen) return;
    resetAppLimitForm({ name: "", packageOrDomain: "", dailyCapMins: "" });
  }, [addRuleOpen, resetAppLimitForm]);

  useEffect(() => {
    void loadFocus();
    void loadXp();
  }, [loadFocus, loadXp]);

  const shouldTick =
    (activeSession ? getFocusSessionPayload(activeSession).status === "RUNNING" : false) ||
    Boolean(blocker?.lockdownUntilMs && blocker.lockdownUntilMs > Date.now()) ||
    Boolean(xpSummary?.activePasses.length);

  useEffect(() => {
    if (!shouldTick) return;
    const interval = setInterval(() => {
      tick();
      setNowTickMs(Date.now());
    }, 1000);
    return () => clearInterval(interval);
  }, [shouldTick, tick]);

  const activePayload = activeSession ? getFocusSessionPayload(activeSession) : null;
  const selectedPreset = PRESETS.find((p) => p.id === presetId) ?? PRESETS[0]!;

  const displaySeconds = activePayload
    ? activePayload.mode === "STOPWATCH"
      ? elapsedSec
      : Math.max(0, activePayload.planned_duration_sec - elapsedSec)
    : selectedPreset.sec;

  const timerProgressPct = activePayload
    ? activePayload.mode === "STOPWATCH"
      ? Math.min(100, Math.round((elapsedSec / 3600) * 100))
      : activePayload.planned_duration_sec > 0
        ? Math.min(100, Math.round((elapsedSec / activePayload.planned_duration_sec) * 100))
        : 0
    : 0;

  const allowRule = blocker?.allowlistRule ? getBlockerRulePayload(blocker.allowlistRule) : null;
  const reelsRule = blocker?.reelsRule ? getBlockerRulePayload(blocker.reelsRule) : null;
  const nsfwRule = blocker?.nsfwRule ? getBlockerRulePayload(blocker.nsfwRule) : null;

  const gracePct =
    blocker && blocker.weeklyGraceMins > 0
      ? Math.min(100, Math.round((blocker.remainingGraceMins / blocker.weeklyGraceMins) * 100))
      : 0;

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadFocus}
    >
      <SegmentedControl
        value={tab}
        onChange={(v) => setTab(v as FocusTab)}
        options={[
          { value: "timer", label: "Timer" },
          { value: "lockdown", label: "Lockdown" },
          { value: "shop", label: "XP Shop" },
          { value: "history", label: "History" },
        ]}
      />

      <ErrorBanner
        message={error ?? xpError}
        onRetry={() => {
          void loadFocus();
          void loadXp();
        }}
        onDismiss={() => {
          clearError();
          clearXpError();
        }}
      />

      {loading && !activeSession && sessions.length === 0 ? (
        <LoadingState label="Loading focus session..." />
      ) : null}

      {tab === "timer" ? (
        <View style={styles.stack}>
          {/* Timer Hero */}
          <View style={styles.heroCard}>
            <View style={styles.heroTop}>
              <View style={{ flex: 1, gap: 4 }}>
                <RNText style={styles.heroKicker}>
                  {activePayload
                    ? `${activePayload.mode} · ${activePayload.status}`
                    : selectedPreset.label.toUpperCase()}
                </RNText>
                <RNText style={styles.heroClock}>{formatMmSs(displaySeconds)}</RNText>
                <RNText style={styles.heroSub} numberOfLines={1}>
                  {activePayload ? activePayload.label : sessionLabel || "Deep Work"}
                </RNText>
              </View>
              <ProgressRing
                size={76}
                strokeWidth={6}
                progressPct={timerProgressPct}
                label={`${timerProgressPct}%`}
                sublabel={activePayload?.strict_lock ? "Strict" : "Focus"}
              />
            </View>

            {activePayload?.linked_task_id ? (
              <Pressable
                onPress={() => router.push(`/modules/tasks/${activePayload.linked_task_id}`)}
                style={styles.boundTaskChip}
                accessibilityRole="button"
                accessibilityLabel={`Open bound task: ${activePayload.label}`}
              >
                <Ionicons name="link-outline" size={13} color={palette.invertedFgMuted} />
                <RNText style={styles.boundTaskChipText} numberOfLines={1}>
                  TASK · {activePayload.label}
                </RNText>
                <Ionicons name="chevron-forward" size={14} color={palette.invertedFgMuted} />
              </Pressable>
            ) : null}

            {activePayload ? (
              <View style={styles.heroBtns}>
                {activePayload.status === "RUNNING" ? (
                  <Pressable onPress={() => void pauseSession()} style={styles.heroBtnSecondary}>
                    <RNText style={styles.heroBtnSecondaryText}>Pause</RNText>
                  </Pressable>
                ) : (
                  <Pressable onPress={() => void resumeSession()} style={styles.heroBtnPrimary}>
                    <RNText style={styles.heroBtnPrimaryText}>Resume</RNText>
                  </Pressable>
                )}
                <Pressable onPress={() => void completeSession()} style={styles.heroBtnPrimary}>
                  <RNText style={styles.heroBtnPrimaryText}>Complete</RNText>
                </Pressable>
                <Pressable
                  onPress={() =>
                    Alert.alert(
                      "Cancel Focus Session?",
                      "Your active focus timer will be discarded.",
                      [
                        { text: "Keep Going", style: "cancel" },
                        {
                          text: "Cancel Session",
                          style: "destructive",
                          onPress: () => void cancelSession(),
                        },
                      ],
                    )
                  }
                  style={styles.heroBtnSecondary}
                >
                  <RNText style={styles.heroBtnSecondaryText}>Cancel</RNText>
                </Pressable>
              </View>
            ) : (
              <Pressable
                onPress={() =>
                  void handleStartSubmit(async (values) => {
                    await startSession({
                      mode: selectedPreset.mode,
                      label: values.sessionLabel.trim() || selectedPreset.label,
                      planned_duration_sec: selectedPreset.sec,
                      strict_lock: values.strictLock,
                      linked_task_id: boundTask?.taskId ?? null,
                    });
                    setBoundTask(null);
                  })()
                }
                disabled={saving}
                style={styles.heroBtnPrimary}
              >
                <RNText style={styles.heroBtnPrimaryText}>
                  {saving ? "Starting..." : "Start Focus Session"}
                </RNText>
              </Pressable>
            )}
          </View>

          {!activePayload ? (
            <Card style={styles.configCard}>
              <View style={styles.presetRow}>
                {PRESETS.map((p) => {
                  const active = p.id === presetId;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setPresetId(p.id)}
                      style={[styles.presetPill, active && styles.presetPillActive]}
                    >
                      <RNText style={[styles.presetText, active && styles.presetTextActive]}>
                        {p.label}
                      </RNText>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.boundTaskRow}>
                <Pressable
                  onPress={() => setTaskPickerOpen(true)}
                  style={styles.boundTaskTrigger}
                  accessibilityRole="button"
                  accessibilityLabel="Bind a task to this session"
                >
                  <Ionicons name="link-outline" size={14} color={palette.fgMuted} />
                  <View style={styles.boundTaskTextWrap}>
                    <RNText style={styles.boundTaskLabel}>BOUND TASK</RNText>
                    <RNText style={styles.boundTaskValue} numberOfLines={1}>
                      {boundTask ? boundTask.taskTitle : "None — tap to bind a task"}
                    </RNText>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={palette.fgMuted} />
                </Pressable>
                {boundTask ? (
                  <Pressable
                    onPress={() => setBoundTask(null)}
                    hitSlop={8}
                    accessibilityRole="button"
                    accessibilityLabel="Unbind task"
                  >
                    <Ionicons name="close-circle-outline" size={20} color={palette.fgMuted} />
                  </Pressable>
                ) : null}
              </View>

              <Controller
                control={sessionControl}
                name="sessionLabel"
                render={({ field }) => (
                  <Input
                    label="Session Focus"
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="What are you working on?"
                    error={sessionErrors.sessionLabel?.message}
                  />
                )}
              />

              <Controller
                control={sessionControl}
                name="strictLock"
                render={({ field }) => (
                  <SwitchRow
                    label="Strict Focus Lock"
                    description="Freeze Weekly Grace Allowance during session"
                    value={field.value}
                    onValueChange={field.onChange}
                  />
                )}
              />
            </Card>
          ) : null}

          <View style={styles.summaryRow}>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{stats.todayFocusMins}m</RNText>
              <RNText style={styles.summaryLbl}>Today</RNText>
            </Card>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{stats.weekFocusMins}m</RNText>
              <RNText style={styles.summaryLbl}>7 Days</RNText>
            </Card>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{stats.completedSessionsCount}</RNText>
              <RNText style={styles.summaryLbl}>Sessions</RNText>
            </Card>
          </View>
        </View>
      ) : null}

      {tab === "lockdown" ? (
        <View style={styles.stack}>
          {/* Full-Phone Lockdown Mode */}
          <Card
            variant={blocker?.isLockdownActiveNow ? "accent" : "elevated"}
            style={styles.blockerCard}
          >
            <View style={styles.osHeader}>
              <View style={styles.cardHeader}>
                <Ionicons
                  name={blocker?.isLockdownActiveNow ? "lock-closed" : "shield-checkmark-outline"}
                  size={18}
                  color={blocker?.isLockdownActiveNow ? palette.danger : palette.accent}
                />
                <RNText style={styles.rowTitle}>Full-Phone Lockdown</RNText>
              </View>
              <Badge
                label={blocker?.isLockdownActiveNow ? "LOCKED" : "READY"}
                inverted={Boolean(blocker?.isLockdownActiveNow)}
              />
            </View>
            <Text variant="muted">
              Locks Home Launcher, Settings, and all non-emergency apps. Dialer, UPI, Maps, Camera &
              SOS remain accessible on the Safety Dock.
            </Text>

            <SwitchRow
              label="Lock Entire Phone Now"
              description={
                blocker?.lockdownUntilMs && blocker.lockdownUntilMs > nowTickMs
                  ? `Timed lockdown: ${formatMmSs(Math.floor((blocker.lockdownUntilMs - nowTickMs) / 1000))} remaining`
                  : "Override launcher & settings until turned off or unlocked via XP"
              }
              value={Boolean(blocker?.fullPhoneLockdown)}
              onValueChange={(next) => void setFullPhoneLockdown({ enabled: next })}
            />

            <View style={styles.btnRow}>
              {[30, 60, 120].map((mins) => (
                <Button
                  key={mins}
                  label={`${mins >= 60 ? `${mins / 60}h` : `${mins}m`} Lock`}
                  variant="outline"
                  size="sm"
                  onPress={() => void setFullPhoneLockdown({ enabled: true, durationMins: mins })}
                />
              ))}
            </View>

            <View style={styles.scheduleRow}>
              <View style={styles.scheduleInput}>
                <Input
                  label="Daily Start"
                  value={schedStart}
                  onChangeText={setSchedStart}
                  placeholder="22:00"
                />
              </View>
              <View style={styles.scheduleInput}>
                <Input
                  label="Daily End"
                  value={schedEnd}
                  onChangeText={setSchedEnd}
                  placeholder="07:00"
                />
              </View>
              <Button
                label="Save"
                size="sm"
                onPress={() =>
                  void setFullPhoneLockdown({
                    enabled: Boolean(blocker?.fullPhoneLockdown),
                    scheduleStartHHMM: schedStart.trim() || null,
                    scheduleEndHHMM: schedEnd.trim() || null,
                  })
                }
              />
            </View>
          </Card>

          {/* OS-Level Enforcement (SPINE-1.3.x) */}
          <Card style={styles.osCard}>
            <View style={styles.osHeader}>
              <View style={styles.cardHeader}>
                <Ionicons name="lock-closed-outline" size={18} color={palette.fg} />
                <RNText style={styles.rowTitle}>OS Enforcement</RNText>
              </View>
              <Badge
                label={osActiveCount === 5 ? "Protected" : `${osActiveCount}/5 Active`}
                inverted={osActiveCount === 5}
              />
            </View>
            <Text variant="muted">
              {osPerms.supported
                ? "System-level shields enforce rules outside Spine."
                : "OS-level enforcement is inactive on this runtime."}
            </Text>

            <View style={styles.osList}>
              {(
                [
                  {
                    key: "accessibility",
                    label: "Accessibility Service",
                    desc: "Enforces allowlist, Reels/Shorts & keyword blocks",
                    enabled: osPerms.accessibilityEnabled,
                    onPress: () => void openAccessibilitySettings().then(refreshOsPerms),
                  },
                  {
                    key: "overlay",
                    label: "Display Over Other Apps",
                    desc: "Shows full-screen shield over blocked apps",
                    enabled: osPerms.overlayEnabled,
                    onPress: () => void openOverlaySettings().then(refreshOsPerms),
                  },
                  {
                    key: "usage",
                    label: "Usage Access",
                    desc: "Tracks per-app daily screen-time caps",
                    enabled: osPerms.usageStatsEnabled,
                    onPress: () => void openUsageAccessSettings().then(refreshOsPerms),
                  },
                  {
                    key: "admin",
                    label: "Device Admin",
                    desc: "Locks rules during an active anti-tamper cooldown",
                    enabled: osPerms.deviceAdminEnabled,
                    onPress: () => void requestDeviceAdmin().then(refreshOsPerms),
                  },
                ] as const
              ).map((item) => (
                <Pressable
                  key={item.key}
                  onPress={item.onPress}
                  style={({ pressed }) => [styles.osRow, pressed && styles.osRowPressed]}
                  accessibilityRole="button"
                  accessibilityLabel={`${item.label}, ${item.enabled ? "Active" : "Enable"}`}
                >
                  <View style={styles.osRowText}>
                    <RNText style={styles.osRowTitle}>{item.label}</RNText>
                    <RNText style={styles.osRowDesc} numberOfLines={1}>
                      {item.desc}
                    </RNText>
                  </View>
                  <View style={styles.osRowRight}>
                    <View
                      style={[
                        styles.osDot,
                        item.enabled ? styles.osDotActive : styles.osDotInactive,
                      ]}
                    />
                    <RNText
                      style={[
                        styles.osStatusText,
                        item.enabled ? styles.osStatusActive : styles.osStatusInactive,
                      ]}
                    >
                      {item.enabled ? "Active" : "Enable"}
                    </RNText>
                    <Ionicons name="chevron-forward" size={14} color={palette.fgMuted} />
                  </View>
                </Pressable>
              ))}

              <View style={styles.osDnsRow}>
                <SwitchRow
                  label="NSFW DNS Guard"
                  description="Local on-device VPN filtering adult domains"
                  value={osPerms.dnsVpnActive}
                  onValueChange={(next) =>
                    void (next ? startDnsVpn() : stopDnsVpn()).then(refreshOsPerms)
                  }
                />
              </View>
              {osPerms.supported &&
              (!osPerms.accessibilityEnabled || !osPerms.deviceAdminEnabled) ? (
                <Pressable
                  onPress={() => void openAppDetailsSettings()}
                  style={({ pressed }) => [styles.osHintRow, pressed && styles.osRowPressed]}
                  accessibilityRole="button"
                  accessibilityLabel="Open App Info to allow restricted settings"
                >
                  <Ionicons name="information-circle-outline" size={14} color={palette.fgMuted} />
                  <RNText style={styles.osHintText}>
                    Blocked by Android Restricted Settings? Open App Info → ⋮ → Allow restricted
                    settings
                  </RNText>
                </Pressable>
              ) : null}
            </View>
          </Card>

          {/* Safety Whitelist */}
          <Card style={styles.whitelistCard}>
            <View style={styles.cardHeader}>
              <Ionicons name="shield-checkmark-outline" size={18} color={palette.fg} />
              <RNText style={styles.rowTitle}>Untouchable Safety Whitelist</RNText>
            </View>
            <View style={styles.chipWrap}>
              {SAFETY_WHITELIST_APPS.map((safeApp) => (
                <View key={safeApp} style={styles.kwChip}>
                  <RNText style={styles.kwChipText}>{safeApp}</RNText>
                </View>
              ))}
            </View>
          </Card>

          {/* Allowlist & Weekly Grace Allowance */}
          {blocker?.allowlistRule && allowRule ? (
            <Card style={styles.blockerCard}>
              <SwitchRow
                label={allowRule.name}
                description={`${blocker.remainingGraceMins}m of ${blocker.weeklyGraceMins}m grace remaining`}
                value={allowRule.is_enabled}
                onValueChange={(v) => void toggleRule(blocker.allowlistRule!.id, v)}
              />

              <SwitchRow
                label="Earn-to-Unlock"
                description="Complete required habits before spending Weekly Grace"
                value={blocker.earnToUnlockEnabled}
                onValueChange={(v) => void setEarnToUnlock(v)}
              />

              <View style={styles.progressTrack}>
                <View style={[styles.progressFill, { width: `${gracePct}%` }]} />
              </View>

              <View style={styles.chipWrap}>
                {allowRule.allowed_apps.map((app) => (
                  <Pressable
                    key={app}
                    onPress={() =>
                      void updateAllowedApps(allowRule.allowed_apps.filter((a) => a !== app))
                    }
                    style={styles.kwChip}
                  >
                    <RNText style={styles.kwChipText}>{app} ×</RNText>
                  </Pressable>
                ))}
              </View>

              <View style={styles.btnRow}>
                <Button
                  label="Pick Allowed Apps"
                  size="sm"
                  onPress={() => setAllowPickerOpen(true)}
                />
                <Button
                  label="Use 15m Grace"
                  variant="outline"
                  size="sm"
                  onPress={() => void spendGrace(15)}
                />
                <Button
                  label="Reset Bank"
                  variant="outline"
                  size="sm"
                  onPress={() => {
                    Alert.alert(
                      "Reset Weekly Grace?",
                      "Resetting your weekly grace bank bypasses your self-imposed limit. Continue?",
                      [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Reset",
                          style: "destructive",
                          onPress: () => void resetGrace(),
                        },
                      ],
                    );
                  }}
                />
              </View>
            </Card>
          ) : null}

          {/* Reels & Shorts Counter / Blocker */}
          {blocker?.reelsRule && reelsRule ? (
            <Card style={styles.blockerCard}>
              <SwitchRow
                label={reelsRule.name}
                description={`${blocker.reelsBlockedToday} Reels/Shorts feeds blocked today`}
                value={reelsRule.is_enabled}
                onValueChange={(v) => void toggleRule(blocker.reelsRule!.id, v)}
              />
            </Card>
          ) : null}

          {/* NSFW DNS & Keyword Blocker + Anti-Tamper */}
          {blocker?.nsfwRule && nsfwRule ? (
            <Card style={styles.blockerCard}>
              <SwitchRow
                label={nsfwRule.name}
                description={
                  blocker.isAntiTamperActive
                    ? "Anti-Tamper Lock active (24h cooldown)"
                    : "DNS & real-time keyword/input filter"
                }
                value={nsfwRule.is_enabled}
                onValueChange={(v) => void toggleRule(blocker.nsfwRule!.id, v)}
              />

              <View style={styles.chipWrap}>
                {nsfwRule.nsfw_keywords.map((kw) => (
                  <Pressable
                    key={kw}
                    onPress={() =>
                      Alert.alert("Remove Keyword?", `Remove "${kw}" from NSFW blocker?`, [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Remove",
                          style: "destructive",
                          onPress: () => void removeKeyword(kw),
                        },
                      ])
                    }
                    style={styles.kwChip}
                  >
                    <RNText style={styles.kwChipText}>{kw} ×</RNText>
                  </Pressable>
                ))}
              </View>

              <View style={styles.kwInputRow}>
                <View style={{ flex: 1 }}>
                  <Controller
                    control={keywordControl}
                    name="keyword"
                    render={({ field }) => (
                      <Input
                        value={field.value}
                        onChangeText={field.onChange}
                        onBlur={field.onBlur}
                        placeholder="Add blocked keyword..."
                        autoCapitalize="none"
                        error={keywordErrors.keyword?.message}
                        onSubmitEditing={() =>
                          void handleKeywordSubmit(async (values) => {
                            await addKeyword(values.keyword.trim());
                            resetKeywordForm({ keyword: "" });
                          })()
                        }
                        returnKeyType="done"
                      />
                    )}
                  />
                </View>
                <Button
                  label="Add"
                  size="sm"
                  loading={saving}
                  onPress={() =>
                    void handleKeywordSubmit(async (values) => {
                      await addKeyword(values.keyword.trim());
                      resetKeywordForm({ keyword: "" });
                    })()
                  }
                />
              </View>

              {!blocker.isAntiTamperActive ? (
                <Button
                  label="Enable 24h Anti-Tamper Lock"
                  variant="outline"
                  onPress={() => void enableAntiTamper(24)}
                />
              ) : (
                <Badge label="ANTI-TAMPER LOCKED" inverted />
              )}
            </Card>
          ) : null}

          <SectionLabel label="App Daily Limits" />
          <View style={styles.btnRow}>
            <Button
              label="Add Rule"
              variant="outline"
              size="sm"
              onPress={() => setAddRuleOpen(true)}
            />
          </View>

          {blocker && blocker.appLimits.length > 0 ? (
            <ListGroup>
              {blocker.appLimits.map((rule, idx) => {
                const p = getBlockerRulePayload(rule);
                return (
                  <ListRow
                    key={rule.id}
                    label={p.name}
                    subtitle={p.package_or_domain ?? undefined}
                    value={`${p.daily_cap_mins ?? 0}m/day`}
                    isLast={idx === blocker.appLimits.length - 1}
                    right={
                      <Pressable
                        onPress={() =>
                          Alert.alert("Delete App Limit?", `Remove daily limit for ${p.name}?`, [
                            { text: "Cancel", style: "cancel" },
                            {
                              text: "Delete",
                              style: "destructive",
                              onPress: () => void deleteRule(rule.id),
                            },
                          ])
                        }
                        hitSlop={8}
                        accessibilityRole="button"
                        accessibilityLabel={`Delete ${p.name} rule`}
                      >
                        <Ionicons name="trash-outline" size={18} color={palette.danger} />
                      </Pressable>
                    }
                  />
                );
              })}
            </ListGroup>
          ) : null}
        </View>
      ) : null}

      {tab === "shop" ? (
        <View style={styles.stack}>
          <XpHudCard summary={xpSummary} />

          <SectionLabel label="Active Unlock Passes" />
          {xpSummary && xpSummary.activePasses.length > 0 ? (
            <ListGroup>
              {xpSummary.activePasses.map((rec, idx) => {
                const p = getAppUnlockPassPayload(rec);
                const remSec = Math.max(0, Math.floor((p.expires_at_ms - nowTickMs) / 1000));
                return (
                  <ListRow
                    key={rec.id}
                    label={p.app_label}
                    subtitle={`${p.package_name} · ${formatMmSs(remSec)} left`}
                    isLast={idx === xpSummary.activePasses.length - 1}
                    right={
                      <Button
                        label="End Early"
                        variant="outline"
                        size="sm"
                        onPress={() => void revokePass(rec.id)}
                      />
                    }
                  />
                );
              })}
            </ListGroup>
          ) : (
            <Card>
              <Text variant="muted">
                No active app unlock passes. Earn XP from Habits, Focus, Tasks, and Workouts, then
                buy a timed pass below.
              </Text>
            </Card>
          )}

          <SectionLabel label="Buy Timed App Pass" />
          <View style={styles.shopGrid}>
            {UNLOCK_PASS_CATALOG.map((item) => {
              const canAfford = (xpSummary?.availableXp ?? 0) >= item.xpCost;
              return (
                <Card
                  key={item.id}
                  variant={canAfford ? "elevated" : "default"}
                  style={styles.shopCard}
                >
                  <View style={styles.shopCardTop}>
                    <RNText style={styles.shopDuration}>{item.durationMins}m</RNText>
                    <Badge label={`${item.xpCost} XP`} inverted={canAfford} />
                  </View>
                  <RNText style={styles.shopSub}>
                    {canAfford
                      ? "Tap to pick an app to unlock"
                      : `Need ${item.xpCost - (xpSummary?.availableXp ?? 0)} more XP`}
                  </RNText>
                  <Button
                    label={`Unlock App (${item.xpCost} XP)`}
                    size="sm"
                    disabled={!canAfford || xpSaving}
                    onPress={() => setPendingPassItem(item)}
                  />
                </Card>
              );
            })}
          </View>

          <SectionLabel label="Recent XP Ledger" />
          {xpSummary && xpSummary.recentEvents.length > 0 ? (
            <ListGroup>
              {xpSummary.recentEvents.map((rec, idx) => {
                const p = getXpEventPayload(rec);
                const isGain = p.delta_xp > 0;
                return (
                  <ListRow
                    key={rec.id}
                    label={p.label}
                    subtitle={`${p.source_type} · ${p.date_str}`}
                    value={`${isGain ? "+" : ""}${p.delta_xp} XP`}
                    isLast={idx === xpSummary.recentEvents.length - 1}
                  />
                );
              })}
            </ListGroup>
          ) : (
            <Card>
              <Text variant="muted">
                Complete a habit, task, or focus sprint to earn your first XP.
              </Text>
            </Card>
          )}
        </View>
      ) : null}

      {tab === "history" ? (
        <View style={styles.stack}>
          <View style={styles.summaryRow}>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{stats.totalFocusMins}m</RNText>
              <RNText style={styles.summaryLbl}>All-Time</RNText>
            </Card>
            <Card style={styles.summaryBox}>
              <RNText style={styles.summaryNum}>{stats.completedSessionsCount}</RNText>
              <RNText style={styles.summaryLbl}>Completed</RNText>
            </Card>
          </View>

          <SectionLabel label="Recent Sessions" />
          {sessions.length === 0 ? (
            <Card>
              <Text variant="muted">No focus sessions recorded yet.</Text>
            </Card>
          ) : (
            <ListGroup>
              {sessions.map((s, idx) => {
                const p = getFocusSessionPayload(s);
                const mins = Math.max(1, Math.round(p.actual_duration_sec / 60));
                return (
                  <ListRow
                    key={s.id}
                    label={p.label}
                    subtitle={`${p.mode} · ${p.status}${p.notes ? ` · ${p.notes}` : ""}`}
                    value={`${mins}m`}
                    isLast={idx === sessions.length - 1}
                  />
                );
              })}
            </ListGroup>
          )}
        </View>
      ) : null}

      <TaskPickerModal
        visible={taskPickerOpen}
        onClose={() => setTaskPickerOpen(false)}
        onPick={handleTaskPicked}
      />

      <InstalledAppPickerModal
        visible={allowPickerOpen}
        mode="multi"
        title="Always Allowed Apps"
        subtitle="Selected apps stay accessible during Allowlist & Strict Focus"
        selectedPackages={allowRule?.allowed_apps ?? []}
        onClose={() => setAllowPickerOpen(false)}
        onSaveMulti={(packages) => void updateAllowedApps(packages)}
      />

      <InstalledAppPickerModal
        visible={pendingPassItem !== null}
        mode="single"
        title={
          pendingPassItem
            ? `Unlock App for ${pendingPassItem.durationMins}m (${pendingPassItem.xpCost} XP)`
            : "Unlock App"
        }
        subtitle="Pick any app to grant an immediate OS-enforced timed pass"
        onClose={() => setPendingPassItem(null)}
        onSelectSingle={(app) => {
          if (!pendingPassItem) return;
          void purchasePass({
            packageName: app.packageName,
            appLabel: app.label,
            durationMins: pendingPassItem.durationMins,
            xpCost: pendingPassItem.xpCost,
          });
        }}
      />

      <Modal
        visible={addRuleOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setAddRuleOpen(false)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <NavHeader title="Add App Rule" onBack={() => setAddRuleOpen(false)} />
          <KeyboardAvoidingView
            style={styles.modalBodyFlex}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <ScrollView
              contentContainerStyle={styles.modalBody}
              keyboardShouldPersistTaps="handled"
            >
              <Controller
                control={appLimitControl}
                name="name"
                render={({ field: { value, onChange, onBlur } }) => (
                  <Input
                    label="Rule Name"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="Instagram"
                    error={appLimitErrors.name?.message}
                  />
                )}
              />

              <Controller
                control={appLimitControl}
                name="packageOrDomain"
                render={({ field: { value, onChange, onBlur } }) => (
                  <Input
                    label="Package or Domain"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="com.instagram.android"
                    autoCapitalize="none"
                    error={appLimitErrors.packageOrDomain?.message}
                  />
                )}
              />

              <Controller
                control={appLimitControl}
                name="dailyCapMins"
                render={({ field: { value, onChange, onBlur } }) => (
                  <Input
                    label="Daily Cap (minutes)"
                    value={value}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    placeholder="30"
                    keyboardType="number-pad"
                    error={appLimitErrors.dailyCapMins?.message}
                  />
                )}
              />

              <Text variant="muted">
                Safety Whitelist apps (Dialer, Banking, Maps, Camera, Emergency SOS) can never be
                blocked.
              </Text>

              <Button
                label="Create Rule"
                loading={saving}
                onPress={() =>
                  void handleAppLimitSubmit(async (values) => {
                    await submitAppLimitRuleForm(values);
                    setAddRuleOpen(false);
                  })()
                }
              />
            </ScrollView>
          </KeyboardAvoidingView>
        </ModalSafeArea>
      </Modal>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    stack: { gap: 14, paddingBottom: 24 },
    errorCard: { borderColor: palette.danger, backgroundColor: palette.dangerSurface },
    heroCard: {
      backgroundColor: palette.invertedBg,
      borderRadius: 16,
      padding: 16,
      gap: 14,
    },
    heroTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    heroKicker: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "700",
      color: palette.invertedFgMuted,
      letterSpacing: 0.6,
    },
    heroClock: {
      fontFamily: MONO_FONT,
      fontSize: 36,
      fontWeight: "800",
      color: palette.invertedFg,
      ...TABULAR_NUMS,
    },
    heroSub: { color: palette.invertedFgMuted, fontSize: 13, fontWeight: "500" },
    heroBtns: { flexDirection: "row", gap: 8 },
    heroBtnPrimary: {
      flex: 1,
      backgroundColor: palette.invertedFg,
      borderRadius: 10,
      paddingVertical: 11,
      alignItems: "center",
    },
    heroBtnPrimaryText: { color: palette.invertedBg, fontSize: 13, fontWeight: "700" },
    heroBtnSecondary: {
      paddingHorizontal: 14,
      paddingVertical: 11,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.invertedBorder,
      alignItems: "center",
    },
    heroBtnSecondaryText: { color: palette.invertedFg, fontSize: 13, fontWeight: "600" },
    configCard: { gap: 12 },
    boundTaskRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    boundTaskTrigger: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
    },
    boundTaskTextWrap: { flex: 1, gap: 1 },
    boundTaskLabel: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      fontWeight: "700",
      letterSpacing: 0.6,
      color: palette.fgMuted,
    },
    boundTaskValue: { fontSize: 14, fontWeight: "600", color: palette.fg },
    boundTaskChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.invertedBorder,
    },
    boundTaskChipText: {
      flex: 1,
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "700",
      letterSpacing: 0.4,
      color: palette.invertedFg,
    },
    presetRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    presetPill: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    presetPillActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    presetText: { fontSize: 12, fontWeight: "600", color: palette.fgMuted },
    presetTextActive: { color: palette.invertedFg },
    switchRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    rowTitle: { fontSize: 15, fontWeight: "600", color: palette.fg },
    summaryRow: { flexDirection: "row", gap: 10 },
    summaryBox: { flex: 1, alignItems: "center", paddingVertical: 12, gap: 3 },
    summaryNum: {
      fontFamily: MONO_FONT,
      fontSize: 18,
      fontWeight: "800",
      color: palette.fg,
      ...TABULAR_NUMS,
    },
    summaryLbl: { fontSize: 11, color: palette.fgMuted, fontWeight: "600" },
    whitelistCard: { gap: 10 },
    cardHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
    osCard: { gap: 8 },
    osHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    osList: {
      marginTop: 4,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: palette.border,
    },
    osRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      paddingVertical: 11,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    osRowPressed: { opacity: 0.65 },
    osRowText: { flex: 1, gap: 2 },
    osRowTitle: { fontSize: 14, fontWeight: "600", color: palette.fg },
    osRowDesc: { fontSize: 12, color: palette.fgMuted },
    osRowRight: { flexDirection: "row", alignItems: "center", gap: 6 },
    osDot: { width: 7, height: 7, borderRadius: 4 },
    osDotActive: { backgroundColor: palette.fg },
    osDotInactive: { backgroundColor: palette.border },
    osStatusText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: "700" },
    osStatusActive: { color: palette.fg },
    osStatusInactive: { color: palette.fgMuted },
    osDnsRow: { paddingTop: 8 },
    osHintRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingTop: 8,
    },
    osHintText: { flex: 1, fontSize: 11.5, color: palette.fgMuted, lineHeight: 16 },
    blockerCard: { gap: 12 },
    progressTrack: {
      height: 6,
      borderRadius: 3,
      backgroundColor: palette.surfaceAlt,
      overflow: "hidden",
    },
    progressFill: { height: "100%", backgroundColor: palette.fg, borderRadius: 3 },
    chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    btnRow: { flexDirection: "row", gap: 8 },
    kwChip: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
    },
    kwChipText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: "600", color: palette.fg },
    kwInputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    modalRoot: { flex: 1, backgroundColor: palette.bg },
    modalBodyFlex: { flex: 1 },
    modalBody: { padding: 16, gap: 12, paddingBottom: 40 },
    scheduleRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 8,
    },
    scheduleInput: {
      flex: 1,
    },
    shopGrid: {
      gap: 10,
    },
    shopCard: {
      gap: 8,
    },
    shopCardTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    shopDuration: {
      fontSize: 22,
      fontWeight: "800",
      color: palette.fg,
      ...TABULAR_NUMS,
    },
    shopSub: {
      fontSize: 12,
      color: palette.fgMuted,
    },
  });
