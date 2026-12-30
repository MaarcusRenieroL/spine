import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { isFollowUpDue, toDateString } from "@spine/core";
import type { EmailReminderPayload } from "@spine/types";
import * as Clipboard from "expo-clipboard";
import { useEffect, useMemo, useRef, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { z } from "zod";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import {
  BottomSheet,
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudCard,
  HudEmpty,
  HudHero,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import { Badge, Button, ErrorBanner, Input } from "../../components/ui";
import { type CrmItem, useCareerCrmStore } from "../../state/career-crm-store";
import { useXpStore } from "../../state/xp-store";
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

type EmailFilter = "ALL" | "DUE" | "WAITING" | "REPLIED" | "CLOSED";

function statusRailColor(
  em: CrmItem<EmailReminderPayload>,
  todayIso: string,
  accent: string,
  palette: ThemePalette,
): string {
  if (isFollowUpDue(em.payload, todayIso)) return palette.danger;
  if (em.payload.status === "REPLIED") return palette.success;
  if (em.payload.status === "CLOSED") return palette.fgSubtle;
  return accent;
}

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
  const accent = getModuleAccent("email", palette.isDark).fg;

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
  const { summary: xpSummary, loadXp } = useXpStore();

  const [view, setView] = useState<"CARDS" | "TABLE">("CARDS");
  const [filter, setFilter] = useState<EmailFilter>("ALL");
  const [density, setDensity] = useState<TableDensity>("comfortable");
  const [sort, setSort] = useState<TableSort>({ key: "sent", dir: "desc" });
  const [addOpen, setAddOpen] = useState(false);
  const [detailEmailId, setDetailEmailId] = useState<string | null>(null);
  const [copiedTpl, setCopiedTpl] = useState<string | null>(null);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    void loadCareerCrm();
    void loadXp();
  }, [loadCareerCrm, loadXp]);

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
  const closedCount = emailReminders.filter((e) => e.payload.status === "CLOSED").length;

  const filterOptions = useMemo<{ value: EmailFilter; label: string }[]>(
    () => [
      { value: "ALL", label: `All (${emailReminders.length})` },
      { value: "DUE", label: `Due (${dueCount})` },
      { value: "WAITING", label: `Waiting (${waitingCount})` },
      { value: "REPLIED", label: `Replied (${repliedCount})` },
      { value: "CLOSED", label: `Closed (${closedCount})` },
    ],
    [emailReminders.length, dueCount, waitingCount, repliedCount, closedCount],
  );

  const filtered = useMemo(() => {
    const base =
      filter === "DUE"
        ? emailReminders.filter((e) => isFollowUpDue(e.payload, todayIso))
        : filter === "WAITING"
          ? emailReminders.filter((e) => e.payload.status === "WAITING")
          : filter === "REPLIED"
            ? emailReminders.filter((e) => e.payload.status === "REPLIED")
            : filter === "CLOSED"
              ? emailReminders.filter((e) => e.payload.status === "CLOSED")
              : emailReminders;

    const sorted = [...base];
    sorted.sort((a, b) => {
      let cmp = 0;
      if (sort.key === "subject") {
        cmp = a.payload.subject.localeCompare(b.payload.subject);
      } else if (sort.key === "recipient") {
        cmp = a.payload.recipient_name.localeCompare(b.payload.recipient_name);
      } else if (sort.key === "status") {
        cmp = a.payload.status.localeCompare(b.payload.status);
      } else {
        cmp = a.payload.sent_date.localeCompare(b.payload.sent_date);
      }
      return sort.dir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [emailReminders, filter, todayIso, sort]);

  const detailEmail = useMemo(
    () => (detailEmailId ? (emailReminders.find((e) => e.id === detailEmailId) ?? null) : null),
    [emailReminders, detailEmailId],
  );

  const columns = useMemo<DataColumn<CrmItem<EmailReminderPayload>>[]>(
    () => [
      {
        key: "subject",
        label: "Subject",
        sortable: true,
        render: (row) => (
          <View style={styles.cellStack}>
            <CellText>{row.payload.subject}</CellText>
            <RNText style={styles.cellSub} numberOfLines={1}>
              {row.payload.recipient_name}
            </RNText>
          </View>
        ),
      },
      {
        key: "sent",
        label: "Sent",
        width: 88,
        sortable: true,
        render: (row) => (
          <CellText mono muted>
            {row.payload.sent_date}
          </CellText>
        ),
      },
      {
        key: "status",
        label: "Status",
        width: 78,
        align: "right",
        sortable: true,
        render: (row) => {
          const due = isFollowUpDue(row.payload, todayIso);
          return (
            <CellText mono color={statusRailColor(row, todayIso, accent, palette)}>
              {due ? "DUE" : row.payload.status}
            </CellText>
          );
        },
      },
    ],
    [todayIso, accent, palette, styles.cellStack, styles.cellSub],
  );

  const submitEmail = form.handleSubmit(async (v) => {
    await createEmailReminder({
      recipientName: v.recipientName,
      recipientEmail: v.recipientEmail,
      subject: v.subject,
      sentDate: todayIso,
      followUpDays: Math.max(1, Number(v.followUpDays) || 5),
    });
    form.reset();
    setAddOpen(false);
  });

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadCareerCrm}
    >
      <View style={styles.container}>
        <HudHero
          kicker="Email Follow-Ups"
          title={`${dueCount} Due Today`}
          summary={xpSummary}
          accent={accent}
          right={
            <Pressable
              onPress={() => setAddOpen(true)}
              style={[styles.heroAddBtn, { backgroundColor: accent }]}
              hitSlop={8}
              accessibilityLabel="Track email follow-up"
            >
              <Ionicons name="add" size={20} color={palette.accentFg} />
            </Pressable>
          }
          stats={[
            {
              label: "Due",
              value: `${dueCount}`,
              color: dueCount > 0 ? palette.danger : undefined,
            },
            { label: "Waiting", value: `${waitingCount}` },
            { label: "Replied", value: `${repliedCount}`, color: palette.success },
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
            <HudCard
              key={tpl.name}
              accent={accent}
              onPress={() => {
                void Clipboard.setStringAsync(tpl.body);
                setCopiedTpl(tpl.name);
                if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
                copyTimerRef.current = setTimeout(() => setCopiedTpl(null), 1400);
              }}
              style={styles.tplCard}
            >
              <RNText style={styles.tplName}>
                {copiedTpl === tpl.name ? "Copied!" : tpl.name}
              </RNText>
              <RNText style={styles.tplBody} numberOfLines={2}>
                {tpl.body}
              </RNText>
            </HudCard>
          ))}
        </ScrollView>

        <SegmentedControl<"CARDS" | "TABLE">
          value={view}
          onChange={setView}
          options={[
            { value: "CARDS", label: "Reminders" },
            { value: "TABLE", label: "Table" },
          ]}
        />

        <ChipRow options={filterOptions} value={filter} onChange={setFilter} accent={accent} />

        {filtered.length === 0 ? (
          <HudEmpty
            icon="mail-outline"
            title="No Follow-Ups Here"
            hint='Log sent outreach emails to get automatic "No reply in N days" nudges.'
            action={
              <Button label="+ Track Email" variant="accent" onPress={() => setAddOpen(true)} />
            }
          />
        ) : view === "TABLE" ? (
          <DataTable
            title="Outreach Log"
            rows={filtered}
            columns={columns}
            rowKey={(r) => r.id}
            density={density}
            onDensityChange={setDensity}
            sort={sort}
            onSortChange={setSort}
            onRowPress={(em) => setDetailEmailId(em.id)}
          />
        ) : (
          filtered.map((em) => {
            const due = isFollowUpDue(em.payload, todayIso);
            return (
              <HudCard
                key={em.id}
                accent={statusRailColor(em, todayIso, accent, palette)}
                style={styles.card}
              >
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
                      variant="accent"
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
              </HudCard>
            );
          })
        )}
      </View>

      <BottomSheet
        visible={addOpen}
        title="Track Outreach"
        subtitle="Automatic nudge if no reply arrives"
        onClose={() => setAddOpen(false)}
        footer={
          <Button label="Save Follow-Up" variant="accent" onPress={() => void submitEmail()} />
        }
      >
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
      </BottomSheet>

      <BottomSheet
        visible={detailEmail !== null}
        title={detailEmail?.payload.subject ?? "Follow-Up"}
        subtitle={
          detailEmail
            ? `${detailEmail.payload.recipient_name}${
                detailEmail.payload.recipient_email
                  ? ` · ${detailEmail.payload.recipient_email}`
                  : ""
              }`
            : undefined
        }
        onClose={() => setDetailEmailId(null)}
        footer={
          detailEmail ? (
            <View style={styles.detailFooter}>
              {detailEmail.payload.status === "WAITING" ? (
                <View style={styles.flex}>
                  <Button
                    label="Mark Replied"
                    variant="accent"
                    onPress={() => {
                      void updateEmailStatus(detailEmail.id, "REPLIED");
                      setDetailEmailId(null);
                    }}
                  />
                </View>
              ) : null}
              {detailEmail.payload.status !== "CLOSED" ? (
                <Button
                  label="Close"
                  variant="outline"
                  onPress={() => {
                    void updateEmailStatus(detailEmail.id, "CLOSED");
                    setDetailEmailId(null);
                  }}
                />
              ) : null}
              <Button
                label="Delete"
                variant="danger"
                onPress={() =>
                  Alert.alert("Delete Follow-Up?", `Remove "${detailEmail.payload.subject}"?`, [
                    { text: "Cancel", style: "cancel" },
                    {
                      text: "Delete",
                      style: "destructive",
                      onPress: () => {
                        void deleteEmailReminder(detailEmail.id);
                        setDetailEmailId(null);
                      },
                    },
                  ])
                }
              />
            </View>
          ) : undefined
        }
      >
        {detailEmail ? (
          <HudCard accent={statusRailColor(detailEmail, todayIso, accent, palette)}>
            <View style={styles.rowBetween}>
              <RNText style={styles.meta}>Sent {detailEmail.payload.sent_date}</RNText>
              <Badge
                label={
                  isFollowUpDue(detailEmail.payload, todayIso) ? "Due" : detailEmail.payload.status
                }
                inverted={isFollowUpDue(detailEmail.payload, todayIso)}
              />
            </View>
            <RNText style={styles.meta}>
              Nudge after {detailEmail.payload.follow_up_days} days
            </RNText>
          </HudCard>
        ) : null}
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    container: { gap: 14 },
    heroAddBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
    },
    tplStrip: { gap: 10, paddingRight: 4 },
    tplCard: { width: 196, padding: 12, gap: 4 },
    tplName: { fontSize: 13.5, fontWeight: "700", color: palette.fg },
    tplBody: { fontSize: 11.5, color: palette.fgMuted, lineHeight: 16 },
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
    cellStack: { gap: 1 },
    cellSub: { fontSize: 11.5, color: palette.fgMuted },
    detailFooter: { flexDirection: "row", gap: 8, alignItems: "center" },
  });
