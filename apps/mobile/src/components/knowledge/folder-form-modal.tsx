import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { useEffect, useMemo } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, StyleSheet, View } from "react-native";
import { z } from "zod";
import type { IoniconName } from "../../lib/modules";
import {
  type KnowledgeFolder,
  getDescendantFolderIds,
  getFolderPath,
} from "../../state/knowledge-store";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";
import { BottomSheet } from "../hud";
import { SectionLabel } from "../primitives";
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
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);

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

  const handleSave = form.handleSubmit((values) => {
    onSave({
      name: values.name.trim(),
      parentId: values.parentId ? values.parentId : null,
      icon: values.icon as IoniconName,
    });
    onClose();
  });

  return (
    <BottomSheet
      visible={visible}
      title={editingFolder ? "Edit Folder" : "New Folder"}
      subtitle="Organize notes into nested hierarchies"
      onClose={onClose}
      footer={
        <Button
          label={editingFolder ? "Save Changes" : "Create Folder"}
          variant="accent"
          onPress={() => void handleSave()}
        />
      }
    >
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
                    style={[
                      styles.iconChip,
                      active && {
                        backgroundColor: knowledgeAccent.bg,
                        borderColor: knowledgeAccent.fg,
                      },
                    ]}
                  >
                    <Ionicons
                      name={iconName}
                      size={20}
                      color={active ? knowledgeAccent.fg : palette.fg}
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
            variant="danger"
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
    </BottomSheet>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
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
    deleteWrap: { marginTop: 6, gap: 8 },
  });
