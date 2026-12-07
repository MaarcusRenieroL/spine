import { Ionicons } from "@expo/vector-icons";
import { useEffect } from "react";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { BOTTOM_DOCK_CLEARANCE } from "../../components/bottom-tab-bar";
import { RichMarkdownView } from "../../components/knowledge/rich-markdown-view";
import { Screen, SectionLabel } from "../../components/primitives";
import { Badge, Button, Card, ErrorBanner, HeroBanner, Text } from "../../components/ui";
import { useAlertStore } from "../../state/alert-store";
import { useCareerCrmStore } from "../../state/career-crm-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

export function ReviewsScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);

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

  useEffect(() => {
    void loadCareerCrm();
  }, [loadCareerCrm]);

  const latest = reviews[0] ?? null;

  return (
    <Screen
      contentStyle={{ paddingBottom: BOTTOM_DOCK_CLEARANCE }}
      refreshing={loading}
      onRefresh={loadCareerCrm}
    >
      <View style={styles.container}>
        <HeroBanner
          kicker="Reviews & Analytics"
          title={`${reviews.length} Scorecards`}
          metrics={[
            { label: "Tasks", value: latest ? `${latest.payload.tasks_completed}` : "0" },
            { label: "Habits", value: latest ? `${latest.payload.habits_checkins}` : "0" },
            { label: "Focus", value: latest ? `${latest.payload.focus_mins}m` : "0m" },
          ]}
        />

        <ErrorBanner message={error} onRetry={() => void loadCareerCrm()} onDismiss={clearError} />

        <SectionLabel label="Generate Cross-Module Scorecard" />
        <View style={styles.genRow}>
          <Button
            label="+ Weekly"
            size="sm"
            loading={saving}
            onPress={() => void generateReview("WEEKLY")}
          />
          <Button
            label="+ Monthly"
            size="sm"
            variant="outline"
            loading={saving}
            onPress={() => void generateReview("MONTHLY")}
          />
          <Button
            label="+ Yearly"
            size="sm"
            variant="outline"
            loading={saving}
            onPress={() => void generateReview("YEARLY")}
          />
        </View>

        <Button
          label="Test Sunday Evening Review Gate"
          size="sm"
          variant="outline"
          onPress={() =>
            void useAlertStore.getState().createAlert({
              title: "Sunday Weekly Review",
              message: "Generate your Weekly Scorecard and save it to Daily Journal.",
              severity: "HARD_BLOCK",
              required_action_type: "WEEKLY_REVIEW",
            })
          }
        />

        <SectionLabel label="Saved Scorecards" />
        {reviews.length === 0 ? (
          <Card>
            <Text variant="muted">
              Tap + Weekly above to aggregate Tasks, Habits, Focus, Workouts, Journal, and Jobs.
            </Text>
          </Card>
        ) : (
          reviews.map((rev) => (
            <Card key={rev.id} style={styles.revCard}>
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

              <RichMarkdownView markdown={rev.payload.summary_md} />

              <View style={styles.actions}>
                {!rev.payload.saved_to_journal ? (
                  <Button
                    label="Save to Journal"
                    size="sm"
                    onPress={() => void saveReviewToJournal(rev.id)}
                  />
                ) : null}
                <Pressable onPress={() => void deleteReview(rev.id)} hitSlop={8}>
                  <Ionicons name="trash-outline" size={18} color={palette.danger} />
                </Pressable>
              </View>
            </Card>
          ))
        )}
      </View>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    container: { gap: 14 },
    genRow: { flexDirection: "row", gap: 8 },
    revCard: { gap: 10 },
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
