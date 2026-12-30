import { zodResolver } from "@hookform/resolvers/zod";
import * as DocumentPicker from "expo-document-picker";
import * as FileSystem from "expo-file-system";
import { useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Text as RNText, Share, StyleSheet, View } from "react-native";
import { type IcsImportValues, icsImportSchema } from "../../schemas/app-form-schemas";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";
import { BottomSheet, HudCard } from "../hud";
import { SectionLabel } from "../primitives";
import { Button, Input } from "../ui";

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
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const accent = getModuleAccent("calendar", palette.isDark).fg;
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
    <BottomSheet
      visible={visible}
      title=".ics Import & Share"
      subtitle="RFC 5545 calendar export and import"
      onClose={onClose}
      tall
      footer={
        <Button
          label={saving ? "Importing..." : "Import Events"}
          variant="accent"
          loading={saving}
          disabled={!isValid || saving}
          onPress={() => void handleSubmit(onImportSubmit)()}
        />
      }
    >
      <View style={styles.content}>
        <SectionLabel label="Export / Share" />
        <HudCard accent={accent}>
          <RNText style={[styles.muted, TABULAR_NUMS]}>
            Export all {eventCount} local event(s) as an RFC 5545 `.ics` file/text to share with
            Apple Calendar, Google Calendar, or Outlook.
          </RNText>
          <Button
            label="Share .ics Calendar"
            variant="outline"
            disabled={eventCount === 0}
            onPress={() => void handleShareExport()}
          />
        </HudCard>

        <SectionLabel label="Import .ics" />
        <HudCard accent={accent}>
          <Button label="Pick .ics File" variant="outline" onPress={() => void handlePickFile()} />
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
        </HudCard>
      </View>
    </BottomSheet>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    content: { gap: 14 },
    muted: { fontSize: 13, color: palette.fgMuted, lineHeight: 19 },
    textArea: { minHeight: 120, textAlignVertical: "top" },
    status: { fontSize: 12.5, color: palette.fg, fontWeight: "600" },
  });
