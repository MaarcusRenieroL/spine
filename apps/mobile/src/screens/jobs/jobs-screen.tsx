import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { computeJobFunnel, toDateString } from "@spine/core";
import type { JobStage } from "@spine/types";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  Alert,
  Linking,
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { z } from "zod";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import { ModalSafeArea, Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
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

const STAGES: readonly JobStage[] = [
  "WISHLIST",
  "APPLIED",
  "OA",
  "INTERVIEW",
  "OFFER",
  "REJECTED",
  "GHOSTED",
];

const jobSchema = z.object({
  company: z.string().trim().min(1, "Company is required").max(120),
  role: z.string().trim().min(1, "Role is required").max(140),
  ctcLpa: z.string().max(40),
  url: z.string().max(2000),
  jdSnapshotMd: z.string().max(50_000),
});

type JobFormValues = z.infer<typeof jobSchema>;

export function JobsScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);

  const {
    jobApps,
    loading,
    error,
    loadCareerCrm,
    clearError,
    createJobApp,
    updateJobStage,
    addInterviewRound,
    deleteJobApp,
  } = useCareerCrmStore();

  const [view, setView] = useState<"BOARD" | "LIST">("BOARD");
  const [addOpen, setAddOpen] = useState(false);
  const [roundModalJobId, setRoundModalJobId] = useState<string | null>(null);
  const [roundName, setRoundName] = useState("");
  const [roundNotes, setRoundNotes] = useState("");

  useEffect(() => {
    void loadCareerCrm();
  }, [loadCareerCrm]);

  const form = useForm<JobFormValues>({
    resolver: zodResolver(jobSchema),
    defaultValues: { company: "", role: "", ctcLpa: "", url: "", jdSnapshotMd: "" },
    mode: "onSubmit",
  });

  const funnel = useMemo(
    () =>
      computeJobFunnel(
        jobApps.map((j) => ({
          id: j.id,
          entity_type: "job_app",
          payload: j.payload as unknown as Record<string, unknown>,
          created_at_ms: j.createdAtMs,
          updated_at_ms: j.updatedAtMs,
          deleted_at_ms: null,
          version: 0,
          server_seq: null,
        })),
      ),
    [jobApps],
  );

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadCareerCrm}
    >
      <View style={styles.container}>
        <HeroBanner
          kicker="Job Tracker CRM"
          title={`${funnel.activeCount} Active Roles`}
          accentColor={getModuleAccent("jobs", palette.isDark).fg}
          right={
            <Pressable onPress={() => setAddOpen(true)} style={styles.heroAddBtn} hitSlop={8}>
              <Ionicons name="add" size={20} color={palette.invertedBg} />
            </Pressable>
          }
          metrics={[
            { label: "Total", value: `${funnel.total}` },
            { label: "Interview%", value: `${funnel.interviewRatePct}%` },
            { label: "Offers", value: `${funnel.byStage.OFFER}` },
          ]}
        />

        <ErrorBanner message={error} onRetry={() => void loadCareerCrm()} onDismiss={clearError} />

        <SegmentedControl<"BOARD" | "LIST">
          value={view}
          onChange={setView}
          options={[
            { value: "BOARD", label: "Pipeline Board" },
            { value: "LIST", label: "List & Rounds" },
          ]}
        />

        {jobApps.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text variant="subtitle">No Job Applications Yet</Text>
            <Text variant="muted">
              Track roles from Wishlist to Offer with CTC, JD snapshots, and interview round logs.
            </Text>
            <Button label="+ Add Role" onPress={() => setAddOpen(true)} />
          </Card>
        ) : view === "BOARD" ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.boardRow}
          >
            {STAGES.map((stage, idx) => {
              const items = jobApps.filter((j) => j.payload.stage === stage);
              const nextStage = STAGES[idx + 1];
              return (
                <View key={stage} style={styles.boardCol}>
                  <View style={styles.rowBetween}>
                    <RNText style={styles.colTitle}>{stage}</RNText>
                    <Badge label={`${items.length}`} />
                  </View>
                  {items.length === 0 ? (
                    <Card>
                      <Text variant="caption">Empty</Text>
                    </Card>
                  ) : (
                    items.map((job) => (
                      <Card key={job.id} style={styles.jobCard}>
                        <RNText style={styles.company}>{job.payload.company}</RNText>
                        <RNText style={styles.role} numberOfLines={2}>
                          {job.payload.role}
                        </RNText>
                        {job.payload.ctc_lpa ? (
                          <RNText style={styles.meta}>CTC {job.payload.ctc_lpa}</RNText>
                        ) : null}
                        <View style={styles.cardFoot}>
                          <Pressable onPress={() => setRoundModalJobId(job.id)} hitSlop={6}>
                            <RNText style={styles.inlineLink}>
                              {job.payload.interview_rounds.length} rounds
                            </RNText>
                          </Pressable>
                        </View>
                        <Select
                          value={job.payload.stage}
                          onChange={(next) => void updateJobStage(job.id, next as JobStage)}
                          options={STAGES.map((s) => ({ value: s, label: s }))}
                        />
                      </Card>
                    ))
                  )}
                </View>
              );
            })}
          </ScrollView>
        ) : (
          jobApps.map((job) => (
            <Card key={job.id} style={styles.jobCard}>
              <View style={styles.rowBetween}>
                <View style={styles.flex}>
                  <RNText style={styles.company}>{job.payload.company}</RNText>
                  <RNText style={styles.role}>{job.payload.role}</RNText>
                </View>
                <Badge label={job.payload.stage} />
              </View>
              <RNText style={styles.meta}>
                {job.payload.ctc_lpa ? `CTC ${job.payload.ctc_lpa} · ` : ""}
                {job.payload.interview_rounds.length} interview rounds
              </RNText>
              <Select
                label="Stage"
                value={job.payload.stage}
                onChange={(next) => void updateJobStage(job.id, next as JobStage)}
                options={STAGES.map((s) => ({ value: s, label: s }))}
              />
              <View style={styles.listActions}>
                <Button
                  label="+ Round"
                  size="sm"
                  variant="outline"
                  onPress={() => setRoundModalJobId(job.id)}
                />
                {job.payload.url ? (
                  <Button
                    label="Open JD"
                    size="sm"
                    variant="outline"
                    onPress={() => void Linking.openURL(job.payload.url).catch(() => {})}
                  />
                ) : null}
                <Pressable
                  onPress={() =>
                    Alert.alert(
                      "Delete Application?",
                      `Remove ${job.payload.company} — ${job.payload.role}?`,
                      [
                        { text: "Cancel", style: "cancel" },
                        {
                          text: "Delete",
                          style: "destructive",
                          onPress: () => void deleteJobApp(job.id),
                        },
                      ],
                    )
                  }
                  hitSlop={8}
                >
                  <Ionicons name="trash-outline" size={18} color={palette.danger} />
                </Pressable>
              </View>
            </Card>
          ))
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
            <Text variant="subtitle">Add Job Application</Text>
            <Button
              label="Save"
              size="sm"
              onPress={() =>
                void form.handleSubmit(async (v) => {
                  await createJobApp({
                    company: v.company,
                    role: v.role,
                    ctcLpa: v.ctcLpa,
                    url: v.url,
                    jdSnapshotMd: v.jdSnapshotMd,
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
              name="company"
              render={({ field }) => (
                <Input
                  label="Company"
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder="e.g. Linear, Stripe"
                  error={form.formState.errors.company?.message}
                />
              )}
            />
            <Controller
              control={form.control}
              name="role"
              render={({ field }) => (
                <Input
                  label="Role"
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder="e.g. Senior Product Engineer"
                  error={form.formState.errors.role?.message}
                />
              )}
            />
            <Controller
              control={form.control}
              name="ctcLpa"
              render={({ field }) => (
                <Input
                  label="CTC / Compensation"
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder="e.g. 32 LPA"
                />
              )}
            />
            <Controller
              control={form.control}
              name="url"
              render={({ field }) => (
                <Input
                  label="Job URL"
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder="https://..."
                  autoCapitalize="none"
                />
              )}
            />
            <Controller
              control={form.control}
              name="jdSnapshotMd"
              render={({ field }) => (
                <Input
                  label="Offline JD Snapshot"
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder="Paste JD highlights..."
                  multiline
                />
              )}
            />
          </ScrollView>
        </ModalSafeArea>
      </Modal>

      <Modal
        visible={roundModalJobId !== null}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setRoundModalJobId(null)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setRoundModalJobId(null)} hitSlop={8}>
              <Text variant="muted">Cancel</Text>
            </Pressable>
            <Text variant="subtitle">Log Interview Round</Text>
            <Button
              label="Save"
              size="sm"
              onPress={() => {
                if (!roundModalJobId || !roundName.trim()) return;
                void addInterviewRound(roundModalJobId, {
                  round_name: roundName.trim(),
                  round_date: toDateString(),
                  notes: roundNotes.trim(),
                  outcome: "PENDING",
                });
                setRoundName("");
                setRoundNotes("");
                setRoundModalJobId(null);
              }}
            />
          </View>
          <View style={styles.modalBody}>
            <SectionLabel label="Round Details" />
            <TextInput
              value={roundName}
              onChangeText={setRoundName}
              placeholder="e.g. System Design Round 2"
              placeholderTextColor={palette.fgSubtle}
              style={styles.textInput}
            />
            <TextInput
              value={roundNotes}
              onChangeText={setRoundNotes}
              placeholder="Interviewer questions & notes..."
              placeholderTextColor={palette.fgSubtle}
              multiline
              style={[styles.textInput, { minHeight: 110, paddingTop: 10 }]}
            />
          </View>
        </ModalSafeArea>
      </Modal>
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
      backgroundColor: palette.invertedFg,
      alignItems: "center",
      justifyContent: "center",
    },
    emptyCard: { gap: 10, alignItems: "flex-start" },
    boardRow: { gap: 10, paddingRight: 8 },
    boardCol: { width: 224, gap: 8 },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    colTitle: { fontSize: 12.5, fontWeight: "800", color: palette.fg, letterSpacing: 0.4 },
    jobCard: { gap: 6 },
    company: { fontSize: 15, fontWeight: "800", color: palette.fg },
    role: { fontSize: 13.5, fontWeight: "600", color: palette.fgMuted },
    meta: { fontSize: 12, color: palette.fgSubtle, ...TABULAR_NUMS },
    cardFoot: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 4,
    },
    inlineLink: { fontSize: 12, fontWeight: "700", color: palette.accent },
    moveBtn: {
      paddingHorizontal: 8,
      paddingVertical: 4,
      borderRadius: 7,
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.borderStrong,
    },
    moveText: { fontSize: 11, fontWeight: "700", color: palette.fg },
    listActions: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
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
    textInput: {
      minHeight: 42,
      paddingHorizontal: 12,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      fontSize: 14,
      color: palette.fg,
    },
  });
