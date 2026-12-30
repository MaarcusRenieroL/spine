import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import {
  type TaskViewItem,
  formatRecurrenceLabel,
  getProjectPayload,
  getTaskPayload,
  parseTaskQuickAdd,
  toDateString,
} from "@spine/core";
import type { TaskPriority } from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import {
  BulkActionBar,
  type Selection,
  SelectionCheckbox,
  bulkDeleteMessage,
  clearSelection,
  emptySelection,
  orderedSelection,
  pruneSelection,
  toggleSelection,
} from "../../components/bulk-actions";
import { DataToolbar, type SortOption } from "../../components/data-toolbar";
import {
  CellText,
  DataTable,
  HudHero,
  type TableDensity,
  type TableSort,
  rarityForPriority,
} from "../../components/hud";
import { Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import { ProjectFormModal } from "../../components/tasks/project-form-modal";
import { TaskFormModal } from "../../components/tasks/task-form-modal";
import { TaskRow } from "../../components/tasks/task-row";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  Input,
  LoadingState,
  Select,
  SyncStatusPill,
  Text,
} from "../../components/ui";
import { type QuickAddTaskValues, quickAddTaskSchema } from "../../schemas/app-form-schemas";
import { useTasksStore } from "../../state/tasks-store";
import { useXpStore } from "../../state/xp-store";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type TasksTab = "today" | "upcoming" | "projects" | "done";
type UpcomingFilter = "ALL" | "INBOX" | "BLOCKED" | "BLOCKING";
type TasksSortField = "created_at_ms" | "due_date" | "priority";

const TASK_PRIORITY_RANK: Record<TaskPriority, number> = { P1: 1, P2: 2, P3: 3, P4: 4 };

const TASK_SORT_OPTIONS: readonly SortOption<TasksSortField>[] = [
  { field: "due_date", label: "Due date" },
  { field: "priority", label: "Priority" },
  { field: "created_at_ms", label: "Created" },
];

function sortTaskItems(
  list: TaskViewItem[],
  field: TasksSortField,
  dir: "asc" | "desc",
): TaskViewItem[] {
  const sorted = [...list];
  sorted.sort((a, b) => {
    let cmp = 0;
    if (field === "due_date") {
      cmp = (a.payload.due_date ?? "").localeCompare(b.payload.due_date ?? "");
    } else if (field === "priority") {
      cmp = TASK_PRIORITY_RANK[a.payload.priority] - TASK_PRIORITY_RANK[b.payload.priority];
    } else {
      cmp = a.record.created_at_ms - b.record.created_at_ms;
    }
    return dir === "asc" ? cmp : -cmp;
  });
  return sorted;
}

export function TasksScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const {
    loading,
    saving,
    error,
    views,
    allTasks,
    projects,
    templates,
    loadTasks,
    quickAddTask,
    createTask,
    toggleTask,
    setTaskStatus,
    updateTask,
    deleteTask,
    rolloverOverdue,
    createProject,
    instantiateTemplate,
    clearError,
  } = useTasksStore();

  const [tab, setTab] = useState<TasksTab>("today");
  const [filter, setFilter] = useState<UpcomingFilter>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<string[]>([]);
  const [projectFilter, setProjectFilter] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [sortField, setSortField] = useState<TasksSortField>("due_date");
  const [sortDir, setSortDir] = useState<"asc" | "desc">("asc");
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [selectionMode, setSelectionMode] = useState(false);
  const [selection, setSelection] = useState<Selection>(emptySelection());
  const [density, setDensity] = useState<TableDensity>("comfortable");
  const [doneSort, setDoneSort] = useState<TableSort>({ key: "completed", dir: "desc" });
  const { summary: xpSummary, loadXp } = useXpStore();

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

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

  const matchesTaskSearch = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return (item: TaskViewItem) => {
      if (priorityFilter.length > 0 && !priorityFilter.includes(item.payload.priority)) {
        return false;
      }
      if (projectFilter.length > 0) {
        const pid = item.payload.project_id ?? "__none__";
        if (!projectFilter.includes(pid)) return false;
      }
      if (!q) return true;
      return (
        item.payload.title.toLowerCase().includes(q) ||
        (item.payload.description_md ?? "").toLowerCase().includes(q)
      );
    };
  }, [searchQuery, priorityFilter, projectFilter]);

  const completedTasks = useMemo((): TaskViewItem[] => {
    const projectMap = new Map(
      projects.map((p) => [p.record.id, getProjectPayload(p.record).title]),
    );
    return allTasks
      .map((record): TaskViewItem => {
        const payload = getTaskPayload(record);
        return {
          record,
          payload,
          subtasksCount: 0,
          subtasksDoneCount: 0,
          isBlocked: false,
          projectTitle: payload.project_id ? (projectMap.get(payload.project_id) ?? null) : null,
        };
      })
      .filter((i) => i.payload.status === "DONE" && matchesTaskSearch(i))
      .sort(
        (a, b) =>
          (b.payload.completed_at_ms ?? b.record.updated_at_ms) -
          (a.payload.completed_at_ms ?? a.record.updated_at_ms),
      );
  }, [allTasks, projects, matchesTaskSearch]);

  const taskFacets = useMemo(
    () => [
      {
        id: "priority",
        label: "Priority",
        options: (["P1", "P2", "P3", "P4"] as const).map((p) => ({ value: p, label: p })),
        selected: priorityFilter,
      },
      {
        id: "project",
        label: "Project",
        options: [
          { value: "__none__", label: "No Project" },
          ...projects.map((p) => ({
            value: p.record.id,
            label: getProjectPayload(p.record).title,
          })),
        ],
        selected: projectFilter,
      },
    ],
    [priorityFilter, projectFilter, projects],
  );

  const visibleUpcoming = useMemo(
    () => sortTaskItems(filteredUpcoming.filter(matchesTaskSearch), sortField, sortDir),
    [filteredUpcoming, matchesTaskSearch, sortField, sortDir],
  );

  const sortedCompleted = useMemo(() => {
    const list = [...completedTasks];
    list.sort((a, b) => {
      let cmp = 0;
      if (doneSort.key === "title") cmp = a.payload.title.localeCompare(b.payload.title);
      else if (doneSort.key === "priority") {
        cmp = TASK_PRIORITY_RANK[a.payload.priority] - TASK_PRIORITY_RANK[b.payload.priority];
      } else {
        cmp =
          (a.payload.completed_at_ms ?? a.record.updated_at_ms) -
          (b.payload.completed_at_ms ?? b.record.updated_at_ms);
      }
      return doneSort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [completedTasks, doneSort]);

  const visibleTodayLists = useMemo(() => {
    const apply = (list: TaskViewItem[]) =>
      sortTaskItems(list.filter(matchesTaskSearch), sortField, sortDir);
    return {
      overdue: apply(views.overdue),
      today: apply(views.today),
      inbox: apply(views.inbox),
    };
  }, [views, matchesTaskSearch, sortField, sortDir]);

  // Collect all visible task IDs for the current tab (used for pruning)
  const visibleTaskIds = useMemo((): string[] => {
    if (tab === "today") {
      return [
        ...visibleTodayLists.overdue.map((i) => i.record.id),
        ...visibleTodayLists.today.map((i) => i.record.id),
        ...visibleTodayLists.inbox.map((i) => i.record.id),
      ];
    }
    if (tab === "upcoming") {
      return visibleUpcoming.map((i) => i.record.id);
    }
    if (tab === "done") {
      return completedTasks.map((i) => i.record.id);
    }
    return [];
  }, [tab, visibleTodayLists, visibleUpcoming, completedTasks]);

  // Prune selection whenever visible IDs change (search, filter, sort, tab)
  useEffect(() => {
    if (selectionMode) {
      setSelection((prev) => pruneSelection(prev, visibleTaskIds));
    }
  }, [selectionMode, visibleTaskIds]);

  const startLongPressSelection = (id: string) => {
    setSelectionMode(true);
    setSelection((prev) => toggleSelection(prev, id));
  };
  const exitSelectionMode = () => {
    setSelectionMode(false);
    setSelection(clearSelection());
  };

  async function onQuickAddSubmit(values: QuickAddTaskValues) {
    const created = await quickAddTask(values.quickText.trim());
    if (created) reset({ quickText: "" });
  }

  function confirmBulkDelete(ids: string[]) {
    const message = bulkDeleteMessage(ids.length, "task");
    Alert.alert(message.title, message.body, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete",
        style: "destructive",
        onPress: () => {
          for (const id of ids) void deleteTask(id);
          exitSelectionMode();
        },
      },
    ]);
  }

  function bulkComplete(ids: string[]) {
    for (const id of ids) void setTaskStatus(id, "DONE");
    exitSelectionMode();
  }

  function bulkSetP1(ids: string[]) {
    for (const id of ids) void updateTask(id, { priority: "P1" });
    exitSelectionMode();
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
              { value: "done", label: "Done" },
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
        <DataToolbar<TasksSortField>
          searchQuery={searchQuery}
          onSearchChange={setSearchQuery}
          searchPlaceholder="Search tasks..."
          facets={taskFacets}
          onToggleFacet={(key, value) => {
            if (key === "priority") {
              setPriorityFilter((prev) =>
                prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
              );
            } else if (key === "project") {
              setProjectFilter((prev) =>
                prev.includes(value) ? prev.filter((v) => v !== value) : [...prev, value],
              );
            }
          }}
          sortField={sortField}
          sortDir={sortDir}
          sortOptions={TASK_SORT_OPTIONS}
          onSortChange={(field, dir) => {
            setSortField(field);
            setSortDir(dir);
          }}
          onResetAll={() => {
            setSearchQuery("");
            setFilter("ALL");
            setPriorityFilter([]);
            setProjectFilter([]);
            setSortField("due_date");
            setSortDir("asc");
          }}
        />
      ) : null}

      {tab === "today" ? (
        <View style={styles.stack}>
          <HudHero
            kicker="Quest Board"
            title={`${views.today.length + views.overdue.length} Open Today`}
            summary={xpSummary}
            accent={getModuleAccent("tasks", palette.isDark).fg}
            stats={[
              { label: "Due Today", value: `${views.today.length}` },
              {
                label: "Overdue",
                value: `${views.overdue.length}`,
                color: views.overdue.length > 0 ? palette.danger : undefined,
              },
              { label: "Inbox", value: `${views.inbox.length}` },
            ]}
          />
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
                {parsedPreview.projectName ? (
                  <Badge label={`@${parsedPreview.projectName}`} />
                ) : null}
                {parsedPreview.tags.map((t) => (
                  <Badge key={t} label={`#${t}`} />
                ))}
                {parsedPreview.recurrence_rule !== "NONE" ? (
                  <Badge label={formatRecurrenceLabel(parsedPreview.recurrence_rule)} />
                ) : null}
              </View>
            ) : null}
          </Card>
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

          {visibleTodayLists.overdue.length > 0 ? (
            <View style={styles.groupBlock}>
              <SectionLabel label={`Overdue (${visibleTodayLists.overdue.length})`} />
              <View style={styles.questList}>
                {visibleTodayLists.overdue.map((item, idx) => (
                  <TaskRow
                    key={item.record.id}
                    item={item}
                    isLast={idx === visibleTodayLists.overdue.length - 1}
                    onToggle={() => void toggleTask(item.record.id)}
                    onPress={() => router.push(`/modules/tasks/${item.record.id}`)}
                    selectionMode={selectionMode}
                    selected={selection.has(item.record.id)}
                    onSelectToggle={() =>
                      setSelection((prev) => toggleSelection(prev, item.record.id))
                    }
                  />
                ))}
              </View>
            </View>
          ) : null}

          <View style={styles.groupBlock}>
            <SectionLabel label={`Due Today (${visibleTodayLists.today.length})`} />
            {visibleTodayLists.today.length === 0 ? (
              <Card>
                <Text variant="muted">Nothing due today. Use Quick Add above to plan.</Text>
              </Card>
            ) : (
              <View style={styles.questList}>
                {visibleTodayLists.today.map((item, idx) => (
                  <TaskRow
                    key={item.record.id}
                    item={item}
                    isLast={idx === visibleTodayLists.today.length - 1}
                    onToggle={() => void toggleTask(item.record.id)}
                    onPress={() => router.push(`/modules/tasks/${item.record.id}`)}
                    selectionMode={selectionMode}
                    selected={selection.has(item.record.id)}
                    onSelectToggle={() =>
                      setSelection((prev) => toggleSelection(prev, item.record.id))
                    }
                  />
                ))}
              </View>
            )}
          </View>

          {visibleTodayLists.inbox.length > 0 ? (
            <View style={styles.groupBlock}>
              <SectionLabel label={`Task Inbox (${visibleTodayLists.inbox.length})`} />
              <View style={styles.questList}>
                {visibleTodayLists.inbox.map((item, idx) => (
                  <TaskRow
                    key={item.record.id}
                    item={item}
                    isLast={idx === visibleTodayLists.inbox.length - 1}
                    onToggle={() => void toggleTask(item.record.id)}
                    onPress={() => router.push(`/modules/tasks/${item.record.id}`)}
                    selectionMode={selectionMode}
                    selected={selection.has(item.record.id)}
                    onSelectToggle={() =>
                      setSelection((prev) => toggleSelection(prev, item.record.id))
                    }
                  />
                ))}
              </View>
            </View>
          ) : null}
        </View>
      ) : null}

      {tab === "upcoming" ? (
        <View style={styles.stack}>
          <Select
            label="View"
            value={filter}
            onChange={(v) => setFilter(v as UpcomingFilter)}
            options={[
              { value: "ALL", label: "Upcoming" },
              { value: "INBOX", label: "Inbox" },
              { value: "BLOCKED", label: "Blocked" },
              { value: "BLOCKING", label: "Blocking" },
            ]}
          />

          {visibleUpcoming.length === 0 ? (
            <Card>
              <Text variant="muted">No tasks match this view.</Text>
            </Card>
          ) : (
            <View style={styles.questList}>
              {visibleUpcoming.map((item, idx) => (
                <TaskRow
                  key={item.record.id}
                  item={item}
                  isLast={idx === visibleUpcoming.length - 1}
                  onToggle={() => void toggleTask(item.record.id)}
                  onPress={() => router.push(`/modules/tasks/${item.record.id}`)}
                  onLongPress={() => startLongPressSelection(item.record.id)}
                  selectionMode={selectionMode}
                  selected={selection.has(item.record.id)}
                  onSelectToggle={() =>
                    setSelection((prev) => toggleSelection(prev, item.record.id))
                  }
                />
              ))}
            </View>
          )}
        </View>
      ) : null}

      {tab === "done" ? (
        <View style={styles.stack}>
          <SectionLabel label={`Completed (${completedTasks.length})`} />
          <DataTable<TaskViewItem>
            title="Quest Log"
            rows={sortedCompleted}
            rowKey={(item) => item.record.id}
            onRowPress={(item) => router.push(`/modules/tasks/${item.record.id}`)}
            density={density}
            onDensityChange={setDensity}
            sort={doneSort}
            onSortChange={setDoneSort}
            emptyLabel="No completed quests yet."
            columns={[
              {
                key: "title",
                label: "Quest",
                sortable: true,
                render: (item) => <CellText strike>{item.payload.title}</CellText>,
              },
              {
                key: "priority",
                label: "Tier",
                width: 58,
                sortable: true,
                render: (item) => (
                  <CellText
                    mono
                    color={rarityForPriority(item.payload.priority, palette.isDark).color}
                  >
                    {item.payload.priority}
                  </CellText>
                ),
              },
              {
                key: "completed",
                label: "Done",
                width: 84,
                align: "right",
                sortable: true,
                render: (item) => (
                  <CellText mono muted>
                    {toDateString(
                      new Date(item.payload.completed_at_ms ?? item.record.updated_at_ms),
                    )}
                  </CellText>
                ),
              },
            ]}
          />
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
      {selectionMode ? (
        <BulkActionBar
          count={selection.size}
          noun="task"
          onExit={exitSelectionMode}
          actions={[
            {
              key: "complete",
              label: "Complete",
              onPress: () => bulkComplete(orderedSelection(selection, visibleTaskIds)),
            },
            {
              key: "p1",
              label: "Set P1",
              onPress: () => bulkSetP1(orderedSelection(selection, visibleTaskIds)),
            },
            {
              key: "delete",
              label: "Delete",
              destructive: true,
              onPress: () => confirmBulkDelete(orderedSelection(selection, visibleTaskIds)),
            },
          ]}
        />
      ) : null}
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
    questList: { gap: 10 },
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
    progressFill: { height: "100%", backgroundColor: palette.accent, borderRadius: 3 },
    templateCard: { gap: 8 },
  });
