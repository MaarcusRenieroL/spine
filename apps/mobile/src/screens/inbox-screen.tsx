import { zodResolver } from "@hookform/resolvers/zod";
import type { InboxSortField, InboxTriageTarget } from "@spine/core";
import type {
  UniversalInboxContentType,
  UniversalInboxItemRecord,
  UniversalInboxStatus,
} from "@spine/types";
import { useEffect, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Alert, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { DataToolbar } from "../components/data-toolbar";
import { BottomSheet, HudCard, HudEmpty, HudHero } from "../components/hud";
import { ListGroup, ListRow, SectionLabel } from "../components/primitives";
import { Badge, Button, ErrorBanner, Input, LoadingState, Text } from "../components/ui";
import type { FacetGroup } from "../lib/table-filter";
import {
  type CaptureInboxFormValues,
  TRIAGE_TARGETS,
  captureInboxFormSchema,
} from "../schemas/inbox-schemas";
import { useAuthStore } from "../state/auth-store";
import { useInboxStore } from "../state/inbox-store";
import { useXpStore } from "../state/xp-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../theme/bw";
import { getModuleAccent } from "../theme/module-accents";
import type { ThemePalette } from "../theme/themes";

function formatRelativeTime(ms: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ms) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function InboxView() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const {
    items,
    counts,
    statuses,
    contentTypes,
    sortBy,
    sortDir,
    searchQuery,
    loading,
    saving,
    error,
    loadInbox,
    toggleStatus,
    toggleContentType,
    setSort,
    setSearchQuery,
    resetFilters,
    captureItem,
    triageItem,
    archiveItem,
    reopenItem,
    deleteItem,
    clearError,
  } = useInboxStore();

  const hydrating = useAuthStore((s) => s.hydrating);
  const userId = useAuthStore((s) => s.user?.id ?? null);
  const { summary: xpSummary, loadXp } = useXpStore();
  const accent = getModuleAccent("today", palette.isDark).fg;

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

  useEffect(() => {
    if (hydrating || !userId) return;
    void loadInbox();
  }, [hydrating, userId, loadInbox]);

  const [triagingItem, setTriagingItem] = useState<UniversalInboxItemRecord | null>(null);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<CaptureInboxFormValues>({
    resolver: zodResolver(captureInboxFormSchema),
    defaultValues: { content_type: "TEXT", raw_text: "", url: "", media_ref: "" },
    mode: "onSubmit",
  });

  async function onCaptureSubmit(values: CaptureInboxFormValues) {
    clearError();
    const created = await captureItem({ raw_text: values.raw_text.trim() });
    if (created) {
      reset({ content_type: "TEXT", raw_text: "", url: "", media_ref: "" });
    }
  }

  async function handleSelectTriage(targetType: InboxTriageTarget) {
    if (!triagingItem) return;
    const id = triagingItem.id;
    setTriagingItem(null);
    await triageItem(id, targetType);
  }

  const facets: FacetGroup[] = [
    {
      id: "status",
      label: "Status",
      selected: statuses,
      options: [
        { value: "PENDING", label: "Pending", count: counts.pending },
        { value: "TRIAGED", label: "Triaged", count: counts.triaged },
        { value: "ARCHIVED", label: "Archived", count: counts.archived },
      ],
    },
    {
      id: "type",
      label: "Type",
      selected: contentTypes,
      options: [
        { value: "TEXT", label: "Text" },
        { value: "LINK", label: "Link" },
        { value: "PHOTO", label: "Photo" },
        { value: "VOICE", label: "Voice" },
      ],
    },
  ];

  function handleToggleFacet(groupId: string, value: string) {
    if (groupId === "status") {
      void toggleStatus(value as UniversalInboxStatus);
    } else if (groupId === "type") {
      void toggleContentType(value as UniversalInboxContentType);
    }
  }

  return (
    <View style={styles.container}>
      <HudHero
        kicker="Universal Inbox"
        title="Capture & Triage"
        summary={xpSummary}
        accent={accent}
        stats={[
          { label: "Pending", value: `${counts.pending}`, color: accent },
          { label: "Triaged", value: `${counts.triaged}` },
          { label: "Archived", value: `${counts.archived}` },
        ]}
      />

      <ErrorBanner message={error} onRetry={() => void loadInbox()} onDismiss={clearError} />

      <HudCard accent={accent} style={styles.captureCard}>
        <Text variant="subtitle">Capture to Inbox</Text>
        <Controller
          control={control}
          name="raw_text"
          render={({ field }) => (
            <Input
              value={field.value}
              onChangeText={field.onChange}
              onBlur={field.onBlur}
              placeholder="Capture a thought or link..."
              autoCapitalize="none"
              error={errors.raw_text?.message}
              onSubmitEditing={() => void handleSubmit(onCaptureSubmit)()}
              returnKeyType="done"
            />
          )}
        />
        <Button
          label={saving ? "Saving..." : "Capture"}
          variant="accent"
          loading={saving}
          disabled={saving}
          onPress={() => void handleSubmit(onCaptureSubmit)()}
        />
      </HudCard>

      <DataToolbar<InboxSortField>
        searchQuery={searchQuery}
        onSearchChange={(q) => void setSearchQuery(q)}
        searchPlaceholder="Search inbox..."
        facets={facets}
        onToggleFacet={handleToggleFacet}
        sortField={sortBy}
        sortDir={sortDir}
        sortOptions={[
          { field: "updated_at_ms", label: "Updated" },
          { field: "created_at_ms", label: "Created" },
        ]}
        onSortChange={(field, dir) => void setSort(field, dir)}
        onResetAll={() => void resetFilters()}
      />

      <SectionLabel label={`${items.length} Record${items.length === 1 ? "" : "s"}`} />

      {loading && items.length === 0 ? (
        <LoadingState label="Loading inbox..." />
      ) : items.length === 0 ? (
        <HudEmpty
          icon="mail-open-outline"
          title="No matching records"
          hint={
            searchQuery.trim() || contentTypes.length > 0
              ? "Try adjusting your search or filters."
              : "Inbox zero — capture something above."
          }
        />
      ) : (
        <View style={styles.listStack}>
          {items.map((item) => (
            <HudCard key={item.id} accent={item.status === "PENDING" ? accent : undefined}>
              <View style={styles.itemHeader}>
                <View style={styles.badgesRow}>
                  <Badge
                    label={item.content_type}
                    tone={item.status === "PENDING" ? "accent" : "default"}
                  />
                  {item.triaged_to_type ? (
                    <Badge label={`→ ${item.triaged_to_type}`} inverted />
                  ) : null}
                </View>
                <Text variant="muted" style={TABULAR_NUMS}>
                  {formatRelativeTime(item.updated_at_ms)}
                </Text>
              </View>

              {item.url ? <RNText style={styles.urlText}>{item.url}</RNText> : null}
              {item.media_ref ? <RNText style={styles.metaText}>{item.media_ref}</RNText> : null}
              {item.raw_text ? <Text>{item.raw_text}</Text> : null}

              <View style={styles.itemActions}>
                {item.status === "PENDING" ? (
                  <>
                    <Pressable
                      onPress={() => setTriagingItem(item)}
                      style={({ pressed }) => [
                        styles.actionBtn,
                        { backgroundColor: accent, borderColor: accent },
                        pressed && styles.pressed,
                      ]}
                    >
                      <RNText style={[styles.actionBtnPrimaryText, { color: palette.accentFg }]}>
                        Triage
                      </RNText>
                    </Pressable>
                    <Pressable
                      onPress={() => void archiveItem(item.id)}
                      style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                    >
                      <RNText style={styles.actionBtnText}>Archive</RNText>
                    </Pressable>
                  </>
                ) : (
                  <Pressable
                    onPress={() => void reopenItem(item.id)}
                    style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                  >
                    <RNText style={styles.actionBtnText}>Reopen</RNText>
                  </Pressable>
                )}

                <Pressable
                  onPress={() =>
                    Alert.alert("Delete Inbox Item?", "Permanently delete this item?", [
                      { text: "Cancel", style: "cancel" },
                      {
                        text: "Delete",
                        style: "destructive",
                        onPress: () => void deleteItem(item.id),
                      },
                    ])
                  }
                  style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                >
                  <RNText style={styles.deleteActionText}>Delete</RNText>
                </Pressable>
              </View>
            </HudCard>
          ))}
        </View>
      )}

      <BottomSheet
        visible={Boolean(triagingItem)}
        title="1-Tap Triage"
        subtitle="Route this capture to a Spine module"
        onClose={() => setTriagingItem(null)}
        footer={<Button label="Cancel" variant="outline" onPress={() => setTriagingItem(null)} />}
      >
        {triagingItem ? (
          <HudCard accent={accent}>
            <Badge label={triagingItem.content_type} tone="accent" />
            <Text>{triagingItem.raw_text ?? triagingItem.url ?? triagingItem.media_ref}</Text>
          </HudCard>
        ) : null}
        <SectionLabel label="Send To Module" />
        <ListGroup>
          {TRIAGE_TARGETS.map((target, idx) => (
            <ListRow
              key={target.type}
              label={target.label}
              subtitle={target.subtitle}
              chevron
              isLast={idx === TRIAGE_TARGETS.length - 1}
              onPress={() => void handleSelectTriage(target.type)}
            />
          ))}
        </ListGroup>
      </BottomSheet>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    container: { gap: 14 },
    captureCard: { gap: 10 },
    listStack: { gap: 10 },
    itemHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    badgesRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    urlText: {
      fontSize: 13,
      fontWeight: "600",
      color: palette.fg,
      textDecorationLine: "underline",
    },
    metaText: {
      fontSize: 12,
      fontFamily: "Courier",
      color: palette.fgMuted,
    },
    itemActions: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      marginTop: 4,
    },
    actionBtn: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    actionBtnPrimary: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
    },
    actionBtnText: { fontSize: 12, fontWeight: "600", color: palette.fg },
    actionBtnPrimaryText: { fontSize: 12, fontWeight: "600", color: palette.invertedFg },
    deleteActionText: { fontSize: 12, fontWeight: "600", color: palette.danger },
    pressed: { opacity: 0.7 },
    modalSafe: { flex: 1, backgroundColor: palette.bg },
    modalBody: { padding: 20, gap: 14 },
  });
