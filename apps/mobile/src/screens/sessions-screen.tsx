import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import {
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudCard,
  HudEmpty,
  HudHero,
  type TableDensity,
  type TableSort,
} from "../components/hud";
import { NavHeader, Screen, SectionLabel } from "../components/primitives";
import { Badge, Button, ErrorBanner, Text } from "../components/ui";
import { useAuthStore } from "../state/auth-store";
import { useXpStore } from "../state/xp-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

function formatDate(ms: number): string {
  return new Date(ms).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function SessionsScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const {
    sessions,
    loading,
    apiError,
    clearError,
    loadSessions,
    revokeSession,
    revokeOtherSessions,
  } = useAuthStore();
  const { summary: xpSummary, loadXp } = useXpStore();
  const router = useRouter();

  const [activeTarget, setActiveTarget] = useState<string | null>(null);
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [density, setDensity] = useState<TableDensity>("comfortable");
  const [sort, setSort] = useState<TableSort>({ key: "created", dir: "desc" });

  const accent = getModuleAccent("today", palette.isDark).fg;

  useEffect(() => {
    clearError();
    void loadSessions();
    void loadXp();
  }, [clearError, loadSessions, loadXp]);

  const otherCount = sessions.filter((s) => !s.is_current).length;

  const sortedSessions = useMemo(() => {
    const copy = [...sessions];
    copy.sort((a, b) => {
      let cmp = 0;
      if (sort.key === "id") {
        cmp = a.id.localeCompare(b.id);
      } else if (sort.key === "expires") {
        cmp = a.expires_at_ms - b.expires_at_ms;
      } else {
        cmp = a.created_at_ms - b.created_at_ms;
      }
      return sort.dir === "asc" ? cmp : -cmp;
    });
    return copy;
  }, [sessions, sort]);

  const sessionColumns = useMemo<DataColumn<(typeof sessions)[number]>[]>(
    () => [
      {
        key: "id",
        label: "Session",
        sortable: true,
        render: (s) => (
          <CellText mono color={s.is_current ? accent : undefined}>
            {s.id.slice(0, 8)}
            {s.is_current ? " ★" : ""}
          </CellText>
        ),
      },
      {
        key: "created",
        label: "Signed In",
        width: 105,
        sortable: true,
        render: (s) => (
          <CellText muted mono>
            {formatDate(s.created_at_ms)}
          </CellText>
        ),
      },
      {
        key: "expires",
        label: "Expires",
        width: 105,
        align: "right",
        sortable: true,
        render: (s) => (
          <CellText muted mono>
            {formatDate(s.expires_at_ms)}
          </CellText>
        ),
      },
    ],
    [accent],
  );

  async function handleRevokeSession(id: string) {
    setActiveTarget(id);
    try {
      await revokeSession(id);
    } finally {
      setActiveTarget(null);
    }
  }

  async function handleRevokeOthers() {
    setActiveTarget("others");
    try {
      await revokeOtherSessions();
    } finally {
      setActiveTarget(null);
    }
  }

  function confirmRevokeSession(id: string, isCurrent: boolean) {
    Alert.alert(
      isCurrent ? "Sign Out This Device?" : "Revoke Session?",
      isCurrent
        ? "You will be signed out and returned to the Welcome screen."
        : "This device will be signed out immediately.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Revoke", style: "destructive", onPress: () => void handleRevokeSession(id) },
      ],
    );
  }

  function confirmRevokeOthers() {
    Alert.alert(
      `Sign Out ${otherCount} Other Device${otherCount > 1 ? "s" : ""}?`,
      "All other active sessions will be terminated.",
      [
        { text: "Cancel", style: "cancel" },
        { text: "Sign Out All", style: "destructive", onPress: () => void handleRevokeOthers() },
      ],
    );
  }

  return (
    <Screen
      refreshing={loading}
      onRefresh={() => void loadSessions()}
      header={
        <NavHeader
          title="Active Sessions"
          onBack={() => {
            clearError();
            router.back();
          }}
        />
      }
    >
      <HudHero
        kicker="Account Security"
        title="Signed-in Devices"
        summary={xpSummary}
        accent={accent}
        stats={[
          { label: "Active", value: `${sessions.length}`, color: accent },
          { label: "Other Devices", value: `${otherCount}` },
        ]}
      />

      <ErrorBanner message={apiError} onDismiss={clearError} />

      <ChipRow<"cards" | "table">
        value={viewMode}
        onChange={setViewMode}
        accent={accent}
        options={[
          { value: "cards", label: `Cards (${sessions.length})` },
          { value: "table", label: "Table View" },
        ]}
      />

      <SectionLabel label={`${sessions.length} Active`} />

      {sessions.length === 0 ? (
        <HudEmpty
          icon="phone-portrait-outline"
          title={loading ? "Loading sessions..." : "No active sessions"}
          hint="Active signed-in devices will appear here."
        />
      ) : viewMode === "table" ? (
        <DataTable
          title="Device Sessions"
          rows={sortedSessions}
          columns={sessionColumns}
          rowKey={(item) => item.id}
          density={density}
          onDensityChange={setDensity}
          sort={sort}
          onSortChange={setSort}
          onRowPress={(item) => confirmRevokeSession(item.id, item.is_current)}
        />
      ) : (
        sortedSessions.map((item) => (
          <HudCard key={item.id} accent={item.is_current ? accent : undefined}>
            <View style={styles.rowHeader}>
              <View style={styles.rowInfo}>
                <Text variant="subtitle">Session {item.id.slice(0, 8)}</Text>
                <Text variant="muted" style={TABULAR_NUMS}>
                  Signed in {formatDate(item.created_at_ms)}
                </Text>
                <Text variant="caption" style={TABULAR_NUMS}>
                  Expires {formatDate(item.expires_at_ms)}
                </Text>
              </View>
              {item.is_current ? <Badge label="Current" tone="accent" /> : null}
            </View>
            <Button
              label={
                activeTarget === item.id
                  ? "Revoking..."
                  : item.is_current
                    ? "Sign Out This Device"
                    : "Revoke Session"
              }
              variant={item.is_current ? "danger" : "outline"}
              size="sm"
              loading={activeTarget === item.id}
              disabled={loading}
              onPress={() => confirmRevokeSession(item.id, item.is_current)}
            />
          </HudCard>
        ))
      )}

      {otherCount > 0 ? (
        <Button
          label={
            activeTarget === "others"
              ? "Revoking..."
              : `Sign Out ${otherCount} Other Device${otherCount > 1 ? "s" : ""}`
          }
          variant="danger"
          loading={activeTarget === "others"}
          disabled={loading}
          onPress={confirmRevokeOthers}
        />
      ) : null}
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    intro: { gap: 4 },
    rowHeader: {
      flexDirection: "row",
      alignItems: "flex-start",
      justifyContent: "space-between",
      gap: 12,
    },
    rowInfo: { flex: 1, gap: 2 },
    errorBanner: {
      backgroundColor: palette.dangerSurface,
      borderWidth: 1,
      borderColor: palette.danger,
      borderRadius: 10,
      padding: 12,
    },
    errorBannerText: { color: palette.danger, fontSize: 13, fontWeight: "500" },
  });
