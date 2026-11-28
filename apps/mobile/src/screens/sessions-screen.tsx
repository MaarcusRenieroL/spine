import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, StyleSheet, View } from "react-native";
import { NavHeader, Screen, SectionLabel } from "../components/primitives";
import { Badge, Button, Card, ErrorBanner, Text } from "../components/ui";
import { useAuthStore } from "../state/auth-store";
import { useThemedStyles } from "../theme/bw";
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
  const router = useRouter();

  const [activeTarget, setActiveTarget] = useState<string | null>(null);

  useEffect(() => {
    clearError();
    void loadSessions();
  }, [clearError, loadSessions]);

  const otherCount = sessions.filter((s) => !s.is_current).length;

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
      <View style={styles.intro}>
        <Text variant="title">Signed-in devices</Text>
        <Text variant="muted">
          Review active sessions for your Spine account and revoke any device you no longer use.
        </Text>
      </View>

      <ErrorBanner message={apiError} onDismiss={clearError} />

      <SectionLabel label={`${sessions.length} Active`} />

      {sessions.length === 0 ? (
        <Card>
          <Text variant="muted">
            {loading ? "Loading sessions..." : "No active sessions found."}
          </Text>
        </Card>
      ) : (
        sessions.map((item) => (
          <Card key={item.id}>
            <View style={styles.rowHeader}>
              <View style={styles.rowInfo}>
                <Text variant="subtitle">Session {item.id.slice(0, 8)}</Text>
                <Text variant="muted">Signed in {formatDate(item.created_at_ms)}</Text>
                <Text variant="caption">Expires {formatDate(item.expires_at_ms)}</Text>
              </View>
              {item.is_current ? <Badge label="Current" /> : null}
            </View>
            <Button
              label={
                activeTarget === item.id
                  ? "Revoking..."
                  : item.is_current
                    ? "Sign Out This Device"
                    : "Revoke Session"
              }
              variant="outline"
              size="sm"
              loading={activeTarget === item.id}
              disabled={loading}
              onPress={() => confirmRevokeSession(item.id, item.is_current)}
            />
          </Card>
        ))
      )}

      {otherCount > 0 ? (
        <Button
          label={
            activeTarget === "others"
              ? "Revoking..."
              : `Sign Out ${otherCount} Other Device${otherCount > 1 ? "s" : ""}`
          }
          variant="outline"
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
