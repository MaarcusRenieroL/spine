import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { isFollowUpDue, toDateString } from "@spine/core";
import * as Clipboard from "expo-clipboard";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  Alert,
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { z } from "zod";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import { ModalSafeArea, Screen, SectionLabel } from "../../components/primitives";
import {
  Badge,
  Button,
  Card,
  ErrorBanner,
  HeroBanner,
  Input,
  Select,
  Text,
} from "../../components/ui";
import { useCareerCrmStore } from "../../state/career-crm-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

const OUTREACH_TEMPLATES = [
  {
    name: "Cold Intro",
    body: "Hi {{Name}}, I've been following your work at {{Company}} and would love to connect for 15 minutes.",
  },
  {
    name: "Follow-Up Nudge",
    body: "Hi {{Name}}, circling back on my previous note in case it got buried. Happy to share more context!",
  },
  {
    name: "Post-Interview Thanks",
    body: "Thanks for the great conversation today! Excited about the team and looking forward to next steps.",
  },
] as const;

const emailSchema = z.object({
  recipientName: z.string().trim().min(1, "Recipient is required").max(120),
  recipientEmail: z.string().max(200),
  subject: z.string().trim().min(1, "Subject is required").max(200),
  followUpDays: z.string().regex(/^\d+$/, "Enter days"),
});

type EmailValues = z.infer<typeof emailSchema>;

export function EmailScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);

  const {
    emailReminders,
    loading,
    error,
    loadCareerCrm,
    clearError,
    createEmailReminder,
    updateEmailStatus,
    deleteEmailReminder,
  } = useCareerCrmStore();

  const [filter, setFilter] = useState<"ALL" | "DUE" | "WAITING" | "REPLIED">("ALL");
  const [addOpen, setAddOpen] = useState(false);
  const [copiedTpl, setCopiedTpl] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    void loadCareerCrm();
  }, [loadCareerCrm]);

  const form = useForm<EmailValues>({
    resolver: zodResolver(emailSchema),
    defaultValues: { recipientName: "", recipientEmail: "", subject: "", followUpDays: "5" },
    mode: "onSubmit",
  });

  const todayIso = toDateString();
  const dueCount = useMemo(
    () => emailReminders.filter((e) => isFollowUpDue(e.payload, todayIso)).length,
    [emailReminders, todayIso],
  );
  const waitingCount = emailReminders.filter((e) => e.payload.status === "WAITING").length;
  const repliedCount = emailReminders.filter((e) => e.payload.status === "REPLIED").length;

  const filtered = useMemo(() => {
    if (filter === "DUE") return emailReminders.filter((e) => isFollowUpDue(e.payload, todayIso));
    if (filter === "WAITING") return emailReminders.filter((e) => e.payload.status === "WAITING");
    if (filter === "REPLIED") return emailReminders.filter((e) => e.payload.status === "REPLIED");
    return emailReminders;
  }, [emailReminders, filter, todayIso]);

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadCareerCrm}
    >
      <View style={styles.container}>
        <HeroBanner
          kicker="Email Follow-Ups"
          title={`${dueCount} Due Today`}
          accentColor={getModuleAccent("email", palette.isDark).fg}
          right={
            <Pressable onPress={() => setAddOpen(true)} style={styles.heroAddBtn} hitSlop={8}>
              <Ionicons name="add" size={20} color={palette.invertedBg} />
            </Pressable>
          }
          metrics={[
            { label: "Due", value: `${dueCount}` },
            { label: "Waiting", value: `${waitingCount}` },
            { label: "Replied", value: `${repliedCount}` },
          ]}
        />

        <ErrorBanner message={error} onRetry={() => void loadCareerCrm()} onDismiss={clearError} />

        <SectionLabel label="Quick Outreach Templates (Tap to Copy)" />
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.tplStrip}
        >
          {OUTREACH_TEMPLATES.map((tpl) => (
            <Pressable
              key={tpl.name}
              onPress={() => {
                void Clipboard.setStringAsync(tpl.body);
                setCopiedTpl(tpl.name);
                if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                copyTimerRef.current = setTimeout(() => setCopiedTpl(null), 1400);
              }}
            >
              <Card style={styles.tplCard}>
                <RNText style={styles.tplName}>
                  {copiedTpl === tpl.name ? "Copied!" : tpl.name}
                </RNText>
                <RNText style={styles.tplBody} numberOfLines={2}>
                  {tpl.body}
                </RNText>
              </Card>
            </Pressable>
          ))}
        </ScrollView>

        <Select
          label="Filter"
          value={filter}
          onChange={(v) => setFilter(v as typeof filter)}
          options={[
            { value: "ALL", label: `All (${emailReminders.length})` },
            { value: "DUE", label: `Due (${dueCount})` },
            { value: "WAITING", label: `Waiting (${waitingCount})` },
            { value: "REPLIED", label: `Replied (${repliedCount})` },
            {
              value: "CLOSED",
              label: `Closed (${emailReminders.filter((e) => e.payload.status === "CLOSED").length})`,
            },
          ]}
        />

        {filtered.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text variant="subtitle">No Follow-Ups Here</Text>
            <Text variant="muted">
              Log sent outreach emails to get automatic "No reply in N days" nudges.
            </Text>
            <Button label="+ Track Email" onPress={() => setAddOpen(true)} />
          </Card>
        ) : (
          filtered.map((em) => {
            const due = isFollowUpDue(em.payload, todayIso);
            return (
              <Card key={em.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <RNText style={styles.subject} numberOfLines={1}>
                    {em.payload.subject}
                  </RNText>
                  <Badge label={due ? "Due" : em.payload.status} inverted={due} />
                </View>
                <RNText style={styles.meta}>
                  To {em.payload.recipient_name}
                  {em.payload.recipient_email ? ` (${em.payload.recipient_email})` : ""} · Sent{" "}
                  {em.payload.sent_date} · Nudge after {em.payload.follow_up_days}d
                </RNText>
                <View style={styles.actions}>
                  {em.payload.status === "WAITING" ? (
                    <Button
                      label="Mark Replied"
                      size="sm"
                      onPress={() => void updateEmailStatus(em.id, "REPLIED")}
                    />
                  ) : null}
                  {em.payload.status !== "CLOSED" ? (
                    <Button
                      label="Close"
                      size="sm"
                      variant="outline"
                      onPress={() => void updateEmailStatus(em.id, "CLOSED")}
                    />
                  ) : null}
                  <Pressable
                    onPress={() =>
                      Alert.alert("Delete Follow-Up?", `Remove "${em.payload.subject}"?`, [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Delete",
                          style: "destructive",
                          onPress: () => void deleteEmailReminder(em.id),
                        },
                      ])
                    }
                    hitSlop={8}
                  >
                    <Ionicons name="trash-outline" size={18} color={palette.danger} />
                  </Pressable>
                </View>
              </Card>
            );
          })
        )}
      </View>

      <Modal
        visible={addOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setAddOpen(false)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setAddOpen(false)} hitSlop={8}>
              <Text variant="muted">Cancel</Text>
            </Pressable>
            <Text variant="subtitle">Track Outreach</Text>
            <Button
              label="Save"
              size="sm"
              onPress={() =>
                void form.handleSubmit(async (v) => {
                  await createEmailReminder({
                    recipientName: v.recipientName,
                    recipientEmail: v.recipientEmail,
                    subject: v.subject,
                    sentDate: todayIso,
                    followUpDays: Math.max(1, Number(v.followUpDays) || 5),
                  });
                  form.reset();
                  setAddOpen(false);
                })()
              }
            />
          </View>
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <Controller
              control={form.control}
              name="recipientName"
              render={({ field }) => (
                <Input
                  label="Recipient Name"
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder="e.g. Sarah Chen"
                  error={form.formState.errors.recipientName?.message}
                />
              )}
            />
            <Controller
              control={form.control}
              name="recipientEmail"
              render={({ field }) => (
                <Input
                  label="Recipient Email"
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder="sarah@company.com"
                  autoCapitalize="none"
                />
              )}
            />
            <Controller
              control={form.control}
              name="subject"
              render={({ field }) => (
                <Input
                  label="Subject"
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder="e.g. Following up on SWE role"
                  error={form.formState.errors.subject?.message}
                />
              )}
            />
            <Controller
              control={form.control}
              name="followUpDays"
              render={({ field }) => (
                <Input
                  label="Follow-up after (days)"
                  value={field.value}
                  onChangeText={field.onChange}
                  keyboardType="numeric"
                  error={form.formState.errors.followUpDays?.message}
                />
              )}
            />
          </ScrollView>
        </ModalSafeArea>
      </Modal>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { gap: 14 },
    heroAddBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      backgroundColor: palette.invertedFg,
      alignItems: "center",
      justifyContent: "center",
    },
    tplStrip: { gap: 10, paddingRight: 4 },
    tplCard: { width: 190, padding: 12, gap: 4 },
    tplName: { fontSize: 13.5, fontWeight: "700", color: palette.fg },
    tplBody: { fontSize: 11.5, color: palette.fgMuted, lineHeight: 16 },
    filterStrip: { gap: 8, paddingVertical: 2 },
    filterPill: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    filterPillActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    filterText: { fontSize: 12.5, fontWeight: "600", color: palette.fgMuted, ...TABULAR_NUMS },
    filterTextActive: { color: palette.invertedFg },
    emptyCard: { gap: 10, alignItems: "flex-start" },
    card: { gap: 6 },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    subject: { fontSize: 15, fontWeight: "700", color: palette.fg, flex: 1 },
    meta: { fontSize: 12, color: palette.fgMuted, ...TABULAR_NUMS },
    actions: { flexDirection: "row", alignItems: "center", gap: 8, marginTop: 4 },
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
    modalBody: { padding: 16, gap: 12 },
  });
