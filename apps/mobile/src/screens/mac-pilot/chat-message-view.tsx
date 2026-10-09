import { ScrollView, StyleSheet, Text, View } from "react-native";
import { MONO_FONT, useThemedStyles } from "../../theme/bw";
import type { ThemePalette } from "../../theme/themes";

interface Segment {
  kind: "text" | "code";
  lang?: string;
  content: string;
}

const TERMINAL_BG = "#111114";
const TERMINAL_HEADER = "#1A1A1F";
const TERMINAL_BORDER = "#27272A";
const TERMINAL_FG = "#F4F4F5";
const TERMINAL_MUTED = "#A1A1AA";
const DIFF_ADD = "#4ADE80";
const DIFF_DEL = "#F87171";

function splitMarkdownSegments(raw: string): Segment[] {
  const lines = raw.split("\n");
  const segments: Segment[] = [];
  let textBuf: string[] = [];
  let codeBuf: string[] = [];
  let inCode = false;
  let codeLang = "";

  for (const line of lines) {
    if (!inCode && line.trimStart().startsWith("```")) {
      if (textBuf.length > 0) {
        segments.push({ kind: "text", content: textBuf.join("\n") });
        textBuf = [];
      }
      inCode = true;
      codeLang = line.trimStart().slice(3).trim() || "code";
    } else if (inCode && line.trimStart().startsWith("```")) {
      segments.push({ kind: "code", lang: codeLang, content: codeBuf.join("\n") });
      codeBuf = [];
      inCode = false;
      codeLang = "";
    } else if (inCode) {
      codeBuf.push(line);
    } else {
      textBuf.push(line);
    }
  }

  if (inCode && codeBuf.length > 0) {
    segments.push({ kind: "code", lang: codeLang, content: codeBuf.join("\n") });
  } else if (textBuf.length > 0) {
    segments.push({ kind: "text", content: textBuf.join("\n") });
  }

  return segments;
}

function renderInlineSpans(line: string, lineKey: string, styles: ReturnType<typeof createStyles>) {
  const parts = line.split(/(`[^`]+`|\*\*[^*]+\*\*)/g);
  let cursor = 0;
  return parts.map((part) => {
    const key = `${lineKey}-${cursor}`;
    cursor += part.length + 1;
    if (part.startsWith("`") && part.endsWith("`") && part.length >= 2) {
      return (
        <Text key={key} style={styles.inlineCode}>
          {" "}
          {part.slice(1, -1)}{" "}
        </Text>
      );
    }
    if (part.startsWith("**") && part.endsWith("**") && part.length >= 4) {
      return (
        <Text key={key} style={styles.inlineBold}>
          {part.slice(2, -2)}
        </Text>
      );
    }
    return (
      <Text key={key} style={styles.inlinePlain}>
        {part}
      </Text>
    );
  });
}

export function ChatMessageView({ text }: { text: string }) {
  const styles = useThemedStyles(createStyles);
  const segments = splitMarkdownSegments(text);
  let segCursor = 0;

  return (
    <View style={styles.root}>
      {segments.map((seg) => {
        const segKey = `${seg.kind}-${segCursor}`;
        segCursor += seg.content.length + 1;
        if (seg.kind === "code") {
          return (
            <View key={segKey} style={styles.codeCard}>
              <View style={styles.codeHeader}>
                <View style={styles.codeDots}>
                  <View style={styles.codeDot} />
                  <View style={styles.codeDot} />
                </View>
                <Text style={styles.codeLang}>{seg.lang}</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
                <Text style={styles.codeBody} selectable>
                  {seg.content}
                </Text>
              </ScrollView>
            </View>
          );
        }

        const lines = seg.content.split("\n");
        let lineCursor = 0;
        return (
          <View key={segKey} style={styles.textBlock}>
            {lines.map((line) => {
              const lineKey = `${segKey}-${lineCursor}`;
              lineCursor += line.length + 1;
              const trimmed = line.trim();
              if (!trimmed) return <View key={lineKey} style={styles.spacer} />;
              if (
                trimmed.startsWith("### ") ||
                trimmed.startsWith("## ") ||
                trimmed.startsWith("# ")
              ) {
                const heading = trimmed.replace(/^#{1,3}\s+/, "");
                return (
                  <Text key={lineKey} style={styles.heading}>
                    {heading}
                  </Text>
                );
              }
              if (trimmed.startsWith("- ") || trimmed.startsWith("* ")) {
                return (
                  <View key={lineKey} style={styles.bulletRow}>
                    <Text style={styles.bulletDot}>•</Text>
                    <Text style={[styles.paragraph, styles.flex1]}>
                      {renderInlineSpans(trimmed.slice(2), lineKey, styles)}
                    </Text>
                  </View>
                );
              }
              return (
                <Text key={lineKey} style={styles.paragraph}>
                  {renderInlineSpans(line, lineKey, styles)}
                </Text>
              );
            })}
          </View>
        );
      })}
    </View>
  );
}

export function DiffViewer({ diff, maxLines }: { diff: string; maxLines?: number }) {
  const styles = useThemedStyles(createStyles);
  const allLines = diff.split("\n");
  const shown = maxLines ? allLines.slice(0, maxLines) : allLines;
  let diffCursor = 0;

  return (
    <View style={styles.codeCard}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View style={styles.diffInner}>
          {shown.map((line) => {
            const diffKey = `diff-${diffCursor}`;
            diffCursor += line.length + 1;
            const isAdd = line.startsWith("+") && !line.startsWith("+++");
            const isDel = line.startsWith("-") && !line.startsWith("---");
            const color = isAdd ? DIFF_ADD : isDel ? DIFF_DEL : TERMINAL_FG;
            return (
              <Text key={diffKey} style={[styles.diffLine, { color }]}>
                {line || " "}
              </Text>
            );
          })}
          {maxLines && allLines.length > maxLines ? (
            <Text style={[styles.diffLine, { color: TERMINAL_MUTED }]}>
              … +{allLines.length - maxLines} more lines
            </Text>
          ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

const createStyles = (palette: ThemePalette) =>
  StyleSheet.create({
    root: { gap: 8 },
    flex1: { flex: 1 },
    textBlock: { gap: 4 },
    spacer: { height: 4 },
    heading: { fontSize: 15.5, fontWeight: "700", color: palette.fg, marginTop: 4 },
    bulletRow: { flexDirection: "row", alignItems: "flex-start", gap: 8, paddingLeft: 4 },
    bulletDot: { fontSize: 15, lineHeight: 21, color: palette.fgMuted },
    paragraph: { fontSize: 14.5, lineHeight: 21, color: palette.fg },
    inlineCode: {
      fontFamily: MONO_FONT,
      fontSize: 13,
      backgroundColor: palette.surfaceAlt,
      color: palette.fg,
    },
    inlineBold: { fontWeight: "700", color: palette.fg },
    inlinePlain: { color: palette.fg },
    codeCard: {
      borderWidth: 1,
      borderColor: TERMINAL_BORDER,
      backgroundColor: TERMINAL_BG,
      borderRadius: 12,
      overflow: "hidden",
    },
    codeHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      paddingHorizontal: 12,
      paddingVertical: 7,
      backgroundColor: TERMINAL_HEADER,
      borderBottomWidth: 1,
      borderBottomColor: TERMINAL_BORDER,
    },
    codeDots: {
      flexDirection: "row",
      gap: 5,
    },
    codeDot: {
      width: 7,
      height: 7,
      borderRadius: 4,
      backgroundColor: "#3F3F46",
    },
    codeLang: {
      fontFamily: MONO_FONT,
      fontSize: 10.5,
      fontWeight: "700",
      color: TERMINAL_MUTED,
      textTransform: "uppercase",
      letterSpacing: 0.6,
    },
    codeBody: {
      fontFamily: MONO_FONT,
      fontSize: 12.5,
      lineHeight: 18,
      color: TERMINAL_FG,
      padding: 12,
    },
    diffInner: { padding: 12 },
    diffLine: {
      fontFamily: MONO_FONT,
      fontSize: 12,
      lineHeight: 17.5,
    },
  });
