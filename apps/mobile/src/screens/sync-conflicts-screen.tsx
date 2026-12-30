import type { SyncConflictResolution } from "@spine/core";
import { useRouter } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Text as RNText, StyleSheet, View } from "react-native";
import { HudCard, HudEmpty, HudHero } from "../components/hud";
import { NavHeader, Screen } from "../components/primitives";
import { Badge, Button, ErrorBanner, Text } from "../components/ui";
import { useSyncStore } from "../state/sync-store";
import { useXpStore } from "../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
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
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const { conflicts, conflictsLoading, lastError, loadConflicts, resolveConflict } = useSyncStore();
  const { summary: xpSummary, loadXp } = useXpStore();

  const [activeAction, setActiveAction] = useState<string | null>(null);
  const accent = getModuleAccent("today", palette.isDark).fg;

  useEffect(() => {
    void loadConflicts();
    void loadXp();
  }, [loadConflicts, loadXp]);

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

  const encryptedCount = conflicts.filter((c) => isEncryptedEntity(c.entity_type)).length;

  return (
    <Screen
      refreshing={conflictsLoading}
      onRefresh={() => void loadConflicts()}
      header={<NavHeader title="Sync Conflicts" onBack={() => router.back()} />}
    >
      <HudHero
        kicker="Delta Sync"
        title={conflicts.length === 0 ? "All Synced" : `${conflicts.length} Conflicts`}
        summary={xpSummary}
        accent={conflicts.length > 0 ? palette.danger : accent}
        stats={[
          {
            label: "Unresolved",
            value: `${conflicts.length}`,
            color: conflicts.length > 0 ? palette.danger : accent,
          },
          { label: "Encrypted", value: `${encryptedCount}` },
        ]}
      />

      <HudCard accent={accent}>
        <Text variant="subtitle">Review before discarding an edit</Text>
        <Text variant="muted">
          A conflict means the same record changed on another device. The server version is already
          stored locally. Keep it, restore your local version, or merge plaintext fields.
        </Text>
        <Text variant="muted">
          Encrypted Vault records are opaque ciphertext, so merging them is equivalent to keeping
          local values. Choose one side deliberately.
        </Text>
      </HudCard>

      <ErrorBanner message={lastError} />

      {conflictsLoading ? (
        <HudCard>
          <Text variant="muted">Loading conflicts...</Text>
        </HudCard>
      ) : conflicts.length === 0 ? (
        <HudEmpty
          icon="checkmark-done-outline"
          title="No unresolved conflicts"
          hint="Every synced record currently agrees with the server. Conflicts appear here after a conflicting edit is detected."
          action={<Button label="Refresh" variant="outline" onPress={() => void loadConflicts()} />}
        />
      ) : (
        conflicts.map((conflict) => {
          const encrypted = isEncryptedEntity(conflict.entity_type);
          return (
            <HudCard key={conflict.id} accent={palette.danger}>
              <View style={styles.rowBetween}>
                <Text variant="subtitle">{conflict.entity_type}</Text>
                <Badge
                  label={conflict.field_name === "*" ? "Whole item" : conflict.field_name}
                  tone={encrypted ? "warning" : "default"}
                />
              </View>
              <Text variant="muted" style={TABULAR_NUMS}>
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
                variant="accent"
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
            </HudCard>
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
