import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import {
  KeyboardAvoidingView,
  Linking,
  Modal,
  Platform,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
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
import { MONO_FONT, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";
import { ModalSafeArea } from "../primitives";

const SAFE_LINK_RE = /^(https?:\/\/|mailto:)/i;
const MAX_HISTORY = 30;

function openSafeLink(url: string) {
  if (!SAFE_LINK_RE.test(url)) return;
  void Linking.openURL(url).catch(() => {});
}

function renderInlineFormatted(text: string, styles: ReturnType<typeof createStyles>) {
  const tokenRe = /(`[^`]+`|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*)/g;
  const nodes: React.ReactNode[] = [];
  let lastIndex = 0;

  for (const match of text.matchAll(tokenRe)) {
    const idx = match.index ?? 0;
    if (idx > lastIndex) {
      nodes.push(<RNText key={`t-${lastIndex}`}>{text.slice(lastIndex, idx)}</RNText>);
    }

    const token = match[0];
    const key = `tok-${idx}`;

    if (token.startsWith("`") && token.endsWith("`") && token.length >= 2) {
      nodes.push(
        <RNText key={key} style={styles.inlineCode}>
          {token.slice(1, -1)}
        </RNText>,
      );
    } else if (token.startsWith("[")) {
      const linkMatch = token.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (linkMatch) {
        const label = linkMatch[1] ?? "";
        const url = (linkMatch[2] ?? "").trim();
        nodes.push(
          <RNText
            key={key}
            style={styles.linkText}
            onPress={SAFE_LINK_RE.test(url) ? () => openSafeLink(url) : undefined}
          >
            {label}
          </RNText>,
        );
      } else {
        nodes.push(<RNText key={key}>{token}</RNText>);
      }
    } else if (token.startsWith("**") && token.endsWith("**") && token.length >= 4) {
      nodes.push(
        <RNText key={key} style={styles.boldText}>
          {token.slice(2, -2)}
        </RNText>,
      );
    } else if (token.startsWith("~~") && token.endsWith("~~") && token.length >= 4) {
      nodes.push(
        <RNText key={key} style={styles.strikeText}>
          {token.slice(2, -2)}
        </RNText>,
      );
    } else if (token.startsWith("*") && token.endsWith("*") && token.length >= 2) {
      nodes.push(
        <RNText key={key} style={styles.italicText}>
          {token.slice(1, -1)}
        </RNText>,
      );
    } else {
      nodes.push(<RNText key={key}>{token}</RNText>);
    }

    lastIndex = idx + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(<RNText key={`t-${lastIndex}`}>{text.slice(lastIndex)}</RNText>);
  }

  return nodes;
}

type PreviewBlock =
  | { type: "code"; lang: string; content: string; key: string }
  | { type: "blank"; key: string }
  | { type: "hr"; key: string }
  | { type: "heading"; level: 1 | 2 | 3; text: string; key: string }
  | { type: "quote"; text: string; key: string }
  | { type: "checkbox"; checked: boolean; text: string; lineIndex: number; key: string }
  | { type: "bullet"; text: string; key: string }
  | { type: "ordered"; num: string; text: string; key: string }
  | { type: "paragraph"; text: string; key: string };

function parseMarkdownBlocks(markdown: string): PreviewBlock[] {
  const lines = markdown.split("\n");
  const blocks: PreviewBlock[] = [];

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i] ?? "";
    const line = raw.trimEnd();

    if (line.trimStart().startsWith("```")) {
      const lang = line.trimStart().slice(3).trim();
      const codeLines: string[] = [];
      let j = i + 1;
      while (j < lines.length) {
        const nextLine = (lines[j] ?? "").trimEnd();
        if (nextLine.trimStart().startsWith("```")) break;
        codeLines.push(lines[j] ?? "");
        j++;
      }
      blocks.push({
        type: "code",
        lang,
        content: codeLines.join("\n"),
        key: `code-${i}`,
      });
      i = j;
      continue;
    }

    if (!line.trim()) {
      blocks.push({ type: "blank", key: `blank-${i}` });
      continue;
    }

    if (/^\s*(---+|\*\*\*+)\s*$/.test(line)) {
      blocks.push({ type: "hr", key: `hr-${i}` });
      continue;
    }

    if (line.startsWith("### ")) {
      blocks.push({ type: "heading", level: 3, text: line.slice(4), key: `h3-${i}` });
      continue;
    }
    if (line.startsWith("## ")) {
      blocks.push({ type: "heading", level: 2, text: line.slice(3), key: `h2-${i}` });
      continue;
    }
    if (line.startsWith("# ")) {
      blocks.push({ type: "heading", level: 1, text: line.slice(2), key: `h1-${i}` });
      continue;
    }

    const quoteMatch = line.match(/^\s*>\s?(.*)$/);
    if (quoteMatch) {
      blocks.push({ type: "quote", text: quoteMatch[1] ?? "", key: `q-${i}` });
      continue;
    }

    const checkMatch = line.match(/^\s*-\s\[([ xX])\]\s(.*)$/);
    if (checkMatch) {
      blocks.push({
        type: "checkbox",
        checked: checkMatch[1] !== " ",
        text: checkMatch[2] ?? "",
        lineIndex: i,
        key: `chk-${i}`,
      });
      continue;
    }

    const bulletMatch = line.match(/^\s*[-*]\s(.*)$/);
    if (bulletMatch) {
      blocks.push({ type: "bullet", text: bulletMatch[1] ?? "", key: `ul-${i}` });
      continue;
    }

    const orderedMatch = line.match(/^\s*(\d+)\.\s(.*)$/);
    if (orderedMatch) {
      blocks.push({
        type: "ordered",
        num: orderedMatch[1] ?? "1",
        text: orderedMatch[2] ?? "",
        key: `ol-${i}`,
      });
      continue;
    }

    blocks.push({ type: "paragraph", text: line, key: `p-${i}` });
  }

  return blocks;
}

export function MarkdownPreview({
  markdown,
  onToggleCheckbox,
}: {
  markdown: string;
  onToggleCheckbox?: (nextMarkdown: string) => void;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const blocks = parseMarkdownBlocks(markdown);

  return (
    <View style={styles.previewWrap}>
      {blocks.map((block) => {
        switch (block.type) {
          case "blank":
            return <View key={block.key} style={styles.blankLine} />;
          case "hr":
            return <View key={block.key} style={styles.hrLine} />;
          case "code":
            return (
              <View key={block.key} style={styles.codeBlock}>
                {block.lang ? <RNText style={styles.codeLang}>{block.lang}</RNText> : null}
                <RNText style={styles.codeBlockText}>{block.content}</RNText>
              </View>
            );
          case "heading":
            return (
              <RNText
                key={block.key}
                style={block.level === 1 ? styles.h1 : block.level === 2 ? styles.h2 : styles.h3}
              >
                {renderInlineFormatted(block.text, styles)}
              </RNText>
            );
          case "quote":
            return (
              <View key={block.key} style={styles.quoteBox}>
                <RNText style={styles.quoteText}>
                  {renderInlineFormatted(block.text, styles)}
                </RNText>
              </View>
            );
          case "checkbox":
            return (
              <Pressable
                key={block.key}
                disabled={!onToggleCheckbox}
                onPress={() =>
                  onToggleCheckbox?.(toggleMarkdownCheckboxAtLine(markdown, block.lineIndex))
                }
                style={({ pressed }) => [
                  styles.listRow,
                  onToggleCheckbox && pressed ? styles.checkboxPressed : null,
                ]}
              >
                <Ionicons
                  name={block.checked ? "checkbox" : "square-outline"}
                  size={20}
                  color={block.checked ? palette.fgMuted : palette.fg}
                  style={styles.checkboxIcon}
                />
                <RNText
                  style={[
                    styles.bodyLine,
                    styles.listText,
                    block.checked ? styles.checkedLine : null,
                  ]}
                >
                  {renderInlineFormatted(block.text, styles)}
                </RNText>
              </Pressable>
            );
          case "bullet":
            return (
              <View key={block.key} style={styles.listRow}>
                <RNText style={styles.bulletMarker}>•</RNText>
                <RNText style={[styles.bodyLine, styles.listText]}>
                  {renderInlineFormatted(block.text, styles)}
                </RNText>
              </View>
            );
          case "ordered":
            return (
              <View key={block.key} style={styles.listRow}>
                <RNText style={styles.orderedMarker}>{block.num}.</RNText>
                <RNText style={[styles.bodyLine, styles.listText]}>
                  {renderInlineFormatted(block.text, styles)}
                </RNText>
              </View>
            );
          case "paragraph":
            return (
              <RNText key={block.key} style={styles.bodyLine}>
                {renderInlineFormatted(block.text, styles)}
              </RNText>
            );
        }
      })}
    </View>
  );
}

type ToolItem = {
  id: string;
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  accessibilityLabel: string;
  onPress: () => void;
  disabled?: boolean;
  italic?: boolean;
  strike?: boolean;
};

export function MarkdownEditor({
  label,
  value,
  onChangeText,
  placeholder = "Write Markdown notes...",
  error,
}: {
  label?: string;
  value: string;
  onChangeText: (text: string) => void;
  placeholder?: string;
  error?: string;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const [mode, setMode] = useState<"write" | "preview">("write");
  const [expanded, setExpanded] = useState(false);
  const [selection, setSelection] = useState<SelectionRange>({
    start: value.length,
    end: value.length,
  });
  const [undoStack, setUndoStack] = useState<string[]>([]);
  const [redoStack, setRedoStack] = useState<string[]>([]);

  function commitText(next: string, nextSelection?: SelectionRange) {
    if (next !== value) {
      setUndoStack((prev) => [...prev.slice(-(MAX_HISTORY - 1)), value]);
      setRedoStack([]);
      onChangeText(next);
    }
    if (nextSelection) {
      setSelection(nextSelection);
    }
  }

  function handleChangeText(next: string) {
    const smart = handleSmartEnter(value, next);
    if (smart !== null) {
      const addedLen = smart.length - next.length;
      const caret = Math.max(0, selection.start + 1 + addedLen);
      commitText(smart, { start: caret, end: caret });
      return;
    }
    commitText(next);
  }

  function handleUndo() {
    if (undoStack.length === 0) return;
    const prev = undoStack[undoStack.length - 1] ?? "";
    setUndoStack((s) => s.slice(0, -1));
    setRedoStack((s) => [...s.slice(-(MAX_HISTORY - 1)), value]);
    onChangeText(prev);
    setSelection({ start: prev.length, end: prev.length });
  }

  function handleRedo() {
    if (redoStack.length === 0) return;
    const next = redoStack[redoStack.length - 1] ?? "";
    setRedoStack((s) => s.slice(0, -1));
    setUndoStack((s) => [...s.slice(-(MAX_HISTORY - 1)), value]);
    onChangeText(next);
    setSelection({ start: next.length, end: next.length });
  }

  function applyTransform(result: { text: string; selection: SelectionRange }) {
    commitText(result.text, result.selection);
  }

  const tools: ToolItem[] = [
    {
      id: "undo",
      icon: "arrow-undo-outline",
      accessibilityLabel: "Undo",
      onPress: handleUndo,
      disabled: undoStack.length === 0,
    },
    {
      id: "redo",
      icon: "arrow-redo-outline",
      accessibilityLabel: "Redo",
      onPress: handleRedo,
      disabled: redoStack.length === 0,
    },
    {
      id: "heading",
      label: "H",
      accessibilityLabel: "Toggle heading",
      onPress: () => applyTransform(toggleLinePrefix(value, selection, "## ")),
    },
    {
      id: "bold",
      label: "B",
      accessibilityLabel: "Bold",
      onPress: () => applyTransform(wrapSelection(value, selection, "**", "**", "bold")),
    },
    {
      id: "italic",
      label: "I",
      italic: true,
      accessibilityLabel: "Italic",
      onPress: () => applyTransform(wrapSelection(value, selection, "*", "*", "italic")),
    },
    {
      id: "strike",
      label: "S",
      strike: true,
      accessibilityLabel: "Strikethrough",
      onPress: () => applyTransform(wrapSelection(value, selection, "~~", "~~", "strike")),
    },
    {
      id: "checkbox",
      icon: "checkbox-outline",
      accessibilityLabel: "Checklist item",
      onPress: () => applyTransform(toggleLinePrefix(value, selection, "- [ ] ")),
    },
    {
      id: "bullet",
      icon: "list-outline",
      accessibilityLabel: "Bullet list",
      onPress: () => applyTransform(toggleLinePrefix(value, selection, "- ")),
    },
    {
      id: "ordered",
      label: "1.",
      accessibilityLabel: "Numbered list",
      onPress: () => applyTransform(toggleLinePrefix(value, selection, "1. ")),
    },
    {
      id: "quote",
      icon: "chatbox-ellipses-outline",
      accessibilityLabel: "Blockquote",
      onPress: () => applyTransform(toggleLinePrefix(value, selection, "> ")),
    },
    {
      id: "code",
      icon: "code-outline",
      accessibilityLabel: "Inline code",
      onPress: () => applyTransform(wrapSelection(value, selection, "`", "`", "code")),
    },
    {
      id: "codeblock",
      icon: "code-slash-outline",
      accessibilityLabel: "Code block",
      onPress: () => applyTransform(insertCodeBlock(value, selection)),
    },
    {
      id: "link",
      icon: "link-outline",
      accessibilityLabel: "Link",
      onPress: () => applyTransform(wrapSelection(value, selection, "[", "](https://)", "label")),
    },
    {
      id: "hr",
      icon: "remove-outline",
      accessibilityLabel: "Divider",
      onPress: () => applyTransform(insertHorizontalRule(value, selection)),
    },
  ];

  const stats = countMarkdownStats(value);

  const renderToolbar = () => (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      keyboardShouldPersistTaps="always"
      contentContainerStyle={styles.toolbarContent}
      style={styles.toolbar}
    >
      {tools.map((tool) => (
        <Pressable
          key={tool.id}
          onPress={tool.onPress}
          disabled={tool.disabled}
          accessibilityLabel={tool.accessibilityLabel}
          style={({ pressed }) => [
            styles.toolBtn,
            tool.disabled && styles.toolBtnDisabled,
            pressed && !tool.disabled && styles.toolBtnPressed,
          ]}
        >
          {tool.icon ? (
            <Ionicons
              name={tool.icon}
              size={19}
              color={tool.disabled ? palette.fgSubtle : palette.fg}
            />
          ) : (
            <RNText
              style={[
                styles.toolBtnText,
                tool.italic && styles.toolItalic,
                tool.strike && styles.toolStrike,
              ]}
            >
              {tool.label}
            </RNText>
          )}
        </Pressable>
      ))}
    </ScrollView>
  );

  const renderModeToggle = () => (
    <View style={styles.modePills}>
      <Pressable
        onPress={() => setMode("write")}
        style={[styles.modePill, mode === "write" && styles.modePillActive]}
      >
        <RNText style={[styles.modeText, mode === "write" && styles.modeTextActive]}>Write</RNText>
      </Pressable>
      <Pressable
        onPress={() => setMode("preview")}
        style={[styles.modePill, mode === "preview" && styles.modePillActive]}
      >
        <RNText style={[styles.modeText, mode === "preview" && styles.modeTextActive]}>
          Preview
        </RNText>
      </Pressable>
    </View>
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        {label ? <RNText style={styles.label}>{label}</RNText> : <View />}
        <View style={styles.headerActions}>
          {renderModeToggle()}
          <Pressable
            onPress={() => setExpanded(true)}
            accessibilityLabel="Expand Markdown editor"
            hitSlop={6}
            style={styles.expandBtn}
          >
            <Ionicons name="expand-outline" size={18} color={palette.fg} />
          </Pressable>
        </View>
      </View>

      {mode === "write" ? (
        <View style={[styles.editorBox, error ? styles.editorBoxError : null]}>
          {renderToolbar()}
          <TextInput
            value={value}
            onChangeText={handleChangeText}
            onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
            placeholder={placeholder}
            placeholderTextColor={palette.fgSubtle}
            multiline
            scrollEnabled={false}
            textAlignVertical="top"
            style={styles.textInput}
          />
          <View style={styles.footerRow}>
            <RNText style={styles.statsText}>
              {stats.words} {stats.words === 1 ? "word" : "words"} · {stats.chars} chars
            </RNText>
          </View>
        </View>
      ) : (
        <View style={styles.previewBox}>
          {value.trim() ? (
            <MarkdownPreview markdown={value} onToggleCheckbox={(next) => commitText(next)} />
          ) : (
            <RNText style={styles.emptyPreview}>Nothing to preview yet.</RNText>
          )}
        </View>
      )}

      {error ? <RNText style={styles.errorText}>{error}</RNText> : null}

      <Modal
        visible={expanded}
        animationType="slide"
        presentationStyle="fullScreen"
        onRequestClose={() => setExpanded(false)}
      >
        <ModalSafeArea style={styles.modalRoot}>
          <KeyboardAvoidingView
            style={styles.flex}
            behavior={Platform.OS === "ios" ? "padding" : undefined}
          >
            <View style={styles.modalHeader}>
              <RNText style={styles.modalTitle} numberOfLines={1} ellipsizeMode="tail">
                {label ?? "Markdown Notes"}
              </RNText>
              <View style={styles.headerActions}>
                {renderModeToggle()}
                <Pressable onPress={() => setExpanded(false)} style={styles.doneBtn}>
                  <RNText style={styles.doneBtnText}>Done</RNText>
                </Pressable>
              </View>
            </View>

            {mode === "write" ? (
              <View style={styles.modalEditorWrap}>
                {renderToolbar()}
                <TextInput
                  value={value}
                  onChangeText={handleChangeText}
                  onSelectionChange={(e) => setSelection(e.nativeEvent.selection)}
                  selection={selection}
                  placeholder={placeholder}
                  placeholderTextColor={palette.fgSubtle}
                  multiline
                  autoFocus
                  textAlignVertical="top"
                  style={styles.modalTextInput}
                />
                <View style={styles.footerRow}>
                  <RNText style={styles.statsText}>
                    {stats.words} {stats.words === 1 ? "word" : "words"} · {stats.chars} chars
                  </RNText>
                </View>
              </View>
            ) : (
              <ScrollView contentContainerStyle={styles.modalPreviewContent}>
                {value.trim() ? (
                  <MarkdownPreview markdown={value} onToggleCheckbox={(next) => commitText(next)} />
                ) : (
                  <RNText style={styles.emptyPreview}>Nothing to preview yet.</RNText>
                )}
              </ScrollView>
            )}
          </KeyboardAvoidingView>
        </ModalSafeArea>
      </Modal>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    flex: { flex: 1 },
    wrap: { width: "100%", gap: 5 },
    headerRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    headerActions: { flexDirection: "row", alignItems: "center", gap: 6 },
    label: { color: palette.fgMuted, fontSize: 12.5, fontWeight: "500" },
    modePills: {
      flexDirection: "row",
      backgroundColor: palette.surfaceAlt,
      borderRadius: 8,
      padding: 2,
      borderWidth: 1,
      borderColor: palette.border,
    },
    modePill: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 7 },
    modePillActive: { backgroundColor: palette.surface },
    modeText: { fontSize: 12.5, fontWeight: "600", color: palette.fgMuted },
    modeTextActive: { color: palette.fg },
    expandBtn: {
      width: 34,
      height: 34,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    editorBox: {
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      overflow: "hidden",
    },
    editorBoxError: { borderColor: palette.danger },
    toolbar: {
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      backgroundColor: palette.surface,
      flexGrow: 0,
    },
    toolbarContent: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
    },
    toolBtn: {
      minWidth: 40,
      height: 38,
      paddingHorizontal: 10,
      borderRadius: 8,
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      alignItems: "center",
      justifyContent: "center",
    },
    toolBtnDisabled: { opacity: 0.4 },
    toolBtnPressed: { opacity: 0.7 },
    toolBtnText: { fontFamily: MONO_FONT, fontSize: 15, fontWeight: "700", color: palette.fg },
    toolItalic: { fontStyle: "italic" },
    toolStrike: { textDecorationLine: "line-through" },
    textInput: {
      minHeight: 180,
      padding: 12,
      fontSize: 14,
      lineHeight: 20,
      color: palette.fg,
    },
    footerRow: {
      paddingHorizontal: 12,
      paddingVertical: 5,
      borderTopWidth: 1,
      borderTopColor: palette.border,
      backgroundColor: palette.surface,
      flexDirection: "row",
      justifyContent: "flex-end",
    },
    statsText: {
      fontSize: 10.5,
      color: palette.fgSubtle,
      fontWeight: "500",
    },
    previewBox: {
      minHeight: 180,
      padding: 12,
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
    },
    emptyPreview: { fontSize: 13, color: palette.fgSubtle },
    previewWrap: { gap: 5 },
    blankLine: { height: 6 },
    hrLine: { height: 1, backgroundColor: palette.border, marginVertical: 6 },
    h1: { fontSize: 17, fontWeight: "800", color: palette.fg, marginTop: 2 },
    h2: { fontSize: 15, fontWeight: "700", color: palette.fg, marginTop: 2 },
    h3: { fontSize: 14, fontWeight: "700", color: palette.fg, marginTop: 2 },
    bodyLine: { fontSize: 14, color: palette.fg, lineHeight: 20 },
    listRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingVertical: 3 },
    listText: { flex: 1 },
    checkboxIcon: { marginTop: 2 },
    checkboxPressed: { opacity: 0.65 },
    bulletMarker: {
      fontSize: 14,
      color: palette.fgMuted,
      lineHeight: 20,
      width: 12,
      textAlign: "center",
    },
    orderedMarker: {
      fontSize: 13,
      fontWeight: "600",
      color: palette.fgMuted,
      lineHeight: 20,
      minWidth: 16,
    },
    checkedLine: { color: palette.fgMuted, textDecorationLine: "line-through" },
    quoteBox: {
      borderLeftWidth: 3,
      borderLeftColor: palette.fgMuted,
      backgroundColor: palette.surface,
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 4,
    },
    quoteText: { fontSize: 13.5, color: palette.fgMuted, fontStyle: "italic", lineHeight: 19 },
    codeBlock: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 8,
      padding: 10,
      gap: 4,
    },
    codeLang: {
      fontFamily: MONO_FONT,
      fontSize: 10,
      color: palette.fgSubtle,
      textTransform: "uppercase",
      fontWeight: "600",
    },
    codeBlockText: { fontFamily: MONO_FONT, fontSize: 12.5, color: palette.fg, lineHeight: 18 },
    boldText: { fontWeight: "700" },
    italicText: { fontStyle: "italic" },
    strikeText: { textDecorationLine: "line-through", color: palette.fgMuted },
    linkText: { color: palette.fg, textDecorationLine: "underline", fontWeight: "600" },
    inlineCode: {
      fontFamily: MONO_FONT,
      fontSize: 12.5,
      backgroundColor: palette.surface,
      color: palette.fg,
    },
    errorText: { color: palette.danger, fontSize: 12, fontWeight: "500" },
    modalRoot: { flex: 1, backgroundColor: palette.bg },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingHorizontal: 16,
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
      backgroundColor: palette.surface,
    },
    modalTitle: {
      flex: 1,
      flexShrink: 1,
      marginRight: 4,
      fontSize: 16,
      fontWeight: "700",
      color: palette.fg,
    },
    doneBtn: {
      paddingHorizontal: 14,
      paddingVertical: 7,
      borderRadius: 8,
      backgroundColor: palette.invertedBg,
    },
    doneBtnText: { fontSize: 13, fontWeight: "700", color: palette.invertedFg },
    modalEditorWrap: { flex: 1, backgroundColor: palette.surfaceAlt },
    modalTextInput: {
      flex: 1,
      padding: 16,
      fontSize: 15,
      lineHeight: 22,
      color: palette.fg,
    },
    modalPreviewContent: { padding: 16 },
  });
