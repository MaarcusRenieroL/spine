import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { formatRecurrenceLabel, getProjectPayload, getTaskPayload } from "@spine/core";
import type { TaskStatus } from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import {
  CellText,
  DataTable,
  HudCard,
  HudEmpty,
  type TableDensity,
  type TableSort,
  rarityForPriority,
} from "../../components/hud";
import { ListGroup, ListRow, NavHeader, Screen, SectionLabel } from "../../components/primitives";
import { TaskFormModal } from "../../components/tasks/task-form-modal";
import {
  Badge,
  Button,
  ErrorBanner,
  Input,
  LoadingState,
  MarkdownPreview,
  Select,
} from "../../components/ui";
import { type AddSubtaskValues, addSubtaskSchema } from "../../schemas/app-form-schemas";
import { useFocusStore } from "../../state/focus-store";
import { useTasksStore } from "../../state/tasks-store";
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

export function TaskDetailScreen({ taskId }: { taskId: string }) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const accent = getModuleAccent("tasks", palette.isDark);
  const {
    allTasks,
    projects,
    loading,
    saving,
    error,
    loadTasks,
    createTask,
    updateTask,
    toggleTask,
    setTaskStatus,
    deleteTask,
    clearError,
  } = useTasksStore();
  const startFocusSession = useFocusStore((s) => s.startSession);

  const [editOpen, setEditOpen] = useState(false);
  const [subDensity, setSubDensity] = useState<TableDensity>("comfortable");
  const [subSort, setSubSort] = useState<TableSort>({ key: "status", dir: "asc" });

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<AddSubtaskValues>({
    resolver: zodResolver(addSubtaskSchema),
    defaultValues: { subtaskTitle: "" },
    mode: "onSubmit",
  });

  const taskRecord = useMemo(
    () => allTasks.find((t) => t.id === taskId) ?? null,
    [allTasks, taskId],
  );

  useEffect(() => {
    if (!taskRecord && !loading) {
      void loadTasks();
    }
  }, [taskRecord, loading, loadTasks]);

  const subtasks = useMemo(() => {
    const list = allTasks.filter((t) => getTaskPayload(t).parent_task_id === taskId);
    list.sort((a, b) => {
      const pa = getTaskPayload(a);
      const pb = getTaskPayload(b);
      let cmp = 0;
      if (subSort.key === "title") {
        cmp = pa.title.localeCompare(pb.title);
      } else {
        cmp = Number(pa.status === "DONE") - Number(pb.status === "DONE");
      }
      return subSort.dir === "asc" ? cmp : -cmp;
    });
    return list;
  }, [allTasks, taskId, subSort]);

  if (!taskRecord) {
    return (
      <Screen header={<NavHeader title="Task" onBack={() => router.back()} />}>
        {loading ? (
          <LoadingState label="Loading quest..." />
        ) : (
          <HudEmpty
            icon="alert-circle-outline"
            title="Quest not found"
            hint="This task may have been deleted or moved."
            action={<Button label="Go Back" variant="outline" onPress={() => router.back()} />}
          />
        )}
      </Screen>
    );
  }

  const p = getTaskPayload(taskRecord);
  const rarity = rarityForPriority(p.priority, palette.isDark);
  const project = projects.find((pr) => pr.record.id === p.project_id);
  const blockers = p.blocked_by_task_ids
    .map((id) => allTasks.find((t) => t.id === id))
    .filter((t): t is NonNullable<typeof t> => Boolean(t));

  async function onAddSubtaskSubmit(values: AddSubtaskValues) {
    await createTask({
      parent_task_id: taskId,
      project_id: p.project_id,
      title: values.subtaskTitle.trim(),
      priority: p.priority,
    });
    reset({ subtaskTitle: "" });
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
          title="Quest Details"
          onBack={() => router.back()}
          right={
            <Pressable onPress={() => setEditOpen(true)} hitSlop={8}>
              <RNText style={[styles.editLink, { color: accent.fg }]}>Edit</RNText>
            </Pressable>
          }
        />
      }
    >
      <View style={styles.stack}>
        <ErrorBanner message={error} onDismiss={clearError} />
        <HudCard accent={rarity.color} style={styles.headerCard}>
          <View style={styles.tierRow}>
            <View
              style={[styles.tierPill, { backgroundColor: rarity.glow, borderColor: rarity.color }]}
            >
              <RNText style={[styles.tierText, { color: rarity.color }]}>
                {p.priority} · {rarity.label}
              </RNText>
            </View>
            {p.is_blocking_task ? <Badge label="BLOCKING GATE" tone="danger" /> : null}
          </View>

          <RNText style={styles.questTitle}>{p.title}</RNText>

          <View style={styles.badges}>
            {project ? (
              <Badge label={getProjectPayload(project.record).title} />
            ) : (
              <Badge label="Inbox" />
            )}
            {p.due_date ? (
              <Badge label={p.due_time_hhmm ? `${p.due_date} ${p.due_time_hhmm}` : p.due_date} />
            ) : null}
            {p.recurrence_rule !== "NONE" ? (
              <Badge label={formatRecurrenceLabel(p.recurrence_rule)} />
            ) : null}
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
        </HudCard>

        <HudCard>
          <Select
            label="Quest Status"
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
            variant="accent"
            onPress={() => void handleLaunchFocus()}
          />
        </HudCard>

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
        <HudCard style={styles.subtasksCard}>
          <View style={styles.subAddRow}>
            <View style={{ flex: 1 }}>
              <Controller
                control={control}
                name="subtaskTitle"
                render={({ field }) => (
                  <Input
                    value={field.value}
                    onChangeText={field.onChange}
                    onBlur={field.onBlur}
                    placeholder="Add subtask..."
                    error={errors.subtaskTitle?.message}
                    onSubmitEditing={() => void handleSubmit(onAddSubtaskSubmit)()}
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
              onPress={() => void handleSubmit(onAddSubtaskSubmit)()}
            />
          </View>
        </HudCard>

        {subtasks.length === 0 ? (
          <HudEmpty
            icon="list-outline"
            title="No subtasks yet"
            hint="Break this quest down into smaller steps above."
          />
        ) : (
          <DataTable
            title="Subtasks"
            rows={subtasks}
            rowKey={(sub) => sub.id}
            density={subDensity}
            onDensityChange={setSubDensity}
            sort={subSort}
            onSortChange={setSubSort}
            onRowPress={(sub) => void toggleTask(sub.id)}
            columns={[
              {
                key: "status",
                label: "Done",
                width: 56,
                sortable: true,
                render: (sub) => {
                  const done = getTaskPayload(sub).status === "DONE";
                  return (
                    <Ionicons
                      name={done ? "checkmark-circle" : "ellipse-outline"}
                      size={20}
                      color={done ? accent.fg : palette.fgMuted}
                    />
                  );
                },
              },
              {
                key: "title",
                label: "Subtask",
                sortable: true,
                render: (sub) => {
                  const sp = getTaskPayload(sub);
                  const done = sp.status === "DONE";
                  return (
                    <CellText muted={done} strike={done}>
                      {sp.title}
                    </CellText>
                  );
                },
              },
            ]}
          />
        )}

        <Button
          label="Delete Task"
          variant="danger"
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

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    stack: { gap: 14, paddingBottom: 24 },
    editLink: { fontSize: 15, fontWeight: "700" },
    headerCard: { gap: 12 },
    tierRow: { flexDirection: "row", alignItems: "center", gap: 8, flexWrap: "wrap" },
    tierPill: {
      paddingHorizontal: 9,
      paddingVertical: 3,
      borderRadius: 999,
      borderWidth: 1,
    },
    tierText: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 0.7,
      textTransform: "uppercase",
    },
    questTitle: {
      fontSize: 22,
      fontWeight: "900",
      letterSpacing: -0.5,
      color: palette.fg,
    },
    badges: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
    subtasksCard: { gap: 10 },
    subAddRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  });
