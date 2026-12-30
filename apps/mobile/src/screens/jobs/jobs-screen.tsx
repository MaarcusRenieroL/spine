import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { computeJobFunnel, toDateString } from "@spine/core";
import type { JobInterviewRound, JobStage } from "@spine/types";
import type { JobAppPayload } from "@spine/types";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import {
  Alert,
  Linking,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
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
import { Badge, Button, ErrorBanner, Input, Select, Text } from "../../components/ui";
import { type CrmItem, useCareerCrmStore } from "../../state/career-crm-store";
import { useXpStore } from "../../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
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

type StageFilter = "ALL" | JobStage;

const STAGE_FILTER_OPTIONS: readonly { value: StageFilter; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "WISHLIST", label: "Wishlist" },
  { value: "APPLIED", label: "Applied" },
  { value: "OA", label: "OA" },
  { value: "INTERVIEW", label: "Interview" },
  { value: "OFFER", label: "Offer" },
  { value: "REJECTED", label: "Rejected" },
  { value: "GHOSTED", label: "Ghosted" },
];

function stageColor(stage: JobStage, palette: ThemePalette): string {
  switch (stage) {
    case "WISHLIST":
      return palette.fgMuted;
    case "APPLIED":
      return palette.isDark ? "#38BDF8" : "#0284C7";
    case "OA":
      return palette.isDark ? "#A78BFA" : "#7C3AED";
    case "INTERVIEW":
      return palette.warning;
    case "OFFER":
      return palette.success;
    case "REJECTED":
      return palette.danger;
    case "GHOSTED":
      return palette.fgSubtle;
  }
}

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
  const accent = getModuleAccent("jobs", palette.isDark).fg;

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
  const { summary: xpSummary, loadXp } = useXpStore();

  const [view, setView] = useState<"BOARD" | "LIST">("BOARD");
  const [stageFilter, setStageFilter] = useState<StageFilter>("ALL");
  const [density, setDensity] = useState<TableDensity>("comfortable");
  const [sort, setSort] = useState<TableSort>({ key: "company", dir: "asc" });
  const [addOpen, setAddOpen] = useState(false);
  const [detailJobId, setDetailJobId] = useState<string | null>(null);
  const [roundModalJobId, setRoundModalJobId] = useState<string | null>(null);
  const [roundName, setRoundName] = useState("");
  const [roundNotes, setRoundNotes] = useState("");

  useEffect(() => {
    void loadCareerCrm();
    void loadXp();
  }, [loadCareerCrm, loadXp]);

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

  const tableRows = useMemo(() => {
    const filtered =
      stageFilter === "ALL" ? jobApps : jobApps.filter((j) => j.payload.stage === stageFilter);
    const sorted = [...filtered];
    sorted.sort((a, b) => {
      let cmp = 0;
      if (sort.key === "company") {
        cmp = a.payload.company.localeCompare(b.payload.company);
      } else if (sort.key === "stage") {
        cmp = STAGES.indexOf(a.payload.stage) - STAGES.indexOf(b.payload.stage);
      } else if (sort.key === "rounds") {
        cmp = a.payload.interview_rounds.length - b.payload.interview_rounds.length;
      } else if (sort.key === "ctc") {
        cmp = (a.payload.ctc_lpa ?? "").localeCompare(b.payload.ctc_lpa ?? "");
      }
      return sort.dir === "asc" ? cmp : -cmp;
    });
    return sorted;
  }, [jobApps, stageFilter, sort]);

  const detailJob = useMemo(
    () => (detailJobId ? (jobApps.find((j) => j.id === detailJobId) ?? null) : null),
    [jobApps, detailJobId],
  );

  const jobColumns = useMemo<DataColumn<CrmItem<JobAppPayload>>[]>(
    () => [
      {
        key: "company",
        label: "Role",
        sortable: true,
        render: (row) => (
          <View style={styles.cellStack}>
            <CellText>{row.payload.company}</CellText>
            <RNText style={styles.cellSub} numberOfLines={1}>
              {row.payload.role}
            </RNText>
          </View>
        ),
      },
      {
        key: "stage",
        label: "Stage",
        width: 92,
        sortable: true,
        render: (row) => (
          <CellText mono color={stageColor(row.payload.stage, palette)}>
            {row.payload.stage}
          </CellText>
        ),
      },
      {
        key: "rounds",
        label: "Rnd",
        width: 48,
        align: "right",
        sortable: true,
        render: (row) => <CellText mono>{row.payload.interview_rounds.length}</CellText>,
      },
      {
        key: "ctc",
        label: "CTC",
        width: 66,
        align: "right",
        sortable: true,
        render: (row) => (
          <CellText mono muted>
            {row.payload.ctc_lpa || "—"}
          </CellText>
        ),
      },
    ],
    [palette, styles.cellStack, styles.cellSub],
  );

  const roundColumns = useMemo<DataColumn<JobInterviewRound>[]>(
    () => [
      {
        key: "name",
        label: "Round",
        render: (r) => (
          <View style={styles.cellStack}>
            <CellText>{r.round_name}</CellText>
            {r.notes ? (
              <RNText style={styles.cellSub} numberOfLines={1}>
                {r.notes}
              </RNText>
            ) : null}
          </View>
        ),
      },
      {
        key: "date",
        label: "Date",
        width: 94,
        render: (r) => (
          <CellText mono muted>
            {r.round_date}
          </CellText>
        ),
      },
      {
        key: "outcome",
        label: "Status",
        width: 78,
        align: "right",
        render: (r) => <CellText mono>{r.outcome}</CellText>,
      },
    ],
    [styles.cellStack, styles.cellSub],
  );

  const submitJob = form.handleSubmit(async (v) => {
    await createJobApp({
      company: v.company,
      role: v.role,
      ctcLpa: v.ctcLpa,
      url: v.url,
      jdSnapshotMd: v.jdSnapshotMd,
    });
    form.reset();
    setAddOpen(false);
  });

  function submitRound() {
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
  }

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadCareerCrm}
    >
      <View style={styles.container}>
        <HudHero
          kicker="Job Tracker CRM"
          title={`${funnel.activeCount} Active Roles`}
          summary={xpSummary}
          accent={accent}
          right={
            <Pressable
              onPress={() => setAddOpen(true)}
              style={[styles.heroAddBtn, { backgroundColor: accent }]}
              hitSlop={8}
              accessibilityLabel="Add job application"
            >
              <Ionicons name="add" size={20} color={palette.accentFg} />
            </Pressable>
          }
          stats={[
            { label: "Total", value: `${funnel.total}` },
            { label: "Interview%", value: `${funnel.interviewRatePct}%`, color: accent },
            {
              label: "Offers",
              value: `${funnel.byStage.OFFER}`,
              color: funnel.byStage.OFFER > 0 ? palette.success : undefined,
            },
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
          <HudEmpty
            icon="briefcase-outline"
            title="No Job Applications Yet"
            hint="Track roles from Wishlist to Offer with CTC, JD snapshots, and interview round logs."
            action={<Button label="+ Add Role" variant="accent" onPress={() => setAddOpen(true)} />}
          />
        ) : view === "BOARD" ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.boardRow}
          >
            {STAGES.map((stage) => {
              const items = jobApps.filter((j) => j.payload.stage === stage);
              const rail = stageColor(stage, palette);
              return (
                <View key={stage} style={styles.boardCol}>
                  <View style={styles.rowBetween}>
                    <View style={styles.colTitleRow}>
                      <View style={[styles.stageDot, { backgroundColor: rail }]} />
                      <RNText style={styles.colTitle}>{stage}</RNText>
                    </View>
                    <Badge label={`${items.length}`} />
                  </View>
                  {items.length === 0 ? (
                    <HudCard>
                      <Text variant="caption">Empty</Text>
                    </HudCard>
                  ) : (
                    items.map((job) => (
                      <HudCard
                        key={job.id}
                        accent={rail}
                        onPress={() => setDetailJobId(job.id)}
                        style={styles.jobCard}
                      >
                        <RNText style={styles.company}>{job.payload.company}</RNText>
                        <RNText style={styles.role} numberOfLines={2}>
                          {job.payload.role}
                        </RNText>
                        {job.payload.ctc_lpa ? (
                          <RNText style={styles.meta}>CTC {job.payload.ctc_lpa}</RNText>
                        ) : null}
                        <View style={styles.cardFoot}>
                          <Pressable onPress={() => setRoundModalJobId(job.id)} hitSlop={6}>
                            <RNText style={[styles.inlineLink, { color: accent }]}>
                              {job.payload.interview_rounds.length} rounds
                            </RNText>
                          </Pressable>
                        </View>
                        <Select
                          value={job.payload.stage}
                          onChange={(next) => void updateJobStage(job.id, next as JobStage)}
                          options={STAGES.map((s) => ({ value: s, label: s }))}
                        />
                      </HudCard>
                    ))
                  )}
                </View>
              );
            })}
          </ScrollView>
        ) : (
          <View style={styles.listStack}>
            <ChipRow
              options={STAGE_FILTER_OPTIONS}
              value={stageFilter}
              onChange={setStageFilter}
              accent={accent}
            />
            <DataTable
              title="Applications"
              rows={tableRows}
              columns={jobColumns}
              rowKey={(r) => r.id}
              density={density}
              onDensityChange={setDensity}
              sort={sort}
              onSortChange={setSort}
              onRowPress={(job) => setDetailJobId(job.id)}
              emptyLabel="No roles in this stage."
            />
          </View>
        )}
      </View>

      <BottomSheet
        visible={addOpen}
        title="Add Job Application"
        subtitle="Track role, compensation & JD snapshot"
        onClose={() => setAddOpen(false)}
        tall
        footer={<Button label="Save Role" variant="accent" onPress={() => void submitJob()} />}
      >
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
      </BottomSheet>

      <BottomSheet
        visible={roundModalJobId !== null}
        title="Log Interview Round"
        subtitle="Record round name, date & interviewer notes"
        onClose={() => setRoundModalJobId(null)}
        footer={<Button label="Save Round" variant="accent" onPress={submitRound} />}
      >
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
      </BottomSheet>

      <BottomSheet
        visible={detailJob !== null}
        title={detailJob?.payload.company ?? "Role Details"}
        subtitle={detailJob?.payload.role}
        onClose={() => setDetailJobId(null)}
        tall
        footer={
          detailJob ? (
            <View style={styles.detailFooter}>
              <View style={styles.flex}>
                <Button
                  label="+ Log Round"
                  variant="accent"
                  onPress={() => {
                    const id = detailJob.id;
                    setDetailJobId(null);
                    setRoundModalJobId(id);
                  }}
                />
              </View>
              {detailJob.payload.url ? (
                <Button
                  label="Open JD"
                  variant="outline"
                  onPress={() => void Linking.openURL(detailJob.payload.url).catch(() => {})}
                />
              ) : null}
              <Button
                label="Delete"
                variant="danger"
                onPress={() =>
                  Alert.alert(
                    "Delete Application?",
                    `Remove ${detailJob.payload.company} — ${detailJob.payload.role}?`,
                    [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Delete",
                        style: "destructive",
                        onPress: () => {
                          void deleteJobApp(detailJob.id);
                          setDetailJobId(null);
                        },
                      },
                    ],
                  )
                }
              />
            </View>
          ) : undefined
        }
      >
        {detailJob ? (
          <View style={styles.listStack}>
            <HudCard accent={stageColor(detailJob.payload.stage, palette)}>
              <View style={styles.rowBetween}>
                <RNText style={styles.meta}>
                  {detailJob.payload.ctc_lpa ? `CTC ${detailJob.payload.ctc_lpa}` : "No CTC set"}
                </RNText>
                <Badge label={detailJob.payload.stage} />
              </View>
              <Select
                label="Pipeline Stage"
                value={detailJob.payload.stage}
                onChange={(next) => void updateJobStage(detailJob.id, next as JobStage)}
                options={STAGES.map((s) => ({ value: s, label: s }))}
              />
            </HudCard>

            <DataTable
              title="Interview Rounds"
              rows={detailJob.payload.interview_rounds}
              columns={roundColumns}
              rowKey={(r) => r.id}
              density="compact"
              emptyLabel="No rounds logged yet."
            />
          </View>
        ) : null}
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    container: { gap: 14 },
    listStack: { gap: 12 },
    heroAddBtn: {
      width: 34,
      height: 34,
      borderRadius: 17,
      alignItems: "center",
      justifyContent: "center",
    },
    boardRow: { gap: 10, paddingRight: 8 },
    boardCol: { width: 224, gap: 8 },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    colTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    stageDot: { width: 8, height: 8, borderRadius: 4 },
    colTitle: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      fontWeight: "800",
      color: palette.fg,
      letterSpacing: 0.6,
    },
    jobCard: { gap: 6 },
    company: { fontSize: 15, fontWeight: "800", color: palette.fg },
    role: { fontSize: 13.5, fontWeight: "600", color: palette.fgMuted },
    meta: { fontSize: 12, color: palette.fgSubtle, ...TABULAR_NUMS },
    cardFoot: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 2,
    },
    inlineLink: { fontSize: 12, fontWeight: "700" },
    cellStack: { gap: 1 },
    cellSub: { fontSize: 11.5, color: palette.fgMuted },
    detailFooter: { flexDirection: "row", gap: 8, alignItems: "center" },
    textInput: {
      minHeight: 42,
      paddingHorizontal: 12,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      fontSize: 14,
      color: palette.fg,
    },
  });
