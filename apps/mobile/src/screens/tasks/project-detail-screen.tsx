import { Ionicons } from "@expo/vector-icons";
import { getTaskPayload } from "@spine/core";
import type { TaskStatus } from "@spine/types";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { ProgressRing } from "../../components/habits/progress-ring";
import { ListGroup, NavHeader, Screen, SegmentedControl } from "../../components/primitives";
import { ProjectFormModal } from "../../components/tasks/project-form-modal";
import { TaskFormModal } from "../../components/tasks/task-form-modal";
import { TaskRow } from "../../components/tasks/task-row";
import { Button, Card, Text } from "../../components/ui";
import { useTasksStore } from "../../state/tasks-store";
import { BW, MONO_FONT } from "../../theme/bw";

type ProjectViewMode = "list" | "board";

const KANBAN_COLUMNS: ReadonlyArray<{ status: TaskStatus; label: string; next?: TaskStatus }> = [
  { status: "TODO", label: "Todo", next: "IN_PROGRESS" },
  { status: "IN_PROGRESS", label: "In Progress", next: "DONE" },
  { status: "WAITING", label: "Waiting", next: "IN_PROGRESS" },
  { status: "DONE", label: "Done" },
];

export function ProjectDetailScreen({ projectId }: { projectId: string }) {
  const router = useRouter();
  const {
    allTasks,
    projects,
    createTask,
    toggleTask,
    setTaskStatus,
    updateProject,
    deleteProject,
  } = useTasksStore();

  const [viewMode, setViewMode] = useState<ProjectViewMode>("list");
  const [taskModalOpen, setTaskModalOpen] = useState(false);
  const [editProjectOpen, setEditProjectOpen] = useState(false);

  const projectStats = useMemo(
    () => projects.find((p) => p.record.id === projectId) ?? null,
    [projects, projectId],
  );

  const projectTasks = useMemo(
    () =>
      allTasks.filter((t) => {
        const tp = getTaskPayload(t);
        return tp.project_id === projectId && tp.parent_task_id === null;
      }),
    [allTasks, projectId],
  );

  if (!projectStats) {
    return (
      <Screen header={<NavHeader title="Project" onBack={() => router.back()} />}>
        <Card>
          <Text variant="muted">Project not found.</Text>
        </Card>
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
            <Pressable onPress={() => setTaskModalOpen(true)} hitSlop={8} style={styles.addBtn}>
              <Ionicons name="add" size={20} color={BW.invertedFg} />
            </Pressable>
          }
        />
      }
    >
      <View style={styles.stack}>
        <View style={styles.heroCard}>
          <View style={{ flex: 1, gap: 4 }}>
            <RNText style={styles.heroKicker}>{payload.status}</RNText>
            <RNText style={styles.heroTitle}>{payload.title}</RNText>
            <RNText style={styles.heroSub}>
              {doneTasks} of {totalTasks} tasks complete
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

        <SegmentedControl
          value={viewMode}
          onChange={(v) => setViewMode(v as ProjectViewMode)}
          options={[
            { value: "list", label: "List View" },
            { value: "board", label: "Kanban Board" },
          ]}
        />

        {viewMode === "list" ? (
          projectTasks.length === 0 ? (
            <Card>
              <Text variant="muted">No tasks in this project yet. Tap + to add one.</Text>
            </Card>
          ) : (
            <ListGroup>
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
            </ListGroup>
          )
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
                    <RNText style={styles.kanbanColCount}>{colTasks.length}</RNText>
                  </View>
                  {colTasks.length === 0 ? (
                    <Card>
                      <Text variant="muted">Empty</Text>
                    </Card>
                  ) : (
                    colTasks.map((t) => {
                      const tp = getTaskPayload(t);
                      return (
                        <Pressable key={t.id} onPress={() => router.push(`/modules/tasks/${t.id}`)}>
                          <Card style={styles.kanbanCard}>
                            <RNText style={styles.kanbanTitle} numberOfLines={2}>
                              {tp.title}
                            </RNText>
                            <View style={styles.kanbanFooter}>
                              <RNText style={styles.kanbanMeta}>{tp.priority}</RNText>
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
                          </Card>
                        </Pressable>
                      );
                    })
                  )}
                </View>
              );
            })}
          </ScrollView>
        )}

        <View style={styles.manageRow}>
          <Button label="Edit Project" variant="outline" onPress={() => setEditProjectOpen(true)} />
          <Button
            label="Delete Project"
            variant="outline"
            onPress={() => {
              void deleteProject(projectId).then(() => router.back());
            }}
          />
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

const styles = StyleSheet.create({
  addBtn: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: BW.invertedBg,
    alignItems: "center",
    justifyContent: "center",
  },
  stack: { gap: 14, paddingBottom: 24 },
  heroCard: {
    backgroundColor: BW.invertedBg,
    borderRadius: 16,
    padding: 16,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  heroKicker: {
    fontFamily: MONO_FONT,
    fontSize: 10,
    fontWeight: "700",
    color: "rgba(255,255,255,0.68)",
    letterSpacing: 0.6,
  },
  heroTitle: { color: BW.invertedFg, fontSize: 18, fontWeight: "700" },
  heroSub: { color: "rgba(255,255,255,0.72)", fontSize: 12 },
  boardScroll: { gap: 12, paddingRight: 8 },
  kanbanCol: { width: 220, gap: 8 },
  kanbanColHeader: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 4,
  },
  kanbanColTitle: { fontSize: 13, fontWeight: "700", color: BW.fg },
  kanbanColCount: { fontFamily: MONO_FONT, fontSize: 12, fontWeight: "700", color: BW.fgMuted },
  kanbanCard: { gap: 8, padding: 12 },
  kanbanTitle: { fontSize: 14, fontWeight: "600", color: BW.fg },
  kanbanFooter: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  kanbanMeta: { fontFamily: MONO_FONT, fontSize: 11, fontWeight: "700", color: BW.fgMuted },
  moveBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: BW.surfaceAlt,
  },
  moveBtnText: { fontSize: 11, fontWeight: "700", color: BW.fg },
  manageRow: { flexDirection: "row", gap: 10 },
});
