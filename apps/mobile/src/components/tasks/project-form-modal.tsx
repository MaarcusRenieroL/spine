import { zodResolver } from "@hookform/resolvers/zod";
import { type CreateProjectInput, type LocalEntityRecord, getProjectPayload } from "@spine/core";
import { ProjectStatusSchema } from "@spine/types";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Modal, Text as RNText, ScrollView, StyleSheet, Switch, View } from "react-native";
import { z } from "zod";
import { BW } from "../../theme/bw";
import { ModalSafeArea, NavHeader } from "../primitives";
import {
  Button,
  Card,
  DatePicker,
  Input,
  MarkdownEditor,
  Select,
  type SelectOption,
  Text,
} from "../ui";

const projectFormSchema = z.object({
  title: z.string().trim().min(1, "Project title is required").max(160, "Max 160 characters"),
  description: z.string().max(1000, "Max 1000 characters"),
  status: ProjectStatusSchema,
  target_deadline: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Invalid date")
    .nullable(),
  is_template: z.boolean(),
});

type ProjectFormValues = z.infer<typeof projectFormSchema>;

const PROJECT_STATUS_OPTIONS: readonly SelectOption<ProjectFormValues["status"]>[] = [
  { value: "ACTIVE", label: "Active" },
  { value: "ON_HOLD", label: "On Hold" },
  { value: "COMPLETED", label: "Completed" },
  { value: "ARCHIVED", label: "Archived" },
];

export function ProjectFormModal({
  visible,
  editingProject,
  onClose,
  onSave,
}: {
  visible: boolean;
  editingProject: LocalEntityRecord | null;
  onClose: () => void;
  onSave: (input: CreateProjectInput, projectId?: string) => Promise<void>;
}) {
  const [submitError, setSubmitError] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting, isValid },
  } = useForm<ProjectFormValues>({
    resolver: zodResolver(projectFormSchema),
    mode: "onChange",
    defaultValues: {
      title: "",
      description: "",
      status: "ACTIVE",
      target_deadline: null,
      is_template: false,
    },
  });

  useEffect(() => {
    if (!visible) return;
    setSubmitError(null);
    if (editingProject) {
      const p = getProjectPayload(editingProject);
      reset({
        title: p.title,
        description: p.description ?? "",
        status: p.status,
        target_deadline: p.target_deadline,
        is_template: p.is_template,
      });
    } else {
      reset({
        title: "",
        description: "",
        status: "ACTIVE",
        target_deadline: null,
        is_template: false,
      });
    }
  }, [visible, editingProject, reset]);

  const onSubmit = handleSubmit(async (vals) => {
    setSubmitError(null);
    try {
      await onSave(
        {
          title: vals.title.trim(),
          description: vals.description.trim() || null,
          status: vals.status,
          target_deadline: vals.target_deadline,
          is_template: vals.is_template,
        },
        editingProject?.id,
      );
      onClose();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Failed to save project");
    }
  });

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <ModalSafeArea style={styles.safe}>
        <NavHeader title={editingProject ? "Edit Project" : "New Project"} onBack={onClose} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <Controller
            control={control}
            name="title"
            render={({ field: { value, onChange, onBlur } }) => (
              <Input
                label="Project Title"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="e.g. Spine v1 Launch"
                error={errors.title?.message}
              />
            )}
          />

          <Controller
            control={control}
            name="description"
            render={({ field: { value, onChange } }) => (
              <MarkdownEditor
                label="Description (Markdown)"
                value={value}
                onChangeText={onChange}
                placeholder="Goal, milestones, or scope..."
                error={errors.description?.message}
              />
            )}
          />

          <View style={styles.twoCol}>
            <View style={{ flex: 1 }}>
              <Controller
                control={control}
                name="status"
                render={({ field: { value, onChange } }) => (
                  <Select
                    label="Status"
                    value={value}
                    options={PROJECT_STATUS_OPTIONS}
                    onChange={onChange}
                    error={errors.status?.message}
                  />
                )}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Controller
                control={control}
                name="target_deadline"
                render={({ field: { value, onChange } }) => (
                  <DatePicker
                    label="Target Deadline"
                    value={value}
                    onChange={onChange}
                    error={errors.target_deadline?.message}
                  />
                )}
              />
            </View>
          </View>

          <Card>
            <View style={styles.switchRow}>
              <View style={{ flex: 1, gap: 2 }}>
                <RNText style={{ fontWeight: "600", fontSize: 15, color: BW.fg }}>
                  Save as Reusable Template
                </RNText>
                <Text variant="muted">Clone this project & its tasks anytime</Text>
              </View>
              <Controller
                control={control}
                name="is_template"
                render={({ field: { value, onChange } }) => (
                  <Switch value={value} onValueChange={onChange} />
                )}
              />
            </View>
          </Card>

          {submitError ? <RNText style={styles.submitError}>{submitError}</RNText> : null}

          <Button
            label={isSubmitting ? "Saving..." : editingProject ? "Save Changes" : "Create Project"}
            loading={isSubmitting}
            disabled={!isValid || isSubmitting}
            onPress={() => void onSubmit()}
          />
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: BW.bg },
  content: { padding: 16, gap: 12, paddingBottom: 40 },
  twoCol: { flexDirection: "row", gap: 10 },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
  },
  submitError: { color: BW.danger, fontSize: 13, fontWeight: "600" },
});
