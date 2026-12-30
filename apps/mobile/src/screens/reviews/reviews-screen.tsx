import { Ionicons } from "@expo/vector-icons";
import type { ReviewPeriod } from "@spine/types";
import { useEffect, useMemo, useState } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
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
  StatTile,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { RichMarkdownView } from "../../components/knowledge/rich-markdown-view";
import { Screen, SectionLabel } from "../../components/primitives";
import { Badge, Button, ErrorBanner } from "../../components/ui";
import { useCareerCrmStore } from "../../state/career-crm-store";
import { useXpStore } from "../../state/xp-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type PeriodFilter = "ALL" | ReviewPeriod;

const PERIOD_FILTERS: readonly { value: PeriodFilter; label: string }[] = [
  { value: "ALL", label: "All" },
  { value: "WEEKLY", label: "Weekly" },
  { value: "MONTHLY", label: "Monthly" },
  { value: "YEARLY", label: "Yearly" },
];

export function ReviewsScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const reviewsAccent = getModuleAccent("reviews", palette.isDark).fg;

  const {
    reviews,
    loading,
    saving,
    error,
    loadCareerCrm,
    clearError,
    generateReview,
    saveReviewToJournal,
    deleteReview,
  } = useCareerCrmStore();
  const { summary: xpSummary, loadXp } = useXpStore();

  const [genPeriod, setGenPeriod] = useState<ReviewPeriod | null>(null);
  const [periodFilter, setPeriodFilter] = useState<PeriodFilter>("ALL");
  const [density, setDensity] = useState<TableDensity>("comfortable");
  const [sort, setSort] = useState<TableSort>({ key: "start_date", dir: "desc" });
  const [selectedReviewId, setSelectedReviewId] = useState<string | null>(null);

  useEffect(() => {
    void loadCareerCrm();
    void loadXp();
  }, [loadCareerCrm, loadXp]);

  const latest = reviews[0] ?? null;

  const filteredReviews = useMemo(() => {
    const base =
      periodFilter === "ALL" ? reviews : reviews.filter((r) => r.payload.period === periodFilter);
    return [...base].sort((a, b) => {
      let cmp = 0;
      if (sort.key === "tasks") {
        cmp = a.payload.tasks_completed - b.payload.tasks_completed;
      } else if (sort.key === "focus") {
        cmp = a.payload.focus_mins - b.payload.focus_mins;
      } else if (sort.key === "period") {
        cmp = a.payload.period.localeCompare(b.payload.period);
      } else {
        cmp = a.payload.start_date.localeCompare(b.payload.start_date);
      }
      return sort.dir === "asc" ? cmp : -cmp;
    });
  }, [reviews, periodFilter, sort]);

  const selectedReview = useMemo(
    () => reviews.find((r) => r.id === selectedReviewId) ?? null,
    [reviews, selectedReviewId],
  );

  type ReviewRow = (typeof reviews)[number];
  const columns: DataColumn<ReviewRow>[] = [
    {
      key: "start_date",
      label: "Period",
      sortable: true,
      render: (r) => <CellText>{r.payload.period_label}</CellText>,
    },
    {
      key: "period",
      label: "Type",
      width: 72,
      sortable: true,
      render: (r) => <CellText muted>{r.payload.period}</CellText>,
    },
    {
      key: "tasks",
      label: "Tasks",
      width: 56,
      align: "right",
      sortable: true,
      render: (r) => <CellText mono>{r.payload.tasks_completed}</CellText>,
    },
    {
      key: "focus",
      label: "Focus",
      width: 64,
      align: "right",
      sortable: true,
      render: (r) => (
        <CellText mono color={reviewsAccent}>
          {r.payload.focus_mins}m
        </CellText>
      ),
    },
  ];

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={() => {
        void loadCareerCrm();
        void loadXp();
      }}
    >
      <View style={styles.container}>
        <HudHero
          kicker="Reviews & Analytics"
          title={`${reviews.length} Scorecards`}
          summary={xpSummary}
          accent={reviewsAccent}
          stats={[
            {
              label: "Tasks",
              value: latest ? `${latest.payload.tasks_completed}` : "0",
              color: reviewsAccent,
            },
            { label: "Habits", value: latest ? `${latest.payload.habits_checkins}` : "0" },
            { label: "Focus", value: latest ? `${latest.payload.focus_mins}m` : "0m" },
          ]}
        />

        <ErrorBanner message={error} onRetry={() => void loadCareerCrm()} onDismiss={clearError} />

        <SectionLabel label="Generate Cross-Module Scorecard" />
        <View style={styles.genRow}>
          <View style={styles.flex}>
            <Button
              label="+ Weekly"
              size="sm"
              variant="outline"
              loading={genPeriod === "WEEKLY"}
              disabled={saving}
              onPress={() => {
                setGenPeriod("WEEKLY");
                void generateReview("WEEKLY").finally(() => setGenPeriod(null));
              }}
            />
          </View>
          <View style={styles.flex}>
            <Button
              label="+ Monthly"
              size="sm"
              variant="outline"
              loading={genPeriod === "MONTHLY"}
              disabled={saving}
              onPress={() => {
                setGenPeriod("MONTHLY");
                void generateReview("MONTHLY").finally(() => setGenPeriod(null));
              }}
            />
          </View>
          <View style={styles.flex}>
            <Button
              label="+ Yearly"
              size="sm"
              variant="outline"
              loading={genPeriod === "YEARLY"}
              disabled={saving}
              onPress={() => {
                setGenPeriod("YEARLY");
                void generateReview("YEARLY").finally(() => setGenPeriod(null));
              }}
            />
          </View>
        </View>

        <ChipRow
          options={PERIOD_FILTERS}
          value={periodFilter}
          onChange={setPeriodFilter}
          accent={reviewsAccent}
        />

        {reviews.length === 0 ? (
          <HudEmpty
            icon="analytics-outline"
            title="No Scorecards Yet"
            hint="Tap + Weekly above to aggregate Tasks, Habits, Focus, Workouts, Journal, and Jobs."
            action={
              <Button
                label="Generate Weekly"
                variant="accent"
                loading={genPeriod === "WEEKLY"}
                disabled={saving}
                onPress={() => {
                  setGenPeriod("WEEKLY");
                  void generateReview("WEEKLY").finally(() => setGenPeriod(null));
                }}
              />
            }
          />
        ) : (
          <>
            <DataTable
              title="Scorecard History"
              rows={filteredReviews}
              columns={columns}
              rowKey={(r) => r.id}
              onRowPress={(r) => setSelectedReviewId(r.id)}
              density={density}
              onDensityChange={setDensity}
              sort={sort}
              onSortChange={setSort}
              emptyLabel="No scorecards match this period."
            />

            <SectionLabel label="Scorecards" />
            {filteredReviews.map((rev) => (
              <HudCard key={rev.id} accent={reviewsAccent}>
                <View style={styles.rowBetween}>
                  <View style={styles.flex}>
                    <RNText style={styles.title}>{rev.payload.period_label}</RNText>
                    <RNText style={styles.meta}>
                      {rev.payload.start_date} → {rev.payload.end_date}
                    </RNText>
                  </View>
                  <Badge
                    label={rev.payload.saved_to_journal ? "In Journal" : rev.payload.period}
                    inverted={rev.payload.saved_to_journal}
                  />
                </View>

                <View style={styles.statsGrid}>
                  <StatTile
                    icon="checkbox-outline"
                    label="Tasks"
                    value={`${rev.payload.tasks_completed}`}
                    color={reviewsAccent}
                  />
                  <StatTile
                    icon="flame-outline"
                    label="Habits"
                    value={`${rev.payload.habits_checkins}`}
                  />
                  <StatTile
                    icon="timer-outline"
                    label="Focus"
                    value={`${rev.payload.focus_mins}m`}
                  />
                </View>

                <View style={styles.statsGrid}>
                  <StatTile
                    icon="barbell-outline"
                    label="Workouts"
                    value={`${rev.payload.workouts_count}`}
                  />
                  <StatTile
                    icon="book-outline"
                    label="Journal"
                    value={`${rev.payload.journal_entries}`}
                  />
                  <StatTile
                    icon="briefcase-outline"
                    label="Jobs"
                    value={`${rev.payload.jobs_applied}`}
                  />
                </View>

                <RichMarkdownView markdown={rev.payload.summary_md} />

                <View style={styles.actions}>
                  {!rev.payload.saved_to_journal ? (
                    <Button
                      label="Save to Journal"
                      size="sm"
                      variant="accent"
                      onPress={() => void saveReviewToJournal(rev.id)}
                    />
                  ) : null}
                  <Pressable onPress={() => void deleteReview(rev.id)} hitSlop={8}>
                    <Ionicons name="trash-outline" size={18} color={palette.danger} />
                  </Pressable>
                </View>
              </HudCard>
            ))}
          </>
        )}
      </View>

      <BottomSheet
        visible={selectedReview !== null}
        tall
        title={selectedReview?.payload.period_label ?? "Scorecard"}
        subtitle={
          selectedReview
            ? `${selectedReview.payload.start_date} → ${selectedReview.payload.end_date}`
            : undefined
        }
        onClose={() => setSelectedReviewId(null)}
        footer={
          selectedReview && !selectedReview.payload.saved_to_journal ? (
            <Button
              label="Save to Journal"
              variant="accent"
              onPress={() => {
                void saveReviewToJournal(selectedReview.id);
                setSelectedReviewId(null);
              }}
            />
          ) : undefined
        }
      >
        {selectedReview ? (
          <>
            <View style={styles.statsGrid}>
              <StatTile
                icon="checkbox-outline"
                label="Tasks"
                value={`${selectedReview.payload.tasks_completed}`}
                color={reviewsAccent}
              />
              <StatTile
                icon="flame-outline"
                label="Habits"
                value={`${selectedReview.payload.habits_checkins}`}
              />
              <StatTile
                icon="timer-outline"
                label="Focus"
                value={`${selectedReview.payload.focus_mins}m`}
              />
            </View>
            <View style={styles.statsGrid}>
              <StatTile
                icon="barbell-outline"
                label="Workouts"
                value={`${selectedReview.payload.workouts_count}`}
              />
              <StatTile
                icon="book-outline"
                label="Journal"
                value={`${selectedReview.payload.journal_entries}`}
              />
              <StatTile
                icon="briefcase-outline"
                label="Jobs"
                value={`${selectedReview.payload.jobs_applied}`}
              />
            </View>
            <RichMarkdownView markdown={selectedReview.payload.summary_md} />
          </>
        ) : null}
      </BottomSheet>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    container: { gap: 14 },
    genRow: { flexDirection: "row", gap: 8 },
    statsGrid: { flexDirection: "row", gap: 8 },
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    title: { fontSize: 15.5, fontWeight: "800", color: palette.fg },
    meta: { fontSize: 12, color: palette.fgMuted, ...TABULAR_NUMS },
    actions: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 4 },
  });
