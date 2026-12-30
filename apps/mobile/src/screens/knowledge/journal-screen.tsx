import { Ionicons } from "@expo/vector-icons";
import { toDateString, uuidv7 } from "@spine/core";
import type { JournalAttachment, JournalTemplate } from "@spine/types";
import * as DocumentPicker from "expo-document-picker";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text as RNText, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { BottomSheet, HudCard, HudHero } from "../../components/hud";
import { RichMarkdownView } from "../../components/knowledge/rich-markdown-view";
import { NavHeader, Screen, SectionLabel, SwitchRow } from "../../components/primitives";
import { Badge, Button, DatePicker, ErrorBanner, Text, TimePicker } from "../../components/ui";
import { JOURNAL_TEMPLATES } from "../../lib/knowledge-markdown-io";
import { setNightlyJournalReminder } from "../../lib/notifications";
import { useKnowledgeStore } from "../../state/knowledge-store";
import { useVaultKeyStore } from "../../state/vault-key-store";
import { useXpStore } from "../../state/xp-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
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
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);

  const journalEntries = useKnowledgeStore((s) => s.journalEntries);
  const journalPrefs = useKnowledgeStore((s) => s.journalPrefs);
  const saving = useKnowledgeStore((s) => s.saving);
  const error = useKnowledgeStore((s) => s.error);
  const loadKnowledge = useKnowledgeStore((s) => s.loadKnowledge);
  const clearError = useKnowledgeStore((s) => s.clearError);
  const upsertJournalEntry = useKnowledgeStore((s) => s.upsertJournalEntry);
  const decryptJournalBody = useKnowledgeStore((s) => s.decryptJournalBody);
  const updateJournalPrefs = useKnowledgeStore((s) => s.updateJournalPrefs);
  const vaultUnlocked = useVaultKeyStore((s) => s.unlocked);
  const { summary: xpSummary, loadXp } = useXpStore();

  const todayIso = toDateString();
  const [selectedDate, setSelectedDate] = useState(todayIso);
  const [mode, setMode] = useState<"EDIT" | "PREVIEW">("EDIT");
  const [settingsOpen, setSettingsOpen] = useState(false);

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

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
  const encryptedCount = useMemo(
    () => journalEntries.filter((e) => e.isEncrypted).length,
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
                style={[styles.modePill, { backgroundColor: knowledgeAccent.fg }]}
                hitSlop={6}
              >
                <RNText style={[styles.modePillText, { color: palette.accentFg }]}>
                  {mode === "EDIT" ? "Preview" : "Edit"}
                </RNText>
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
        <HudHero
          kicker="Zero-Knowledge Journal"
          title={selectedDate}
          summary={xpSummary}
          accent={knowledgeAccent.fg}
          stats={[
            { label: "Entries", value: `${journalEntries.length}`, color: knowledgeAccent.fg },
            { label: "Encrypted", value: `${encryptedCount}` },
            {
              label: "Today",
              value: entryDatesSet.has(todayIso) ? "Logged" : "Open",
              color: entryDatesSet.has(todayIso) ? palette.success : palette.fgMuted,
            },
          ]}
        />

        <ErrorBanner message={error} onDismiss={clearError} />

        <HudCard accent={knowledgeAccent.fg} style={styles.dateCard}>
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
                  style={[
                    styles.dayCell,
                    active && {
                      backgroundColor: knowledgeAccent.fg,
                      borderColor: knowledgeAccent.fg,
                    },
                  ]}
                >
                  <RNText style={[styles.dayNum, active && { color: palette.accentFg }]}>
                    {dayNum}
                  </RNText>
                  <View
                    style={[
                      styles.dayDot,
                      hasEntry
                        ? { backgroundColor: active ? palette.accentFg : knowledgeAccent.fg }
                        : { backgroundColor: "transparent" },
                    ]}
                  />
                </Pressable>
              );
            })}
          </View>
        </HudCard>

        {decrypted.locked ? (
          <HudCard accent={palette.warning} style={styles.lockedCard}>
            <Ionicons name="lock-closed" size={26} color={knowledgeAccent.fg} />
            <Text variant="subtitle">Encrypted Journal Entry</Text>
            <Text variant="muted">
              This entry is encrypted with your Vault DEK (AES-256-GCM). Unlock Vault to read or
              edit.
            </Text>
            <Button label="Unlock Vault" variant="accent" onPress={() => router.push("/vault")} />
          </HudCard>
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
                    style={[
                      styles.tplPill,
                      active && {
                        backgroundColor: knowledgeAccent.fg,
                        borderColor: knowledgeAccent.fg,
                      },
                    ]}
                  >
                    <RNText style={[styles.tplText, active && { color: palette.accentFg }]}>
                      {JOURNAL_TEMPLATES[tplKey].label}
                    </RNText>
                  </Pressable>
                );
              })}
            </ScrollView>

            <HudCard accent={knowledgeAccent.fg} style={styles.metricsCard}>
              <View style={styles.metricRow}>
                <RNText style={styles.metricLabel}>Mood</RNText>
                <View style={styles.scoreRow}>
                  {[1, 2, 3, 4, 5].map((n) => {
                    const active = draftMood === n;
                    return (
                      <Pressable
                        key={`m-${n}`}
                        onPress={() => setDraftMood(n)}
                        style={[
                          styles.scoreBtn,
                          active && {
                            backgroundColor: knowledgeAccent.fg,
                            borderColor: knowledgeAccent.fg,
                          },
                        ]}
                      >
                        <RNText style={[styles.scoreText, active && { color: palette.accentFg }]}>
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
                        style={[
                          styles.scoreBtn,
                          active && {
                            backgroundColor: knowledgeAccent.fg,
                            borderColor: knowledgeAccent.fg,
                          },
                        ]}
                      >
                        <RNText style={[styles.scoreText, active && { color: palette.accentFg }]}>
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
                    color={draftEncrypted ? knowledgeAccent.fg : palette.fgMuted}
                  />
                  <RNText style={styles.encryptText}>
                    {draftEncrypted ? "AES-256-GCM Encrypted" : "Plaintext (Tap to Encrypt)"}
                  </RNText>
                </Pressable>
                <Button
                  label={saving ? "Saving..." : "Save Entry"}
                  size="sm"
                  variant="accent"
                  loading={saving}
                  disabled={saving}
                  onPress={() => void handleSave()}
                />
              </View>
            </HudCard>

            <HudCard>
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
            </HudCard>

            <SectionLabel label={`Attachments (${entry?.attachments.length ?? 0})`} />
            <HudCard accent={palette.borderStrong} style={styles.attachCard}>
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
            </HudCard>
          </>
        )}
      </View>

      <BottomSheet
        visible={settingsOpen}
        title="Journal Settings"
        subtitle="Encryption & nightly action gate"
        onClose={() => setSettingsOpen(false)}
        footer={<Button label="Done" variant="accent" onPress={() => setSettingsOpen(false)} />}
      >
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
      </BottomSheet>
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
      paddingHorizontal: 12,
      paddingVertical: 6,
      borderRadius: 999,
    },
    modePillText: { fontSize: 12, fontWeight: "800" },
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
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
      gap: 4,
    },
    dayNum: { fontSize: 13, fontWeight: "700", color: palette.fg, ...TABULAR_NUMS },
    dayDot: { width: 5, height: 5, borderRadius: 2.5 },
    lockedCard: { alignItems: "center", gap: 10, padding: 20 },
    templateStrip: { gap: 8, paddingVertical: 2 },
    tplPill: {
      paddingHorizontal: 13,
      paddingVertical: 8,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    tplText: { fontSize: 12.5, fontWeight: "700", color: palette.fgMuted },
    metricsCard: { gap: 12 },
    metricRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    metricLabel: { fontSize: 13, fontWeight: "800", color: palette.fg },
    scoreRow: { flexDirection: "row", gap: 6 },
    scoreBtn: {
      width: 32,
      height: 30,
      borderRadius: 9,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
      alignItems: "center",
      justifyContent: "center",
    },
    scoreText: { fontSize: 13, fontWeight: "700", color: palette.fg, ...TABULAR_NUMS },
    encryptRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingTop: 6,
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
  });
