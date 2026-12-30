import { Ionicons } from "@expo/vector-icons";
import { addDays, getTaskPayload, toDateString } from "@spine/core";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { StyleSheet, View } from "react-native";
import { HudCard, HudHero, ProgressBar, StatTile } from "../components/hud";
import { ListGroup, ListRow, NavHeader, Screen, SectionLabel } from "../components/primitives";
import { Button, ErrorBanner, Input, LoadingState, Text } from "../components/ui";
import { useHabitsStore } from "../state/habits-store";
import { useKnowledgeStore } from "../state/knowledge-store";
import { useTasksStore } from "../state/tasks-store";
import { useXpStore } from "../state/xp-store";
import { useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

const JOURNAL_PROMPT = "What actually happened today?";

/**
 * End-of-day ritual. Everything it reads and writes lives in local SQLite
 * first, so the whole ritual works fully offline.
 */
export function EndOfDayScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const reviewsAccent = getModuleAccent("reviews", palette.isDark).fg;

  const { summary: xpSummary, loadXp } = useXpStore();
  const { routineView, loadHabits, toggleHabit } = useHabitsStore();
  const {
    views: taskViews,
    allTasks,
    loading: tasksLoading,
    loadTasks,
    toggleTask,
  } = useTasksStore();
  const {
    journalEntries,
    saving: journalSaving,
    error: journalError,
    loadKnowledge,
    upsertJournalEntry,
    decryptJournalBody,
    journalPrefs,
    clearError,
  } = useKnowledgeStore();

  const todayStr = toDateString();
  const tomorrowStr = useMemo(() => addDays(todayStr, 1), [todayStr]);
  const [journalDraft, setJournalDraft] = useState("");
  const [journalHydrated, setJournalHydrated] = useState(false);

  useEffect(() => {
    void loadHabits();
    void loadTasks();
    void loadKnowledge();
    void loadXp();
  }, [loadHabits, loadTasks, loadKnowledge, loadXp]);

  const outstandingHabits = useMemo(
    () =>
      routineView.groups
        .flatMap((g) => g.items)
        .filter(
          (item) =>
            item.isScheduledToday && item.stats.todayCheckin?.payload.status !== "COMPLETED",
        ),
    [routineView.groups],
  );

  const completedToday = useMemo(() => {
    const dayStart = new Date(new Date().toDateString()).getTime();
    return allTasks
      .filter((task) => {
        const payload = getTaskPayload(task);
        return (
          payload.status === "DONE" &&
          typeof payload.completed_at_ms === "number" &&
          payload.completed_at_ms >= dayStart
        );
      })
      .sort(
        (a, b) =>
          (getTaskPayload(b).completed_at_ms ?? 0) - (getTaskPayload(a).completed_at_ms ?? 0),
      );
  }, [allTasks]);

  const slippedTasks = useMemo(
    () => [...taskViews.overdue, ...taskViews.today],
    [taskViews.overdue, taskViews.today],
  );

  const tomorrowTopTasks = useMemo(
    () => taskViews.upcoming.filter((item) => item.payload.due_date === tomorrowStr).slice(0, 3),
    [taskViews.upcoming, tomorrowStr],
  );

  const todaysEntry = useMemo(
    () => journalEntries.find((entry) => entry.entryDate === todayStr) ?? null,
    [journalEntries, todayStr],
  );
  const todaysBody = useMemo(
    () => (todaysEntry ? decryptJournalBody(todaysEntry) : { bodyMd: "", locked: false }),
    [todaysEntry, decryptJournalBody],
  );

  // Prefill today's entry once — never clobber an in-progress ritual draft.
  useEffect(() => {
    if (journalHydrated || todaysBody.locked || !todaysBody.bodyMd) return;
    setJournalDraft(todaysBody.bodyMd);
    setJournalHydrated(true);
  }, [journalHydrated, todaysBody.bodyMd, todaysBody.locked]);

  async function onSaveJournal() {
    await upsertJournalEntry({
      entryDate: todayStr,
      bodyMd: journalDraft,
      isEncrypted: todaysEntry?.isEncrypted ?? journalPrefs.encryptByDefault,
      attachments: todaysEntry?.attachments ?? [],
    });
  }

  const habitsDone = routineView.completedCount;
  const habitsTotal = routineView.scheduledCount;
  const habitPct = habitsTotal > 0 ? Math.round((habitsDone / habitsTotal) * 100) : 100;

  return (
    <Screen
      header={<NavHeader title="End of Day" onBack={() => router.back()} />}
      refreshing={tasksLoading}
      onRefresh={() => {
        void loadHabits();
        void loadTasks();
        void loadKnowledge();
        void loadXp();
      }}
    >
      <View style={styles.stack}>
        <ErrorBanner message={journalError} onDismiss={clearError} />

        <HudHero
          kicker="Daily Debrief"
          title="End of Day"
          summary={xpSummary}
          accent={reviewsAccent}
          stats={[
            { label: "Habits", value: `${habitsDone}/${habitsTotal}`, color: reviewsAccent },
            { label: "Done", value: `${completedToday.length}`, color: palette.success },
            {
              label: "Slipped",
              value: `${slippedTasks.length}`,
              color: slippedTasks.length > 0 ? palette.warning : palette.fg,
            },
          ]}
        />

        <HudCard accent={reviewsAccent}>
          <View style={styles.statsGrid}>
            <StatTile
              icon="flame-outline"
              label="Habit Rate"
              value={`${habitPct}%`}
              color={reviewsAccent}
            />
            <StatTile
              icon="checkmark-done-outline"
              label="Completed"
              value={`${completedToday.length}`}
              color={palette.success}
            />
            <StatTile
              icon="alert-circle-outline"
              label="Slipped"
              value={`${slippedTasks.length}`}
              color={slippedTasks.length > 0 ? palette.warning : palette.fg}
            />
            <StatTile
              icon="calendar-outline"
              label="Tomorrow"
              value={`${tomorrowTopTasks.length}`}
            />
          </View>
          <ProgressBar pct={habitPct} color={reviewsAccent} height={8} />
        </HudCard>

        <SectionLabel
          label={`Habits — ${habitsDone} of ${habitsTotal} done${
            outstandingHabits.length > 0 ? `, ${outstandingHabits.length} left` : ""
          }`}
        />
        {outstandingHabits.length > 0 ? (
          <ListGroup>
            {outstandingHabits.map((item, idx) => (
              <ListRow
                key={item.record.id}
                label={item.payload.title}
                subtitle={`${item.payload.routine_slot.toLowerCase()} · ${item.stats.currentStreak}d streak`}
                isLast={idx === outstandingHabits.length - 1}
                onPress={() => void toggleHabit(item.record.id)}
                right={<Ionicons name="ellipse-outline" size={22} color={palette.fgMuted} />}
              />
            ))}
          </ListGroup>
        ) : (
          <HudCard>
            <Text variant="muted">
              {habitsTotal > 0
                ? "Every habit is checked in. Day closed."
                : "No habits are scheduled today."}
            </Text>
          </HudCard>
        )}

        <SectionLabel label={`Completed Today (${completedToday.length})`} />
        {completedToday.length > 0 ? (
          <ListGroup>
            {completedToday.map((task, idx) => (
              <ListRow
                key={task.id}
                label={getTaskPayload(task).title}
                subtitle="Done"
                isLast={idx === completedToday.length - 1}
                onPress={() => void toggleTask(task.id)}
                right={<Ionicons name="checkbox" size={22} color={palette.fg} />}
              />
            ))}
          </ListGroup>
        ) : (
          <HudCard>
            <Text variant="muted">Nothing completed today yet.</Text>
          </HudCard>
        )}

        <SectionLabel label={`Slipped — Overdue & Due Today (${slippedTasks.length})`} />
        {slippedTasks.length > 0 ? (
          <ListGroup>
            {slippedTasks.map((item, idx) => (
              <ListRow
                key={item.record.id}
                label={item.payload.title}
                subtitle={
                  item.payload.due_date
                    ? `Due ${item.payload.due_date}${item.payload.due_time_hhmm ? ` ${item.payload.due_time_hhmm}` : ""}`
                    : undefined
                }
                isLast={idx === slippedTasks.length - 1}
                onPress={() => void toggleTask(item.record.id)}
                right={<Ionicons name="square-outline" size={22} color={palette.fgMuted} />}
              />
            ))}
          </ListGroup>
        ) : (
          <HudCard>
            <Text variant="muted">Nothing slipped — today's list is clear.</Text>
          </HudCard>
        )}

        <SectionLabel label="Journal" />
        <HudCard accent={reviewsAccent}>
          <Text variant="subtitle">{JOURNAL_PROMPT}</Text>
          {todaysBody.locked ? (
            <>
              <Text variant="muted">
                Today's entry is encrypted with your Vault DEK. Unlock the Vault to read or edit it
                — the ritual will not overwrite it with plaintext.
              </Text>
              <Button
                label="Unlock Vault"
                size="sm"
                variant="outline"
                onPress={() => router.push("/vault")}
              />
            </>
          ) : (
            <>
              <Input
                value={journalDraft}
                onChangeText={setJournalDraft}
                placeholder="Write a few lines about today..."
                multiline
              />
              <Button
                label={journalSaving ? "Saving..." : "Save Entry"}
                size="sm"
                variant="accent"
                loading={journalSaving}
                disabled={journalSaving || journalDraft.trim().length === 0}
                onPress={() => void onSaveJournal()}
              />
            </>
          )}
        </HudCard>

        <SectionLabel label="Tomorrow — Top 3" />
        {tomorrowTopTasks.length > 0 ? (
          <ListGroup>
            {tomorrowTopTasks.map((item, idx) => (
              <ListRow
                key={item.record.id}
                label={item.payload.title}
                subtitle={
                  item.payload.due_time_hhmm ? `Tomorrow ${item.payload.due_time_hhmm}` : "Tomorrow"
                }
                isLast={idx === tomorrowTopTasks.length - 1}
                onPress={() => router.push(`/modules/tasks/${item.record.id}`)}
                right={<Ionicons name="chevron-forward" size={18} color={palette.fgSubtle} />}
              />
            ))}
          </ListGroup>
        ) : (
          <HudCard>
            <Text variant="muted">Tomorrow is empty. Add something tonight.</Text>
            <Button
              label="+ Add Task"
              size="sm"
              variant="outline"
              onPress={() => router.push("/modules/tasks")}
            />
          </HudCard>
        )}

        {tasksLoading && allTasks.length === 0 ? <LoadingState label="Loading the day..." /> : null}
      </View>
    </Screen>
  );
}

const createStyles = (_palette: ThemePalette) =>
  StyleSheet.create({
    stack: { gap: 12 },
    statsGrid: { flexDirection: "row", gap: 8 },
  });
