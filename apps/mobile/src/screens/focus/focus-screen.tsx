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
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, AppState, Pressable, Text as RNText, StyleSheet, View } from "react-native";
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
  BottomSheet,
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudCard,
  HudEmpty,
  HudHero,
  ProgressBar,
  StatTile,
  type TableDensity,
  type TableSort,
  rarityForPriority,
} from "../../components/hud";
import { Screen, SectionLabel, SegmentedControl, SwitchRow } from "../../components/primitives";
import { Badge, Button, ErrorBanner, Input, LoadingState, Text } from "../../components/ui";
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
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type FocusTab = "timer" | "lockdown" | "shop" | "history";
type HistoryFilter = "ALL" | "COMPLETED" | "CANCELLED" | "POMODORO" | "STOPWATCH";

const PRESETS: ReadonlyArray<{ id: string; label: string; mode: FocusMode; sec: number }> = [
  { id: "pomo25", label: "Pomodoro 25m", mode: "POMODORO", sec: 1500 },
  { id: "deep50", label: "Deep 50m", mode: "CUSTOM", sec: 3000 },
  { id: "sprint15", label: "Sprint 15m", mode: "CUSTOM", sec: 900 },
  { id: "stopwatch", label: "Stopwatch", mode: "STOPWATCH", sec: 0 },
];

const HISTORY_FILTERS: readonly { value: HistoryFilter; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "COMPLETED", label: "Completed" },
  { value: "CANCELLED", label: "Cancelled" },
  { value: "POMODORO", label: "Pomodoro" },
  { value: "STOPWATCH", label: "Stopwatch" },
];

function formatMmSs(totalSec: number): string {
  const safe = Math.max(0, Math.floor(totalSec));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function passRarityPriority(durationMins: number): "P1" | "P2" | "P3" {
  if (durationMins >= 60) return "P1";
  if (durationMins >= 30) return "P2";
  return "P3";
}

export function FocusScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const params = useLocalSearchParams<{ tab?: string }>();
  const focusAccent = getModuleAccent("focus", palette.isDark).fg;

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
    enableAntiTamper,
    addKeyword,
    removeKeyword,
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
  const [rulesDensity, setRulesDensity] = useState<TableDensity>("comfortable");
  const [rulesSort, setRulesSort] = useState<TableSort>({ key: "name", dir: "asc" });
  const [historyFilter, setHistoryFilter] = useState<HistoryFilter>("ALL");
  const [historyDensity, setHistoryDensity] = useState<TableDensity>("comfortable");
  const [historySort, setHistorySort] = useState<TableSort>({ key: "started", dir: "desc" });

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

  const sortedAppLimits = useMemo(() => {
    const list = [...(blocker?.appLimits ?? [])];
    list.sort((a, b) => {
      const pa = getBlockerRulePayload(a);
      const pb = getBlockerRulePayload(b);
      let cmp = 0;
      if (rulesSort.key === "cap") {
        cmp = (pa.daily_cap_mins ?? 0) - (pb.daily_cap_mins ?? 0);
      } else if (rulesSort.key === "package") {
        cmp = (pa.package_or_domain ?? "").localeCompare(pb.package_or_domain ?? "");
      } else {
        cmp = pa.name.localeCompare(pb.name);
      }
      return rulesSort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [blocker?.appLimits, rulesSort]);

  const appLimitColumns: DataColumn<(typeof sortedAppLimits)[number]>[] = [
    {
      key: "name",
      label: "Rule",
      sortable: true,
      render: (rule) => {
        const p = getBlockerRulePayload(rule);
        return <CellText>{p.name}</CellText>;
      },
    },
    {
      key: "package",
      label: "Target",
      sortable: true,
      render: (rule) => {
        const p = getBlockerRulePayload(rule);
        return <CellText muted>{p.package_or_domain ?? "—"}</CellText>;
      },
    },
    {
      key: "cap",
      label: "Cap",
      width: 66,
      align: "right",
      sortable: true,
      render: (rule) => {
        const p = getBlockerRulePayload(rule);
        return (
          <CellText mono color={focusAccent}>
            {p.daily_cap_mins ?? 0}m
          </CellText>
        );
      },
    },
    {
      key: "delete",
      label: "",
      width: 34,
      align: "center",
      render: (rule) => {
        const p = getBlockerRulePayload(rule);
        return (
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
            <Ionicons name="trash-outline" size={16} color={palette.danger} />
          </Pressable>
        );
      },
    },
  ];

  const filteredSessions = useMemo(() => {
    const base = sessions.filter((s) => {
      const p = getFocusSessionPayload(s);
      if (historyFilter === "COMPLETED") return p.status === "COMPLETED";
      if (historyFilter === "CANCELLED") return p.status === "CANCELLED";
      if (historyFilter === "POMODORO") return p.mode === "POMODORO";
      if (historyFilter === "STOPWATCH") return p.mode === "STOPWATCH";
      return true;
    });
    base.sort((a, b) => {
      const pa = getFocusSessionPayload(a);
      const pb = getFocusSessionPayload(b);
      let cmp = 0;
      if (historySort.key === "label") {
        cmp = pa.label.localeCompare(pb.label);
      } else if (historySort.key === "duration") {
        cmp = pa.actual_duration_sec - pb.actual_duration_sec;
      } else if (historySort.key === "status") {
        cmp = pa.status.localeCompare(pb.status);
      } else {
        cmp = a.created_at_ms - b.created_at_ms;
      }
      return historySort.dir === "asc" ? cmp : -cmp;
    });
    return base;
  }, [sessions, historyFilter, historySort]);

  const historyColumns: DataColumn<(typeof filteredSessions)[number]>[] = [
    {
      key: "label",
      label: "Session",
      sortable: true,
      render: (s) => {
        const p = getFocusSessionPayload(s);
        return <CellText strike={p.status === "CANCELLED"}>{p.label}</CellText>;
      },
    },
    {
      key: "status",
      label: "Mode",
      width: 96,
      sortable: true,
      render: (s) => {
        const p = getFocusSessionPayload(s);
        return (
          <CellText
            mono
            muted={p.status !== "COMPLETED"}
            color={p.status === "COMPLETED" ? palette.success : undefined}
          >
            {p.mode === "POMODORO" ? "POMO" : p.mode === "STOPWATCH" ? "STOP" : "CUST"} ·{" "}
            {p.status === "COMPLETED" ? "OK" : p.status === "CANCELLED" ? "X" : p.status}
          </CellText>
        );
      },
    },
    {
      key: "duration",
      label: "Time",
      width: 58,
      align: "right",
      sortable: true,
      render: (s) => {
        const p = getFocusSessionPayload(s);
        const mins = Math.max(1, Math.round(p.actual_duration_sec / 60));
        return (
          <CellText mono color={focusAccent}>
            {mins}m
          </CellText>
        );
      },
    },
  ];

  const heroTitle = activePayload
    ? activePayload.status === "RUNNING"
      ? `Focusing · ${formatMmSs(displaySeconds)}`
      : `Paused · ${formatMmSs(displaySeconds)}`
    : blocker?.isLockdownActiveNow
      ? "Full-Phone Lockdown"
      : "Focus & Shield";

  const activePassesCount = xpSummary?.activePasses.length ?? 0;

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={() => {
        void loadFocus();
        void loadXp();
      }}
    >
      <HudHero
        kicker="Focus Citadel"
        title={heroTitle}
        summary={xpSummary}
        accent={focusAccent}
        stats={[
          { label: "Today", value: `${stats.todayFocusMins}m`, color: focusAccent },
          { label: "XP Banked", value: `${xpSummary?.availableXp ?? 0}` },
          {
            label: "Passes",
            value: `${activePassesCount}`,
            color: activePassesCount > 0 ? palette.success : undefined,
          },
        ]}
      />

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
          {/* Timer HUD Card */}
          <HudCard
            accent={
              activePayload
                ? activePayload.status === "RUNNING"
                  ? focusAccent
                  : palette.warning
                : focusAccent
            }
          >
            <View style={styles.timerTop}>
              <View style={styles.timerCopy}>
                <RNText style={[styles.timerKicker, { color: focusAccent }]}>
                  {activePayload
                    ? `${activePayload.mode} · ${activePayload.status}`
                    : selectedPreset.label.toUpperCase()}
                </RNText>
                <RNText style={styles.timerClock}>{formatMmSs(displaySeconds)}</RNText>
                <RNText style={styles.timerSub} numberOfLines={1}>
                  {activePayload ? activePayload.label : sessionLabel || "Deep Work"}
                </RNText>
              </View>
              <ProgressRing
                size={80}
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
                <Ionicons name="link-outline" size={14} color={focusAccent} />
                <RNText style={styles.boundTaskChipText} numberOfLines={1}>
                  QUEST · {activePayload.label}
                </RNText>
                <Ionicons name="chevron-forward" size={14} color={palette.fgMuted} />
              </Pressable>
            ) : null}

            {activePayload ? (
              <View style={styles.timerBtnRow}>
                {activePayload.status === "RUNNING" ? (
                  <View style={styles.flexBtn}>
                    <Button label="Pause" variant="outline" onPress={() => void pauseSession()} />
                  </View>
                ) : (
                  <View style={styles.flexBtn}>
                    <Button label="Resume" variant="accent" onPress={() => void resumeSession()} />
                  </View>
                )}
                <View style={styles.flexBtn}>
                  <Button
                    label="Complete"
                    variant="accent"
                    onPress={() => void completeSession()}
                  />
                </View>
                <Button
                  label="Cancel"
                  variant="danger"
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
                />
              </View>
            ) : (
              <Button
                label={saving ? "Starting..." : "Start Focus Session"}
                variant="accent"
                loading={saving}
                disabled={saving}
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
              />
            )}
          </HudCard>

          {!activePayload ? (
            <HudCard>
              <ChipRow
                options={PRESETS.map((p) => ({ value: p.id, label: p.label }))}
                value={presetId}
                onChange={setPresetId}
                accent={focusAccent}
              />

              <View style={styles.boundTaskRow}>
                <Pressable
                  onPress={() => setTaskPickerOpen(true)}
                  style={styles.boundTaskTrigger}
                  accessibilityRole="button"
                  accessibilityLabel="Bind a task to this session"
                >
                  <Ionicons name="link-outline" size={14} color={focusAccent} />
                  <View style={styles.boundTaskTextWrap}>
                    <RNText style={styles.boundTaskLabel}>BOUND QUEST</RNText>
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
            </HudCard>
          ) : null}

          <View style={styles.summaryRow}>
            <StatTile label="Today" value={`${stats.todayFocusMins}m`} icon="flame-outline" />
            <StatTile label="7 Days" value={`${stats.weekFocusMins}m`} icon="calendar-outline" />
            <StatTile
              label="Sessions"
              value={`${stats.completedSessionsCount}`}
              icon="checkmark-circle-outline"
              color={focusAccent}
            />
          </View>
        </View>
      ) : null}

      {tab === "lockdown" ? (
        <View style={styles.stack}>
          {/* Full-Phone Lockdown Mode */}
          <HudCard accent={blocker?.isLockdownActiveNow ? palette.danger : focusAccent}>
            <View style={styles.osHeader}>
              <View style={styles.cardHeader}>
                <Ionicons
                  name={blocker?.isLockdownActiveNow ? "lock-closed" : "shield-checkmark-outline"}
                  size={18}
                  color={blocker?.isLockdownActiveNow ? palette.danger : focusAccent}
                />
                <RNText style={styles.rowTitle}>Full-Phone Lockdown</RNText>
              </View>
              <Badge
                label={blocker?.isLockdownActiveNow ? "LOCKED" : "READY"}
                tone={blocker?.isLockdownActiveNow ? "danger" : "accent"}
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
                variant="accent"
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
          </HudCard>

          {/* OS-Level Enforcement (SPINE-1.3.x) */}
          <HudCard accent={osActiveCount === 5 ? palette.success : palette.warning}>
            <View style={styles.osHeader}>
              <View style={styles.cardHeader}>
                <Ionicons name="lock-closed-outline" size={18} color={palette.fg} />
                <RNText style={styles.rowTitle}>OS Enforcement</RNText>
              </View>
              <Badge
                label={osActiveCount === 5 ? "Protected" : `${osActiveCount}/5 Active`}
                tone={osActiveCount === 5 ? "success" : "warning"}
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
          </HudCard>

          {/* Safety Whitelist */}
          <HudCard accent={palette.success}>
            <View style={styles.osHeader}>
              <View style={styles.cardHeader}>
                <Ionicons name="shield-checkmark-outline" size={18} color={palette.success} />
                <RNText style={styles.rowTitle}>Untouchable Safety Whitelist</RNText>
              </View>
              <Badge label="ALWAYS ON" tone="success" />
            </View>
            <View style={styles.chipWrap}>
              {SAFETY_WHITELIST_APPS.map((safeApp) => (
                <View key={safeApp} style={styles.kwChip}>
                  <RNText style={styles.kwChipText}>{safeApp}</RNText>
                </View>
              ))}
            </View>
          </HudCard>

          {/* Allowlist & Weekly Grace Allowance */}
          {blocker?.allowlistRule && allowRule ? (
            <HudCard accent={focusAccent}>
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

              <ProgressBar pct={gracePct} color={focusAccent} />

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
                  variant="accent"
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
                  variant="danger"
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
            </HudCard>
          ) : null}

          {/* Reels & Shorts Counter / Blocker */}
          {blocker?.reelsRule && reelsRule ? (
            <HudCard accent={reelsRule.is_enabled ? focusAccent : undefined}>
              <SwitchRow
                label={reelsRule.name}
                description={`${blocker.reelsBlockedToday} Reels/Shorts feeds blocked today`}
                value={reelsRule.is_enabled}
                onValueChange={(v) => void toggleRule(blocker.reelsRule!.id, v)}
              />
            </HudCard>
          ) : null}

          {/* NSFW DNS & Keyword Blocker + Anti-Tamper */}
          {blocker?.nsfwRule && nsfwRule ? (
            <HudCard accent={blocker.isAntiTamperActive ? palette.danger : focusAccent}>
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
                  variant="accent"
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
                <Badge label="ANTI-TAMPER LOCKED" tone="danger" />
              )}
            </HudCard>
          ) : null}

          <View style={styles.sectionHeaderRow}>
            <SectionLabel label="App Daily Limits" />
            <Button
              label="+ Add Rule"
              variant="accent"
              size="sm"
              onPress={() => setAddRuleOpen(true)}
            />
          </View>

          {sortedAppLimits.length > 0 ? (
            <DataTable
              title="Blocking Rules"
              rows={sortedAppLimits}
              columns={appLimitColumns}
              rowKey={(rule) => rule.id}
              density={rulesDensity}
              onDensityChange={setRulesDensity}
              sort={rulesSort}
              onSortChange={setRulesSort}
            />
          ) : (
            <HudEmpty
              icon="shield-outline"
              title="No App Daily Limits"
              hint="Add a daily screen-time cap for distracting apps or domains."
              action={
                <Button
                  label="+ Add Rule"
                  variant="accent"
                  size="sm"
                  onPress={() => setAddRuleOpen(true)}
                />
              }
            />
          )}
        </View>
      ) : null}

      {tab === "shop" ? (
        <View style={styles.stack}>
          <SectionLabel label="Active Unlock Passes" />
          {xpSummary && xpSummary.activePasses.length > 0 ? (
            <View style={styles.stackTight}>
              {xpSummary.activePasses.map((rec) => {
                const p = getAppUnlockPassPayload(rec);
                const remSec = Math.max(0, Math.floor((p.expires_at_ms - nowTickMs) / 1000));
                const totalSec = Math.max(
                  1,
                  Math.round((p.expires_at_ms - p.started_at_ms) / 1000),
                );
                const remPct = Math.min(100, Math.max(0, Math.round((remSec / totalSec) * 100)));
                return (
                  <HudCard key={rec.id} accent={palette.success}>
                    <View style={styles.passHeader}>
                      <View style={styles.passCopy}>
                        <RNText style={styles.rowTitle} numberOfLines={1}>
                          {p.app_label}
                        </RNText>
                        <RNText style={styles.passPkg} numberOfLines={1}>
                          {p.package_name}
                        </RNText>
                      </View>
                      <RNText style={[styles.passCountdown, { color: palette.success }]}>
                        {formatMmSs(remSec)}
                      </RNText>
                    </View>
                    <ProgressBar pct={remPct} color={palette.success} height={8} />
                    <View style={styles.passFooter}>
                      <RNText style={styles.passMeta}>
                        {p.duration_mins}m pass · {p.xp_cost} XP
                      </RNText>
                      <Button
                        label="End Early"
                        variant="outline"
                        size="sm"
                        onPress={() => void revokePass(rec.id)}
                      />
                    </View>
                  </HudCard>
                );
              })}
            </View>
          ) : (
            <HudEmpty
              icon="key-outline"
              title="No Active Passes"
              hint="Earn XP from Habits, Focus, Tasks, and Workouts, then equip a timed pass below."
            />
          )}

          <SectionLabel label="XP Item Shop" />
          <View style={styles.shopGrid}>
            {UNLOCK_PASS_CATALOG.map((item) => {
              const availableXp = xpSummary?.availableXp ?? 0;
              const canAfford = availableXp >= item.xpCost;
              const rarity = rarityForPriority(
                passRarityPriority(item.durationMins),
                palette.isDark,
              );
              return (
                <HudCard key={item.id} accent={canAfford ? rarity.color : palette.border}>
                  <View style={styles.shopCardTop}>
                    <View style={styles.shopTitleGroup}>
                      <View
                        style={[
                          styles.shopTierBadge,
                          { backgroundColor: rarity.glow, borderColor: rarity.color },
                        ]}
                      >
                        <RNText style={[styles.shopTierText, { color: rarity.color }]}>
                          {rarity.label}
                        </RNText>
                      </View>
                      <RNText style={styles.shopDuration}>{item.label}</RNText>
                    </View>
                    <Badge
                      label={`${item.xpCost} XP`}
                      tone={canAfford ? "accent" : "default"}
                      inverted={canAfford}
                    />
                  </View>
                  <RNText style={styles.shopSub}>
                    {canAfford
                      ? `Unlocks any blocked app for ${item.durationMins} minutes`
                      : `Need ${item.xpCost - availableXp} more XP to equip`}
                  </RNText>
                  <Button
                    label={
                      canAfford
                        ? `Equip Pass (${item.xpCost} XP)`
                        : `Locked · Need ${item.xpCost - availableXp} XP`
                    }
                    variant={canAfford ? "accent" : "outline"}
                    size="sm"
                    disabled={!canAfford || xpSaving}
                    onPress={() => setPendingPassItem(item)}
                  />
                </HudCard>
              );
            })}
          </View>

          <SectionLabel label="Recent XP Ledger" />
          {xpSummary && xpSummary.recentEvents.length > 0 ? (
            <View style={styles.stackTight}>
              {xpSummary.recentEvents.map((rec) => {
                const p = getXpEventPayload(rec);
                const isGain = p.delta_xp > 0;
                return (
                  <HudCard
                    key={rec.id}
                    accent={isGain ? palette.success : palette.danger}
                    style={styles.ledgerCard}
                  >
                    <View style={styles.ledgerRow}>
                      <View style={styles.ledgerCopy}>
                        <RNText style={styles.ledgerTitle} numberOfLines={1}>
                          {p.label}
                        </RNText>
                        <RNText style={styles.ledgerMeta}>
                          {p.source_type} · {p.date_str}
                        </RNText>
                      </View>
                      <RNText
                        style={[
                          styles.ledgerDelta,
                          { color: isGain ? palette.success : palette.danger },
                        ]}
                      >
                        {isGain ? "+" : ""}
                        {p.delta_xp} XP
                      </RNText>
                    </View>
                  </HudCard>
                );
              })}
            </View>
          ) : (
            <HudEmpty
              icon="sparkles-outline"
              title="No XP Events Yet"
              hint="Complete a habit, task, or focus sprint to earn your first XP."
            />
          )}
        </View>
      ) : null}

      {tab === "history" ? (
        <View style={styles.stack}>
          <View style={styles.summaryRow}>
            <StatTile
              label="All-Time"
              value={`${stats.totalFocusMins}m`}
              icon="hourglass-outline"
              color={focusAccent}
            />
            <StatTile
              label="Completed"
              value={`${stats.completedSessionsCount}`}
              icon="trophy-outline"
            />
          </View>

          <ChipRow
            options={HISTORY_FILTERS}
            value={historyFilter}
            onChange={setHistoryFilter}
            accent={focusAccent}
          />

          {sessions.length === 0 ? (
            <HudEmpty
              icon="timer-outline"
              title="No Focus Sessions Yet"
              hint="Start a Pomodoro or Deep Work sprint from the Timer tab."
            />
          ) : (
            <DataTable
              title="Session Log"
              rows={filteredSessions}
              columns={historyColumns}
              rowKey={(s) => s.id}
              density={historyDensity}
              onDensityChange={setHistoryDensity}
              sort={historySort}
              onSortChange={setHistorySort}
              emptyLabel="No sessions match this filter."
            />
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

      <BottomSheet
        visible={addRuleOpen}
        tall
        title="Add App Rule"
        subtitle="Safety Whitelist apps (Dialer, Banking, Maps, Camera, Emergency SOS) can never be blocked."
        onClose={() => setAddRuleOpen(false)}
        footer={
          <Button
            label="Create Rule"
            variant="accent"
            loading={saving}
            onPress={() =>
              void handleAppLimitSubmit(async (values) => {
                await submitAppLimitRuleForm(values);
                setAddRuleOpen(false);
              })()
            }
          />
        }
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
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    stack: { gap: 14, paddingBottom: 24 },
    stackTight: { gap: 10 },
    timerTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    timerCopy: { flex: 1, gap: 4 },
    timerKicker: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 1.0,
      textTransform: "uppercase",
    },
    timerClock: {
      fontFamily: MONO_FONT,
      fontSize: 40,
      fontWeight: "900",
      color: palette.fg,
      ...TABULAR_NUMS,
    },
    timerSub: { color: palette.fgMuted, fontSize: 13.5, fontWeight: "600" },
    timerBtnRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    flexBtn: { flex: 1 },
    boundTaskRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    boundTaskTrigger: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      paddingVertical: 10,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
    },
    boundTaskTextWrap: { flex: 1, gap: 1 },
    boundTaskLabel: {
      fontFamily: MONO_FONT,
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 0.7,
      color: palette.fgMuted,
    },
    boundTaskValue: { fontSize: 14, fontWeight: "600", color: palette.fg },
    boundTaskChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingVertical: 8,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
    },
    boundTaskChipText: {
      flex: 1,
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "700",
      letterSpacing: 0.4,
      color: palette.fg,
    },
    rowTitle: { fontSize: 15.5, fontWeight: "700", color: palette.fg },
    summaryRow: { flexDirection: "row", gap: 10 },
    cardHeader: { flexDirection: "row", alignItems: "center", gap: 8 },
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
    osDotActive: { backgroundColor: palette.success },
    osDotInactive: { backgroundColor: palette.border },
    osStatusText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: "700" },
    osStatusActive: { color: palette.success },
    osStatusInactive: { color: palette.fgMuted },
    osDnsRow: { paddingTop: 8 },
    osHintRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingTop: 8,
    },
    osHintText: { flex: 1, fontSize: 11.5, color: palette.fgMuted, lineHeight: 16 },
    chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    btnRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
    kwChip: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
    },
    kwChipText: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: "600", color: palette.fg },
    kwInputRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    scheduleRow: {
      flexDirection: "row",
      alignItems: "flex-end",
      gap: 8,
    },
    scheduleInput: {
      flex: 1,
    },
    sectionHeaderRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    passHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    passCopy: { flex: 1, gap: 2 },
    passPkg: { fontFamily: MONO_FONT, fontSize: 11, color: palette.fgMuted },
    passCountdown: {
      fontFamily: MONO_FONT,
      fontSize: 20,
      fontWeight: "900",
      ...TABULAR_NUMS,
    },
    passFooter: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    passMeta: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      color: palette.fgMuted,
      ...TABULAR_NUMS,
    },
    shopGrid: {
      gap: 12,
    },
    shopCardTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    shopTitleGroup: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    shopTierBadge: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
    },
    shopTierText: {
      fontFamily: MONO_FONT,
      fontSize: 9.5,
      fontWeight: "800",
      letterSpacing: 0.6,
      textTransform: "uppercase",
    },
    shopDuration: {
      fontSize: 20,
      fontWeight: "800",
      color: palette.fg,
      ...TABULAR_NUMS,
    },
    shopSub: {
      fontSize: 12.5,
      color: palette.fgMuted,
    },
    ledgerCard: {
      paddingVertical: 12,
    },
    ledgerRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    ledgerCopy: { flex: 1, gap: 2 },
    ledgerTitle: { fontSize: 14, fontWeight: "700", color: palette.fg },
    ledgerMeta: { fontFamily: MONO_FONT, fontSize: 11, color: palette.fgMuted },
    ledgerDelta: {
      fontFamily: MONO_FONT,
      fontSize: 13.5,
      fontWeight: "800",
      ...TABULAR_NUMS,
    },
  });
