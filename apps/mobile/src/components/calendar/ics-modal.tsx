import { zodResolver } from "@hookform/resolvers/zod";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Modal, Text as RNText, ScrollView, Share, StyleSheet } from "react-native";
import { type IcsImportValues, icsImportSchema } from "../../schemas/app-form-schemas";
import { useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea, NavHeader, SectionLabel } from "../primitives";
import { Button, Card, Input } from "../ui";

export function IcsModal({
  visible,
  eventCount,
  saving,
  onClose,
  onImportIcs,
  onExportIcs,
}: {
  visible: boolean;
  eventCount: number;
  saving?: boolean;
  onClose: () => void;
  onImportIcs: (icsText: string) => Promise<number>;
  onExportIcs: () => string;
}) {
  const styles = useThemedStyles(createStyles);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const {
    control,
    handleSubmit,
    setValue,
    reset,
    formState: { errors, isValid },
  } = useForm<IcsImportValues>({
    resolver: zodResolver(icsImportSchema),
    defaultValues: { icsText: "" },
    mode: "onChange",
  });

  async function handlePickFile() {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["text/calendar", "text/plain", "*/*"],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]?.uri) return;
      const content = await FileSystem.readAsStringAsync(res.assets[0].uri);
      setValue("icsText", content, { shouldValidate: true });
      setStatusMsg(`Loaded ${res.assets[0].name ?? "file"}. Tap Import to add events.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not read .ics file.");
    }
  }

  async function onImportSubmit(values: IcsImportValues) {
    const count = await onImportIcs(values.icsText);
    if (count > 0) {
      setStatusMsg(`Imported ${count} calendar event(s).`);
      reset({ icsText: "" });
    } else {
      setStatusMsg("No valid VEVENT entries found in .ics content.");
    }
  }

  async function handleShareExport() {
    const ics = onExportIcs();
    await Share.share({
      title: "Spine Calendar (.ics)",
      message: ics,
    });
  }

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="fullScreen"
      onRequestClose={onClose}
    >
      <ModalSafeArea style={styles.root}>
        <NavHeader title=".ics Import & Share" onBack={onClose} />
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <SectionLabel label="Export / Share" />
          <Card style={styles.card}>
            <RNText style={styles.muted}>
              Export all {eventCount} local event(s) as an RFC 5545 `.ics` file/text to share with
              Apple Calendar, Google Calendar, or Outlook.
            </RNText>
            <Button
              label="Share .ics Calendar"
              variant="outline"
              disabled={eventCount === 0}
              onPress={() => void handleShareExport()}
            />
          </Card>

          <SectionLabel label="Import .ics" />
          <Card style={styles.card}>
            <Button
              label="Pick .ics File"
              variant="outline"
              onPress={() => void handlePickFile()}
            />
            <Controller
              control={control}
              name="icsText"
              render={({ field }) => (
                <Input
                  label="Or paste .ics content"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  placeholder="BEGIN:VCALENDAR..."
                  multiline
                  style={styles.textArea}
                  error={errors.icsText?.message}
                />
              )}
            />
            {statusMsg ? <RNText style={styles.status}>{statusMsg}</RNText> : null}
            <Button
              label={saving ? "Importing..." : "Import Events"}
              loading={saving}
              disabled={!isValid || saving}
              onPress={() => void handleSubmit(onImportSubmit)()}
            />
          </Card>
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    root: { flex: 1, backgroundColor: palette.bg },
    content: { padding: 16, gap: 14, paddingBottom: 40 },
    card: { gap: 10 },
    muted: { fontSize: 13, color: palette.fgMuted, lineHeight: 19 },
    textArea: { minHeight: 120, textAlignVertical: "top" },
    status: { fontSize: 12.5, color: palette.fg, fontWeight: "600" },
  });
