import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { z } from "zod";
import type { IoniconName } from "../../lib/modules";
import {
  type KnowledgeFolder,
  getDescendantFolderIds,
  getFolderPath,
} from "../../state/knowledge-store";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea, SectionLabel } from "../primitives";
import { Button, Input, Select, type SelectOption, Text } from "../ui";

const FOLDER_ICONS: readonly IoniconName[] = [
  "folder-outline",
  "code-slash-outline",
  "git-network-outline",
  "compass-outline",
  "library-outline",
  "bulb-outline",
  "calculator-outline",
  "document-text-outline",
];

const folderSchema = z.object({
  name: z.string().trim().min(1, "Folder name is required").max(48, "Max 48 characters"),
  parentId: z.string(),
  icon: z.string(),
});

type FolderFormValues = z.infer<typeof folderSchema>;

export function FolderFormModal({
  visible,
  editingFolder,
  defaultParentId,
  folders,
  onClose,
  onSave,
  onDelete,
}: {
  visible: boolean;
  editingFolder: KnowledgeFolder | null;
  defaultParentId: string | null;
  folders: readonly KnowledgeFolder[];
  onClose: () => void;
  onSave: (values: { name: string; parentId: string | null; icon: IoniconName }) => void;
  onDelete?: (id: string) => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);

  const form = useForm<FolderFormValues>({
    resolver: zodResolver(folderSchema),
    defaultValues: {
      name: "",
      parentId: "",
      icon: "folder-outline",
    },
    mode: "onSubmit",
  });

  useEffect(() => {
    if (!visible) return;
    form.reset({
      name: editingFolder?.name ?? "",
      parentId: editingFolder ? (editingFolder.parentId ?? "") : (defaultParentId ?? ""),
      icon: editingFolder?.icon ?? "folder-outline",
    });
  }, [visible, editingFolder, defaultParentId, form]);

  const parentOptions = useMemo<SelectOption<string>[]>(() => {
    const blocked = editingFolder
      ? getDescendantFolderIds(folders, editingFolder.id)
      : new Set<string>();
    const opts: SelectOption<string>[] = [{ value: "", label: "Root (Top Level)" }];
    for (const f of folders) {
      if (blocked.has(f.id)) continue;
      opts.push({
        value: f.id,
        label: getFolderPath(folders, f.id),
      });
    }
    return opts;
  }, [folders, editingFolder]);

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <ModalSafeArea style={styles.root}>
        <View style={styles.header}>
          <Pressable onPress={onClose} hitSlop={8}>
            <Text variant="muted">Cancel</Text>
          </Pressable>
          <Text variant="subtitle">{editingFolder ? "Edit Folder" : "New Folder"}</Text>
          <Button
            label="Save"
            size="sm"
            onPress={() =>
              void form.handleSubmit((values) => {
                onSave({
                  name: values.name.trim(),
                  parentId: values.parentId ? values.parentId : null,
                  icon: values.icon as IoniconName,
                });
                onClose();
              })()
            }
          />
        </View>

        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="handled">
          <Controller
            control={form.control}
            name="name"
            render={({ field }) => (
              <Input
                label="Folder Name"
                value={field.value}
                onChangeText={field.onChange}
                onBlur={field.onBlur}
                placeholder="e.g. Architecture"
                error={form.formState.errors.name?.message}
              />
            )}
          />

          <Controller
            control={form.control}
            name="parentId"
            render={({ field }) => (
              <Select
                label="Parent Folder"
                value={field.value}
                options={parentOptions}
                onChange={field.onChange}
              />
            )}
          />

          <View style={styles.iconSection}>
            <SectionLabel label="Icon" />
            <Controller
              control={form.control}
              name="icon"
              render={({ field }) => (
                <View style={styles.iconGrid}>
                  {FOLDER_ICONS.map((iconName) => {
                    const active = field.value === iconName;
                    return (
                      <Pressable
                        key={iconName}
                        onPress={() => field.onChange(iconName)}
                        style={[styles.iconChip, active && styles.iconChipActive]}
                      >
                        <Ionicons
                          name={iconName}
                          size={20}
                          color={active ? palette.invertedFg : palette.fg}
                        />
                      </Pressable>
                    );
                  })}
                </View>
              )}
            />
          </View>

          {editingFolder && onDelete ? (
            <View style={styles.deleteWrap}>
              <Button
                label="Delete Folder"
                variant="outline"
                onPress={() => {
                  onDelete(editingFolder.id);
                  onClose();
                }}
              />
              <Text variant="caption">
                Child folders and notes inside will move up to the parent folder safely.
              </Text>
            </View>
          ) : null}
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: palette.bg },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
      backgroundColor: palette.surface,
    },
    body: { padding: 16, gap: 16 },
    iconSection: { gap: 8 },
    iconGrid: { flexDirection: "row", flexWrap: "wrap", gap: 10 },
    iconChip: {
      width: 44,
      height: 44,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    iconChipActive: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    deleteWrap: { marginTop: 12, gap: 8 },
  });
