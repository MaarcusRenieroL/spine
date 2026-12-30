import { Ionicons } from "@expo/vector-icons";
import type { NoteProperty, NotePropertyType } from "@spine/types";
import * as FileSystem from "expo-file-system";
import { useRouter } from "expo-router";
import * as Sharing from "expo-sharing";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { HudCard } from "../../components/hud";
import { NoteVersionsModal } from "../../components/knowledge/note-versions-modal";
import { RichMarkdownView } from "../../components/knowledge/rich-markdown-view";
import { NavHeader, SectionLabel } from "../../components/primitives";
import { Badge, Card, LoadingState, Select, type SelectOption, Text } from "../../components/ui";
import {
  extractMarkdownSection,
  extractWikiLinks,
  getActiveWikiQuery,
  getBacklinks,
  getUnlinkedMentions,
  linkFirstUnlinkedMention,
  resolveNoteByTitle,
} from "../../lib/knowledge-links";
import { insertRichSnippet } from "../../lib/knowledge-markdown";
import { serializeNoteToMarkdown } from "../../lib/knowledge-markdown-io";
import {
  type SelectionRange,
  countMarkdownStats,
  handleSmartEnter,
  insertCodeBlock,
  insertHorizontalRule,
  toggleLinePrefix,
  toggleMarkdownCheckboxAtLine,
  wrapSelection,
} from "../../lib/markdown-utils";
import { getFolderPath, useKnowledgeStore } from "../../state/knowledge-store";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import { getModuleAccent } from "../../theme/module-accents";
import type { ThemePalette } from "../../theme/themes";

const MAX_HISTORY = 30;

export function NoteEditorScreen({ noteId }: { noteId: string }) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const router = useRouter();
  const knowledgeAccent = getModuleAccent("knowledge", palette.isDark);

  const notes = useKnowledgeStore((s) => s.notes);
  const loading = useKnowledgeStore((s) => s.loading);
  const loadKnowledge = useKnowledgeStore((s) => s.loadKnowledge);
  const note = useMemo(() => notes.find((n) => n.id === noteId) ?? null, [notes, noteId]);

  useEffect(() => {
    if (!note && !loading) {
      void loadKnowledge();
    }
  }, [note, loading, loadKnowledge]);
  const folders = useKnowledgeStore((s) => s.folders);
  const stages = useKnowledgeStore((s) => s.stages);
  const allVersions = useKnowledgeStore((s) => s.noteVersions);
  const createNote = useKnowledgeStore((s) => s.createNote);
  const updateNote = useKnowledgeStore((s) => s.updateNote);
  const deleteNote = useKnowledgeStore((s) => s.deleteNote);
  const togglePinHub = useKnowledgeStore((s) => s.togglePinHub);
  const addTagToNote = useKnowledgeStore((s) => s.addTagToNote);
  const removeTagFromNote = useKnowledgeStore((s) => s.removeTagFromNote);
  const saveNoteSnapshot = useKnowledgeStore((s) => s.saveNoteSnapshot);
  const restoreNoteSnapshot = useKnowledgeStore((s) => s.restoreNoteSnapshot);

  const [mode, setMode] = useState<"PREVIEW" | "EDIT">(() =>
    note && note.bodyMd.trim().length > 0 ? "PREVIEW" : "EDIT",
  );
  const [tagInputOpen, setTagInputOpen] = useState(false);
  const [tagDraft, setTagDraft] = useState("");
  const [versionsOpen, setVersionsOpen] = useState(false);
  const [propsOpen, setPropsOpen] = useState(false);
  const [propKeyDraft, setPropKeyDraft] = useState("");
  const [propValDraft, setPropValDraft] = useState("");
  const [propTypeDraft, setPropTypeDraft] = useState<NotePropertyType>("TEXT");
  const [selection, setSelection] = useState<SelectionRange>({ start: 0, end: 0 });
  const [history, setHistory] = useState<string[]>(() => [note?.bodyMd ?? ""]);
  const [historyIdx, setHistoryIdx] = useState(0);
  const [connectionsOpen, setConnectionsOpen] = useState(true);
  const inputRef = useRef<TextInput>(null);

  const folderOptions = useMemo<SelectOption<string>[]>(() => {
    const opts: SelectOption<string>[] = [{ value: "", label: "Root (Unfiled)" }];
    for (const f of folders) {
      opts.push({ value: f.id, label: getFolderPath(folders, f.id) });
    }
    return opts;
  }, [folders]);

  const stageOptions = useMemo<SelectOption<string>[]>(
    () => stages.map((st) => ({ value: st.id, label: st.label })),
    [stages],
  );

  const backlinks = useMemo(() => (note ? getBacklinks(notes, note) : []), [notes, note]);
  const outgoingTargets = useMemo(() => {
    if (!note) return [];
    const seen = new Set<string>();
    const list: string[] = [];
    for (const link of extractWikiLinks(note.bodyMd)) {
      const k = link.target.toLowerCase();
      if (!seen.has(k)) {
        seen.add(k);
        list.push(link.target);
      }
    }
    return list;
  }, [note]);
  const noteVersions = useMemo(
    () => (note ? allVersions.filter((v) => v.noteId === note.id) : []),
    [allVersions, note],
  );
  const unlinkedMentions = useMemo(
    () => (note ? getUnlinkedMentions(notes, note) : []),
    [notes, note],
  );
  const activeWiki = useMemo(
    () => (note && mode === "EDIT" ? getActiveWikiQuery(note.bodyMd, selection.start) : null),
    [note, mode, selection.start],
  );
  const autocompleteNotes = useMemo(() => {
    if (!activeWiki || !note) return [];
    const q = activeWiki.query.trim().toLowerCase();
    return notes
      .filter((n) => n.id !== note.id)
      .filter((n) => !q || n.title.toLowerCase().includes(q))
      .slice(0, 8);
  }, [activeWiki, notes, note]);

  if (!note) {
    return (
      <SafeAreaView style={styles.safeArea}>
        <NavHeader title="Note" onBack={() => router.back()} />
        <View style={styles.missingWrap}>
          {loading ? (
            <LoadingState label="Loading note..." />
          ) : (
            <Card>
              <Text variant="muted">Note not found.</Text>
            </Card>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const folderPath = getFolderPath(folders, note.folderId);
  const stats = countMarkdownStats(note.bodyMd);
  const lineCount = note.bodyMd ? note.bodyMd.split("\n").length : 0;
  const canUndo = historyIdx > 0;
  const canRedo = historyIdx < history.length - 1;

  function commitBodyChange(nextText: string, nextSelection?: SelectionRange) {
    if (!note) return;
    updateNote(note.id, { bodyMd: nextText });
    setHistory((prev) => [...prev.slice(0, historyIdx + 1), nextText].slice(-MAX_HISTORY));
    setHistoryIdx((prev) => Math.min(prev + 1, MAX_HISTORY - 1));
    if (nextSelection) {
      setSelection(nextSelection);
    }
  }

  function handleUndo() {
    if (!note || !canUndo) return;
    const prevIdx = historyIdx - 1;
    const prevText = history[prevIdx];
    if (prevText === undefined) return;
    setHistoryIdx(prevIdx);
    updateNote(note.id, { bodyMd: prevText });
  }

  function handleRedo() {
    if (!note || !canRedo) return;
    const nextIdx = historyIdx + 1;
    const nextText = history[nextIdx];
    if (nextText === undefined) return;
    setHistoryIdx(nextIdx);
    updateNote(note.id, { bodyMd: nextText });
  }

  function applyEdit(result: { text: string; selection: SelectionRange }) {
    commitBodyChange(result.text, result.selection);
    inputRef.current?.focus();
  }

  function handleBodyInputChange(nextText: string) {
    if (!note) return;
    const smart = handleSmartEnter(note.bodyMd, nextText);
    commitBodyChange(smart ?? nextText);
  }

  function submitTag() {
    if (!note) return;
    if (tagDraft.trim()) {
      addTagToNote(note.id, tagDraft);
    }
    setTagDraft("");
    setTagInputOpen(false);
  }

  function handlePressWikiLink(target: string) {
    const found = resolveNoteByTitle(notes, target);
    if (found) {
      router.push(`/modules/knowledge/${found.id}`);
      return;
    }
    const createdId = createNote({
      title: target,
      bodyMd: "",
      folderId: note?.folderId ?? null,
      statusId: stages[0]?.id,
    });
    router.push(`/modules/knowledge/${createdId}`);
  }

  function handleResolveEmbed(target: string, heading?: string) {
    const found = resolveNoteByTitle(notes, target);
    if (!found) return null;
    const content = extractMarkdownSection(found.bodyMd, heading);
    if (content === null) {
      return {
        noteId: found.id,
        title: found.title,
        content: `Section "#${heading}" not found in [[${found.title}]].`,
      };
    }
    return { noteId: found.id, title: found.title, content };
  }

  function handleInsertAutocomplete(targetTitle: string) {
    if (!note || !activeWiki) return;
    const prefix = activeWiki.isEmbed ? "![[" : "[[";
    const inserted = `${prefix}${targetTitle}]]`;
    const nextText =
      note.bodyMd.slice(0, activeWiki.triggerStart) + inserted + note.bodyMd.slice(selection.start);
    const nextCursor = activeWiki.triggerStart + inserted.length;
    applyEdit({ text: nextText, selection: { start: nextCursor, end: nextCursor } });
  }

  const toolbarActions: Array<{
    key: string;
    label: string;
    onPress: () => void;
    disabled?: boolean;
  }> = [
    {
      key: "h1",
      label: "H1",
      onPress: () => applyEdit(toggleLinePrefix(note.bodyMd, selection, "# ")),
    },
    {
      key: "h2",
      label: "H2",
      onPress: () => applyEdit(toggleLinePrefix(note.bodyMd, selection, "## ")),
    },
    {
      key: "bold",
      label: "B",
      onPress: () => applyEdit(wrapSelection(note.bodyMd, selection, "**", "**", "bold")),
    },
    {
      key: "italic",
      label: "I",
      onPress: () => applyEdit(wrapSelection(note.bodyMd, selection, "*", "*", "italic")),
    },
    {
      key: "check",
      label: "Check",
      onPress: () => applyEdit(toggleLinePrefix(note.bodyMd, selection, "- [ ] ")),
    },
    {
      key: "wikilink",
      label: "[[Link]]",
      onPress: () => applyEdit(insertRichSnippet(note.bodyMd, selection, "wikilink")),
    },
    {
      key: "embed",
      label: "![[Embed]]",
      onPress: () => applyEdit(insertRichSnippet(note.bodyMd, selection, "embed")),
    },
    {
      key: "toggle",
      label: "Toggle",
      onPress: () => applyEdit(insertRichSnippet(note.bodyMd, selection, "toggle")),
    },
    {
      key: "callout",
      label: "Callout",
      onPress: () => applyEdit(insertRichSnippet(note.bodyMd, selection, "callout")),
    },
    {
      key: "code",
      label: "Code",
      onPress: () => applyEdit(insertCodeBlock(note.bodyMd, selection)),
    },
    {
      key: "table",
      label: "Table",
      onPress: () => applyEdit(insertRichSnippet(note.bodyMd, selection, "table")),
    },
    {
      key: "latex",
      label: "LaTeX",
      onPress: () => applyEdit(insertRichSnippet(note.bodyMd, selection, "latex")),
    },
    {
      key: "mermaid",
      label: "Mermaid",
      onPress: () => applyEdit(insertRichSnippet(note.bodyMd, selection, "mermaid")),
    },
    {
      key: "quote",
      label: "Quote",
      onPress: () => applyEdit(toggleLinePrefix(note.bodyMd, selection, "> ")),
    },
    {
      key: "hr",
      label: "HR",
      onPress: () => applyEdit(insertHorizontalRule(note.bodyMd, selection)),
    },
    { key: "undo", label: "Undo", onPress: handleUndo, disabled: !canUndo },
    { key: "redo", label: "Redo", onPress: handleRedo, disabled: !canRedo },
  ];

  return (
    <SafeAreaView style={styles.safeArea} edges={["top", "left", "right", "bottom"]}>
      <NavHeader
        title={folderPath}
        onBack={() => router.back()}
        right={
          <View style={styles.headerRight}>
            <Pressable
              onPress={() => {
                if (!note) return;
                void (async () => {
                  const md = serializeNoteToMarkdown(note);
                  const safeName =
                    note.title
                      .toLowerCase()
                      .replace(/[^a-z0-9]+/g, "-")
                      .replace(/^-+|-+$/g, "") || "note";
                  const path = `${FileSystem.cacheDirectory ?? ""}${safeName}.md`;
                  await FileSystem.writeAsStringAsync(path, md);
                  if (await Sharing.isAvailableAsync()) {
                    await Sharing.shareAsync(path, { mimeType: "text/markdown" });
                  }
                })();
              }}
              hitSlop={8}
              style={styles.iconBtn}
            >
              <Ionicons name="share-outline" size={18} color={palette.fg} />
            </Pressable>
            <Pressable onPress={() => setVersionsOpen(true)} hitSlop={8} style={styles.iconBtn}>
              <Ionicons name="time-outline" size={18} color={palette.fg} />
            </Pressable>
            <Pressable onPress={() => togglePinHub(note.id)} hitSlop={8} style={styles.iconBtn}>
              <Ionicons
                name={note.isPinnedHub ? "pin" : "pin-outline"}
                size={18}
                color={note.isPinnedHub ? knowledgeAccent.fg : palette.fg}
              />
            </Pressable>
            <Pressable
              onPress={() => setMode((m) => (m === "EDIT" ? "PREVIEW" : "EDIT"))}
              style={[styles.modePill, { backgroundColor: knowledgeAccent.fg }]}
              hitSlop={6}
            >
              <RNText style={[styles.modePillText, { color: palette.accentFg }]}>
                {mode === "EDIT" ? "Preview" : "Edit"}
              </RNText>
            </Pressable>
            <Pressable
              onPress={() => {
                deleteNote(note.id);
                router.back();
              }}
              hitSlop={8}
              style={styles.iconBtn}
            >
              <Ionicons name="trash-outline" size={18} color={palette.danger} />
            </Pressable>
          </View>
        }
      />

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.scrollBody}
          keyboardShouldPersistTaps="handled"
        >
          {mode === "EDIT" ? (
            <TextInput
              value={note.title}
              onChangeText={(t) => updateNote(note.id, { title: t })}
              placeholder="Note title..."
              placeholderTextColor={palette.fgSubtle}
              style={styles.titleInput}
            />
          ) : (
            <RNText style={styles.titleDisplay}>{note.title || "Untitled Note"}</RNText>
          )}

          <View style={styles.metaPickersRow}>
            <View style={styles.flex}>
              <Select
                value={note.folderId ?? ""}
                options={folderOptions}
                onChange={(val) => updateNote(note.id, { folderId: val || null })}
              />
            </View>
            <View style={styles.flex}>
              <Select
                value={note.statusId}
                options={stageOptions}
                onChange={(val) => updateNote(note.id, { statusId: val })}
              />
            </View>
          </View>

          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.tagsBar}
          >
            {note.tags.map((tag) => (
              <Pressable
                key={tag}
                onPress={() => removeTagFromNote(note.id, tag)}
                style={styles.tagChip}
              >
                <RNText style={styles.tagChipText}>#{tag}</RNText>
                <Ionicons name="close" size={12} color={palette.fgMuted} />
              </Pressable>
            ))}

            {tagInputOpen ? (
              <View style={styles.tagAddBox}>
                <TextInput
                  value={tagDraft}
                  onChangeText={setTagDraft}
                  onSubmitEditing={submitTag}
                  onBlur={submitTag}
                  placeholder="tag-name"
                  placeholderTextColor={palette.fgSubtle}
                  autoFocus
                  autoCapitalize="none"
                  style={styles.tagInput}
                />
              </View>
            ) : (
              <Pressable onPress={() => setTagInputOpen(true)} style={styles.addTagBtn}>
                <Ionicons name="add" size={13} color={palette.fgMuted} />
                <RNText style={styles.addTagText}>Tag</RNText>
              </Pressable>
            )}
          </ScrollView>

          <View style={styles.propsSection}>
            <Pressable onPress={() => setPropsOpen((v) => !v)} style={styles.propsHeader}>
              <View style={styles.propsTitleRow}>
                <Ionicons
                  name={propsOpen ? "chevron-down" : "chevron-forward"}
                  size={14}
                  color={palette.fgMuted}
                />
                <RNText style={styles.propsLabel}>Properties ({note.properties.length})</RNText>
              </View>
            </Pressable>

            {propsOpen ? (
              <HudCard accent={knowledgeAccent.fg} style={styles.propsCard}>
                {note.properties.map((prop) => (
                  <View key={prop.key} style={styles.propRow}>
                    <Badge label={prop.type} />
                    <RNText style={styles.propKey}>{prop.key}:</RNText>
                    <RNText style={styles.propVal} numberOfLines={1}>
                      {prop.value}
                    </RNText>
                    <Pressable
                      onPress={() =>
                        updateNote(note.id, {
                          properties: note.properties.filter((p) => p.key !== prop.key),
                        })
                      }
                      hitSlop={6}
                    >
                      <Ionicons name="close" size={15} color={palette.fgMuted} />
                    </Pressable>
                  </View>
                ))}
                <View style={styles.propAddRow}>
                  <TextInput
                    value={propKeyDraft}
                    onChangeText={setPropKeyDraft}
                    placeholder="Key"
                    placeholderTextColor={palette.fgSubtle}
                    style={[styles.propInput, { flex: 1 }]}
                  />
                  <TextInput
                    value={propValDraft}
                    onChangeText={setPropValDraft}
                    placeholder="Value"
                    placeholderTextColor={palette.fgSubtle}
                    style={[styles.propInput, { flex: 1.4 }]}
                  />
                  <Pressable
                    onPress={() => {
                      const types: NotePropertyType[] = [
                        "TEXT",
                        "NUMBER",
                        "DATE",
                        "BOOL",
                        "SELECT",
                      ];
                      const next =
                        types[(types.indexOf(propTypeDraft) + 1) % types.length] ?? "TEXT";
                      setPropTypeDraft(next);
                    }}
                    style={styles.propTypeBtn}
                  >
                    <RNText style={styles.propTypeText}>{propTypeDraft}</RNText>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      const k = propKeyDraft.trim();
                      if (!k) return;
                      const nextProp: NoteProperty = {
                        key: k,
                        value: propValDraft.trim(),
                        type: propTypeDraft,
                      };
                      const filtered = note.properties.filter((p) => p.key !== k);
                      updateNote(note.id, { properties: [...filtered, nextProp] });
                      setPropKeyDraft("");
                      setPropValDraft("");
                    }}
                    style={[styles.propAddBtn, { backgroundColor: knowledgeAccent.fg }]}
                  >
                    <Ionicons name="add" size={16} color={palette.accentFg} />
                  </Pressable>
                </View>
              </HudCard>
            ) : null}
          </View>

          <View style={styles.divider} />

          {mode === "EDIT" ? (
            <TextInput
              ref={inputRef}
              value={note.bodyMd}
              onChangeText={handleBodyInputChange}
              onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
              multiline
              textAlignVertical="top"
              placeholder="Write rich Markdown... supports toggles, > [!NOTE] callouts, tables, $$LaTeX$$, and ```mermaid```."
              placeholderTextColor={palette.fgSubtle}
              style={styles.editorInput}
            />
          ) : (
            <View style={styles.previewContainer}>
              <RichMarkdownView
                markdown={note.bodyMd}
                onToggleCheckbox={(lineIdx) => {
                  const toggled = toggleMarkdownCheckboxAtLine(note.bodyMd, lineIdx);
                  commitBodyChange(toggled);
                }}
                onPressWikiLink={handlePressWikiLink}
                resolveEmbed={handleResolveEmbed}
              />

              <View style={styles.connectionsSection}>
                <Pressable
                  onPress={() => setConnectionsOpen((v) => !v)}
                  style={styles.connectionsHeader}
                >
                  <View style={styles.connectionsTitleRow}>
                    <Ionicons
                      name={connectionsOpen ? "chevron-down" : "chevron-forward"}
                      size={16}
                      color={palette.fgMuted}
                    />
                    <SectionLabel
                      label={`Connections · ${backlinks.length} Backlinks · ${unlinkedMentions.length} Mentions`}
                    />
                  </View>
                </Pressable>

                {connectionsOpen ? (
                  <View style={styles.connectionsBody}>
                    {(backlinks.length > 0 || outgoingTargets.length > 0) && (
                      <HudCard accent={knowledgeAccent.fg} style={styles.graphCard}>
                        <RNText style={styles.graphCaption}>LOCAL CONNECTION GRAPH</RNText>
                        <View style={styles.graphRow}>
                          {backlinks.length > 0 ? (
                            <View style={styles.graphCol}>
                              {backlinks.slice(0, 3).map((bl) => (
                                <Pressable
                                  key={`g-in-${bl.note.id}`}
                                  onPress={() => router.push(`/modules/knowledge/${bl.note.id}`)}
                                  style={styles.graphNode}
                                >
                                  <RNText style={styles.graphNodeText} numberOfLines={1}>
                                    {bl.note.title}
                                  </RNText>
                                </Pressable>
                              ))}
                            </View>
                          ) : null}
                          {backlinks.length > 0 ? (
                            <Ionicons name="arrow-forward" size={14} color={palette.fgMuted} />
                          ) : null}
                          <View
                            style={[
                              styles.graphNode,
                              {
                                backgroundColor: knowledgeAccent.fg,
                                borderColor: knowledgeAccent.fg,
                                maxWidth: 140,
                              },
                            ]}
                          >
                            <RNText
                              style={[styles.graphNodeCenterText, { color: palette.accentFg }]}
                              numberOfLines={1}
                            >
                              {note.title}
                            </RNText>
                          </View>
                          {outgoingTargets.length > 0 ? (
                            <Ionicons name="arrow-forward" size={14} color={palette.fgMuted} />
                          ) : null}
                          {outgoingTargets.length > 0 ? (
                            <View style={styles.graphCol}>
                              {outgoingTargets.slice(0, 3).map((tgt) => (
                                <Pressable
                                  key={`g-out-${tgt}`}
                                  onPress={() => handlePressWikiLink(tgt)}
                                  style={styles.graphNode}
                                >
                                  <RNText style={styles.graphNodeText} numberOfLines={1}>
                                    {tgt}
                                  </RNText>
                                </Pressable>
                              ))}
                            </View>
                          ) : null}
                        </View>
                      </HudCard>
                    )}

                    {backlinks.length === 0 && unlinkedMentions.length === 0 ? (
                      <HudCard>
                        <Text variant="muted">
                          No backlinks or unlinked mentions yet. Reference this note with{" "}
                          {`[[${note.title}]]`}.
                        </Text>
                      </HudCard>
                    ) : null}

                    {backlinks.map((bl) => (
                      <HudCard
                        key={`bl-${bl.note.id}`}
                        accent={knowledgeAccent.fg}
                        onPress={() => router.push(`/modules/knowledge/${bl.note.id}`)}
                        style={styles.connectionCard}
                      >
                        <View style={styles.connectionTop}>
                          <RNText style={styles.connectionTitle} numberOfLines={1}>
                            {bl.note.title}
                          </RNText>
                          <Badge label={bl.isEmbed ? "Embed" : "Backlink"} tone="accent" />
                        </View>
                        {bl.snippet ? (
                          <RNText style={styles.connectionSnippet} numberOfLines={2}>
                            {bl.snippet}
                          </RNText>
                        ) : null}
                      </HudCard>
                    ))}

                    {unlinkedMentions.map((um) => (
                      <HudCard
                        key={`um-${um.note.id}`}
                        accent={palette.borderStrong}
                        style={styles.connectionCard}
                      >
                        <View style={styles.connectionTop}>
                          <Pressable
                            style={styles.flex}
                            onPress={() => router.push(`/modules/knowledge/${um.note.id}`)}
                          >
                            <RNText style={styles.connectionTitle} numberOfLines={1}>
                              {um.note.title}
                            </RNText>
                          </Pressable>
                          <Pressable
                            onPress={() => {
                              const linked = linkFirstUnlinkedMention(um.note.bodyMd, note.title);
                              updateNote(um.note.id, { bodyMd: linked });
                            }}
                            style={[styles.linkMentionBtn, { backgroundColor: knowledgeAccent.fg }]}
                            hitSlop={6}
                          >
                            <RNText style={[styles.linkMentionText, { color: palette.accentFg }]}>
                              + Link
                            </RNText>
                          </Pressable>
                        </View>
                        {um.snippet ? (
                          <RNText style={styles.connectionSnippet} numberOfLines={2}>
                            {um.snippet}
                          </RNText>
                        ) : null}
                      </HudCard>
                    ))}
                  </View>
                ) : null}
              </View>
            </View>
          )}
        </ScrollView>

        {mode === "EDIT" ? (
          <View style={styles.toolbarWrap}>
            {activeWiki && autocompleteNotes.length > 0 ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.autocompleteScroll}
                keyboardShouldPersistTaps="always"
              >
                {autocompleteNotes.map((cand) => (
                  <Pressable
                    key={cand.id}
                    onPress={() => handleInsertAutocomplete(cand.title)}
                    style={styles.autocompleteChip}
                  >
                    <Ionicons
                      name={activeWiki.isEmbed ? "layers-outline" : "link-outline"}
                      size={13}
                      color={palette.accent}
                    />
                    <RNText style={styles.autocompleteText} numberOfLines={1}>
                      {cand.title}
                    </RNText>
                  </Pressable>
                ))}
              </ScrollView>
            ) : null}
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.toolbarScroll}
              keyboardShouldPersistTaps="always"
            >
              {toolbarActions.map((act) => (
                <Pressable
                  key={act.key}
                  disabled={act.disabled}
                  onPress={act.onPress}
                  style={[styles.toolBtn, act.disabled && styles.toolBtnDisabled]}
                >
                  <RNText style={styles.toolBtnText}>{act.label}</RNText>
                </Pressable>
              ))}
            </ScrollView>
            <View style={styles.statsBar}>
              <RNText style={styles.statsText}>
                {stats.words} words · {stats.chars} chars · {lineCount} lines
              </RNText>
            </View>
          </View>
        ) : null}
      </KeyboardAvoidingView>

      <NoteVersionsModal
        visible={versionsOpen}
        versions={noteVersions}
        onClose={() => setVersionsOpen(false)}
        onSaveSnapshot={(summary) => saveNoteSnapshot(note.id, summary)}
        onRestoreSnapshot={(versionId) => restoreNoteSnapshot(note.id, versionId)}
      />
    </SafeAreaView>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    safeArea: { flex: 1, backgroundColor: palette.bg },
    missingWrap: { padding: 16 },
    headerRight: { flexDirection: "row", alignItems: "center", gap: 8 },
    iconBtn: {
      width: 32,
      height: 32,
      borderRadius: 8,
      alignItems: "center",
      justifyContent: "center",
    },
    modePill: {
      paddingHorizontal: 11,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: palette.invertedBg,
    },
    modePillText: { fontSize: 12, fontWeight: "700", color: palette.invertedFg },
    scrollBody: { padding: 16, gap: 12, paddingBottom: 32 },
    titleInput: {
      fontSize: 22,
      fontWeight: "800",
      color: palette.fg,
      letterSpacing: -0.3,
      paddingVertical: 4,
    },
    titleDisplay: {
      fontSize: 22,
      fontWeight: "800",
      color: palette.fg,
      letterSpacing: -0.3,
      lineHeight: 28,
    },
    metaPickersRow: { flexDirection: "row", gap: 10 },
    tagsBar: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 2 },
    tagChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 999,
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
    },
    tagChipText: { fontSize: 12, fontWeight: "600", color: palette.fg },
    addTagBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 3,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderStyle: "dashed",
      borderColor: palette.borderStrong,
    },
    addTagText: { fontSize: 12, fontWeight: "600", color: palette.fgMuted },
    tagAddBox: {
      paddingHorizontal: 10,
      paddingVertical: 4,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.accent,
      backgroundColor: palette.surface,
    },
    tagInput: { fontSize: 12, color: palette.fg, minWidth: 72, padding: 0 },
    divider: { height: StyleSheet.hairlineWidth, backgroundColor: palette.border },
    editorInput: {
      minHeight: 320,
      fontSize: 14.5,
      lineHeight: 22,
      color: palette.fg,
      fontFamily: MONO_FONT,
    },
    toolbarWrap: {
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: palette.border,
      backgroundColor: palette.surface,
    },
    toolbarScroll: { paddingHorizontal: 10, paddingVertical: 8, gap: 6 },
    toolBtn: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
    },
    toolBtnDisabled: { opacity: 0.4 },
    toolBtnText: { fontSize: 12, fontWeight: "700", color: palette.fg },
    statsBar: {
      paddingHorizontal: 14,
      paddingBottom: 6,
      alignItems: "flex-end",
    },
    statsText: {
      fontSize: 11,
      color: palette.fgSubtle,
      ...TABULAR_NUMS,
    },
    previewContainer: { gap: 20 },
    connectionsSection: {
      marginTop: 8,
      paddingTop: 14,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: palette.border,
      gap: 10,
    },
    connectionsHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
    },
    connectionsTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    connectionsBody: { gap: 8 },
    connectionCard: { gap: 5, padding: 12 },
    connectionTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    connectionTitle: { fontSize: 13.5, fontWeight: "700", color: palette.fg, flex: 1 },
    connectionSnippet: { fontSize: 12, color: palette.fgMuted, lineHeight: 17 },
    linkMentionBtn: {
      paddingHorizontal: 9,
      paddingVertical: 4,
      borderRadius: 7,
      backgroundColor: palette.invertedBg,
    },
    linkMentionText: { fontSize: 11.5, fontWeight: "700", color: palette.invertedFg },
    autocompleteScroll: {
      paddingHorizontal: 10,
      paddingTop: 8,
      paddingBottom: 2,
      gap: 6,
    },
    autocompleteChip: {
      flexDirection: "row",
      alignItems: "center",
      gap: 5,
      paddingHorizontal: 10,
      paddingVertical: 5,
      borderRadius: 999,
      borderWidth: 1,
      borderColor: palette.accent,
      backgroundColor: palette.surfaceAlt,
      maxWidth: 220,
    },
    autocompleteText: { fontSize: 12, fontWeight: "700", color: palette.fg },
    propsSection: { gap: 6 },
    propsHeader: { paddingVertical: 2 },
    propsTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    propsLabel: { fontSize: 12.5, fontWeight: "700", color: palette.fgMuted },
    propsCard: { gap: 8, padding: 10 },
    propRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    propKey: { fontSize: 12.5, fontWeight: "700", color: palette.fg },
    propVal: { flex: 1, fontSize: 12.5, color: palette.fgMuted },
    propAddRow: { flexDirection: "row", alignItems: "center", gap: 6, marginTop: 2 },
    propInput: {
      height: 32,
      paddingHorizontal: 8,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      fontSize: 12,
      color: palette.fg,
    },
    propTypeBtn: {
      height: 32,
      paddingHorizontal: 8,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surfaceAlt,
      justifyContent: "center",
    },
    propTypeText: { fontSize: 10.5, fontWeight: "700", color: palette.fgMuted },
    propAddBtn: {
      width: 32,
      height: 32,
      borderRadius: 8,
      backgroundColor: palette.invertedBg,
      alignItems: "center",
      justifyContent: "center",
    },
    graphCard: { padding: 12, gap: 10 },
    graphCaption: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      fontWeight: "700",
      color: palette.fgSubtle,
      letterSpacing: 0.6,
    },
    graphRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      flexWrap: "wrap",
      gap: 8,
    },
    graphCol: { gap: 5, maxWidth: 120 },
    graphNode: {
      paddingHorizontal: 8,
      paddingVertical: 5,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      backgroundColor: palette.surfaceAlt,
    },
    graphNodeText: { fontSize: 11.5, fontWeight: "600", color: palette.fg },
    graphNodeCenter: {
      backgroundColor: palette.invertedBg,
      borderColor: palette.invertedBg,
      maxWidth: 140,
    },
    graphNodeCenterText: { fontSize: 11.5, fontWeight: "700", color: palette.invertedFg },
  });
