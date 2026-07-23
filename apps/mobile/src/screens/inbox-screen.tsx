import type { InboxFilterStatus, InboxTriageTarget } from "@spine/core";
import type { UniversalInboxContentType, UniversalInboxItemRecord } from "@spine/types";
import { useState } from "react";
import { Modal, Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  ListGroup,
  ListRow,
  NavHeader,
  SectionLabel,
  SegmentedControl,
} from "../components/primitives";
import { Badge, Button, Card, Input, Text } from "../components/ui";
import { TRIAGE_TARGETS, captureInboxFormSchema } from "../schemas/inbox-schemas";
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
    filter,
    searchQuery,
    saving,
    error,
    setFilter,
    setSearchQuery,
    captureItem,
    triageItem,
    archiveItem,
    reopenItem,
    deleteItem,
    clearError,
  } = useInboxStore();

  const [contentType, setContentType] = useState<UniversalInboxContentType>("TEXT");
  const [rawText, setRawText] = useState("");
  const [url, setUrl] = useState("");
  const [mediaRef, setMediaRef] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [triagingItem, setTriagingItem] = useState<UniversalInboxItemRecord | null>(null);

  async function handleCapture() {
    clearError();
    const parsed = captureInboxFormSchema.safeParse({
      content_type: contentType,
      raw_text: rawText,
      url,
      media_ref: mediaRef,
    });
    if (!parsed.success) {
      setFormError(parsed.error.issues[0]?.message ?? "Check your input");
      return;
    }

    setFormError(null);
    const created = await captureItem({
      content_type: contentType,
      raw_text: rawText,
      url: contentType === "LINK" ? url : null,
      media_ref: contentType === "PHOTO" || contentType === "VOICE" ? mediaRef : null,
    });
    if (created) {
      setRawText("");
      setUrl("");
      setMediaRef("");
    }
  }

  async function handleSelectTriage(targetType: InboxTriageTarget) {
    if (!triagingItem) return;
    const id = triagingItem.id;
    setTriagingItem(null);
    await triageItem(id, targetType);
  }

  return (
    <View style={styles.container}>
      <Card>
        <Text variant="subtitle">Capture to Inbox</Text>
        <SegmentedControl<UniversalInboxContentType>
          value={contentType}
          onChange={(next) => {
            setContentType(next);
            setFormError(null);
          }}
          options={[
            { value: "TEXT", label: "Text" },
            { value: "LINK", label: "Link" },
            { value: "PHOTO", label: "Photo" },
            { value: "VOICE", label: "Voice" },
          ]}
        />

        {contentType === "LINK" ? (
          <Input
            label="URL"
            value={url}
            onChangeText={setUrl}
            placeholder="https://example.com/article"
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="url"
          />
        ) : null}

        {contentType === "PHOTO" || contentType === "VOICE" ? (
          <Input
            label={contentType === "PHOTO" ? "Photo Reference" : "Voice Memo Reference"}
            value={mediaRef}
            onChangeText={setMediaRef}
            placeholder={contentType === "PHOTO" ? "photo://receipt-01" : "voice://memo-01"}
            autoCapitalize="none"
          />
        ) : null}

        <Input
          label={contentType === "TEXT" ? "Note" : "Note (optional)"}
          value={rawText}
          onChangeText={setRawText}
          placeholder="Capture a thought, task, or context..."
          multiline
        />

        {formError || error ? (
          <View style={styles.errorBanner}>
            <RNText style={styles.errorText}>{formError ?? error}</RNText>
          </View>
        ) : null}

        <Button
          label={saving ? "Saving..." : "Capture"}
          disabled={saving}
          onPress={() => void handleCapture()}
        />
      </Card>

      <Input
        value={searchQuery}
        onChangeText={(q) => void setSearchQuery(q)}
        placeholder="Search inbox (offline FTS5)..."
        autoCapitalize="none"
      />

      <SegmentedControl<InboxFilterStatus>
        value={filter}
        onChange={(next) => void setFilter(next)}
        options={[
          { value: "PENDING", label: `Pending (${counts.pending})` },
          { value: "TRIAGED", label: `Triaged (${counts.triaged})` },
          { value: "ARCHIVED", label: `Archived (${counts.archived})` },
        ]}
      />

      <SectionLabel label={`${items.length} Item${items.length === 1 ? "" : "s"}`} />

      {items.length === 0 ? (
        <Card>
          <Text variant="subtitle">Nothing here</Text>
          <Text variant="muted">
            {searchQuery.trim()
              ? "No inbox items matched your offline search."
              : filter === "PENDING"
                ? "Inbox zero — capture something above."
                : `No ${filter.toLowerCase()} items yet.`}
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
  listStack: { gap: 10 },
  errorBanner: {
    borderWidth: 1,
    borderColor: BW.danger,
    backgroundColor: BW.surfaceAlt,
    borderRadius: 10,
    padding: 10,
  },
  errorText: { fontSize: 13, color: BW.danger, fontWeight: "500" },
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
