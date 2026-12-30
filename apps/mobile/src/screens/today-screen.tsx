import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  XP_REWARDS,
  expandOccurrencesForRange,
  getAppUnlockPassPayload,
  getFocusSessionPayload,
  getTaskPayload,
  toDateString,
} from "@spine/core";
import { useRouter } from "expo-router";
import { type ComponentProps, useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { z } from "zod";
import {
  DailyBossCard,
  HudHero,
  RpgAttributesCard,
  computeDailyBoss,
  computeRpgAttributes,
} from "../components/hud";
import { ListGroup, ListRow, SectionLabel } from "../components/primitives";
import { Badge, Button, Card, Input, Text } from "../components/ui";
import { buildDayTimeline } from "../lib/day-timeline";
import { CAPTURE_ROUTE_LABELS, parseCapture } from "../lib/nlp-capture";
import { useAuthStore } from "../state/auth-store";
import { useCalendarStore } from "../state/calendar-store";
import { useFocusStore } from "../state/focus-store";
import { useGoalsStore } from "../state/goals-store";
import { useHabitsStore } from "../state/habits-store";
import { useInboxStore } from "../state/inbox-store";
import { type SyncConfidenceKind, computeSyncConfidence, useSyncStore } from "../state/sync-store";
import { useTasksStore } from "../state/tasks-store";
import { useXpStore } from "../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

const quickCaptureSchema = z.object({
  rawText: z.string().trim().min(1, "Type a thought, task, or link to capture"),
});
type QuickCaptureValues = z.infer<typeof quickCaptureSchema>;

function getGreeting(hour: number): string {
  if (hour < 12) return "Good morning";
  if (hour < 17) return "Good afternoon";
  return "Good evening";
}

function formatTodayDate(date: Date): string {
  return date.toLocaleDateString(undefined, {
    weekday: "long",
    month: "short",
    day: "numeric",
  });
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function syncStatusIcon(kind: SyncConfidenceKind): ComponentProps<typeof Ionicons>["name"] {
  switch (kind) {
    case "syncing":
      return "sync-outline";
    case "offline":
      return "cloud-offline-outline";
    case "error":
      return "alert-circle-outline";
    case "stale":
      return "time-outline";
    case "never-synced":
      return "cloud-outline";
    default:
      return "checkmark-circle-outline";
  }
}

export function TodayView({
  onOpenInbox,
  onOpenConflicts,
}: {
  onOpenInbox: () => void;
  onOpenConflicts: () => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { displayName, hydrating, user } = useAuthStore();
  const userId = user?.id ?? null;
  const { counts, saving: inboxSaving, error: inboxError, captureItem } = useInboxStore();
  const { routineView, loadHabits, toggleHabit } = useHabitsStore();
  const {
    stats: focusStats,
    blocker,
    activeSession,
    elapsedSec,
    loadFocus,
    startSession,
    pauseSession,
    resumeSession,
    completeSession,
    setFullPhoneLockdown,
  } = useFocusStore();
  const { summary: xpSummary, loadXp } = useXpStore();
  const { views: taskViews, allTasks, loadTasks, quickAddTask, toggleTask } = useTasksStore();
  const { allEvents, loadEvents } = useCalendarStore();
  const { goals, loadGoals } = useGoalsStore();
  const {
    status: syncStatus,
    pendingCount,
    conflictCount,
    deadLetterCount,
    lastSyncedAtMs,
    lastError: syncError,
    syncNow,
  } = useSyncStore();

  const [nowTickMs, setNowTickMs] = useState(() => Date.now());

  useEffect(() => {
    if (hydrating || !userId) return;
    void loadHabits();
    void loadFocus();
    void loadTasks();
    void loadEvents();
    void loadGoals();
    void loadXp();
  }, [hydrating, userId, loadHabits, loadFocus, loadTasks, loadEvents, loadGoals, loadXp]);

  useEffect(() => {
    if (!xpSummary?.activePasses.length) return;
    const id = setInterval(() => setNowTickMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, [xpSummary?.activePasses.length]);

  const {
    control,
    handleSubmit,
    reset,
    watch,
    formState: { errors },
  } = useForm<QuickCaptureValues>({
    resolver: zodResolver(quickCaptureSchema),
    defaultValues: { rawText: "" },
    mode: "onSubmit",
  });

  const captureText = watch("rawText");
  const capturePreview = useMemo(() => {
    const trimmed = captureText.trim();
    if (!trimmed) return null;
    return parseCapture(trimmed);
  }, [captureText]);

  const now = new Date();
  const todayStr = toDateString();
  const greeting = getGreeting(now.getHours());

  const todayOccurrences = useMemo(
    () => expandOccurrencesForRange(allEvents, todayStr, todayStr),
    [allEvents, todayStr],
  );
  const todayEventCount = todayOccurrences.length;
  const timelineItems = useMemo(() => {
    const scheduledHabits = routineView.groups
      .flatMap((g) => g.items)
      .filter((item) => item.isScheduledToday)
      .map((item) => ({
        id: item.record.id,
        title: item.payload.title,
        cutoffTimeHHMM: item.payload.cutoff_time_hhmm,
        completed: item.stats.todayCheckin?.payload.status === "COMPLETED",
      }));

    return buildDayTimeline({
      now: new Date(),
      occurrences: todayOccurrences.map((o) => ({
        id: o.occurrenceId,
        title: o.payload.title,
        isAllDay: !o.payload.start_time_hhmm,
        startTimeHHMM: o.payload.start_time_hhmm,
      })),
      tasks: taskViews.today.map((t) => ({
        id: t.record.id,
        title: t.payload.title,
        dueTimeHHMM: t.payload.due_time_hhmm,
        completed: t.payload.status === "DONE",
      })),
      habits: scheduledHabits,
    }).slice(0, 8);
  }, [todayOccurrences, taskViews.today, routineView.groups]);
  const activeGoalCount = useMemo(
    () => goals.filter((g) => g.payload.status === "ACTIVE").length,
    [goals],
  );
  const topOpenTasks = useMemo(
    () => [...taskViews.overdue, ...taskViews.today].slice(0, 5),
    [taskViews.overdue, taskViews.today],
  );
  const remainingHabits = useMemo(
    () =>
      routineView.groups
        .flatMap((g) => g.items)
        .filter(
          (item) =>
            item.isScheduledToday && item.stats.todayCheckin?.payload.status !== "COMPLETED",
        )
        .slice(0, 5),
    [routineView.groups],
  );

  async function onQuickCapture(values: QuickCaptureValues) {
    // Only the task route has a quick-add store API that preserves the parse;
    // every other route keeps the raw text in the Inbox for triage.
    const created =
      capturePreview?.route === "task"
        ? await quickAddTask(values.rawText)
        : await captureItem({ raw_text: values.rawText });
    if (created) {
      reset({ rawText: "" });
    }
  }

  const syncConfidence = computeSyncConfidence({
    status: syncStatus,
    pendingCount,
    lastError: syncError,
    lastSyncedAtMs,
    nowMs: Date.now(),
  });
  const syncPillLabel =
    syncConfidence.kind === "syncing"
      ? "Syncing..."
      : syncConfidence.kind === "offline"
        ? "Offline"
        : syncConfidence.kind === "error"
          ? "Sync failed"
          : syncConfidence.unsentCount > 0
            ? `${syncConfidence.unsentCount} pending`
            : "Synced";
  const syncDetailLine = [
    syncConfidence.lastSyncLabel,
    syncConfidence.unsentLabel,
    syncConfidence.tone === "alert" ? syncError : null,
  ]
    .filter(Boolean)
    .join(" · ");

  const activeFocusPayload = activeSession ? getFocusSessionPayload(activeSession) : null;
  const firstActivePass = xpSummary?.activePasses[0]
    ? getAppUnlockPassPayload(xpSummary.activePasses[0])
    : null;
  const activePassRemainingSec = firstActivePass
    ? Math.max(0, Math.floor((firstActivePass.expires_at_ms - nowTickMs) / 1000))
    : 0;
  const isLockdownActive = Boolean(blocker?.isLockdownActiveNow);
  const todayAccent = getModuleAccent("today", palette.isDark).fg;

  const todayIso = toDateString(now);
  const doneTasksCount = useMemo(
    () =>
      allTasks.filter((t) => {
        const p = getTaskPayload(t);
        return (
          p.status === "DONE" &&
          p.completed_at_ms !== null &&
          toDateString(new Date(p.completed_at_ms)) === todayIso
        );
      }).length,
    [allTasks, todayIso],
  );
  const openTasksCount = taskViews.today.length + taskViews.overdue.length;
  const dailyBoss = useMemo(
    () =>
      computeDailyBoss({
        dateIso: toDateString(now),
        tasksDoneToday: doneTasksCount,
        tasksOpenToday: openTasksCount,
        habitCompletionPct: routineView.completionPct,
        focusMinsToday: focusStats.todayFocusMins,
      }),
    [doneTasksCount, focusStats.todayFocusMins, now, openTasksCount, routineView.completionPct],
  );
  const rpgStatus = useMemo(
    () =>
      computeRpgAttributes({
        level: xpSummary?.levelInfo.level ?? 1,
        habitCompletionPct: routineView.completionPct,
        focusMinsToday: focusStats.todayFocusMins,
        tasksDoneToday: doneTasksCount,
        activeGoalsCount: goals.length,
        streakDays: xpSummary?.dailyStreakDays ?? 0,
      }),
    [
      doneTasksCount,
      focusStats.todayFocusMins,
      goals.length,
      routineView.completionPct,
      xpSummary?.dailyStreakDays,
      xpSummary?.levelInfo.level,
    ],
  );

  return (
    <View style={styles.container}>
      <HudHero
        kicker={formatTodayDate(now)}
        title={`${greeting}, ${displayName || "Owner"}`}
        summary={xpSummary}
        accent={todayAccent}
        stats={[
          { label: "Open", value: `${openTasksCount}` },
          { label: "Habits", value: `${routineView.completionPct}%` },
          { label: "Focus", value: `${focusStats.todayFocusMins}m` },
          { label: "XP Today", value: `${xpSummary?.todayXp ?? 0}` },
        ]}
      />

      <DailyBossCard boss={dailyBoss} />
      <RpgAttributesCard status={rpgStatus} accent={todayAccent} />

      {/* 2x2 HUD Bento Grid */}
      <View style={styles.bentoGrid}>
        <Pressable
          onPress={() => void setFullPhoneLockdown({ enabled: !blocker?.fullPhoneLockdown })}
          onLongPress={() => router.push("/modules/focus?tab=lockdown" as never)}
          style={({ pressed }) => [
            styles.bentoTile,
            {
              backgroundColor: isLockdownActive ? palette.dangerSurface : palette.surface,
              borderColor: isLockdownActive ? palette.danger : palette.border,
            },
            pressed && styles.bentoPressed,
          ]}
        >
          <View style={styles.bentoTop}>
            <View
              style={[
                styles.bentoIconSquircle,
                {
                  backgroundColor: isLockdownActive
                    ? palette.dangerSurface
                    : getModuleAccent("focus", palette.isDark).bg,
                  borderColor: isLockdownActive
                    ? palette.danger
                    : getModuleAccent("focus", palette.isDark).border,
                },
              ]}
            >
              <Ionicons
                name={isLockdownActive ? "lock-closed" : "shield-outline"}
                size={17}
                color={
                  isLockdownActive ? palette.danger : getModuleAccent("focus", palette.isDark).fg
                }
              />
            </View>
            <RNText
              style={[
                styles.bentoBadge,
                { color: isLockdownActive ? palette.danger : palette.fgMuted },
              ]}
            >
              {isLockdownActive ? "LOCKED" : "OFF"}
            </RNText>
          </View>
          <RNText style={styles.bentoTitle}>Phone Shield</RNText>
          <RNText style={styles.bentoSub} numberOfLines={1}>
            {isLockdownActive ? "Tap to unlock phone" : "Tap to lock entire phone"}
          </RNText>
        </Pressable>

        <Pressable
          onPress={() => router.push("/modules/focus?tab=shop" as never)}
          style={({ pressed }) => [
            styles.bentoTile,
            {
              backgroundColor: firstActivePass ? palette.elevated : palette.surface,
              borderColor: firstActivePass ? palette.accent : palette.border,
            },
            pressed && styles.bentoPressed,
          ]}
        >
          <View style={styles.bentoTop}>
            <View
              style={[
                styles.bentoIconSquircle,
                {
                  backgroundColor: getModuleAccent("goals", palette.isDark).bg,
                  borderColor: getModuleAccent("goals", palette.isDark).border,
                },
              ]}
            >
              <Ionicons
                name="flash"
                size={17}
                color={getModuleAccent("goals", palette.isDark).fg}
              />
            </View>
            <RNText
              style={[
                styles.bentoBadge,
                { color: getModuleAccent("goals", palette.isDark).fg },
                TABULAR_NUMS,
              ]}
            >
              {firstActivePass
                ? formatClock(activePassRemainingSec)
                : `${xpSummary?.availableXp ?? 0} XP`}
            </RNText>
          </View>
          <RNText style={styles.bentoTitle}>XP Unlock Shop</RNText>
          <RNText style={styles.bentoSub} numberOfLines={1}>
            {firstActivePass ? `${firstActivePass.app_label} unlocked` : "Buy timed app passes"}
          </RNText>
        </Pressable>

        <Pressable
          onPress={() => {
            if (activeFocusPayload) {
              router.push("/modules/focus" as never);
            } else {
              void startSession({
                mode: "POMODORO",
                label: "Deep Focus",
                planned_duration_sec: 1500,
                strict_lock: true,
              });
            }
          }}
          style={({ pressed }) => [
            styles.bentoTile,
            {
              backgroundColor: activeFocusPayload ? palette.elevated : palette.surface,
              borderColor: activeFocusPayload ? palette.accent : palette.border,
            },
            pressed && styles.bentoPressed,
          ]}
        >
          <View style={styles.bentoTop}>
            <View
              style={[
                styles.bentoIconSquircle,
                {
                  backgroundColor: getModuleAccent("habits", palette.isDark).bg,
                  borderColor: getModuleAccent("habits", palette.isDark).border,
                },
              ]}
            >
              <Ionicons
                name="timer-outline"
                size={17}
                color={getModuleAccent("habits", palette.isDark).fg}
              />
            </View>
            <RNText style={[styles.bentoBadge, { color: palette.fgMuted }, TABULAR_NUMS]}>
              {activeFocusPayload ? formatClock(elapsedSec) : "+50 XP"}
            </RNText>
          </View>
          <RNText style={styles.bentoTitle}>Deep Focus</RNText>
          <RNText style={styles.bentoSub} numberOfLines={1}>
            {activeFocusPayload ? `${activeFocusPayload.label}` : "Tap to start 25m sprint"}
          </RNText>
        </Pressable>

        <Pressable
          onPress={onOpenInbox}
          style={({ pressed }) => [
            styles.bentoTile,
            { backgroundColor: palette.surface, borderColor: palette.border },
            pressed && styles.bentoPressed,
          ]}
        >
          <View style={styles.bentoTop}>
            <View
              style={[
                styles.bentoIconSquircle,
                {
                  backgroundColor: getModuleAccent("email", palette.isDark).bg,
                  borderColor: getModuleAccent("email", palette.isDark).border,
                },
              ]}
            >
              <Ionicons
                name="file-tray-outline"
                size={17}
                color={getModuleAccent("email", palette.isDark).fg}
              />
            </View>
            <RNText style={[styles.bentoBadge, { color: palette.fgMuted }, TABULAR_NUMS]}>
              {counts.pending}
            </RNText>
          </View>
          <RNText style={styles.bentoTitle}>Universal Inbox</RNText>
          <RNText style={styles.bentoSub} numberOfLines={1}>
            {counts.pending > 0 ? `${counts.pending} waiting triage` : "Inbox clear"}
          </RNText>
        </Pressable>
      </View>

      {syncConfidence.kind !== "synced" ? (
        <View
          style={[
            styles.syncStatusLine,
            syncConfidence.tone === "alert" && styles.syncStatusLineAlert,
          ]}
        >
          <Ionicons
            name={syncStatusIcon(syncConfidence.kind)}
            size={16}
            color={syncConfidence.tone === "alert" ? palette.danger : palette.fgMuted}
          />
          <View style={styles.syncStatusCopy}>
            <RNText
              style={[
                styles.syncStatusHeadline,
                syncConfidence.tone === "alert" && styles.syncStatusHeadlineAlert,
              ]}
            >
              {syncConfidence.headline}
            </RNText>
            <RNText style={styles.syncStatusDetail} numberOfLines={2}>
              {syncDetailLine}
            </RNText>
          </View>
          {syncConfidence.canRetry ? (
            <Pressable onPress={() => void syncNow()} hitSlop={8}>
              <RNText
                style={[styles.retryText, syncConfidence.tone === "alert" && styles.retryTextAlert]}
              >
                Retry
              </RNText>
            </Pressable>
          ) : null}
        </View>
      ) : null}

      <Card style={styles.captureCard}>
        <View style={styles.captureHeader}>
          <Text variant="subtitle">Quick Capture</Text>
          <Pressable
            onPress={onOpenInbox}
            hitSlop={8}
            style={({ pressed }) => [styles.inboxPill, pressed && { opacity: 0.7 }]}
          >
            <RNText style={[styles.inboxPillText, TABULAR_NUMS]}>Inbox ({counts.pending})</RNText>
          </Pressable>
        </View>
        <View style={styles.captureInlineRow}>
          <View style={styles.captureInputWrap}>
            <Controller
              control={control}
              name="rawText"
              render={({ field }) => (
                <Input
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  placeholder="Capture a thought or link..."
                  autoCapitalize="none"
                  error={errors.rawText?.message ?? inboxError ?? undefined}
                  onSubmitEditing={() => void handleSubmit(onQuickCapture)()}
                  returnKeyType="done"
                />
              )}
            />
          </View>
          <Button
            label={inboxSaving ? "..." : "+ Add"}
            size="sm"
            loading={inboxSaving}
            onPress={() => void handleSubmit(onQuickCapture)()}
          />
        </View>
        {capturePreview ? (
          <View style={styles.previewChips}>
            <Badge label={`→ ${CAPTURE_ROUTE_LABELS[capturePreview.route]}`} />
            {capturePreview.matchedTokens.map((token) => (
              <Badge key={token} label={token} />
            ))}
          </View>
        ) : null}
      </Card>

      {/* Inline Focus Quick-Bar */}
      <Card style={styles.focusCard}>
        <View style={styles.captureHeader}>
          <View style={styles.focusTitleWrap}>
            <Text variant="subtitle">
              {activeFocusPayload ? activeFocusPayload.label : "Deep Focus"}
            </Text>
            <Text variant="muted">
              {activeFocusPayload
                ? `${activeFocusPayload.status === "PAUSED" ? "Paused" : "Running"} · ${formatClock(elapsedSec)}`
                : `${focusStats.todayFocusMins}m today · ${blocker?.remainingGraceMins ?? 0}m grace`}
            </Text>
          </View>
          {activeFocusPayload ? (
            <View style={styles.focusBtns}>
              <Button
                label={activeFocusPayload.status === "PAUSED" ? "Resume" : "Pause"}
                variant="outline"
                size="sm"
                onPress={() =>
                  void (activeFocusPayload.status === "PAUSED" ? resumeSession() : pauseSession())
                }
              />
              <Button label="Done" size="sm" onPress={() => void completeSession()} />
            </View>
          ) : (
            <Button
              label="Start 25m"
              size="sm"
              onPress={() =>
                void startSession({
                  mode: "POMODORO",
                  label: "Deep Focus",
                  planned_duration_sec: 1500,
                  strict_lock: true,
                })
              }
            />
          )}
        </View>
      </Card>

      {timelineItems.length > 0 ? (
        <>
          <SectionLabel label="Day Plan" />
          <ListGroup>
            {timelineItems.map((item, idx) => {
              const kindLabel =
                item.kind === "event" ? "Event" : item.kind === "habit" ? "Habit" : "Task";
              return (
                <ListRow
                  key={item.id}
                  label={item.title}
                  subtitle={`${kindLabel}${item.isPast ? " · Earlier" : ""}${item.completed ? " · Done" : ""}`}
                  left={
                    <RNText
                      style={[
                        styles.timelineTime,
                        item.isNext && styles.timelineTimeNext,
                        item.completed && styles.timelineTimeDone,
                      ]}
                    >
                      {item.timeLabel}
                    </RNText>
                  }
                  right={
                    item.isNext ? (
                      <Badge label="Next" inverted />
                    ) : (
                      <Ionicons name="chevron-forward" size={16} color={palette.fgSubtle} />
                    )
                  }
                  isLast={idx === timelineItems.length - 1}
                  onPress={() => router.push(item.route as never)}
                />
              );
            })}
          </ListGroup>
        </>
      ) : null}

      {/* 1-Tap Today Tasks */}
      <SectionLabel label="Due Today & Overdue" />
      {topOpenTasks.length > 0 ? (
        <ListGroup>
          {topOpenTasks.map((task, idx) => {
            const p = task.payload;
            const isDone = p.status === "DONE";
            return (
              <ListRow
                key={task.record.id}
                label={p.title}
                subtitle={
                  p.due_date
                    ? `Due ${p.due_date}${p.due_time_hhmm ? ` ${p.due_time_hhmm}` : ""}`
                    : undefined
                }
                isLast={idx === topOpenTasks.length - 1}
                onPress={() => void toggleTask(task.record.id)}
                right={
                  <View style={styles.xpRowRight}>
                    {!isDone ? (
                      <Badge
                        label={`+${
                          p.priority === "P1"
                            ? XP_REWARDS.TASK_P1
                            : p.priority === "P2"
                              ? XP_REWARDS.TASK_P2
                              : p.priority === "P3"
                                ? XP_REWARDS.TASK_P3
                                : XP_REWARDS.TASK_P4
                        } XP`}
                      />
                    ) : null}
                    <Ionicons
                      name={isDone ? "checkbox" : "square-outline"}
                      size={22}
                      color={isDone ? palette.fg : palette.fgMuted}
                    />
                  </View>
                }
              />
            );
          })}
        </ListGroup>
      ) : (
        <ListGroup>
          <ListRow
            label="Tasks Due Today"
            subtitle="All clear — open Tasks to plan ahead"
            value="0"
            left={<Ionicons name="checkbox-outline" size={18} color={palette.fgMuted} />}
            chevron
            isLast
            onPress={() => router.push("/modules/tasks")}
          />
        </ListGroup>
      )}

      {/* 1-Tap Remaining Habits */}
      <SectionLabel label="Today's Habits" />
      {remainingHabits.length > 0 ? (
        <ListGroup>
          {remainingHabits.map((item, idx) => (
            <ListRow
              key={item.record.id}
              label={item.payload.title}
              subtitle={`${item.payload.routine_slot.toLowerCase()} · ${item.stats.currentStreak}d streak`}
              isLast={idx === remainingHabits.length - 1}
              onPress={() => void toggleHabit(item.record.id)}
              right={
                <View style={styles.xpRowRight}>
                  <Badge label={`+${XP_REWARDS.HABIT} XP`} />
                  <Ionicons name="ellipse-outline" size={22} color={palette.fgMuted} />
                </View>
              }
            />
          ))}
        </ListGroup>
      ) : (
        <ListGroup>
          <ListRow
            label="Daily Habits"
            subtitle={`${routineView.completedCount} of ${routineView.scheduledCount} completed (${routineView.completionPct}%)`}
            value={`${routineView.completedCount}/${routineView.scheduledCount}`}
            left={<Ionicons name="flame-outline" size={18} color={palette.fgMuted} />}
            chevron
            isLast
            onPress={() => router.push("/modules/habits")}
          />
        </ListGroup>
      )}

      <SectionLabel label="Daily Ritual" />
      <ListGroup>
        <ListRow
          label="End of Day Review"
          subtitle="Close habits, log the day, set tomorrow's top 3"
          left={<Ionicons name="moon-outline" size={18} color={palette.fgMuted} />}
          chevron
          isLast
          onPress={() => router.push("/modules/end-of-day")}
        />
      </ListGroup>

      {conflictCount + deadLetterCount > 0 ? (
        <>
          <SectionLabel label="Sync Health" />
          <ListGroup>
            {conflictCount > 0 ? (
              <ListRow
                label="Unresolved conflicts"
                subtitle="Review local and server versions"
                value={`${conflictCount}`}
                chevron
                onPress={onOpenConflicts}
                isLast={deadLetterCount === 0}
              />
            ) : null}
            {deadLetterCount > 0 ? (
              <ListRow
                label="Mutations needing attention"
                subtitle="These edits failed repeatedly and were not applied"
                value={`${deadLetterCount}`}
                isLast
              />
            ) : null}
          </ListGroup>
        </>
      ) : null}

      <SectionLabel label="Calendar & Goals" />
      <ListGroup>
        <ListRow
          label="Today's Schedule"
          subtitle={
            todayEventCount === 0
              ? "No events scheduled today"
              : `${todayEventCount} event${todayEventCount === 1 ? "" : "s"} today`
          }
          value={`${todayEventCount}`}
          left={<Ionicons name="calendar-outline" size={18} color={palette.fgMuted} />}
          chevron
          onPress={() => router.push("/modules/calendar")}
        />
        <ListRow
          label="Active Goals"
          subtitle={
            activeGoalCount === 0
              ? "No active goals"
              : `${activeGoalCount} active goal${activeGoalCount === 1 ? "" : "s"}`
          }
          value={`${activeGoalCount}`}
          left={<Ionicons name="flag-outline" size={18} color={palette.fgMuted} />}
          chevron
          isLast
          onPress={() => router.push("/modules/goals")}
        />
      </ListGroup>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { gap: 14 },
    heroSyncPill: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.invertedBorder,
      backgroundColor: palette.invertedSurface,
    },
    heroSyncText: {
      fontSize: 11,
      fontWeight: "700",
      color: palette.invertedFg,
    },
    captureCard: { gap: 10 },
    captureInlineRow: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
    },
    captureInputWrap: {
      flex: 1,
    },
    focusCard: { paddingVertical: 12 },
    focusTitleWrap: { flex: 1, gap: 2 },
    focusBtns: { flexDirection: "row", alignItems: "center", gap: 8 },
    captureHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    inboxPill: {
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
    },
    inboxPillText: {
      fontSize: 12,
      fontWeight: "600",
      color: palette.fg,
    },
    syncStatusLine: {
      flexDirection: "row",
      alignItems: "center",
      gap: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      borderRadius: 10,
      paddingHorizontal: 12,
      paddingVertical: 10,
    },
    syncStatusLineAlert: {
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
    },
    syncStatusCopy: { flex: 1, gap: 1 },
    syncStatusHeadline: { fontSize: 12.5, fontWeight: "700", color: palette.fg },
    syncStatusHeadlineAlert: { color: palette.danger },
    syncStatusDetail: { fontSize: 12, color: palette.fgMuted, fontWeight: "500" },
    retryText: {
      fontSize: 12.5,
      fontWeight: "700",
      color: palette.fg,
      textDecorationLine: "underline",
    },
    retryTextAlert: { color: palette.danger },
    previewChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    clockMono: { fontFamily: MONO_FONT, ...TABULAR_NUMS },
    timelineTime: {
      width: 54,
      fontSize: 12,
      fontWeight: "700",
      fontFamily: MONO_FONT,
      color: palette.fgMuted,
      ...TABULAR_NUMS,
    },
    timelineTimeNext: { color: palette.fg },
    timelineTimeDone: { textDecorationLine: "line-through", color: palette.fgSubtle },
    bentoGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 10,
    },
    bentoTile: {
      width: "48.4%",
      borderRadius: 20,
      borderWidth: 1,
      borderTopColor: palette.isDark ? "rgba(255,255,255,0.08)" : palette.border,
      padding: 15,
      gap: 6,
      shadowColor: "#000000",
      shadowOpacity: palette.isDark ? 0.24 : 0.06,
      shadowRadius: 14,
      shadowOffset: { width: 0, height: 6 },
      elevation: 3,
    },
    bentoIconSquircle: {
      width: 34,
      height: 34,
      borderRadius: 11,
      borderWidth: 1,
      alignItems: "center",
      justifyContent: "center",
    },
    bentoPressed: {
      opacity: 0.82,
      transform: [{ scale: 0.98 }],
    },
    bentoTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 4,
    },
    bentoBadge: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      fontWeight: "800",
      letterSpacing: 0.5,
    },
    bentoTitle: {
      fontSize: 14.5,
      fontWeight: "800",
      color: palette.fg,
      letterSpacing: -0.2,
    },
    bentoSub: {
      fontSize: 11.5,
      color: palette.fgMuted,
    },
    xpRowRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
  });
