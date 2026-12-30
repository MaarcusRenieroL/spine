import { Ionicons } from "@expo/vector-icons";
import { toDateString, uuidv7 } from "@spine/core";
import type { BookmarkFlashcard, BookmarkHighlight, BookmarkStatus } from "@spine/types";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, Text as RNText, StyleSheet, TextInput, View } from "react-native";
import { HudCard, StatTile } from "../../components/hud";
import { RichMarkdownView } from "../../components/knowledge/rich-markdown-view";
import { NavHeader, Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import { Badge, Button, Card, LoadingState, Text } from "../../components/ui";
import { useKnowledgeStore } from "../../state/knowledge-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return toDateString(d);
}

export function BookmarkDetailScreen({ bookmarkId }: { bookmarkId: string }) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);

  const bookmarks = useKnowledgeStore((s) => s.bookmarks);
  const loading = useKnowledgeStore((s) => s.loading);
  const loadKnowledge = useKnowledgeStore((s) => s.loadKnowledge);
  const updateBookmark = useKnowledgeStore((s) => s.updateBookmark);
  const deleteBookmark = useKnowledgeStore((s) => s.deleteBookmark);

  const bookmark = useMemo(
    () => bookmarks.find((b) => b.id === bookmarkId) ?? null,
    [bookmarks, bookmarkId],
  );

  useEffect(() => {
    if (!bookmark && !loading) {
      void loadKnowledge();
    }
  }, [bookmark, loading, loadKnowledge]);

  const [editingSnapshot, setEditingSnapshot] = useState(false);
  const [highlightQuote, setHighlightQuote] = useState("");
  const [highlightNote, setHighlightNote] = useState("");
  const [cardFront, setCardFront] = useState("");
  const [cardBack, setCardBack] = useState("");
  const [flippedIds, setFlippedIds] = useState<Set<string>>(() => new Set());

  if (!bookmark) {
    return (
      <Screen header={<NavHeader title="Bookmark" onBack={() => router.back()} />}>
        {loading ? (
          <LoadingState label="Loading bookmark..." />
        ) : (
          <Card>
            <Text variant="muted">Bookmark not found.</Text>
          </Card>
        )}
      </Screen>
    );
  }

  function handleAddHighlight() {
    if (!bookmark || !highlightQuote.trim()) return;
    const item: BookmarkHighlight = {
      id: uuidv7(),
      quote: highlightQuote.trim(),
      note: highlightNote.trim() || null,
      created_at_ms: Date.now(),
    };
    void updateBookmark(bookmark.id, { highlights: [item, ...bookmark.highlights] });
    setHighlightQuote("");
    setHighlightNote("");
  }

  function handleAddFlashcard() {
    if (!bookmark || !cardFront.trim() || !cardBack.trim()) return;
    const card: BookmarkFlashcard = {
      id: uuidv7(),
      front: cardFront.trim(),
      back: cardBack.trim(),
      interval_days: 1,
      next_review_date: addDaysIso(1),
    };
    void updateBookmark(bookmark.id, { flashcards: [...bookmark.flashcards, card] });
    setCardFront("");
    setCardBack("");
  }

  function handleReviewCard(cardId: string, multiplier: number) {
    if (!bookmark) return;
    const nextCards = bookmark.flashcards.map((c) => {
      if (c.id !== cardId) return c;
      const nextDays = multiplier === 0 ? 1 : Math.max(1, Math.round(c.interval_days * multiplier));
      return {
        ...c,
        interval_days: nextDays,
        next_review_date: addDaysIso(nextDays),
      };
    });
    void updateBookmark(bookmark.id, { flashcards: nextCards });
  }

  return (
    <Screen
      header={
        <NavHeader
          title="Reader"
          onBack={() => router.back()}
          right={
            <View style={styles.headerRight}>
              <Pressable
                onPress={() => void Linking.openURL(bookmark.url).catch(() => {})}
                hitSlop={8}
                style={styles.iconBtn}
              >
                <Ionicons name="open-outline" size={18} color={palette.fg} />
              </Pressable>
              <Pressable
                onPress={() => {
                  void deleteBookmark(bookmark.id).then(() => router.back());
                }}
                hitSlop={8}
                style={styles.iconBtn}
              >
                <Ionicons name="trash-outline" size={18} color={palette.danger} />
              </Pressable>
            </View>
          }
        />
      }
    >
      <View style={styles.stack}>
        <HudCard accent={knowledgeAccent.fg} style={styles.headerCard}>
          <RNText style={styles.title}>{bookmark.title}</RNText>
          <RNText style={styles.url} numberOfLines={2}>
            {bookmark.url}
          </RNText>
          <View style={styles.resurfaceBar}>
            <Badge
              label={
                bookmark.nextResurfaceDate
                  ? `Resurface ${bookmark.nextResurfaceDate}`
                  : "No resurface set"
              }
              tone={bookmark.nextResurfaceDate ? "accent" : "default"}
            />
            <Pressable
              onPress={() => void updateBookmark(bookmark.id, { nextResurfaceDate: addDaysIso(7) })}
              hitSlop={6}
            >
              <RNText style={[styles.inlineLink, { color: knowledgeAccent.fg }]}>
                +7d Resurface
              </RNText>
            </Pressable>
          </View>
        </HudCard>

        <View style={styles.statsRow}>
          <StatTile
            label="Highlights"
            value={`${bookmark.highlights.length}`}
            icon="sparkles-outline"
            color={knowledgeAccent.fg}
          />
          <StatTile
            label="Flashcards"
            value={`${bookmark.flashcards.length}`}
            icon="albums-outline"
          />
        </View>

        <SegmentedControl<BookmarkStatus>
          value={bookmark.status}
          onChange={(status) => void updateBookmark(bookmark.id, { status })}
          options={[
            { value: "TO_READ", label: "To Read" },
            { value: "IN_PROGRESS", label: "In Progress" },
            { value: "DONE", label: "Done" },
          ]}
        />

        <View style={styles.rowBetween}>
          <SectionLabel label="Offline Reader Snapshot" />
          <Pressable onPress={() => setEditingSnapshot((v) => !v)} hitSlop={6}>
            <RNText style={[styles.inlineLink, { color: knowledgeAccent.fg }]}>
              {editingSnapshot ? "Done" : "Edit"}
            </RNText>
          </Pressable>
        </View>
        <HudCard>
          {editingSnapshot ? (
            <TextInput
              value={bookmark.readerSnapshotMd}
              onChangeText={(t) => void updateBookmark(bookmark.id, { readerSnapshotMd: t })}
              multiline
              placeholder="Paste clean reader Markdown..."
              placeholderTextColor={palette.fgSubtle}
              style={styles.snapshotInput}
            />
          ) : (
            <RichMarkdownView
              markdown={bookmark.readerSnapshotMd || "*No offline snapshot saved yet.*"}
            />
          )}
        </HudCard>

        <SectionLabel label={`Progressive Highlights (${bookmark.highlights.length})`} />
        <HudCard accent={knowledgeAccent.fg} style={styles.sectionCard}>
          <TextInput
            value={highlightQuote}
            onChangeText={setHighlightQuote}
            placeholder="Paste key quote or takeaway..."
            placeholderTextColor={palette.fgSubtle}
            multiline
            style={styles.inputBox}
          />
          <View style={styles.inlineAdd}>
            <TextInput
              value={highlightNote}
              onChangeText={setHighlightNote}
              placeholder="Optional margin note..."
              placeholderTextColor={palette.fgSubtle}
              style={[styles.inputBox, styles.flex]}
            />
            <Button label="Save" size="sm" variant="accent" onPress={handleAddHighlight} />
          </View>
          {bookmark.highlights.map((hl) => (
            <View key={hl.id} style={styles.highlightRow}>
              <View style={[styles.highlightBar, { backgroundColor: knowledgeAccent.fg }]} />
              <View style={styles.flex}>
                <RNText style={styles.highlightQuote}>{hl.quote}</RNText>
                {hl.note ? <RNText style={styles.highlightNote}>{hl.note}</RNText> : null}
              </View>
              <Pressable
                onPress={() =>
                  void updateBookmark(bookmark.id, {
                    highlights: bookmark.highlights.filter((h) => h.id !== hl.id),
                  })
                }
                hitSlop={6}
              >
                <Ionicons name="close" size={16} color={palette.fgMuted} />
              </Pressable>
            </View>
          ))}
        </HudCard>

        <SectionLabel label={`Inline Flashcards (${bookmark.flashcards.length})`} />
        <HudCard accent={knowledgeAccent.fg} style={styles.sectionCard}>
          <TextInput
            value={cardFront}
            onChangeText={setCardFront}
            placeholder="Front (Question / Prompt)..."
            placeholderTextColor={palette.fgSubtle}
            style={styles.inputBox}
          />
          <View style={styles.inlineAdd}>
            <TextInput
              value={cardBack}
              onChangeText={setCardBack}
              placeholder="Back (Answer)..."
              placeholderTextColor={palette.fgSubtle}
              style={[styles.inputBox, styles.flex]}
            />
            <Button label="Add" size="sm" variant="accent" onPress={handleAddFlashcard} />
          </View>
          {bookmark.flashcards.map((fc) => {
            const flipped = flippedIds.has(fc.id);
            return (
              <HudCard
                key={fc.id}
                accent={flipped ? palette.success : knowledgeAccent.fg}
                onPress={() =>
                  setFlippedIds((prev) => {
                    const next = new Set(prev);
                    if (next.has(fc.id)) next.delete(fc.id);
                    else next.add(fc.id);
                    return next;
                  })
                }
                style={styles.flashcard}
              >
                <View style={styles.rowBetween}>
                  <Badge
                    label={flipped ? "Answer" : "Prompt"}
                    tone={flipped ? "success" : "accent"}
                  />
                  <RNText style={styles.fcInterval}>
                    {fc.interval_days}d · {fc.next_review_date ?? "today"}
                  </RNText>
                </View>
                <RNText style={styles.fcBody}>{flipped ? fc.back : fc.front}</RNText>
                {flipped ? (
                  <View style={styles.fcActions}>
                    <Button
                      label="Again"
                      size="sm"
                      variant="outline"
                      onPress={() => handleReviewCard(fc.id, 0)}
                    />
                    <Button
                      label="Good"
                      size="sm"
                      variant="accent"
                      onPress={() => handleReviewCard(fc.id, 2)}
                    />
                    <Button
                      label="Easy"
                      size="sm"
                      variant="outline"
                      onPress={() => handleReviewCard(fc.id, 3)}
                    />
                  </View>
                ) : null}
              </HudCard>
            );
          })}
        </HudCard>
      </View>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    stack: { gap: 14 },
    statsRow: { flexDirection: "row", gap: 10 },
    headerRight: { flexDirection: "row", alignItems: "center", gap: 6 },
    iconBtn: {
      width: 32,
      height: 32,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    headerCard: { gap: 6 },
    title: { fontSize: 18, fontWeight: "800", color: palette.fg },
    url: { fontSize: 12, color: palette.fgMuted },
    resurfaceBar: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 4,
    },
    rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    inlineLink: { fontSize: 13, fontWeight: "700" },
    snapshotInput: { minHeight: 140, fontSize: 13.5, color: palette.fg, lineHeight: 20 },
    sectionCard: { gap: 10 },
    inputBox: {
      paddingHorizontal: 12,
      paddingVertical: 9,
      borderRadius: 12,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.bgSecondary,
      fontSize: 13.5,
      color: palette.fg,
    },
    inlineAdd: { flexDirection: "row", alignItems: "center", gap: 8 },
    highlightRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingTop: 4 },
    highlightBar: {
      width: 3,
      alignSelf: "stretch",
      borderRadius: 2,
    },
    highlightQuote: { fontSize: 13.5, color: palette.fg, lineHeight: 19 },
    highlightNote: { fontSize: 12, color: palette.fgMuted, marginTop: 2, fontStyle: "italic" },
    flashcard: { gap: 10, backgroundColor: palette.bgSecondary },
    fcInterval: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      color: palette.fgMuted,
      ...TABULAR_NUMS,
    },
    fcBody: { fontSize: 14.5, fontWeight: "600", color: palette.fg, marginTop: 2, lineHeight: 20 },
    fcActions: { flexDirection: "row", gap: 8 },
  });
