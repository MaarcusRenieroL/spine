import { Ionicons } from "@expo/vector-icons";
import * as Clipboard from "expo-clipboard";
import { type ReactNode, useMemo, useState } from "react";
import { Linking, Pressable, Text as RNText, ScrollView, StyleSheet, View } from "react-native";
import { parseWikiLinkInner } from "../../lib/knowledge-links";
import {
  type CalloutKind,
  type MermaidEdge,
  type RichMarkdownBlock,
  formatLatexToUnicode,
  parseRichMarkdown,
} from "../../lib/knowledge-markdown";
import type { IoniconName } from "../../lib/modules";
import { MONO_FONT, TABULAR_NUMS, useThemePalette, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

const SAFE_LINK_RE = /^(https?:\/\/|mailto:)/i;

function openSafeLink(url: string) {
  if (!SAFE_LINK_RE.test(url)) return;
  void Linking.openURL(url).catch(() => {});
}

export type EmbedResolver = (
  target: string,
  heading?: string,
) => { noteId: string; title: string; content: string } | null;

function renderInlineFormatted(
  text: string,
  styles: ReturnType<typeof createStyles>,
  onPressWikiLink?: (target: string, heading?: string) => void,
): ReactNode[] {
  const tokenRe =
    /(`[^`]+`|\$[^$\n]+\$|\[\[[^\]\n]+\]\]|\[[^\]]+\]\([^)]+\)|\*\*[^*]+\*\*|~~[^~]+~~|\*[^*]+\*)/g;
  const nodes: ReactNode[] = [];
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
    } else if (token.startsWith("$") && token.endsWith("$") && token.length >= 3) {
      nodes.push(
        <RNText key={key} style={styles.inlineMath}>
          {formatLatexToUnicode(token.slice(1, -1))}
        </RNText>,
      );
    } else if (token.startsWith("[[") && token.endsWith("]]") && token.length >= 4) {
      const parsed = parseWikiLinkInner(token.slice(2, -2));
      const displayLabel =
        parsed.alias ?? (parsed.heading ? `${parsed.target} › ${parsed.heading}` : parsed.target);
      nodes.push(
        <RNText
          key={key}
          style={styles.wikiLinkText}
          onPress={
            onPressWikiLink && parsed.target
              ? () => onPressWikiLink(parsed.target, parsed.heading)
              : undefined
          }
        >
          {displayLabel}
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

const CALLOUT_META: Readonly<Record<CalloutKind, { icon: IoniconName }>> = {
  NOTE: { icon: "information-circle-outline" },
  INFO: { icon: "information-circle-outline" },
  TIP: { icon: "bulb-outline" },
  IMPORTANT: { icon: "alert-circle-outline" },
  WARNING: { icon: "warning-outline" },
};

function calloutAccentColor(kind: CalloutKind, palette: ThemePalette): string {
  switch (kind) {
    case "WARNING":
      return palette.danger;
    case "TIP":
      return palette.success;
    case "IMPORTANT":
      return palette.warning;
    default:
      return palette.accent;
  }
}

function ToggleBlock({
  summary,
  body,
  onToggleCheckbox,
  onPressWikiLink,
  resolveEmbed,
  embedDepth,
}: {
  summary: string;
  body: string;
  onToggleCheckbox?: (lineIndex: number) => void;
  onPressWikiLink?: (target: string, heading?: string) => void;
  resolveEmbed?: EmbedResolver;
  embedDepth: number;
}) {
  const [open, setOpen] = useState(false);
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.toggleCard}>
      <Pressable onPress={() => setOpen((v) => !v)} style={styles.toggleHeader}>
        <Ionicons
          name={open ? "chevron-down" : "chevron-forward"}
          size={16}
          color={palette.fgMuted}
        />
        <RNText style={styles.toggleSummary}>{summary}</RNText>
      </Pressable>
      {open ? (
        <View style={styles.toggleBody}>
          <RichMarkdownView
            markdown={body}
            onToggleCheckbox={onToggleCheckbox}
            onPressWikiLink={onPressWikiLink}
            resolveEmbed={resolveEmbed}
            embedDepth={embedDepth}
          />
        </View>
      ) : null}
    </View>
  );
}

function CodeBlock({ lang, content }: { lang: string; content: string }) {
  const [copied, setCopied] = useState(false);
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const lines = content.split("\n");

  async function handleCopy() {
    await Clipboard.setStringAsync(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  }

  return (
    <View style={styles.codeBlock}>
      <View style={styles.codeHeader}>
        <RNText style={styles.codeLang}>{lang ? lang.toUpperCase() : "CODE"}</RNText>
        <Pressable onPress={() => void handleCopy()} style={styles.copyBtn} hitSlop={6}>
          <Ionicons
            name={copied ? "checkmark" : "copy-outline"}
            size={13}
            color={copied ? palette.success : palette.fgMuted}
          />
          <RNText style={[styles.copyText, copied && { color: palette.success }]}>
            {copied ? "Copied" : "Copy"}
          </RNText>
        </Pressable>
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.codeLinesWrap}>
          {lines
            .map((line, pos) => ({ line, num: pos + 1 }))
            .map((item) => (
              <View key={`cl-${item.num}`} style={styles.codeLineRow}>
                <RNText style={styles.codeLineNum}>{item.num}</RNText>
                <RNText style={styles.codeLineText}>{item.line || " "}</RNText>
              </View>
            ))}
        </View>
      </ScrollView>
    </View>
  );
}

function MermaidBlock({
  raw,
  direction,
  edges,
}: {
  raw: string;
  direction: "TD" | "LR" | "OTHER";
  edges: MermaidEdge[];
}) {
  const [showSource, setShowSource] = useState(false);
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);

  return (
    <View style={styles.mermaidCard}>
      <View style={styles.codeHeader}>
        <View style={styles.mermaidTitleRow}>
          <Ionicons name="git-network-outline" size={14} color={palette.fgMuted} />
          <RNText style={styles.codeLang}>MERMAID · {direction}</RNText>
        </View>
        <Pressable onPress={() => setShowSource((v) => !v)} style={styles.copyBtn} hitSlop={6}>
          <RNText style={styles.copyText}>{showSource ? "Diagram" : "Source"}</RNText>
        </Pressable>
      </View>

      {showSource || edges.length === 0 ? (
        <RNText style={styles.codeLineText}>{raw}</RNText>
      ) : (
        <View style={styles.mermaidFlow}>
          {edges
            .map((edge, pos) => ({ edge, pos }))
            .map(({ edge, pos }) => (
              <View key={`me-${pos}-${edge.fromId}-${edge.toId}`} style={styles.mermaidEdgeRow}>
                <View style={styles.mermaidNode}>
                  <RNText style={styles.mermaidNodeText}>{edge.fromLabel}</RNText>
                </View>
                <View style={styles.mermaidArrowWrap}>
                  <Ionicons name="arrow-forward" size={14} color={palette.fgMuted} />
                  {edge.edgeLabel ? (
                    <RNText style={styles.mermaidEdgeLabel}>{edge.edgeLabel}</RNText>
                  ) : null}
                </View>
                <View style={styles.mermaidNode}>
                  <RNText style={styles.mermaidNodeText}>{edge.toLabel}</RNText>
                </View>
              </View>
            ))}
        </View>
      )}
    </View>
  );
}

function TableBlock({ headers, rows }: { headers: string[]; rows: string[][] }) {
  const styles = useThemedStyles(createStyles);
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tableScroll}>
      <View style={styles.tableWrap}>
        <View style={styles.tableHeaderRow}>
          {headers
            .map((h, pos) => ({ h, pos }))
            .map(({ h, pos }) => (
              <View key={`th-${pos}-${h}`} style={styles.tableCell}>
                <RNText style={styles.tableHeaderText}>{h}</RNText>
              </View>
            ))}
        </View>
        {rows
          .map((row, pos) => ({ row, pos }))
          .map(({ row, pos }) => (
            <View
              key={`tr-${pos}`}
              style={[styles.tableRow, pos === rows.length - 1 && styles.tableRowLast]}
            >
              {headers
                .map((_, cPos) => ({ cPos }))
                .map(({ cPos }) => (
                  <View key={`td-${pos}-${cPos}`} style={styles.tableCell}>
                    <RNText style={styles.tableCellText}>
                      {renderInlineFormatted(row[cPos] ?? "", styles)}
                    </RNText>
                  </View>
                ))}
            </View>
          ))}
      </View>
    </ScrollView>
  );
}

export function RichMarkdownView({
  markdown,
  onToggleCheckbox,
  onPressWikiLink,
  resolveEmbed,
  embedDepth = 0,
}: {
  markdown: string;
  onToggleCheckbox?: (lineIndex: number) => void;
  onPressWikiLink?: (target: string, heading?: string) => void;
  resolveEmbed?: EmbedResolver;
  embedDepth?: number;
}) {
  const palette = useThemePalette();
  const styles = useThemedStyles(createStyles);
  const blocks: RichMarkdownBlock[] = useMemo(() => parseRichMarkdown(markdown), [markdown]);

  if (!markdown.trim()) {
    return <RNText style={styles.emptyText}>Nothing written yet.</RNText>;
  }

  return (
    <View style={styles.previewWrap}>
      {blocks.map((block) => {
        switch (block.type) {
          case "hr":
            return <View key={block.key} style={styles.hrLine} />;
          case "heading": {
            const hStyle =
              block.level === 1 ? styles.h1 : block.level === 2 ? styles.h2 : styles.h3;
            return (
              <RNText key={block.key} style={hStyle}>
                {renderInlineFormatted(block.text, styles, onPressWikiLink)}
              </RNText>
            );
          }
          case "quote":
            return (
              <View key={block.key} style={styles.quoteBox}>
                <RNText style={styles.quoteText}>
                  {renderInlineFormatted(block.text, styles, onPressWikiLink)}
                </RNText>
              </View>
            );
          case "callout": {
            const accent = calloutAccentColor(block.kind, palette);
            const meta = CALLOUT_META[block.kind];
            return (
              <View key={block.key} style={[styles.calloutBox, { borderLeftColor: accent }]}>
                <View style={styles.calloutHeader}>
                  <Ionicons name={meta.icon} size={16} color={accent} />
                  <RNText style={[styles.calloutTitle, { color: accent }]}>{block.title}</RNText>
                </View>
                {block.bodyLines
                  .map((line, pos) => ({ line, pos }))
                  .map(({ line, pos }) => (
                    <RNText key={`${block.key}-${pos}`} style={styles.calloutBody}>
                      {renderInlineFormatted(line, styles, onPressWikiLink)}
                    </RNText>
                  ))}
              </View>
            );
          }
          case "toggle":
            return (
              <ToggleBlock
                key={block.key}
                summary={block.summary}
                body={block.body}
                onToggleCheckbox={onToggleCheckbox}
                onPressWikiLink={onPressWikiLink}
                resolveEmbed={resolveEmbed}
                embedDepth={embedDepth}
              />
            );
          case "checkbox":
            return (
              <Pressable
                key={block.key}
                disabled={!onToggleCheckbox}
                onPress={onToggleCheckbox ? () => onToggleCheckbox(block.lineIndex) : undefined}
                style={({ pressed }) => [styles.listRow, pressed && styles.checkboxPressed]}
              >
                <Ionicons
                  name={block.checked ? "checkbox" : "square-outline"}
                  size={18}
                  color={block.checked ? palette.fgMuted : palette.fg}
                  style={styles.checkboxIcon}
                />
                <RNText
                  style={[styles.bodyLine, styles.listText, block.checked && styles.checkedLine]}
                >
                  {renderInlineFormatted(block.text, styles, onPressWikiLink)}
                </RNText>
              </Pressable>
            );
          case "bullet":
            return (
              <View key={block.key} style={styles.listRow}>
                <RNText style={styles.bulletMarker}>•</RNText>
                <RNText style={[styles.bodyLine, styles.listText]}>
                  {renderInlineFormatted(block.text, styles, onPressWikiLink)}
                </RNText>
              </View>
            );
          case "ordered":
            return (
              <View key={block.key} style={styles.listRow}>
                <RNText style={styles.orderedMarker}>{block.num}.</RNText>
                <RNText style={[styles.bodyLine, styles.listText]}>
                  {renderInlineFormatted(block.text, styles, onPressWikiLink)}
                </RNText>
              </View>
            );
          case "code":
            return <CodeBlock key={block.key} lang={block.lang} content={block.content} />;
          case "mermaid":
            return (
              <MermaidBlock
                key={block.key}
                raw={block.raw}
                direction={block.direction}
                edges={block.edges}
              />
            );
          case "table":
            return <TableBlock key={block.key} headers={block.headers} rows={block.rows} />;
          case "math":
            return (
              <View key={block.key} style={styles.mathCard}>
                <RNText style={styles.codeLang}>MATH</RNText>
                <RNText style={styles.mathText}>{formatLatexToUnicode(block.expression)}</RNText>
              </View>
            );
          case "embed": {
            const resolved =
              embedDepth < 2 && resolveEmbed ? resolveEmbed(block.target, block.heading) : null;
            const headerLabel = block.heading ? `${block.target} › ${block.heading}` : block.target;
            return (
              <View key={block.key} style={styles.embedCard}>
                <Pressable
                  onPress={
                    onPressWikiLink ? () => onPressWikiLink(block.target, block.heading) : undefined
                  }
                  style={styles.embedHeader}
                >
                  <View style={styles.embedHeaderLeft}>
                    <Ionicons name="layers-outline" size={14} color={palette.accent} />
                    <RNText style={styles.embedTitle} numberOfLines={1}>
                      {headerLabel}
                    </RNText>
                  </View>
                  <Ionicons name="open-outline" size={14} color={palette.fgMuted} />
                </Pressable>
                {resolved ? (
                  <View style={styles.embedBody}>
                    <RichMarkdownView
                      markdown={resolved.content}
                      onPressWikiLink={onPressWikiLink}
                      resolveEmbed={resolveEmbed}
                      embedDepth={embedDepth + 1}
                    />
                  </View>
                ) : (
                  <RNText style={styles.embedMissing}>
                    {embedDepth >= 2
                      ? "Nested embed depth limit reached."
                      : `Unresolved embed "${headerLabel}". Tap header to create note.`}
                  </RNText>
                )}
              </View>
            );
          }
          case "paragraph":
            return (
              <RNText key={block.key} style={styles.bodyLine}>
                {renderInlineFormatted(block.text, styles, onPressWikiLink)}
              </RNText>
            );
        }
      })}
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    previewWrap: { gap: 10 },
    emptyText: { fontSize: 13.5, color: palette.fgSubtle, fontStyle: "italic" },
    hrLine: { height: 1, backgroundColor: palette.border, marginVertical: 4 },
    h1: { fontSize: 20, fontWeight: "800", color: palette.fg, letterSpacing: -0.3, marginTop: 4 },
    h2: { fontSize: 16.5, fontWeight: "700", color: palette.fg, letterSpacing: -0.2, marginTop: 4 },
    h3: { fontSize: 14.5, fontWeight: "700", color: palette.fg, marginTop: 2 },
    bodyLine: { fontSize: 14.5, color: palette.fg, lineHeight: 22 },
    listRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingVertical: 2 },
    listText: { flex: 1 },
    checkboxIcon: { marginTop: 2 },
    checkboxPressed: { opacity: 0.65 },
    bulletMarker: {
      fontSize: 15,
      color: palette.fgMuted,
      lineHeight: 22,
      width: 12,
      textAlign: "center",
    },
    orderedMarker: {
      fontSize: 13.5,
      fontWeight: "600",
      color: palette.fgMuted,
      lineHeight: 22,
      minWidth: 18,
      ...TABULAR_NUMS,
    },
    checkedLine: { color: palette.fgMuted, textDecorationLine: "line-through" },
    quoteBox: {
      borderLeftWidth: 3,
      borderLeftColor: palette.fgMuted,
      backgroundColor: palette.surfaceAlt,
      paddingHorizontal: 12,
      paddingVertical: 8,
      borderRadius: 6,
    },
    quoteText: { fontSize: 14, color: palette.fgMuted, fontStyle: "italic", lineHeight: 20 },
    calloutBox: {
      borderLeftWidth: 3.5,
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      borderRadius: 10,
      padding: 12,
      gap: 5,
    },
    calloutHeader: { flexDirection: "row", alignItems: "center", gap: 6 },
    calloutTitle: { fontSize: 13, fontWeight: "700", letterSpacing: 0.2 },
    calloutBody: { fontSize: 13.5, color: palette.fg, lineHeight: 20 },
    toggleCard: {
      borderWidth: 1,
      borderColor: palette.border,
      backgroundColor: palette.surface,
      borderRadius: 10,
      overflow: "hidden",
    },
    toggleHeader: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 10,
      backgroundColor: palette.surfaceAlt,
    },
    toggleSummary: { flex: 1, fontSize: 14, fontWeight: "700", color: palette.fg },
    toggleBody: {
      padding: 12,
      borderTopWidth: StyleSheet.hairlineWidth,
      borderTopColor: palette.border,
    },
    codeBlock: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      padding: 10,
      gap: 8,
    },
    codeHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },
    codeLang: {
      fontFamily: MONO_FONT,
      fontSize: 10.5,
      color: palette.fgSubtle,
      fontWeight: "700",
      letterSpacing: 0.6,
    },
    copyBtn: {
      flexDirection: "row",
      alignItems: "center",
      gap: 4,
      paddingHorizontal: 8,
      paddingVertical: 3,
      borderRadius: 6,
      backgroundColor: palette.surfaceAlt,
    },
    copyText: { fontSize: 11, fontWeight: "600", color: palette.fgMuted },
    codeLinesWrap: { gap: 2 },
    codeLineRow: { flexDirection: "row", alignItems: "flex-start", gap: 10 },
    codeLineNum: {
      fontFamily: MONO_FONT,
      fontSize: 11.5,
      color: palette.fgSubtle,
      minWidth: 18,
      textAlign: "right",
      lineHeight: 18,
      ...TABULAR_NUMS,
    },
    codeLineText: { fontFamily: MONO_FONT, fontSize: 12.5, color: palette.fg, lineHeight: 18 },
    mermaidCard: {
      backgroundColor: palette.surface,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      padding: 12,
      gap: 10,
    },
    mermaidTitleRow: { flexDirection: "row", alignItems: "center", gap: 6 },
    mermaidFlow: { gap: 8 },
    mermaidEdgeRow: {
      flexDirection: "row",
      alignItems: "center",
      flexWrap: "wrap",
      gap: 6,
    },
    mermaidNode: {
      paddingHorizontal: 10,
      paddingVertical: 6,
      borderRadius: 8,
      borderWidth: 1,
      borderColor: palette.borderStrong,
      backgroundColor: palette.surfaceAlt,
    },
    mermaidNodeText: { fontSize: 12.5, fontWeight: "700", color: palette.fg },
    mermaidArrowWrap: { flexDirection: "row", alignItems: "center", gap: 4 },
    mermaidEdgeLabel: {
      fontFamily: MONO_FONT,
      fontSize: 11,
      color: palette.fgMuted,
      backgroundColor: palette.elevated,
      paddingHorizontal: 6,
      paddingVertical: 2,
      borderRadius: 4,
    },
    tableScroll: { flexGrow: 0 },
    tableWrap: {
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      overflow: "hidden",
      backgroundColor: palette.surface,
    },
    tableHeaderRow: {
      flexDirection: "row",
      backgroundColor: palette.surfaceAlt,
      borderBottomWidth: 1,
      borderBottomColor: palette.border,
    },
    tableRow: {
      flexDirection: "row",
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    tableRowLast: { borderBottomWidth: 0 },
    tableCell: {
      minWidth: 104,
      maxWidth: 180,
      paddingHorizontal: 10,
      paddingVertical: 8,
      borderRightWidth: StyleSheet.hairlineWidth,
      borderRightColor: palette.border,
    },
    tableHeaderText: { fontSize: 12, fontWeight: "700", color: palette.fg },
    tableCellText: {
      fontSize: 12.5,
      color: palette.fg,
      lineHeight: 18,
      ...TABULAR_NUMS,
    },
    mathCard: {
      backgroundColor: palette.surfaceAlt,
      borderWidth: 1,
      borderColor: palette.border,
      borderRadius: 10,
      padding: 12,
      gap: 6,
    },
    mathText: {
      fontSize: 16,
      fontWeight: "600",
      color: palette.fg,
      textAlign: "center",
      lineHeight: 24,
      letterSpacing: 0.3,
    },
    inlineMath: {
      fontStyle: "italic",
      fontWeight: "600",
      color: palette.fg,
      backgroundColor: palette.surfaceAlt,
    },
    boldText: { fontWeight: "700" },
    italicText: { fontStyle: "italic" },
    strikeText: { textDecorationLine: "line-through", color: palette.fgMuted },
    linkText: { color: palette.fg, textDecorationLine: "underline", fontWeight: "600" },
    wikiLinkText: { color: palette.accent, textDecorationLine: "underline", fontWeight: "700" },
    embedCard: {
      borderWidth: 1,
      borderLeftWidth: 3,
      borderColor: palette.border,
      borderLeftColor: palette.accent,
      backgroundColor: palette.surface,
      borderRadius: 10,
      overflow: "hidden",
    },
    embedHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
      paddingHorizontal: 12,
      paddingVertical: 8,
      backgroundColor: palette.surfaceAlt,
      borderBottomWidth: StyleSheet.hairlineWidth,
      borderBottomColor: palette.border,
    },
    embedHeaderLeft: { flexDirection: "row", alignItems: "center", gap: 6, flex: 1 },
    embedTitle: { fontSize: 12.5, fontWeight: "700", color: palette.fg, flex: 1 },
    embedBody: { padding: 12 },
    embedMissing: { padding: 12, fontSize: 12.5, color: palette.fgMuted, fontStyle: "italic" },
    inlineCode: {
      fontFamily: MONO_FONT,
      fontSize: 12.5,
      backgroundColor: palette.surfaceAlt,
      color: palette.fg,
    },
  });
