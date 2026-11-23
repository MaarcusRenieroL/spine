import { Ionicons } from "@expo/vector-icons";
import { getProjectPayload, getTaskPayload } from "@spine/core";
import type { TaskStatus } from "@spine/types";
import { useRouter } from "expo-router";
import { useMemo, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import {
  ListGroup,
  ListRow,
  NavHeader,
  Screen,
  SectionLabel,
  SegmentedControl,
} from "../../components/primitives";
import { TaskFormModal } from "../../components/tasks/task-form-modal";
import { Badge, Button, Card, Input, MarkdownPreview, Text } from "../../components/ui";
import { useFocusStore } from "../../state/focus-store";
import { useTasksStore } from "../../state/tasks-store";
import { BW } from "../../theme/bw";

export function TaskDetailScreen({ taskId }: { taskId: string }) {
  const router = useRouter();
  const { allTasks, projects, createTask, updateTask, toggleTask, setTaskStatus, deleteTask } =
    useTasksStore();
  const startFocusSession = useFocusStore((s) => s.startSession);

  const [editOpen, setEditOpen] = useState(false);
  const [subtaskTitle, setSubtaskTitle] = useState("");

  const taskRecord = useMemo(
    () => allTasks.find((t) => t.id === taskId) ?? null,
    [allTasks, taskId],
  );

  const subtasks = useMemo(
    () => allTasks.filter((t) => getTaskPayload(t).parent_task_id === taskId),
    [allTasks, taskId],
  );

  if (!taskRecord) {
    return (
      <Screen header={<NavHeader title="Task" onBack={() => router.back()} />}>
        <Card>
          <Text variant="muted">Task not found.</Text>
        </Card>
      </Screen>
    );
  }

  const p = getTaskPayload(taskRecord);
  const project = projects.find((pr) => pr.record.id === p.project_id);
  const blockers = p.blocked_by_task_ids
    .map((id) => allTasks.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  async function handleAddSubtask() {
    const trimmed = subtaskTitle.trim();
    if (!trimmed) return;
    await createTask({
      parent_task_id: taskId,
      project_id: p.project_id,
      title: trimmed,
      priority: p.priority,
    });
    setSubtaskTitle("");
  }

  async function handleLaunchFocus() {
    await startFocusSession({
      mode: p.estimated_mins ? "CUSTOM" : "POMODORO",
      label: p.title,
      planned_duration_sec: (p.estimated_mins ?? 25) * 60,
      linked_task_id: taskId,
      linked_project_id: p.project_id,
      strict_lock: true,
    });
    router.push("/modules/focus");
  }

  return (
    <Screen
      header={
        <NavHeader
          title="Task Details"
          onBack={() => router.back()}
          right={
            <Pressable onPress={() => setEditOpen(true)} hitSlop={8}>
              <RNText style={styles.editLink}>Edit</RNText>
            </Pressable>
          }
        />
      }
    >
      <View style={styles.stack}>
        <Card style={styles.headerCard}>
          <Text variant="title">{p.title}</Text>
          <View style={styles.badges}>
            <Badge label={p.priority} inverted={p.priority === "P1"} />
            {project ? (
              <Badge label={getProjectPayload(project.record).title} />
            ) : (
              <Badge label="Inbox" />
            )}
            {p.due_date ? (
              <Badge label={p.due_time_hhmm ? `${p.due_date} ${p.due_time_hhmm}` : p.due_date} />
            ) : null}
            {p.recurrence_rule !== "NONE" ? <Badge label={p.recurrence_rule} /> : null}
            {p.is_blocking_task ? <Badge label="BLOCKING" inverted /> : null}
            {p.tags.map((tag) => (
              <Badge key={tag} label={`#${tag}`} />
            ))}
          </View>
          {p.description_md ? (
            <MarkdownPreview
              markdown={p.description_md}
              onToggleCheckbox={(nextMd) => void updateTask(taskId, { description_md: nextMd })}
            />
          ) : null}
        </Card>

        <SectionLabel label="Status" />
        <SegmentedControl
          value={p.status}
          onChange={(v) => void setTaskStatus(taskId, v as TaskStatus)}
          options={[
            { value: "TODO", label: "Todo" },
            { value: "IN_PROGRESS", label: "Doing" },
            { value: "WAITING", label: "Waiting" },
            { value: "DONE", label: "Done" },
          ]}
        />

        <Button
          label={`Start Focus Timer (${p.estimated_mins ?? 25}m)`}
          onPress={() => void handleLaunchFocus()}
        />

        {blockers.length > 0 ? (
          <>
            <SectionLabel label="Blocked By" />
            <ListGroup>
              {blockers.map((b, idx) => {
                const bp = getTaskPayload(b);
                return (
                  <ListRow
                    key={b.id}
                    label={bp.title}
                    value={bp.status}
                    chevron
                    isLast={idx === blockers.length - 1}
                    onPress={() => router.push(`/modules/tasks/${b.id}`)}
                  />
                );
              })}
            </ListGroup>
          </>
        ) : null}

        <SectionLabel label={`Subtasks (${subtasks.length})`} />
        <Card style={styles.subtasksCard}>
          <View style={styles.subAddRow}>
            <View style={{ flex: 1 }}>
              <Input
                value={subtaskTitle}
                onChangeText={setSubtaskTitle}
                placeholder="Add subtask..."
                onSubmitEditing={() => void handleAddSubtask()}
                returnKeyType="done"
              />
            </View>
            <Button label="Add" size="sm" onPress={() => void handleAddSubtask()} />
          </View>

          {subtasks.map((sub) => {
            const sp = getTaskPayload(sub);
            const done = sp.status === "DONE";
            return (
              <Pressable key={sub.id} onPress={() => void toggleTask(sub.id)} style={styles.subRow}>
                <Ionicons
                  name={done ? "checkbox" : "square-outline"}
                  size={20}
                  color={done ? BW.fg : BW.fgMuted}
                />
                <RNText style={[styles.subText, done && styles.subTextDone]}>{sp.title}</RNText>
              </Pressable>
            );
          })}
        </Card>

        <Button
          label="Delete Task"
          variant="outline"
          onPress={() => {
            void deleteTask(taskId).then(() => router.back());
          }}
        />
      </View>

      <TaskFormModal
        visible={editOpen}
        editingTask={taskRecord}
        projects={projects}
        onClose={() => setEditOpen(false)}
        onSave={async (input, id) => {
          if (id) await updateTask(id, input);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  stack: { gap: 14, paddingBottom: 24 },
  editLink: { fontSize: 15, fontWeight: "600", color: BW.fg },
  headerCard: { gap: 10 },
  badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  subtasksCard: { gap: 10 },
  subAddRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  subRow: { flexDirection: "row", alignItems: "center", gap: 10, paddingVertical: 4 },
  subText: { fontSize: 14, fontWeight: "500", color: BW.fg, flex: 1 },
  subTextDone: { color: BW.fgMuted, textDecorationLine: "line-through" },
});
