import { Ionicons } from "@expo/vector-icons";
import { zodResolver } from "@hookform/resolvers/zod";
import { toDateString } from "@spine/core";
import type { BookmarkStatus } from "@spine/types";
import * as Clipboard from "expo-clipboard";
import { useRouter } from "expo-router";
import { useEffect, useMemo, useState } from "react";
import { Controller, useForm } from "react-hook-form";
import { Pressable, Text as RNText, StyleSheet, View } from "react-native";
import { z } from "zod";
import {
  BottomSheet,
  CellText,
  ChipRow,
  type DataColumn,
  DataTable,
  HudCard,
  HudEmpty,
  HudHero,
  ProgressBar,
  type TableDensity,
  type TableSort,
} from "../../components/hud";
import { NavHeader, Screen, SectionLabel, SegmentedControl } from "../../components/primitives";
import { Badge, Button, Input } from "../../components/ui";
import {
  type KnowledgeBookmark,
  normalizeTag,
  useKnowledgeStore,
} from "../../state/knowledge-store";
import { useXpStore } from "../../state/xp-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

type StatusFilter = "ALL" | BookmarkStatus;
type QueueView = "CARDS" | "TABLE";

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
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);

  const bookmarks = useKnowledgeStore((s) => s.bookmarks);
  const loading = useKnowledgeStore((s) => s.loading);
  const loadKnowledge = useKnowledgeStore((s) => s.loadKnowledge);
  const createBookmark = useKnowledgeStore((s) => s.createBookmark);
  const updateBookmark = useKnowledgeStore((s) => s.updateBookmark);
  const { summary: xpSummary, loadXp } = useXpStore();

  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [queueView, setQueueView] = useState<QueueView>("CARDS");
  const [density, setDensity] = useState<TableDensity>("comfortable");
  const [sort, setSort] = useState<TableSort>({ key: "status", dir: "asc" });
  const [captureOpen, setCaptureOpen] = useState(false);

  useEffect(() => {
    void loadXp();
  }, [loadXp]);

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
    const base = filter === "ALL" ? [...bookmarks] : bookmarks.filter((b) => b.status === filter);
    base.sort((a, b) => {
      let cmp = 0;
      if (sort.key === "title") {
        cmp = a.title.localeCompare(b.title);
      } else if (sort.key === "highlights") {
        cmp = a.highlights.length - b.highlights.length;
      } else if (sort.key === "cards") {
        cmp = a.flashcards.length - b.flashcards.length;
      } else {
        cmp = a.status.localeCompare(b.status);
      }
      return sort.dir === "asc" ? cmp : -cmp;
    });
    return base;
  }, [bookmarks, filter, sort]);

  const toReadCount = bookmarks.filter((b) => b.status === "TO_READ").length;
  const inProgressCount = bookmarks.filter((b) => b.status === "IN_PROGRESS").length;
  const doneCount = bookmarks.filter((b) => b.status === "DONE").length;
  const completionPct = bookmarks.length > 0 ? Math.round((doneCount / bookmarks.length) * 100) : 0;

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

  function statusAccent(status: BookmarkStatus): string {
    if (status === "DONE") return palette.success;
    if (status === "IN_PROGRESS") return knowledgeAccent.fg;
    return palette.borderStrong;
  }

  const columns = useMemo<DataColumn<KnowledgeBookmark>[]>(
    () => [
      {
        key: "title",
        label: "Title",
        sortable: true,
        render: (row) => <CellText>{row.title}</CellText>,
      },
      {
        key: "status",
        label: "Status",
        width: 88,
        sortable: true,
        render: (row) => (
          <CellText color={row.status === "DONE" ? palette.success : knowledgeAccent.fg}>
            {row.status === "IN_PROGRESS" ? "Reading" : row.status === "DONE" ? "Done" : "Queued"}
          </CellText>
        ),
      },
      {
        key: "highlights",
        label: "HL",
        width: 44,
        align: "right",
        sortable: true,
        render: (row) => <CellText mono>{row.highlights.length}</CellText>,
      },
      {
        key: "cards",
        label: "Cards",
        width: 54,
        align: "right",
        sortable: true,
        render: (row) => <CellText mono>{row.flashcards.length}</CellText>,
      },
    ],
    [knowledgeAccent.fg, palette.success],
  );

  const handleSaveBookmark = form.handleSubmit(async (values) => {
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
  });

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
        <HudHero
          kicker="Bookmarks & Reader"
          title={`${toReadCount + inProgressCount} In Queue`}
          summary={xpSummary}
          accent={knowledgeAccent.fg}
          stats={[
            { label: "To Read", value: `${toReadCount}` },
            { label: "Reading", value: `${inProgressCount}`, color: knowledgeAccent.fg },
            { label: "Done", value: `${doneCount}`, color: palette.success },
          ]}
        />

        {bookmarks.length > 0 ? (
          <HudCard accent={knowledgeAccent.fg} style={styles.progressCard}>
            <View style={styles.progressTop}>
              <RNText style={styles.progressLabel}>Queue Completion</RNText>
              <RNText style={[styles.progressPct, { color: knowledgeAccent.fg }, TABULAR_NUMS]}>
                {completionPct}%
              </RNText>
            </View>
            <ProgressBar pct={completionPct} color={knowledgeAccent.fg} height={7} />
          </HudCard>
        ) : null}

        {dueResurface.length > 0 ? (
          <View style={styles.section}>
            <SectionLabel label={`Spaced Resurfacing (${dueResurface.length} Due)`} />
            {dueResurface.map((bm) => (
              <HudCard
                key={`res-${bm.id}`}
                accent={palette.warning}
                onPress={() => router.push(`/modules/knowledge/bookmark/${bm.id}`)}
                style={styles.bmCard}
              >
                <RNText style={styles.bmTitle} numberOfLines={1}>
                  {bm.title}
                </RNText>
                <RNText style={styles.bmUrl} numberOfLines={1}>
                  {bm.url}
                </RNText>
                <View style={styles.resurfaceRow}>
                  <Button
                    label="Review"
                    size="sm"
                    variant="accent"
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
              </HudCard>
            ))}
          </View>
        ) : null}

        <SegmentedControl<QueueView>
          value={queueView}
          onChange={setQueueView}
          options={[
            { value: "CARDS", label: "Cards" },
            { value: "TABLE", label: "Queue Table" },
          ]}
        />

        <ChipRow<StatusFilter>
          value={filter}
          onChange={setFilter}
          accent={knowledgeAccent.fg}
          options={[
            { value: "ALL", label: `All (${bookmarks.length})` },
            { value: "TO_READ", label: `To Read (${toReadCount})` },
            { value: "IN_PROGRESS", label: `In Progress (${inProgressCount})` },
            { value: "DONE", label: `Done (${doneCount})` },
          ]}
        />

        {filtered.length === 0 ? (
          <HudEmpty
            icon="bookmark-outline"
            title="Reading Queue Empty"
            hint="Save articles, docs, or videos with offline reader snapshots, highlights, and inline flashcards."
            action={
              <Button
                label="+ Save Bookmark"
                variant="accent"
                onPress={() => setCaptureOpen(true)}
              />
            }
          />
        ) : queueView === "TABLE" ? (
          <DataTable
            title="Reading Queue"
            rows={filtered}
            columns={columns}
            rowKey={(b) => b.id}
            density={density}
            onDensityChange={setDensity}
            sort={sort}
            onSortChange={setSort}
            onRowPress={(b) => router.push(`/modules/knowledge/bookmark/${b.id}`)}
          />
        ) : (
          filtered.map((bm) => (
            <HudCard
              key={bm.id}
              accent={statusAccent(bm.status)}
              onPress={() => router.push(`/modules/knowledge/bookmark/${bm.id}`)}
              style={styles.bmCard}
            >
              <View style={styles.bmTop}>
                <Badge
                  label={bm.status.replace("_", " ")}
                  tone={
                    bm.status === "DONE"
                      ? "success"
                      : bm.status === "IN_PROGRESS"
                        ? "accent"
                        : "default"
                  }
                />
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
            </HudCard>
          ))
        )}
      </View>

      <BottomSheet
        visible={captureOpen}
        tall
        title="Save Bookmark"
        subtitle="Capture URL, tags & offline reader snapshot"
        onClose={() => setCaptureOpen(false)}
        footer={
          <Button
            label="Save Bookmark"
            variant="accent"
            onPress={() => void handleSaveBookmark()}
          />
        }
      >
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
      </BottomSheet>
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
    progressCard: { paddingVertical: 12, paddingRight: 14, gap: 8 },
    progressTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    progressLabel: { fontSize: 13, fontWeight: "700", color: palette.fg },
    progressPct: { fontFamily: MONO_FONT, fontSize: 12.5, fontWeight: "800" },
    bmCard: { gap: 6, paddingVertical: 14, paddingRight: 14 },
    bmTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 },
    bmMeta: { fontFamily: MONO_FONT, fontSize: 11, color: palette.fgMuted, ...TABULAR_NUMS },
    bmTitle: { fontSize: 15, fontWeight: "800", color: palette.fg },
    bmUrl: { fontSize: 12, color: palette.fgSubtle },
    resurfaceRow: { flexDirection: "row", gap: 8, marginTop: 4 },
    pasteRow: { alignItems: "flex-start" },
  });
