import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useState } from "react";
import { Modal, Text as RNText, ScrollView, Share, StyleSheet, View } from "react-native";
import { BW } from "../../theme/bw";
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
  const [icsText, setIcsText] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function handlePickFile() {
    try {
      const res = await DocumentPicker.getDocumentAsync({
        type: ["text/calendar", "text/plain", "*/*"],
        copyToCacheDirectory: true,
      });
      if (res.canceled || !res.assets?.[0]?.uri) return;
      const content = await FileSystem.readAsStringAsync(res.assets[0].uri);
      setIcsText(content);
      setStatusMsg(`Loaded ${res.assets[0].name ?? "file"}. Tap Import to add events.`);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not read .ics file.");
    }
  }

  async function handleImport() {
    if (!icsText.trim()) return;
    const count = await onImportIcs(icsText);
    if (count > 0) {
      setStatusMsg(`Imported ${count} calendar event(s).`);
      setIcsText("");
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
        <ScrollView contentContainerStyle={styles.content}>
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
            <Input
              label="Or paste .ics content"
              value={icsText}
              onChangeText={setIcsText}
              placeholder="BEGIN:VCALENDAR..."
              multiline
              style={styles.textArea}
            />
            {statusMsg ? <RNText style={styles.status}>{statusMsg}</RNText> : null}
            <Button
              label={saving ? "Importing..." : "Import Events"}
              loading={saving}
              disabled={!icsText.trim() || saving}
              onPress={() => void handleImport()}
            />
          </Card>
        </ScrollView>
      </ModalSafeArea>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: BW.bg },
  content: { padding: 16, gap: 14, paddingBottom: 40 },
  card: { gap: 10 },
  muted: { fontSize: 13, color: BW.fgMuted, lineHeight: 19 },
  textArea: { minHeight: 120, textAlignVertical: "top" },
  status: { fontSize: 12.5, color: BW.fg, fontWeight: "600" },
});
