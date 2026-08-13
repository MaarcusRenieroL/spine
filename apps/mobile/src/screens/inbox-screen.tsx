import type { InboxSortField, InboxTriageTarget } from "@spine/core";
import type {
  UniversalInboxContentType,
  UniversalInboxItemRecord,
  UniversalInboxStatus,
} from "@spine/types";
import { useState } from "react";
import { Modal, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { DataToolbar } from "../components/data-toolbar";
import { ListGroup, ListRow, NavHeader, SectionLabel } from "../components/primitives";
import { Badge, Button, Card, Input, Text } from "../components/ui";
import type { FacetGroup } from "../lib/table-filter";
import { TRIAGE_TARGETS } from "../schemas/inbox-schemas";
import { useInboxStore } from "../state/inbox-store";
import { BW } from "../theme/bw";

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
  const {
    items,
    counts,
    statuses,
    contentTypes,
    sortBy,
    sortDir,
    searchQuery,
    saving,
    error,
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

  const [rawText, setRawText] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [triagingItem, setTriagingItem] = useState<UniversalInboxItemRecord | null>(null);

  async function handleCapture() {
    clearError();
    const trimmed = rawText.trim();
    if (!trimmed) {
      setFormError("Enter a thought or URL to capture");
      return;
    }
    setFormError(null);
    const created = await captureItem({ raw_text: trimmed });
    if (created) {
      setRawText("");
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
      <Card style={styles.captureCard}>
        <Text variant="subtitle">Capture to Inbox</Text>
        <Input
          value={rawText}
          onChangeText={(text) => {
            setRawText(text);
            if (formError) setFormError(null);
          }}
          placeholder="Capture a thought or link..."
          autoCapitalize="sentences"
          error={formError ?? error ?? undefined}
          onSubmitEditing={() => void handleCapture()}
          returnKeyType="done"
        />
        <Button
          label={saving ? "Saving..." : "Capture"}
          disabled={saving}
          onPress={() => void handleCapture()}
        />
      </Card>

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

      {items.length === 0 ? (
        <Card>
          <Text variant="subtitle">No matching records</Text>
          <Text variant="muted">
            {searchQuery.trim() || contentTypes.length > 0
              ? "Try adjusting your search or filters."
              : "Inbox zero — capture something above."}
          </Text>
        </Card>
      ) : (
        <View style={styles.listStack}>
          {items.map((item) => (
            <Card key={item.id}>
              <View style={styles.itemHeader}>
                <View style={styles.badgesRow}>
                  <Badge label={item.content_type} />
                  {item.triaged_to_type ? (
                    <Badge label={`-> ${item.triaged_to_type}`} inverted />
                  ) : null}
                </View>
                <Text variant="muted">{formatRelativeTime(item.updated_at_ms)}</Text>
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
                        styles.actionBtnPrimary,
                        pressed && styles.pressed,
                      ]}
                    >
                      <RNText style={styles.actionBtnPrimaryText}>Triage</RNText>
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
                  onPress={() => void deleteItem(item.id)}
                  style={({ pressed }) => [styles.actionBtn, pressed && styles.pressed]}
                >
                  <RNText style={styles.deleteActionText}>Delete</RNText>
                </Pressable>
              </View>
            </Card>
          ))}
        </View>
      )}

      <Modal visible={Boolean(triagingItem)} animationType="slide" presentationStyle="pageSheet">
        <SafeAreaView style={styles.modalSafe}>
          <NavHeader
            title="1-Tap Triage"
            right={
              <Button
                label="Cancel"
                variant="ghost"
                size="sm"
                onPress={() => setTriagingItem(null)}
              />
            }
          />
          <View style={styles.modalBody}>
            {triagingItem ? (
              <Card>
                <Badge label={triagingItem.content_type} />
                <Text>{triagingItem.raw_text ?? triagingItem.url ?? triagingItem.media_ref}</Text>
              </Card>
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
          </View>
        </SafeAreaView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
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
    color: BW.fg,
    textDecorationLine: "underline",
  },
  metaText: {
    fontSize: 12,
    fontFamily: "Courier",
    color: BW.fgMuted,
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
    borderColor: BW.border,
    backgroundColor: BW.surface,
  },
  actionBtnPrimary: {
    backgroundColor: BW.invertedBg,
    borderColor: BW.invertedBg,
  },
  actionBtnText: { fontSize: 12, fontWeight: "600", color: BW.fg },
  actionBtnPrimaryText: { fontSize: 12, fontWeight: "600", color: BW.invertedFg },
  deleteActionText: { fontSize: 12, fontWeight: "600", color: BW.danger },
  pressed: { opacity: 0.7 },
  modalSafe: { flex: 1, backgroundColor: BW.bg },
  modalBody: { padding: 20, gap: 14 },
});
