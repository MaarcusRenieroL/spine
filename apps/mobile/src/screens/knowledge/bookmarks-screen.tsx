import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { toDateString } from "@spine/core";
import type { BookmarkStatus } from "@spine/types";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Modal, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { z } from "zod";
import { ModalSafeArea, NavHeader, Screen, SectionLabel } from "../../components/primitives";
import { Badge, Button, Card, HeroBanner, Input, Text } from "../../components/ui";
import { normalizeTag, useKnowledgeStore } from "../../state/knowledge-store";
import { TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type StatusFilter = "ALL" | BookmarkStatus;

const captureSchema = z.object({
  url: z.string().trim().min(1, "URL is required").max(2000),
  title: z.string().trim().min(1, "Title is required").max(240),
  readerSnapshotMd: z.string().max(200_000),
  tagsInput: z.string().max(200),
});

type CaptureValues = z.infer<typeof captureSchema>;

function addDaysIso(baseIso: string, days: number): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const dt = new Date(y ?? 2026, (m ?? 1) - 1, d ?? 1, 12, 0, 0, 0);
  dt.setDate(dt.getDate() + days);
  return toDateString(dt);
}

export function BookmarksScreen() {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();

  const bookmarks = useKnowledgeStore((s) => s.bookmarks);
  const loading = useKnowledgeStore((s) => s.loading);
  const loadKnowledge = useKnowledgeStore((s) => s.loadKnowledge);
  const createBookmark = useKnowledgeStore((s) => s.createBookmark);
  const updateBookmark = useKnowledgeStore((s) => s.updateBookmark);

  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [captureOpen, setCaptureOpen] = useState(false);

  useEffect(() => {
    if (bookmarks.length === 0) {
      void loadKnowledge();
    }
  }, [bookmarks.length, loadKnowledge]);

  const form = useForm<CaptureValues>({
    resolver: zodResolver(captureSchema),
    defaultValues: { url: "", title: "", readerSnapshotMd: "", tagsInput: "" },
    mode: "onSubmit",
  });

  const todayIso = toDateString();
  const dueResurface = useMemo(
    () =>
      bookmarks.filter(
        (b) =>
          b.nextResurfaceDate !== null && b.nextResurfaceDate <= todayIso && b.status !== "DONE",
      ),
    [bookmarks, todayIso],
  );

  const filtered = useMemo(() => {
    if (filter === "ALL") return bookmarks;
    return bookmarks.filter((b) => b.status === filter);
  }, [bookmarks, filter]);

  const toReadCount = bookmarks.filter((b) => b.status === "TO_READ").length;
  const inProgressCount = bookmarks.filter((b) => b.status === "IN_PROGRESS").length;
  const doneCount = bookmarks.filter((b) => b.status === "DONE").length;

  async function pasteClipboardUrl() {
    const text = (await Clipboard.getStringAsync()).trim();
    if (text) {
      form.setValue("url", text);
      if (!form.getValues("title")) {
        try {
          const host = new URL(text).hostname.replace(/^www\./, "");
          form.setValue("title", host);
        } catch {
          // keep empty
        }
      }
    }
  }

  return (
    <Screen
      header={
        <NavHeader
          title="Reading Queue"
          onBack={() => router.back()}
          right={
            <Pressable onPress={() => setCaptureOpen(true)} hitSlop={8} style={styles.iconBtn}>
              <Ionicons name="add" size={22} color={palette.fg} />
            </Pressable>
          }
        />
      }
      refreshing={loading}
      onRefresh={loadKnowledge}
    >
      <View style={styles.stack}>
        <HeroBanner
          kicker="Bookmarks & Reader"
          title={`${toReadCount + inProgressCount} In Queue`}
          accentColor={getModuleAccent("knowledge", palette.isDark).fg}
          metrics={[
            { label: "To Read", value: `${toReadCount}` },
            { label: "Reading", value: `${inProgressCount}` },
            { label: "Done", value: `${doneCount}` },
          ]}
        />

        {dueResurface.length > 0 ? (
          <View style={styles.section}>
            <SectionLabel label={`Spaced Resurfacing (${dueResurface.length} Due)`} />
            {dueResurface.map((bm) => (
              <Card key={`res-${bm.id}`} style={styles.bmCard}>
                <Pressable onPress={() => router.push(`/modules/knowledge/bookmark/${bm.id}`)}>
                  <RNText style={styles.bmTitle} numberOfLines={1}>
                    {bm.title}
                  </RNText>
                  <RNText style={styles.bmUrl} numberOfLines={1}>
                    {bm.url}
                  </RNText>
                </Pressable>
                <View style={styles.resurfaceRow}>
                  <Button
                    label="Review"
                    size="sm"
                    onPress={() => router.push(`/modules/knowledge/bookmark/${bm.id}`)}
                  />
                  <Button
                    label="Snooze +7d"
                    size="sm"
                    variant="outline"
                    onPress={() =>
                      void updateBookmark(bm.id, {
                        nextResurfaceDate: addDaysIso(todayIso, 7),
                      })
                    }
                  />
                </View>
              </Card>
            ))}
          </View>
        ) : null}

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.filterStrip}
        >
          {(
            [
              { key: "ALL", label: `All (${bookmarks.length})` },
              { key: "TO_READ", label: `To Read (${toReadCount})` },
              { key: "IN_PROGRESS", label: `In Progress (${inProgressCount})` },
              { key: "DONE", label: `Done (${doneCount})` },
            ] as const
          ).map((pill) => {
            const active = filter === pill.key;
            return (
              <Pressable
                key={pill.key}
                onPress={() => setFilter(pill.key)}
                style={[styles.filterPill, active && styles.filterPillActive]}
              >
                <RNText style={[styles.filterText, active && styles.filterTextActive]}>
                  {pill.label}
                </RNText>
              </Pressable>
            );
          })}
        </ScrollView>

        {filtered.length === 0 ? (
          <Card style={styles.emptyCard}>
            <Text variant="subtitle">Reading Queue Empty</Text>
            <Text variant="muted">
              Save articles, docs, or videos with offline reader snapshots, highlights, and inline
              flashcards.
            </Text>
            <Button label="+ Save Bookmark" onPress={() => setCaptureOpen(true)} />
          </Card>
        ) : (
          filtered.map((bm) => (
            <Pressable
              key={bm.id}
              onPress={() => router.push(`/modules/knowledge/bookmark/${bm.id}`)}
            >
              <Card style={styles.bmCard}>
                <View style={styles.bmTop}>
                  <Badge label={bm.status.replace("_", " ")} />
                  <RNText style={styles.bmMeta}>
                    {bm.highlights.length} highlights · {bm.flashcards.length} cards
                  </RNText>
                </View>
                <RNText style={styles.bmTitle} numberOfLines={2}>
                  {bm.title}
                </RNText>
                <RNText style={styles.bmUrl} numberOfLines={1}>
                  {bm.url}
                </RNText>
              </Card>
            </Pressable>
          ))
        )}
      </View>

      <Modal
        visible={captureOpen}
        animationType="slide"
        presentationStyle="pageSheet"
        onRequestClose={() => setCaptureOpen(false)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <View style={styles.modalHeader}>
            <Pressable onPress={() => setCaptureOpen(false)} hitSlop={8}>
              <Text variant="muted">Cancel</Text>
            </Pressable>
            <Text variant="subtitle">Save Bookmark</Text>
            <Button
              label="Save"
              size="sm"
              onPress={() =>
                void form.handleSubmit(async (values) => {
                  const tags = values.tagsInput.split(",").map(normalizeTag).filter(Boolean);
                  const id = await createBookmark({
                    url: values.url,
                    title: values.title,
                    readerSnapshotMd: values.readerSnapshotMd,
                    excerpt: values.readerSnapshotMd.slice(0, 160),
                    tags,
                    nextResurfaceDate: addDaysIso(todayIso, 3),
                  });
                  form.reset();
                  setCaptureOpen(false);
                  router.push(`/modules/knowledge/bookmark/${id}`);
                })()
              }
            />
          </View>
          <ScrollView contentContainerStyle={styles.modalBody} keyboardShouldPersistTaps="handled">
            <View style={styles.pasteRow}>
              <Button
                label="Paste URL from Clipboard"
                size="sm"
                variant="outline"
                onPress={() => void pasteClipboardUrl()}
              />
            </View>
            <Controller
              control={form.control}
              name="url"
              render={({ field }) => (
                <Input
                  label="URL"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  placeholder="https://..."
                  autoCapitalize="none"
                  error={form.formState.errors.url?.message}
                />
              )}
            />
            <Controller
              control={form.control}
              name="title"
              render={({ field }) => (
                <Input
                  label="Title"
                  value={field.value}
                  onChangeText={field.onChange}
                  onBlur={field.onBlur}
                  placeholder="Article or video title"
                  error={form.formState.errors.title?.message}
                />
              )}
            />
            <Controller
              control={form.control}
              name="tagsInput"
              render={({ field }) => (
                <Input
                  label="Tags (comma-separated)"
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder="systems, reading"
                  autoCapitalize="none"
                />
              )}
            />
            <Controller
              control={form.control}
              name="readerSnapshotMd"
              render={({ field }) => (
                <Input
                  label="Offline Reader Snapshot (Markdown)"
                  value={field.value}
                  onChangeText={field.onChange}
                  placeholder="Paste clean article text or summary for offline reading..."
                  multiline
                />
              )}
            />
          </ScrollView>
        </ModalSafeArea>
      </Modal>
    </Screen>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    stack: { gap: 14 },
    section: { gap: 10 },
    iconBtn: {
      width: 32,
      height: 32,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    filterStrip: { gap: 8, paddingVertical: 2 },
    filterPill: {
      paddingHorizontal: 12,
      paddingVertical: 7,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
    },
    filterPillActive: { backgroundColor: palette.invertedBg, borderColor: palette.invertedBg },
    filterText: { fontSize: 12.5, fontWeight: "600", color: palette.fgMuted, ...TABULAR_NUMS },
    filterTextActive: { color: palette.invertedFg },
    bmCard: { gap: 6 },
    bmTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    bmMeta: { fontSize: 11.5, color: palette.fgMuted, ...TABULAR_NUMS },
    bmTitle: { fontSize: 15, fontWeight: "700", color: palette.fg },
    bmUrl: { fontSize: 12, color: palette.fgSubtle },
    resurfaceRow: { flexDirection: "row", gap: 8, marginTop: 4 },
    emptyCard: { gap: 10, alignItems: "flex-start" },
    modalRoot: { flex: 1, backgroundColor: palette.bg },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
      backgroundColor: palette.surface,
    },
    modalBody: { padding: 16, gap: 14 },
    pasteRow: { alignItems: "flex-start" },
  });
