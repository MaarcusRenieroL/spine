import { Ionicons } from "@expo/vector-icons";
import { getTaskPayload } from "@spine/core";
import type { TaskPriority, TaskStatus } from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { ProgressRing } from "../../components/habits/progress-ring";
import {
  CellText,
  DataTable,
  HudCard,
  HudEmpty,
  ProgressBar,
  type TableDensity,
  type TableSort,
  rarityForPriority,
} from "../../components/hud";
import { NavHeader, Screen, SegmentedControl } from "../../components/primitives";
import { ProjectFormModal } from "../../components/tasks/project-form-modal";
import { TaskFormModal } from "../../components/tasks/task-form-modal";
import { TaskRow } from "../../components/tasks/task-row";
import { Button, ErrorBanner, LoadingState } from "../../components/ui";
import { useTasksStore } from "../../state/tasks-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type ProjectViewMode = "list" | "table" | "board";

const PRIORITY_RANK: Record<TaskPriority, number> = { P1: 1, P2: 2, P3: 3, P4: 4 };

const KANBAN_COLUMNS: ReadonlyArray<{ status: TaskStatus; label: string; next?: TaskStatus }> = [
  { status: "TODO", label: "Todo", next: "IN_PROGRESS" },
  { status: "IN_PROGRESS", label: "In Progress", next: "DONE" },
  { status: "WAITING", label: "Waiting", next: "IN_PROGRESS" },
  { status: "DONE", label: "Done" },
];

export function ProjectDetailScreen({ projectId }: { projectId: string }) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const accent = getModuleAccent("tasks", palette.isDark);
  const {
    allTasks,
    projects,
    loading,
    error,
    loadTasks,
    createTask,
    toggleTask,
    setTaskStatus,
    updateProject,
    deleteProject,
    clearError,
  } = useTasksStore();

  const [viewMode, setViewMode] = useState<ProjectViewMode>("list");
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editProjectOpen, setEditProjectOpen] = useState(false);
  const [tableDensity, setTableDensity] = useState<TableDensity>("comfortable");
  const [tableSort, setTableSort] = useState<TableSort>({ key: "priority", dir: "asc" });

  const projectStats = useMemo(
    () => projects.find((p) => p.record.id === projectId) ?? null,
    [projects, projectId],
  );

  useEffect(() => {
    if (!projectStats && !loading) {
      void loadTasks();
    }
  }, [projectStats, loading, loadTasks]);

  const projectTasks = useMemo(
    () =>
      allTasks.filter((t) => {
        const tp = getTaskPayload(t);
        return tp.project_id === projectId && tp.parent_task_id === null;
      }),
    [allTasks, projectId],
  );

  const sortedTableTasks = useMemo(() => {
    const list = [...projectTasks];
    list.sort((a, b) => {
      const pa = getTaskPayload(a);
      const pb = getTaskPayload(b);
      let cmp = 0;
      if (tableSort.key === "title") cmp = pa.title.localeCompare(pb.title);
      else if (tableSort.key === "status") cmp = pa.status.localeCompare(pb.status);
      else cmp = PRIORITY_RANK[pa.priority] - PRIORITY_RANK[pb.priority];
      return tableSort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [projectTasks, tableSort]);

  if (!projectStats) {
    return (
      <Screen header={<NavHeader title="Project" onBack={() => router.back()} />}>
        {loading ? (
          <LoadingState label="Loading project..." />
        ) : (
          <HudEmpty
            icon="folder-open-outline"
            title="Project not found"
            hint="This project may have been deleted."
            action={<Button label="Go Back" variant="outline" onPress={() => router.back()} />}
          />
        )}
      </Screen>
    );
  }

  const { payload, totalTasks, doneTasks, progressPct } = projectStats;

  return (
    <Screen
      header={
        <NavHeader
          title={payload.title}
          onBack={() => router.back()}
          right={
            <Pressable
              onPress={() => setTaskModalOpen(true)}
              hitSlop={8}
              style={[styles.addBtn, { backgroundColor: accent.fg }]}
            >
              <Ionicons name="add" size={20} color={palette.accentFg} />
            </Pressable>
          }
        />
      }
    >
      <View style={styles.stack}>
        <ErrorBanner message={error} onDismiss={clearError} />
        <HudCard accent={accent.fg} style={styles.heroCard}>
          <View style={[styles.heroGlow, { backgroundColor: accent.fg }]} />
          <View style={styles.heroTop}>
            <View style={{ flex: 1, gap: 4 }}>
              <RNText style={[styles.heroKicker, { color: accent.fg }]}>{payload.status}</RNText>
              <RNText style={styles.heroTitle}>{payload.title}</RNText>
              <RNText style={[styles.heroSub, TABULAR_NUMS]}>
                {doneTasks} of {totalTasks} quests complete
                {payload.target_deadline ? ` · Due ${payload.target_deadline}` : ""}
              </RNText>
            </View>
            <ProgressRing
              size={68}
              strokeWidth={6}
              progressPct={progressPct}
              label={`${progressPct}%`}
              sublabel="Done"
            />
          </View>
          <ProgressBar pct={progressPct} color={accent.fg} />
        </HudCard>

        <SegmentedControl
          value={viewMode}
          onChange={(v) => setViewMode(v as ProjectViewMode)}
          options={[
            { value: "list", label: "Quests" },
            { value: "table", label: "Table" },
            { value: "board", label: "Board" },
          ]}
        />

        {viewMode === "list" ? (
          projectTasks.length === 0 ? (
            <HudEmpty
              icon="sparkles-outline"
              title="No quests in this project"
              hint="Tap + to add your first quest to this project."
              action={
                <Button
                  label="Add Quest"
                  variant="accent"
                  size="sm"
                  onPress={() => setTaskModalOpen(true)}
                />
              }
            />
          ) : (
            <View style={styles.questList}>
              {projectTasks.map((t, idx) => {
                const tp = getTaskPayload(t);
                return (
                  <TaskRow
                    key={t.id}
                    item={{
                      record: t,
                      payload: tp,
                      subtasksCount: 0,
                      subtasksDoneCount: 0,
                      isBlocked: false,
                      projectTitle: null,
                    }}
                    isLast={idx === projectTasks.length - 1}
                    onToggle={() => void toggleTask(t.id)}
                    onPress={() => router.push(`/modules/tasks/${t.id}`)}
                  />
                );
              })}
            </View>
          )
        ) : viewMode === "table" ? (
          <DataTable
            title="Project Quests"
            rows={sortedTableTasks}
            rowKey={(t) => t.id}
            density={tableDensity}
            onDensityChange={setTableDensity}
            sort={tableSort}
            onSortChange={setTableSort}
            emptyLabel="No quests in this project yet."
            onRowPress={(t) => router.push(`/modules/tasks/${t.id}`)}
            columns={[
              {
                key: "title",
                label: "Quest",
                sortable: true,
                render: (t) => {
                  const tp = getTaskPayload(t);
                  return (
                    <CellText muted={tp.status === "DONE"} strike={tp.status === "DONE"}>
                      {tp.title}
                    </CellText>
                  );
                },
              },
              {
                key: "priority",
                label: "Tier",
                width: 64,
                sortable: true,
                render: (t) => {
                  const tp = getTaskPayload(t);
                  const r = rarityForPriority(tp.priority, palette.isDark);
                  return (
                    <CellText mono color={r.color}>
                      {tp.priority}
                    </CellText>
                  );
                },
              },
              {
                key: "status",
                label: "Status",
                width: 90,
                align: "right",
                sortable: true,
                render: (t) => (
                  <CellText mono muted>
                    {getTaskPayload(t).status}
                  </CellText>
                ),
              },
            ]}
          />
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.boardScroll}
          >
            {KANBAN_COLUMNS.map((col) => {
              const colTasks = projectTasks.filter((t) => getTaskPayload(t).status === col.status);
              return (
                <View key={col.status} style={styles.kanbanCol}>
                  <View style={styles.kanbanColHeader}>
                    <RNText style={styles.kanbanColTitle}>{col.label}</RNText>
                    <RNText style={[styles.kanbanColCount, TABULAR_NUMS]}>{colTasks.length}</RNText>
                  </View>
                  {colTasks.length === 0 ? (
                    <HudEmpty icon="layers-outline" title="Empty" />
                  ) : (
                    colTasks.map((t) => {
                      const tp = getTaskPayload(t);
                      const rarity = rarityForPriority(tp.priority, palette.isDark);
                      return (
                        <HudCard
                          key={t.id}
                          accent={rarity.color}
                          onPress={() => router.push(`/modules/tasks/${t.id}`)}
                          style={styles.kanbanCard}
                        >
                          <RNText style={styles.kanbanTitle} numberOfLines={2}>
                            {tp.title}
                          </RNText>
                          <View style={styles.kanbanFooter}>
                            <RNText style={[styles.kanbanMeta, { color: rarity.color }]}>
                              {tp.priority}
                            </RNText>
                            {col.next ? (
                              <Pressable
                                onPress={(e) => {
                                  e.stopPropagation();
                                  void setTaskStatus(t.id, col.next!);
                                }}
                                style={styles.moveBtn}
                              >
                                <RNText style={styles.moveBtnText}>Move ›</RNText>
                              </Pressable>
                            ) : null}
                          </View>
                        </HudCard>
                      );
                    })
                  )}
                </View>
              );
            })}
          </ScrollView>
        )}

        <View style={styles.manageRow}>
          <View style={{ flex: 1 }}>
            <Button
              label="Edit Project"
              variant="outline"
              onPress={() => setEditProjectOpen(true)}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Button
              label="Delete Project"
              variant="danger"
              onPress={() => {
                Alert.alert(
                  "Delete Project?",
                  "Tasks inside this project will remain in your task list without a project.",
                  [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Delete",
                      style: "destructive",
                      onPress: () => void deleteProject(projectId).then(() => router.back()),
                    },
                  ],
                );
              }}
            />
          </View>
        </View>
      </View>

      <TaskFormModal
        visible={taskModalOpen}
        editingTask={null}
        defaultProjectId={projectId}
        projects={projects}
        onClose={() => setTaskModalOpen(false)}
        onSave={async (input) => {
          await createTask(input);
        }}
      />

      <ProjectFormModal
        visible={editProjectOpen}
        editingProject={projectStats.record}
        onClose={() => setEditProjectOpen(false)}
        onSave={async (input, id) => {
          if (id) await updateProject(id, input);
        }}
      />
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    addBtn: {
      width: 34,
      height: 34,
      borderRadius: 11,
      alignItems: "center",
      justifyContent: "center",
    },
    stack: { gap: 14, paddingBottom: 24 },
    heroCard: {
      gap: 14,
      position: "relative",
    },
    heroGlow: {
      position: "absolute",
      top: -60,
      right: -40,
      width: 150,
      height: 150,
      borderRadius: 75,
      opacity: palette.isDark ? 0.14 : 0.08,
    },
    heroTop: {
      flexDirection: "row",
      alignItems: "center",
      gap: 12,
    },
    heroKicker: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 0.9,
      textTransform: "uppercase",
    },
    heroTitle: { color: palette.fg, fontSize: 21, fontWeight: "900", letterSpacing: -0.4 },
    heroSub: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "600" },
    questList: { gap: 10 },
    boardScroll: { gap: 12, paddingRight: 8 },
    kanbanCol: { width: 220, gap: 8 },
    kanbanColHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 4,
    },
    kanbanColTitle: { fontSize: 13, fontWeight: "700", color: palette.fg },
    kanbanColCount: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: "700",
      color: palette.fgMuted,
    },
    kanbanCard: { gap: 8, padding: 12, paddingLeft: 16 },
    kanbanTitle: { fontSize: 14, fontWeight: "700", color: palette.fg },
    kanbanFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    kanbanMeta: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: "800" },
    moveBtn: {
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: palette.bgSecondary,
      borderWidth: 1,
      borderColor: palette.border,
    },
    moveBtnText: { fontSize: 11, fontWeight: "700", color: palette.fg },
    manageRow: { flexDirection: "row", gap: 10 },
  });
