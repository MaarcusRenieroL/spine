import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, Text as RNText, StyleSheet, TextInput, View } from "react-native";
import { z } from "zod";
import type { KnowledgeNote, PipelineStage } from "../../state/knowledge-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";
import { BottomSheet, HudCard } from "../hud";
import { SectionLabel } from "../primitives";
import { Badge, Button, Input, Text } from "../ui";

const addStageSchema = z.object({
  label: z.string().trim().min(1, "Stage name required").max(28, "Max 28 chars"),
});

type AddStageValues = z.infer<typeof addStageSchema>;

export function PipelineSettingsModal({
  visible,
  stages,
  notes,
  onClose,
  onAddStage,
  onRenameStage,
  onMoveStage,
  onDeleteStage,
}: {
  visible: boolean;
  stages: readonly PipelineStage[];
  notes: readonly KnowledgeNote[];
  onClose: () => void;
  onAddStage: (label: string) => void;
  onRenameStage: (id: string, label: string) => void;
  onMoveStage: (id: string, direction: "up" | "down") => void;
  onDeleteStage: (id: string) => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingDraft, setEditingDraft] = useState("");

  const form = useForm<AddStageValues>({
    resolver: zodResolver(addStageSchema),
    defaultValues: { label: "" },
    mode: "onSubmit",
  });

  function startRename(stage: PipelineStage) {
    setEditingId(stage.id);
    setEditingDraft(stage.label);
  }

  function commitRename(id: string) {
    if (editingDraft.trim()) {
      onRenameStage(id, editingDraft.trim());
    }
    setEditingId(null);
    setEditingDraft("");
  }

  return (
    <BottomSheet
      visible={visible}
      tall
      title="Status Pipeline"
      subtitle="Reorder, rename, or add stages. Deleted stage notes move to the first stage."
      onClose={onClose}
      footer={<Button label="Done" variant="accent" onPress={onClose} />}
    >
      <SectionLabel label={`Stages (${stages.length})`} />
      <View style={styles.list}>
        {stages.map((stage, idx) => {
          const count = notes.filter((n) => n.statusId === stage.id).length;
          const isEditing = editingId === stage.id;
          return (
            <HudCard key={stage.id} accent={knowledgeAccent.fg} style={styles.stageCard}>
              <View style={styles.stageRow}>
                {isEditing ? (
                  <TextInput
                    value={editingDraft}
                    onChangeText={setEditingDraft}
                    onSubmitEditing={() => commitRename(stage.id)}
                    autoFocus
                    style={styles.renameInput}
                    placeholderTextColor={palette.fgSubtle}
                  />
                ) : (
                  <Pressable onPress={() => startRename(stage)} style={styles.stageTitleWrap}>
                    <RNText style={styles.stageTitle}>{stage.label}</RNText>
                    <Badge label={`${count}`} />
                  </Pressable>
                )}

                <View style={styles.actions}>
                  {isEditing ? (
                    <Pressable onPress={() => commitRename(stage.id)} hitSlop={8}>
                      <Ionicons name="checkmark" size={18} color={palette.success} />
                    </Pressable>
                  ) : (
                    <Pressable onPress={() => startRename(stage)} hitSlop={8}>
                      <Ionicons name="pencil-outline" size={16} color={palette.fgMuted} />
                    </Pressable>
                  )}
                  <Pressable
                    disabled={idx === 0}
                    onPress={() => onMoveStage(stage.id, "up")}
                    hitSlop={6}
                  >
                    <Ionicons
                      name="arrow-up"
                      size={16}
                      color={idx === 0 ? palette.fgSubtle : palette.fg}
                    />
                  </Pressable>
                  <Pressable
                    disabled={idx === stages.length - 1}
                    onPress={() => onMoveStage(stage.id, "down")}
                    hitSlop={6}
                  >
                    <Ionicons
                      name="arrow-down"
                      size={16}
                      color={idx === stages.length - 1 ? palette.fgSubtle : palette.fg}
                    />
                  </Pressable>
                  <Pressable
                    disabled={stages.length <= 1}
                    onPress={() => onDeleteStage(stage.id)}
                    hitSlop={6}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={16}
                      color={stages.length <= 1 ? palette.fgSubtle : palette.danger}
                    />
                  </Pressable>
                </View>
              </View>
            </HudCard>
          );
        })}
      </View>

      <SectionLabel label="Add New Stage" />
      <View style={styles.addRow}>
        <View style={styles.flex}>
          <Controller
            control={form.control}
            name="label"
            render={({ field }) => (
              <Input
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                placeholder="e.g. Evergreen, To Review..."
                error={form.formState.errors.label?.message}
              />
            )}
          />
        </View>
        <Button
          label="Add"
          size="sm"
          variant="accent"
          onPress={() =>
            void form.handleSubmit((values) => {
              onAddStage(values.label);
              form.reset({ label: "" });
            })()
          }
        />
      </View>
      <Text variant="caption">Tap any stage name to rename it inline.</Text>
    </BottomSheet>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    list: { gap: 8 },
    stageCard: { paddingVertical: 12, paddingRight: 14 },
    stageRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    stageTitleWrap: { flexDirection: "row", alignItems: "center", gap: 8, flex: 1 },
    stageTitle: { fontSize: 14.5, fontWeight: "800", color: palette.fg, ...TABULAR_NUMS },
    renameInput: {
      flex: 1,
      fontSize: 14.5,
      fontWeight: "600",
      color: palette.fg,
      borderBottomWidth: 1,
      borderBottomColor: palette.accent,
      paddingVertical: 2,
    },
    actions: { flexDirection: "row", alignItems: "center", gap: 12 },
    addRow: { flexDirection: "row", alignItems: "flex-start", gap: 8 },
  });
