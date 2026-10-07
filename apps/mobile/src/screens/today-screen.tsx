import { expandOccurrencesForRange, toDateString } from "@spine/core";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { ListGroup, ListRow, SectionLabel } from "../components/primitives";
import { Badge, Button, Card, Input, Text } from "../components/ui";
import { useAuthStore } from "../state/auth-store";
import { useCalendarStore } from "../state/calendar-store";
import { useFocusStore } from "../state/focus-store";
import { useGoalsStore } from "../state/goals-store";
import { useHabitsStore } from "../state/habits-store";
import { useInboxStore } from "../state/inbox-store";
import { useSyncStore } from "../state/sync-store";
import { useTasksStore } from "../state/tasks-store";
import { BW } from "../theme/bw";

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

export function TodayView({
  onOpenInbox,
  onOpenConflicts,
}: {
  onOpenInbox: () => void;
  onOpenConflicts: () => void;
}) {
  const router = useRouter();
  const { displayName } = useAuthStore();
  const { counts, saving, captureItem } = useInboxStore();
  const { routineView, loadHabits } = useHabitsStore();
  const { stats: focusStats, blocker, loadFocus } = useFocusStore();
  const { views: taskViews, loadTasks } = useTasksStore();
  const { allEvents, loadEvents } = useCalendarStore();
  const { goals, loadGoals } = useGoalsStore();
  const {
    status: syncStatus,
    pendingCount,
    conflictCount,
    deadLetterCount,
    syncNow,
  } = useSyncStore();

  useEffect(() => {
    void loadHabits();
    void loadFocus();
    void loadTasks();
    void loadEvents();
    void loadGoals();
  }, [loadHabits, loadFocus, loadTasks, loadEvents, loadGoals]);

  const [quickText, setQuickText] = useState("");
  const [quickError, setQuickError] = useState<string | null>(null);

  const now = new Date();
  const greeting = getGreeting(now.getHours());

  async function handleQuickCapture() {
    const trimmed = quickText.trim();
    if (!trimmed) {
      setQuickError("Type a thought, task, or link to capture");
      return;
    }
    setQuickError(null);
    const created = await captureItem({ raw_text: trimmed });
    if (created) {
      setQuickText("");
    }
  }

  const syncLabel =
    syncStatus === "syncing"
      ? "Syncing..."
      : syncStatus === "error"
        ? "Sync error"
        : pendingCount > 0
          ? `${pendingCount} pending`
          : "Synced";

  return (
    <View style={styles.container}>
      <View style={styles.headerRow}>
        <View style={styles.headerText}>
          <Text variant="title">
            {greeting}, {displayName || "Owner"}
          </Text>
          <Text variant="muted">{formatTodayDate(now)}</Text>
        </View>
        <Pressable onPress={() => void syncNow()} hitSlop={8}>
          <Badge label={syncLabel} inverted={pendingCount > 0 || syncStatus === "error"} />
        </Pressable>
      </View>

      <Card style={styles.captureCard}>
        <View style={styles.captureHeader}>
          <Text variant="subtitle">Quick Capture</Text>
          <Pressable onPress={onOpenInbox} hitSlop={8}>
            <RNText style={styles.linkText}>Open Inbox</RNText>
          </Pressable>
        </View>
        <Input
          value={quickText}
          onChangeText={(text) => {
            setQuickText(text);
            if (quickError) setQuickError(null);
          }}
          placeholder="Capture a thought or link..."
          autoCapitalize="none"
          error={quickError ?? undefined}
          onSubmitEditing={() => void handleQuickCapture()}
          returnKeyType="done"
        />
        <Button
          label={saving ? "Capturing..." : "+ Capture"}
          loading={saving}
          onPress={() => void handleQuickCapture()}
        />
      </Card>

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

      <SectionLabel label="Universal Inbox" />
      <ListGroup>
        <ListRow
          label="Pending Triage"
          subtitle={
            counts.pending === 0
              ? "Inbox zero — everything triaged"
              : `${counts.pending} item${counts.pending === 1 ? "" : "s"} waiting for triage`
          }
          value={`${counts.pending}`}
          chevron
          isLast
          onPress={onOpenInbox}
        />
      </ListGroup>

      <SectionLabel label="Habits" />
      <ListGroup>
        <ListRow
          label="Daily Habits"
          subtitle={`${routineView.completedCount} of ${routineView.scheduledCount} habits completed today (${routineView.completionPct}%)`}
          value={`${routineView.completedCount}/${routineView.scheduledCount}`}
          chevron
          isLast
          onPress={() => router.push("/modules/habits")}
        />
      </ListGroup>

      <SectionLabel label="Focus & Wellbeing" />
      <ListGroup>
        <ListRow
          label="Focus & App Blocker"
          subtitle={`${focusStats.todayFocusMins}m focused today · ${blocker?.remainingGraceMins ?? 0}m grace left`}
          value={`${focusStats.todayFocusMins}m`}
          chevron
          isLast
          onPress={() => router.push("/modules/focus")}
        />
      </ListGroup>

      <SectionLabel label="Tasks & Projects" />
      <ListGroup>
        <ListRow
          label="Tasks Due Today"
          subtitle={`${taskViews.today.length} due today · ${taskViews.overdue.length} overdue`}
          value={`${taskViews.today.length + taskViews.overdue.length}`}
          chevron
          isLast
          onPress={() => router.push("/modules/tasks")}
        />
      </ListGroup>

      <SectionLabel label="Calendar & Goals" />
      <ListGroup>
        <ListRow
          label="Today's Schedule"
          subtitle={(() => {
            const todayStr = toDateString();
            const count = expandOccurrencesForRange(allEvents, todayStr, todayStr).length;
            return count === 0
              ? "No events scheduled today"
              : `${count} event${count === 1 ? "" : "s"} today`;
          })()}
          value={`${expandOccurrencesForRange(allEvents, toDateString(), toDateString()).length}`}
          chevron
          onPress={() => router.replace("/modules/calendar")}
        />
        <ListRow
          label="Active Goals"
          subtitle={(() => {
            const active = goals.filter((g) => g.payload.status === "ACTIVE");
            return active.length === 0
              ? "No active goals"
              : `${active.length} active goal${active.length === 1 ? "" : "s"}`;
          })()}
          value={`${goals.filter((g) => g.payload.status === "ACTIVE").length}`}
          chevron
          isLast
          onPress={() => router.replace("/modules/goals")}
        />
      </ListGroup>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 14 },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: 12,
  },
  headerText: { flex: 1, gap: 2 },
  captureCard: { gap: 10 },
  captureHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
  },
  linkText: {
    fontSize: 13,
    fontWeight: "600",
    color: BW.fg,
    textDecorationLine: "underline",
  },
});
