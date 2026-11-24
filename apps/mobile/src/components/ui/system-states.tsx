import { Ionicons } from "@expo/vector-icons";
import { ActivityIndicator, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { computeSyncConfidence, useSyncStore } from "../../state/sync-store";
import { useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { Button } from "./button";

export function ErrorBanner({
  message,
  onRetry,
  onDismiss,
}: {
  message: string | null | undefined;
  onRetry?: () => void;
  onDismiss?: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  if (!message) return null;
  const dangerSurface = palette.isDark ? "rgba(239, 68, 68, 0.14)" : "#FEF2F2";
  return (
    <View
      style={[styles.errorBanner, { borderColor: palette.danger, backgroundColor: dangerSurface }]}
      accessibilityRole="alert"
    >
      <View style={styles.errorTop}>
        <Ionicons name="alert-circle-outline" size={18} color={palette.danger} />
        <RNText style={[styles.errorText, { color: palette.danger }]}>{message}</RNText>
      </View>
      {onRetry || onDismiss ? (
        <View style={styles.errorActions}>
          {onRetry ? (
            <Pressable onPress={onRetry} hitSlop={8}>
              <RNText style={[styles.errorActionText, { color: palette.danger }]}>Retry</RNText>
            </Pressable>
          ) : null}
          {onDismiss ? (
            <Pressable onPress={onDismiss} hitSlop={8}>
              <RNText style={[styles.errorDismissText, { color: palette.fgMuted }]}>Dismiss</RNText>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function LoadingState({
  label = "Loading...",
  compact = false,
}: {
  label?: string;
  compact?: boolean;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  return (
    <View style={[styles.loadingWrap, compact && styles.loadingCompact]}>
      <ActivityIndicator size="small" color={palette.fg} />
      <RNText style={[styles.loadingText, { color: palette.fgMuted }]}>{label}</RNText>
    </View>
  );
}

export function EmptyState({
  title,
  subtitle,
  actionLabel,
  onAction,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
}) {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  return (
    <View
      style={[styles.emptyCard, { backgroundColor: palette.card, borderColor: palette.border }]}
    >
      <RNText style={[styles.emptyTitle, { color: palette.fg }]}>{title}</RNText>
      {subtitle ? (
        <RNText style={[styles.emptySubtitle, { color: palette.fgMuted }]}>{subtitle}</RNText>
      ) : null}
      {actionLabel && onAction ? (
        <View style={styles.emptyBtnWrap}>
          <Button label={actionLabel} variant="outline" size="sm" onPress={onAction} />
        </View>
      ) : null}
    </View>
  );
}

export function SyncStatusPill() {
  const styles = useThemedStyles(createStyles);
  const palette = useThemePalette();
  const status = useSyncStore((s) => s.status);
  const pendingCount = useSyncStore((s) => s.pendingCount);
  const lastError = useSyncStore((s) => s.lastError);
  const lastSyncedAtMs = useSyncStore((s) => s.lastSyncedAtMs);
  const syncNow = useSyncStore((s) => s.syncNow);

  const confidence = computeSyncConfidence({
    status,
    pendingCount,
    lastError,
    lastSyncedAtMs,
    nowMs: Date.now(),
  });
  const isOffline = confidence.kind === "offline";
  const isError = confidence.kind === "error";
  const dangerSurface = palette.isDark ? "rgba(239, 68, 68, 0.14)" : "#FEF2F2";
  const label =
    confidence.kind === "syncing"
      ? "Syncing"
      : isOffline
        ? "Offline"
        : isError
          ? "Sync error"
          : pendingCount > 0
            ? `${pendingCount} pending`
            : "Synced";

  return (
    <Pressable
      onPress={() => void syncNow()}
      hitSlop={8}
      style={[
        styles.syncPill,
        { borderColor: palette.borderStrong, backgroundColor: palette.elevated },
        isError && { borderColor: palette.danger, backgroundColor: dangerSurface },
      ]}
      accessibilityLabel={`Sync status: ${label}. Tap to sync now.`}
    >
      <View
        style={[
          styles.syncDot,
          { backgroundColor: palette.fgMuted },
          status === "syncing" && { backgroundColor: palette.fg },
          isError && { backgroundColor: palette.danger },
        ]}
      />
      <RNText style={[styles.syncLabel, { color: isError ? palette.danger : palette.fg }]}>
        {label}
      </RNText>
    </Pressable>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    errorBanner: {
      borderWidth: 1,
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
      borderRadius: 12,
      padding: 12,
      gap: 8,
    },
    errorTop: {
      flexDirection: "row",
      alignItems: "flex-start",
      gap: 8,
    },
    errorText: {
      flex: 1,
      color: palette.danger,
      fontSize: 13,
      fontWeight: "500",
      lineHeight: 18,
    },
    errorActions: {
      flexDirection: "row",
      justifyContent: "flex-end",
      gap: 16,
    },
    errorActionText: {
      color: palette.danger,
      fontSize: 12.5,
      fontWeight: "700",
      textDecorationLine: "underline",
    },
    errorDismissText: {
      color: palette.fgMuted,
      fontSize: 12.5,
      fontWeight: "600",
    },
    loadingWrap: {
      paddingVertical: 32,
      alignItems: "center",
      justifyContent: "center",
      gap: 10,
    },
    loadingCompact: {
      paddingVertical: 14,
    },
    loadingText: {
      color: palette.fgMuted,
      fontSize: 13,
      fontWeight: "500",
    },
    emptyCard: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 14,
      padding: 20,
      gap: 6,
      alignItems: "flex-start",
    },
    emptyTitle: {
      color: palette.fg,
      fontSize: 15,
      fontWeight: "600",
    },
    emptySubtitle: {
      color: palette.fgMuted,
      fontSize: 13,
      lineHeight: 18,
    },
    emptyBtnWrap: {
      marginTop: 6,
    },
    syncPill: {
      flexDirection: "row",
      alignItems: "center",
      gap: 6,
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      backgroundColor: palette.surfaceAlt,
    },
    syncPillError: {
      borderColor: palette.danger,
      backgroundColor: palette.dangerSurface,
    },
    syncDot: {
      width: 6,
      height: 6,
      borderRadius: 3,
      backgroundColor: palette.fgMuted,
    },
    syncDotActive: {
      backgroundColor: palette.fg,
    },
    syncDotError: {
      backgroundColor: palette.danger,
    },
    syncLabel: {
      color: palette.fg,
      fontSize: 11,
      fontWeight: "600",
    },
    syncLabelError: {
      color: palette.danger,
    },
  });
