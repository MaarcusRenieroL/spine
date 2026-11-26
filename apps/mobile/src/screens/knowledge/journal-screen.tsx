import { Ionicons } from "@expo/vector-icons";
import { toDateString, uuidv7 } from "@spine/core";
import type { JournalAttachment, JournalTemplate } from "@spine/types";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import {
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { RichMarkdownView } from "../../components/knowledge/rich-markdown-view";
import {
  ModalSafeArea,
  NavHeader,
  Screen,
  SectionLabel,
  SwitchRow,
} from "../../components/primitives";
import {
  Badge,
  Button,
  Card,
  DatePicker,
  ErrorBanner,
  Text,
  TimePicker,
} from "../../components/ui";
import { JOURNAL_TEMPLATES } from "../../lib/knowledge-markdown-io";
import { setNightlyJournalReminder } from "../../lib/notifications";
import { useAlertStore } from "../../state/alert-store";
import { useKnowledgeStore } from "../../state/knowledge-store";
import { useVaultKeyStore } from "../../state/vault-key-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

function shiftIsoDate(iso: string, deltaDays: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0);
  dt.setDate(dt.getDate() + deltaDays);
  return toDateString(dt);
}

function getWeekStrip(anchorIso: string): string[] {
  const arr: string[] = [];
  for (let i = -3; i <= 3; i++) {
    arr.push(shiftIsoDate(anchorIso, i));
  }
  return arr;
}

export function JournalScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();

  const journalEntries = useKnowledgeStore((s) => s.journalEntries);
  const journalPrefs = useKnowledgeStore((s) => s.journalPrefs);
  const error = useKnowledgeStore((s) => s.error);
  const loadKnowledge = useKnowledgeStore((s) => s.loadKnowledge);
  const clearError = useKnowledgeStore((s) => s.clearError);
  const upsertJournalEntry = useKnowledgeStore((s) => s.upsertJournalEntry);
  const decryptJournalBody = useKnowledgeStore((s) => s.decryptJournalBody);
  const updateJournalPrefs = useKnowledgeStore((s) => s.updateJournalPrefs);
  const vaultUnlocked = useVaultKeyStore((s) => s.unlocked);

  const todayIso = toDateString();
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [mode, setMode] = useState<"EDIT" | "PREVIEW">("EDIT");
  const [settingsOpen, setSettingsOpen] = useState(false);

  const entry = useMemo(
    () => journalEntries.find((e) => e.entryDate === selectedDate) ?? null,
    [journalEntries, selectedDate],
  );

  const decrypted = useMemo(() => {
    if (!entry) return { bodyMd: "", locked: false };
    return decryptJournalBody(entry);
  }, [entry, decryptJournalBody]);

  const [draftBody, setDraftBody] = useState("");
  const [draftMood, setDraftMood] = useState<number | null>(null);
  const [draftEnergy, setDraftEnergy] = useState<number | null>(null);
  const [draftTemplate, setDraftTemplate] = useState<JournalTemplate>("DAILY_LOG");
  const [draftEncrypted, setDraftEncrypted] = useState(journalPrefs.encryptByDefault);

  useEffect(() => {
    void loadKnowledge();
  }, [loadKnowledge]);

  useEffect(() => {
    setDraftBody(decrypted.bodyMd);
    setDraftMood(entry?.mood ?? null);
    setDraftEnergy(entry?.energy ?? null);
    setDraftTemplate(entry?.template ?? "DAILY_LOG");
    setDraftEncrypted(entry?.isEncrypted ?? journalPrefs.encryptByDefault);
  }, [
    entry?.mood,
    entry?.energy,
    entry?.template,
    entry?.isEncrypted,
    decrypted.bodyMd,
    journalPrefs.encryptByDefault,
  ]);

  const weekDays = useMemo(() => getWeekStrip(selectedDate), [selectedDate]);
  const entryDatesSet = useMemo(
    () => new Set(journalEntries.map((e) => e.entryDate)),
    [journalEntries],
  );

  async function handleSave() {
    await upsertJournalEntry({
      entryDate: selectedDate,
      template: draftTemplate,
      bodyMd: draftBody,
      mood: draftMood,
      energy: draftEnergy,
      isEncrypted: draftEncrypted,
      attachments: entry?.attachments ?? [],
    });
  }

  async function handleAttach(kind: "PHOTO" | "VOICE") {
    const res = await DocumentPicker.getDocumentAsync({
      type: kind === "PHOTO" ? ["image/*"] : ["audio/*"],
      copyToCacheDirectory: true,
    });
    if (res.canceled || !res.assets?.[0]) return;
    const asset = res.assets[0];
    const nextAttachment: JournalAttachment = {
      id: uuidv7(),
      kind,
      uri: asset.uri,
      label: asset.name || (kind === "PHOTO" ? "Photo" : "Voice Note"),
      duration_sec: null,
    };
    await upsertJournalEntry({
      entryDate: selectedDate,
      template: draftTemplate,
      bodyMd: draftBody,
      mood: draftMood,
      energy: draftEnergy,
      isEncrypted: draftEncrypted,
      attachments: [...(entry?.attachments ?? []), nextAttachment],
    });
  }

  function applyTemplate(key: Exclude<JournalTemplate, "CUSTOM">) {
    const tpl = JOURNAL_TEMPLATES[key];
    setDraftTemplate(key);
    setDraftBody((prev) => (prev.trim() ? `${prev.trim()}\n\n${tpl.bodyMd}` : tpl.bodyMd));
  }

  return (
    <Screen
      header={
        <NavHeader
          title="Daily Journal"
          onBack={() => router.back()}
          right={
            <View style={styles.headerRight}>
              <Pressable
                onPress={() => setMode((m) => (m === "EDIT" ? "PREVIEW" : "EDIT"))}
                style={styles.modePill}
                hitSlop={6}
              >
                <RNText style={styles.modePillText}>{mode === "EDIT" ? "Preview" : "Edit"}</RNText>
              </Pressable>
              <Pressable onPress={() => setSettingsOpen(true)} hitSlop={8} style={styles.iconBtn}>
                <Ionicons name="settings-outline" size={18} color={palette.fg} />
              </Pressable>
            </View>
          }
        />
      }
    >
      <View style={styles.stack}>
        <ErrorBanner message={error} onDismiss={clearError} />

        <Card style={styles.dateCard}>
          <View style={styles.dateHeaderRow}>
            <Pressable
              onPress={() => setSelectedDate((d) => shiftIsoDate(d, -1))}
              hitSlop={8}
              style={styles.navArrow}
            >
              <Ionicons name="chevron-back" size={18} color={palette.fg} />
            </Pressable>
            <View style={styles.flex}>
              <DatePicker
                value={selectedDate}
                onChange={(d) => {
                  if (d) setSelectedDate(d);
                }}
              />
            </View>
            <Pressable
              onPress={() => setSelectedDate((d) => shiftIsoDate(d, 1))}
              hitSlop={8}
              style={styles.navArrow}
            >
              <Ionicons name="chevron-forward" size={18} color={palette.fg} />
            </Pressable>
          </View>

          <View style={styles.weekStrip}>
            {weekDays.map((iso) => {
              const active = iso === selectedDate;
              const hasEntry = entryDatesSet.has(iso);
              const dayNum = iso.slice(8, 10);
              return (
                <Pressable
                  key={iso}
                  onPress={() => setSelectedDate(iso)}
                  style={[styles.dayCell, active && styles.dayCellActive]}
                >
                  <RNText style={[styles.dayNum, active && styles.dayNumActive]}>{dayNum}</RNText>
                  <View
                    style={[
                      styles.dayDot,
                      hasEntry
                        ? { backgroundColor: active ? palette.invertedFg : palette.accent }
                        : { backgroundColor: "transparent" },
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>
        </Card>

        {decrypted.locked ? (
          <Card style={styles.lockedCard}>
            <Ionicons name="lock-closed" size={26} color={palette.accent} />
            <Text variant="subtitle">Encrypted Journal Entry</Text>
            <Text variant="muted">
              This entry is encrypted with your Vault DEK (AES-256-GCM). Unlock Vault to read or
              edit.
            </Text>
            <Button label="Unlock Vault" onPress={() => router.push("/vault")} />
          </Card>
        ) : (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.templateStrip}
            >
              {(["MORNING", "EVENING", "DAILY_LOG", "WEEKLY_REVIEW"] as const).map((tplKey) => {
                const active = draftTemplate === tplKey;
                return (
                  <Pressable
                    key={tplKey}
                    onPress={() => applyTemplate(tplKey)}
                    style={[styles.tplPill, active && styles.tplPillActive]}
                  >
                    <RNText style={[styles.tplText, active && styles.tplTextActive]}>
                      {JOURNAL_TEMPLATES[tplKey].label}
                    </RNText>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Card style={styles.metricsCard}>
              <View style={styles.metricRow}>
                <RNText style={styles.metricLabel}>Mood</RNText>
                <View style={styles.scoreRow}>
                  {[1, 2, 3, 4, 5].map((n) => {
                    const active = draftMood === n;
                    return (
                      <Pressable
                        key={`m-${n}`}
                        onPress={() => setDraftMood(n)}
                        style={[styles.scoreBtn, active && styles.scoreBtnActive]}
                      >
                        <RNText style={[styles.scoreText, active && styles.scoreTextActive]}>
                          {n}
                        </RNText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.metricRow}>
                <RNText style={styles.metricLabel}>Energy</RNText>
                <View style={styles.scoreRow}>
                  {[1, 2, 3, 4, 5].map((n) => {
                    const active = draftEnergy === n;
                    return (
                      <Pressable
                        key={`e-${n}`}
                        onPress={() => setDraftEnergy(n)}
                        style={[styles.scoreBtn, active && styles.scoreBtnActive]}
                      >
                        <RNText style={[styles.scoreText, active && styles.scoreTextActive]}>
                          {n}
                        </RNText>
                      </Pressable>
                    );
                  })}
                </View>
              </View>

              <View style={styles.encryptRow}>
                <Pressable
                  onPress={() => {
                    if (!draftEncrypted && !vaultUnlocked) {
                      router.push("/vault");
                      return;
                    }
                    setDraftEncrypted((v) => !v);
                  }}
                  style={styles.encryptPill}
                >
                  <Ionicons
                    name={draftEncrypted ? "lock-closed" : "lock-open-outline"}
                    size={14}
                    color={draftEncrypted ? palette.accent : palette.fgMuted}
                  />
                  <RNText style={styles.encryptText}>
                    {draftEncrypted ? "AES-256-GCM Encrypted" : "Plaintext (Tap to Encrypt)"}
                  </RNText>
                </Pressable>
                <Button label="Save Entry" size="sm" onPress={() => void handleSave()} />
              </View>
            </Card>

            <Card>
              {mode === "EDIT" ? (
                <TextInput
                  value={draftBody}
                  onChangeText={setDraftBody}
                  multiline
                  textAlignVertical="top"
                  placeholder="Write your reflection for today..."
                  placeholderTextColor={palette.fgSubtle}
                  style={styles.editorInput}
                />
              ) : (
                <RichMarkdownView markdown={draftBody} />
              )}
            </Card>

            <SectionLabel label={`Attachments (${entry?.attachments.length ?? 0})`} />
            <Card style={styles.attachCard}>
              <View style={styles.attachActions}>
                <Button
                  label="+ Photo"
                  size="sm"
                  variant="outline"
                  onPress={() => void handleAttach("PHOTO")}
                />
                <Button
                  label="+ Voice Memo"
                  size="sm"
                  variant="outline"
                  onPress={() => void handleAttach("VOICE")}
                />
              </View>
              {(entry?.attachments ?? []).map((att) => (
                <View key={att.id} style={styles.attachRow}>
                  <Ionicons
                    name={att.kind === "PHOTO" ? "image-outline" : "mic-outline"}
                    size={16}
                    color={palette.fg}
                  />
                  <RNText style={styles.attachLabel} numberOfLines={1}>
                    {att.label}
                  </RNText>
                  <Badge label={att.kind} />
                  <Pressable
                    onPress={() =>
                      void upsertJournalEntry({
                        entryDate: selectedDate,
                        attachments: (entry?.attachments ?? []).filter((a) => a.id !== att.id),
                      })
                    }
                    hitSlop={6}
                  >
                    <Ionicons name="close" size={15} color={palette.fgMuted} />
                  </Pressable>
                </View>
              ))}
            </Card>
          </>
        )}
      </View>

      <Modal
        visible={settingsOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setSettingsOpen(false)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Text variant="subtitle">Journal Settings</Text>
            <Button label="Done" size="sm" onPress={() => setSettingsOpen(false)} />
          </View>
          <ScrollView contentContainerStyle={styles.modalBody}>
            <SwitchRow
              label="Encrypt New Entries by Default"
              description="Uses Vault DEK (AES-256-GCM + XChaCha20). Requires Vault unlocked."
              value={journalPrefs.encryptByDefault}
              onValueChange={(v) => void updateJournalPrefs({ encryptByDefault: v })}
            />
            <SwitchRow
              label="Nightly Journal Blocking Alert"
              description="Triggers an Action Gate if today's journal entry hasn't been logged."
              value={journalPrefs.nightlyAlertEnabled}
              onValueChange={(v) => {
                void updateJournalPrefs({ nightlyAlertEnabled: v });
                void setNightlyJournalReminder(v, journalPrefs.nightlyCutoffHhmm);
              }}
            />
            <TimePicker
              label="Nightly Cutoff Time"
              value={journalPrefs.nightlyCutoffHhmm}
              onChange={(hhmm) => {
                if (!hhmm) return;
                void updateJournalPrefs({ nightlyCutoffHhmm: hhmm });
                // Keep the armed reminder on the new cutoff time.
                if (journalPrefs.nightlyAlertEnabled) {
                  void setNightlyJournalReminder(true, hhmm);
                }
              }}
            />
            <Button
              label="Test Nightly Blocking Alert"
              variant="outline"
              onPress={() => {
                void useAlertStore.getState().createAlert({
                  title: "Daily Journal Due",
                  message: "Complete your Evening Shutdown or Daily Log before winding down.",
                  severity: "HARD_BLOCK",
                  required_action_type: "JOURNAL_ENTRY",
                });
                setSettingsOpen(false);
              }}
            />
          </ScrollView>
        </ModalSafeArea>
      </Modal>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    stack: { gap: 14 },
    headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: {
      width: 32,
      height: 32,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    modePill: {
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: palette.invertedBg,
    },
    modePillText: { fontSize: 12, fontWeight: "700", color: palette.invertedFg },
    dateCard: { gap: 12 },
    dateHeaderRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    navArrow: {
      width: 34,
      height: 34,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      alignItems: "center",
      justifyContent: "center",
    },
    weekStrip: { flexDirection: "row", justifyContent: "space-between", gap: 6 },
    dayCell: {
      flex: 1,
      alignItems: "center",
      paddingVertical: 8,
      borderRadius: 10,
      backgroundColor: palette.surfaceAlt,
      gap: 4,
    },
    dayCellActive: { backgroundColor: palette.invertedBg },
    dayNum: { fontSize: 13, fontWeight: "700", color: palette.fg, ...TABULAR_NUMS },
    dayNumActive: { color: palette.invertedFg },
    dayDot: { width: 5, height: 5, borderRadius: 2.5 },
    lockedCard: { alignItems: "center", gap: 10, padding: 20 },
    templateStrip: { gap: 8, paddingVertical: 2 },
    tplPill: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    tplPillActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    tplText: { fontSize: 12.5, fontWeight: "600", color: palette.fgMuted },
    tplTextActive: { color: palette.invertedFg },
    metricsCard: { gap: 12 },
    metricRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    metricLabel: { fontSize: 13, fontWeight: "700", color: palette.fg },
    scoreRow: { flexDirection: "row", gap: 6 },
    scoreBtn: {
      width: 32,
      height: 30,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      alignItems: "center",
      justifyContent: "center",
    },
    scoreBtnActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    scoreText: { fontSize: 13, fontWeight: "700", color: palette.fg, ...TABULAR_NUMS },
    scoreTextActive: { color: palette.invertedFg },
    encryptRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingTop: 4,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: palette.border,
    },
    encryptPill: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
    encryptText: { fontSize: 12, fontWeight: "600", color: palette.fgMuted },
    editorInput: { minHeight: 200, fontSize: 14.5, lineHeight: 22, color: palette.fg },
    attachCard: { gap: 10 },
    attachActions: { flexDirection: "row", gap: 8 },
    attachRow: { flexDirection: "row", alignItems: "center", gap: 8 },
    attachLabel: { flex: 1, fontSize: 13, fontWeight: "600", color: palette.fg },
    modalRoot: { flex: 1, backgroundColor: palette.bg },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
      backgroundColor: palette.surface,
    },
    modalBody: { padding: 16, gap: 16 },
  });
