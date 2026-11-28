import type { SyncConflictResolution } from "@spine/core";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Text as RNText, StyleSheet, View } from "react-native";
import { NavHeader, Screen } from "../components/primitives";
import { Badge, Button, Card, ErrorBanner, Text } from "../components/ui";
import { useSyncStore } from "../state/sync-store";
import { MONO_FONT, useThemedStyles } from "../theme/bw";
import type { ThemePalette } from "../theme/themes";

function formatTimestamp(ms: number): string {
  return new Date(ms).toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatSnapshot(raw: string | null): string {
  if (!raw) return "—";
  try {
    const value = JSON.parse(raw) as unknown;
    if (typeof value === "string") return value;
    return JSON.stringify(value, null, 2);
  } catch {
    return raw;
  }
}

function isEncryptedEntity(entityType: string): boolean {
  return entityType.startsWith("vault_");
}

export function SyncConflictsScreen() {
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { conflicts, conflictsLoading, lastError, loadConflicts, resolveConflict } = useSyncStore();

  const [activeAction, setActiveAction] = useState<string | null>(null);

  useEffect(() => {
    void loadConflicts();
  }, [loadConflicts]);

  async function handleResolve(conflictId: string, strategy: SyncConflictResolution) {
    setActiveAction(`${conflictId}:${strategy}`);
    try {
      await resolveConflict(conflictId, strategy);
    } finally {
      setActiveAction(null);
    }
  }

  function confirmResolve(conflictId: string, strategy: SyncConflictResolution) {
    const label =
      strategy === "keep-server"
        ? "Keep Server Version (discard local edits)"
        : "Keep My Local Version (overwrite server)";
    Alert.alert("Resolve Conflict?", `Are you sure you want to ${label}?`, [
      { text: "Cancel", style: "cancel" },
      {
        text: "Confirm",
        style: "destructive",
        onPress: () => void handleResolve(conflictId, strategy),
      },
    ]);
  }

  return (
    <Screen
      refreshing={conflictsLoading}
      onRefresh={() => void loadConflicts()}
      header={<NavHeader title="Sync Conflicts" onBack={() => router.back()} />}
    >
      <Card>
        <Text variant="subtitle">Review before discarding an edit</Text>
        <Text variant="muted">
          A conflict means the same record changed on another device. The server version is already
          stored locally. Keep it, restore your local version, or merge plaintext fields.
        </Text>
        <Text variant="muted">
          Encrypted Vault records are opaque ciphertext, so merging them is equivalent to keeping
          local values. Choose one side deliberately.
        </Text>
      </Card>

      <ErrorBanner message={lastError} />

      {conflictsLoading ? (
        <Card>
          <Text variant="muted">Loading conflicts...</Text>
        </Card>
      ) : conflicts.length === 0 ? (
        <Card>
          <Text variant="subtitle">No unresolved conflicts</Text>
          <Text variant="muted">
            Every synced record currently agrees with the server. Conflicts appear here after a
            conflicting edit is detected.
          </Text>
          <Button label="Refresh" variant="outline" onPress={() => void loadConflicts()} />
        </Card>
      ) : (
        conflicts.map((conflict) => {
          const encrypted = isEncryptedEntity(conflict.entity_type);
          return (
            <Card key={conflict.id}>
              <View style={styles.rowBetween}>
                <Text variant="subtitle">{conflict.entity_type}</Text>
                <Badge label={conflict.field_name === "*" ? "Whole item" : conflict.field_name} />
              </View>
              <Text variant="muted">
                Detected {formatTimestamp(conflict.detected_at_ms)}
                {conflict.server_version !== null
                  ? ` · server version ${conflict.server_version}`
                  : ""}
              </Text>
              <Text style={styles.entityId}>{conflict.entity_id}</Text>

              <View style={styles.snapshotBlock}>
                <Text variant="muted">Your local value</Text>
                <RNText style={styles.snapshotText}>
                  {formatSnapshot(conflict.local_value_json)}
                </RNText>
              </View>
              <View style={styles.snapshotBlock}>
                <Text variant="muted">Server value</Text>
                <RNText style={styles.snapshotText}>
                  {formatSnapshot(conflict.server_value_json)}
                </RNText>
              </View>

              {encrypted ? (
                <Text variant="muted">
                  Encrypted record: merging cannot combine secret fields. Keep one complete version.
                </Text>
              ) : null}

              <Button
                label="Keep Server Version"
                variant="outline"
                loading={activeAction === `${conflict.id}:keep-server`}
                disabled={activeAction !== null}
                onPress={() => confirmResolve(conflict.id, "keep-server")}
              />
              <Button
                label="Keep My Local Version"
                loading={activeAction === `${conflict.id}:keep-local`}
                disabled={activeAction !== null}
                onPress={() => confirmResolve(conflict.id, "keep-local")}
              />
              <Button
                label={encrypted ? "Merge (Local Wins)" : "Merge Fields"}
                variant="ghost"
                loading={activeAction === `${conflict.id}:merge`}
                disabled={activeAction !== null}
                onPress={() => void handleResolve(conflict.id, "merge")}
              />
            </Card>
          );
        })
      )}
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    rowBetween: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    entityId: { color: palette.fgMuted, fontSize: 11.5, fontFamily: MONO_FONT },
    snapshotBlock: { gap: 4 },
    snapshotText: {
      color: palette.fg,
      fontSize: 11.5,
      lineHeight: 16,
      fontFamily: MONO_FONT,
      backgroundColor: palette.surfaceAlt,
      borderRadius: 8,
      padding: 8,
    },
    errorBanner: {
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
      borderRadius: 10,
      padding: 12,
    },
    errorText: { fontSize: 13, color: palette.danger, fontWeight: "500" },
  });
