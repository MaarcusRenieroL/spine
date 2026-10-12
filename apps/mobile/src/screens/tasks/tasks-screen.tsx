import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { getProjectPayload, parseTaskQuickAdd, toDateString } from "@spine/core";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import { ListGroup, Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import { ProjectFormModal } from "../../components/tasks/project-form-modal";
import { TaskFormModal } from "../../components/tasks/task-form-modal";
import { TaskRow } from "../../components/tasks/task-row";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  HeroBanner,
  Input,
  LoadingState,
  SyncStatusPill,
  Text,
} from "../../components/ui";
import { type QuickAddTaskValues, quickAddTaskSchema } from "../../schemas/app-form-schemas";
import { useTasksStore } from "../../state/tasks-store";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

type TasksTab = "today" | "upcoming" | "projects";
type UpcomingFilter = "ALL" | "INBOX" | "BLOCKED" | "BLOCKING";

export function TasksScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const {
    loading,
    saving,
    error,
    views,
    projects,
    templates,
    loadTasks,
    quickAddTask,
    createTask,
    toggleTask,
    rolloverOverdue,
    createProject,
    instantiateTemplate,
    clearError,
  } = useTasksStore();

  const [tab, setTab] = useState<TasksTab>("today");
  const [filter, setFilter] = useState<UpcomingFilter>("ALL");
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);

  const {
    control,
    handleSubmit,
    watch,
    reset,
    formState: { errors },
  } = useForm<QuickAddTaskValues>({
    resolver: zodResolver(quickAddTaskSchema),
    defaultValues: { quickText: "" },
    mode: "onSubmit",
  });

  const quickText = watch("quickText");

  useEffect(() => {
    void loadTasks();
  }, [loadTasks]);

  const parsedPreview = useMemo(() => {
    const trimmed = quickText.trim();
    if (!trimmed) return null;
    return parseTaskQuickAdd(trimmed, toDateString());
  }, [quickText]);

  const filteredUpcoming = useMemo(() => {
    if (filter === "INBOX") return views.inbox;
    if (filter === "BLOCKED") return views.allOpen.filter((i) => i.isBlocked);
    if (filter === "BLOCKING") return views.allOpen.filter((i) => i.payload.is_blocking_task);
    return views.upcoming;
  }, [filter, views]);

  async function onQuickAddSubmit(values: QuickAddTaskValues) {
    const created = await quickAddTask(values.quickText.trim());
    if (created) reset({ quickText: "" });
  }

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadTasks}
    >
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <View style={{ flex: 1 }}>
          <SegmentedControl
            value={tab}
            onChange={(v) => setTab(v as TasksTab)}
            options={[
              { value: "today", label: "Today" },
              { value: "upcoming", label: "Upcoming" },
              { value: "projects", label: "Projects" },
            ]}
          />
        </View>
        <Button
          label={tab === "projects" ? "+ Project" : "+ Task"}
          size="sm"
          onPress={() => (tab === "projects" ? setProjectModalOpen(true) : setTaskModalOpen(true))}
        />
      </View>

      <ErrorBanner message={error} onRetry={() => void loadTasks()} onDismiss={clearError} />

      {loading && views.allOpen.length === 0 && projects.length === 0 ? (
        <LoadingState label="Loading tasks..." />
      ) : null}

      {tab !== "projects" ? (
        <Card style={styles.quickCard}>
          <View style={styles.quickRow}>
            <View style={{ flex: 1 }}>
              <Controller
                control={control}
                name="quickText"
                render={({ field }) => (
                  <Input
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="Quick add: Review PR tomorrow 5pm p1 #dev @Spine"
                    autoCapitalize="none"
                    error={errors.quickText?.message}
                    onSubmitEditing={() => void handleSubmit(onQuickAddSubmit)()}
                    returnKeyType="done"
                  />
                )}
              />
            </View>
            <Button
              label={saving ? "..." : "Add"}
              size="sm"
              loading={saving}
              disabled={saving}
              onPress={() => void handleSubmit(onQuickAddSubmit)()}
            />
          </View>
          {parsedPreview ? (
            <View style={styles.previewChips}>
              <Badge label={parsedPreview.priority} inverted={parsedPreview.priority === "P1"} />
              {parsedPreview.due_date ? <Badge label={parsedPreview.due_date} /> : null}
              {parsedPreview.due_time_hhmm ? <Badge label={parsedPreview.due_time_hhmm} /> : null}
              {parsedPreview.estimated_mins ? (
                <Badge label={`${parsedPreview.estimated_mins}m`} />
              ) : null}
              {parsedPreview.projectName ? <Badge label={`@${parsedPreview.projectName}`} /> : null}
              {parsedPreview.tags.map((t) => (
                <Badge key={t} label={`#${t}`} />
              ))}
              {parsedPreview.recurrence_rule !== "NONE" ? (
                <Badge label={parsedPreview.recurrence_rule} />
              ) : null}
            </View>
          ) : null}
        </Card>
      ) : null}

      {tab === "today" ? (
        <View style={styles.stack}>
          <HeroBanner
            kicker="Tasks Overview"
            title={`${views.today.length + views.overdue.length} Open Today`}
            metrics={[
              { label: "Due Today", value: `${views.today.length}` },
              { label: "Overdue", value: `${views.overdue.length}` },
              { label: "Inbox", value: `${views.inbox.length}` },
            ]}
          />
          {views.overdue.length > 0 ? (
            <Card style={styles.overdueBanner}>
              <View style={styles.overdueRow}>
                <View style={{ flex: 1, gap: 2 }}>
                  <RNText style={styles.overdueTitle}>
                    {views.overdue.length} overdue task{views.overdue.length === 1 ? "" : "s"}
                  </RNText>
                  <Text variant="muted">Reschedule all overdue items to today</Text>
                </View>
                <Button label="Rollover" size="sm" onPress={() => void rolloverOverdue()} />
              </View>
            </Card>
          ) : null}

          {views.overdue.length > 0 ? (
            <View style={styles.groupBlock}>
              <SectionLabel label={`Overdue (${views.overdue.length})`} />
              <ListGroup>
                {views.overdue.map((item, idx) => (
                  <TaskRow
                    key={item.record.id}
                    item={item}
                    isLast={idx === views.overdue.length - 1}
                    onToggle={() => void toggleTask(item.record.id)}
                    onPress={() => router.push(`/modules/tasks/${item.record.id}`)}
                  />
                ))}
              </ListGroup>
            </View>
          ) : null}

          <View style={styles.groupBlock}>
            <SectionLabel label={`Due Today (${views.today.length})`} />
            {views.today.length === 0 ? (
              <Card>
                <Text variant="muted">Nothing due today. Use Quick Add above to plan.</Text>
              </Card>
            ) : (
              <ListGroup>
                {views.today.map((item, idx) => (
                  <TaskRow
                    key={item.record.id}
                    item={item}
                    isLast={idx === views.today.length - 1}
                    onToggle={() => void toggleTask(item.record.id)}
                    onPress={() => router.push(`/modules/tasks/${item.record.id}`)}
                  />
                ))}
              </ListGroup>
            )}
          </View>

          {views.inbox.length > 0 ? (
            <View style={styles.groupBlock}>
              <SectionLabel label={`Task Inbox (${views.inbox.length})`} />
              <ListGroup>
                {views.inbox.map((item, idx) => (
                  <TaskRow
                    key={item.record.id}
                    item={item}
                    isLast={idx === views.inbox.length - 1}
                    onToggle={() => void toggleTask(item.record.id)}
                    onPress={() => router.push(`/modules/tasks/${item.record.id}`)}
                  />
                ))}
              </ListGroup>
            </View>
          ) : null}
        </View>
      ) : null}

      {tab === "upcoming" ? (
        <View style={styles.stack}>
          <View style={styles.filterPillsRow}>
            {(
              [
                { value: "ALL", label: "Upcoming" },
                { value: "INBOX", label: "Inbox" },
                { value: "BLOCKED", label: "Blocked" },
                { value: "BLOCKING", label: "Blocking" },
              ] as const
            ).map((opt) => {
              const active = filter === opt.value;
              return (
                <Pressable
                  key={opt.value}
                  onPress={() => setFilter(opt.value)}
                  style={[styles.filterPill, active && styles.filterPillActive]}
                >
                  <RNText style={[styles.filterPillText, active && styles.filterPillTextActive]}>
                    {opt.label}
                  </RNText>
                </Pressable>
              );
            })}
          </View>

          {filteredUpcoming.length === 0 ? (
            <Card>
              <Text variant="muted">No tasks match this view.</Text>
            </Card>
          ) : (
            <ListGroup>
              {filteredUpcoming.map((item, idx) => (
                <TaskRow
                  key={item.record.id}
                  item={item}
                  isLast={idx === filteredUpcoming.length - 1}
                  onToggle={() => void toggleTask(item.record.id)}
                  onPress={() => router.push(`/modules/tasks/${item.record.id}`)}
                />
              ))}
            </ListGroup>
          )}
        </View>
      ) : null}

      {tab === "projects" ? (
        <View style={styles.stack}>
          <SectionLabel label="Active Projects" />
          {projects.length === 0 ? (
            <Card>
              <Text variant="muted">No projects yet. Tap + to create one.</Text>
            </Card>
          ) : (
            projects.map((p) => (
              <Pressable
                key={p.record.id}
                onPress={() => router.push(`/modules/tasks/project/${p.record.id}`)}
                style={({ pressed }) => [pressed && { opacity: 0.78 }]}
              >
                <Card style={styles.projectCard}>
                  <View style={styles.projectHeader}>
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant="subtitle">{p.payload.title}</Text>
                      <Text variant="muted">
                        {p.doneTasks}/{p.totalTasks} tasks
                        {p.payload.target_deadline ? ` · Due ${p.payload.target_deadline}` : ""}
                        {p.overdueCount > 0 ? ` · ${p.overdueCount} overdue` : ""}
                      </Text>
                    </View>
                    <RNText style={styles.pctText}>{p.progressPct}%</RNText>
                    <Ionicons name="chevron-forward" size={16} color={palette.fgMuted} />
                  </View>
                  <View style={styles.progressTrack}>
                    <View style={[styles.progressFill, { width: `${p.progressPct}%` }]} />
                  </View>
                </Card>
              </Pressable>
            ))
          )}

          {templates.length > 0 ? (
            <>
              <SectionLabel label="Reusable Templates" />
              {templates.map((tpl) => {
                const tp = getProjectPayload(tpl);
                return (
                  <Card key={tpl.id} style={styles.templateCard}>
                    <View style={styles.overdueRow}>
                      <View style={{ flex: 1, gap: 2 }}>
                        <Text variant="subtitle">{tp.title}</Text>
                        {tp.description ? <Text variant="muted">{tp.description}</Text> : null}
                      </View>
                      <Button
                        label="Use"
                        size="sm"
                        variant="outline"
                        onPress={() =>
                          void instantiateTemplate(tpl.id, `${tp.title} (${toDateString()})`).then(
                            (created) => {
                              if (created) router.push(`/modules/tasks/project/${created.id}`);
                            },
                          )
                        }
                      />
                    </View>
                  </Card>
                );
              })}
            </>
          ) : null}
        </View>
      ) : null}

      <TaskFormModal
        visible={taskModalOpen}
        editingTask={null}
        projects={projects}
        onClose={() => setTaskModalOpen(false)}
        onSave={async (input) => {
          await createTask(input);
        }}
      />

      <ProjectFormModal
        visible={projectModalOpen}
        editingProject={null}
        onClose={() => setProjectModalOpen(false)}
        onSave={async (input) => {
          await createProject(input);
        }}
      />
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    addBtn: {
      width: 32,
      height: 32,
      borderRadius: 9,
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
    },
    stack: { gap: 14, paddingBottom: 24 },
    groupBlock: { gap: 8 },
    errorCard: { borderColor: palette.danger, backgroundColor: palette.dangerSurface },
    quickCard: { gap: 8 },
    quickRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    previewChips: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    overdueBanner: { borderColor: palette.danger, backgroundColor: palette.dangerSurface },
    overdueRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    overdueTitle: { fontSize: 15, fontWeight: "700", color: palette.danger },
    filterPillsRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    filterPill: {
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    filterPillActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    filterPillText: { fontSize: 12, fontWeight: "600", color: palette.fgMuted },
    filterPillTextActive: { color: palette.invertedFg },
    projectCard: { gap: 10 },
    projectHeader: { flexDirection: "row", alignItems: "center", gap: 10 },
    pctText: { fontFamily: MONO_FONT, fontSize: 14, fontWeight: "800", color: palette.fg },
    progressTrack: {
      height: 5,
      borderRadius: 3,
      backgroundColor: palette.surfaceAlt,
      overflow: "hidden",
    },
    progressFill: { height: "100%", backgroundColor: palette.fg, borderRadius: 3 },
    templateCard: { gap: 8 },
  });
