import type { KnowledgeNote } from "../state/knowledge-store";

export interface WikiLinkMatch {
  raw: string;
  target: string;
  heading?: string;
  alias?: string;
  isEmbed: boolean;
}

export interface BacklinkItem {
  note: KnowledgeNote;
  snippet: string;
  isEmbed: boolean;
}

export interface UnlinkedMentionItem {
  note: KnowledgeNote;
  snippet: string;
}

export interface SearchHit {
  note: KnowledgeNote;
  score: number;
  matchSource: "title" | "tag" | "body";
  snippet: string;
}

const WIKI_LINK_RE = /(!?)\[\[([^\]\n]+)\]\]/g;

export function parseWikiLinkInner(inner: string): {
  target: string;
  heading?: string;
  alias?: string;
} {
  const [targetAndHeading = "", aliasPart] = inner.split("|", 2);
  const [rawTarget = "", rawHeading] = targetAndHeading.split("#", 2);
  const target = rawTarget.trim();
  const heading = rawHeading?.trim() || undefined;
  const alias = aliasPart?.trim() || undefined;
  return {
    target,
    ...(heading ? { heading } : {}),
    ...(alias ? { alias } : {}),
  };
}

export function extractWikiLinks(markdown: string): WikiLinkMatch[] {
  const results: WikiLinkMatch[] = [];
  for (const match of markdown.matchAll(WIKI_LINK_RE)) {
    const isEmbed = match[1] === "!";
    const inner = match[2] ?? "";
    const parsed = parseWikiLinkInner(inner);
    if (!parsed.target) continue;
    results.push({
      raw: match[0],
      target: parsed.target,
      ...(parsed.heading ? { heading: parsed.heading } : {}),
      ...(parsed.alias ? { alias: parsed.alias } : {}),
      isEmbed,
    });
  }
  return results;
}

export function extractMarkdownSection(markdown: string, heading?: string): string | null {
  if (!heading) return markdown.trim();
  const targetHeading = heading.trim().toLowerCase();
  const lines = markdown.split("\n");
  let startIdx = -1;
  let startLevel = 0;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const m = line.match(/^(#{1,6})\s+(.+)$/);
    if (!m) continue;
    const level = m[1]?.length ?? 1;
    const text = (m[2] ?? "").trim().toLowerCase();
    if (text === targetHeading) {
      startIdx = i + 1;
      startLevel = level;
      break;
    }
  }

  if (startIdx === -1) return null;

  const collected: string[] = [];
  for (let i = startIdx; i < lines.length; i++) {
    const line = lines[i] ?? "";
    const m = line.match(/^(#{1,6})\s+(.+)$/);
    if (m && (m[1]?.length ?? 6) <= startLevel) {
      break;
    }
    collected.push(line);
  }

  return collected.join("\n").trim();
}

export function resolveNoteByTitle(
  notes: readonly KnowledgeNote[],
  target: string,
): KnowledgeNote | null {
  const norm = target.trim().toLowerCase();
  if (!norm) return null;
  return notes.find((n) => n.title.trim().toLowerCase() === norm) ?? null;
}

function firstMatchingLine(bodyMd: string, needleLower: string): string {
  const lines = bodyMd.split("\n");
  for (const line of lines) {
    if (line.toLowerCase().includes(needleLower)) {
      return line.trim();
    }
  }
  return "";
}

export function getBacklinks(
  notes: readonly KnowledgeNote[],
  targetNote: KnowledgeNote,
): BacklinkItem[] {
  const targetNorm = targetNote.title.trim().toLowerCase();
  if (!targetNorm) return [];

  const items: BacklinkItem[] = [];
  for (const note of notes) {
    if (note.id === targetNote.id) continue;
    const links = extractWikiLinks(note.bodyMd).filter(
      (l) => l.target.trim().toLowerCase() === targetNorm,
    );
    if (links.length === 0) continue;
    const isEmbed = links.some((l) => l.isEmbed);
    const snippet = firstMatchingLine(note.bodyMd, targetNorm) || links[0]?.raw || "";
    items.push({ note, snippet, isEmbed });
  }
  return items;
}

function stripWikiLinksForMentionScan(markdown: string): string {
  return markdown.replace(/!?\[\[[^\]\n]+\]\]/g, " ");
}

function escapeRegExp(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function getUnlinkedMentions(
  notes: readonly KnowledgeNote[],
  targetNote: KnowledgeNote,
): UnlinkedMentionItem[] {
  const title = targetNote.title.trim();
  if (title.length < 3) return [];
  const titleLower = title.toLowerCase();
  const titleRe = new RegExp(`(^|[^a-z0-9])${escapeRegExp(title)}(?=$|[^a-z0-9])`, "i");

  const items: UnlinkedMentionItem[] = [];
  for (const note of notes) {
    if (note.id === targetNote.id) continue;
    const stripped = stripWikiLinksForMentionScan(note.bodyMd);
    if (!titleRe.test(stripped)) continue;
    const lines = note.bodyMd.split("\n");
    const matchingLine =
      lines.find((line) => titleRe.test(stripWikiLinksForMentionScan(line))) ??
      firstMatchingLine(stripped, titleLower);
    items.push({ note, snippet: matchingLine.trim() });
  }
  return items;
}

export function linkFirstUnlinkedMention(bodyMd: string, title: string): string {
  const cleanTitle = title.trim();
  if (cleanTitle.length < 3) return bodyMd;

  const linkSpanRe = /!?\[\[[^\]\n]+\]\]/g;
  const spans: Array<{ start: number; end: number }> = [];
  for (const m of bodyMd.matchAll(linkSpanRe)) {
    const start = m.index ?? 0;
    spans.push({ start, end: start + m[0].length });
  }

  const titleRe = new RegExp(escapeRegExp(cleanTitle), "gi");
  for (const m of bodyMd.matchAll(titleRe)) {
    const start = m.index ?? 0;
    const end = start + m[0].length;
    const insideExistingLink = spans.some((s) => start >= s.start && end <= s.end);
    if (insideExistingLink) continue;

    const beforeChar = start > 0 ? (bodyMd[start - 1] ?? "") : "";
    const afterChar = end < bodyMd.length ? (bodyMd[end] ?? "") : "";
    if (/[a-z0-9]/i.test(beforeChar) || /[a-z0-9]/i.test(afterChar)) continue;

    const matchedText = m[0];
    const replacement =
      matchedText === cleanTitle ? `[[${cleanTitle}]]` : `[[${cleanTitle}|${matchedText}]]`;
    return bodyMd.slice(0, start) + replacement + bodyMd.slice(end);
  }

  return bodyMd;
}

export function getActiveWikiQuery(
  text: string,
  cursorPos: number,
): { triggerStart: number; isEmbed: boolean; query: string } | null {
  const safeCursor = Math.max(0, Math.min(cursorPos, text.length));
  const before = text.slice(0, safeCursor);
  const openIdx = before.lastIndexOf("[[");
  if (openIdx === -1) return null;

  const afterOpen = before.slice(openIdx + 2);
  if (afterOpen.includes("]]") || afterOpen.includes("\n")) return null;

  const isEmbed = openIdx > 0 && before[openIdx - 1] === "!";
  return {
    triggerStart: isEmbed ? openIdx - 1 : openIdx,
    isEmbed,
    query: afterOpen,
  };
}

function buildSearchSnippet(bodyMd: string, terms: string[]): string {
  const lines = bodyMd
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);
  for (const line of lines) {
    const lower = line.toLowerCase();
    if (terms.some((t) => lower.includes(t))) {
      return line.length > 120 ? `${line.slice(0, 119)}…` : line;
    }
  }
  const first = lines[0] ?? "";
  return first.length > 120 ? `${first.slice(0, 119)}…` : first;
}

export function searchKnowledgeNotes(
  notes: readonly KnowledgeNote[],
  rawQuery: string,
): SearchHit[] {
  const terms = rawQuery
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .filter((t) => t.length > 0);

  if (terms.length === 0) return [];

  const hits: SearchHit[] = [];

  for (const note of notes) {
    const titleLower = note.title.toLowerCase();
    const tagsLower = note.tags.map((t) => t.toLowerCase());
    const bodyLower = note.bodyMd.toLowerCase();

    const matchesAll = terms.every(
      (term) =>
        titleLower.includes(term) ||
        tagsLower.some((tag) => tag.includes(term)) ||
        bodyLower.includes(term),
    );
    if (!matchesAll) continue;

    let score = 0;
    let titleMatches = 0;
    let tagMatches = 0;

    for (const term of terms) {
      if (titleLower.includes(term)) {
        score += titleLower.startsWith(term) ? 14 : 10;
        titleMatches += 1;
      }
      if (tagsLower.some((tag) => tag.includes(term))) {
        score += 6;
        tagMatches += 1;
      }
      if (bodyLower.includes(term)) {
        score += 3;
      }
    }

    if (note.isPinnedHub) score += 1;

    const matchSource: SearchHit["matchSource"] =
      titleMatches > 0 ? "title" : tagMatches > 0 ? "tag" : "body";

    hits.push({
      note,
      score,
      matchSource,
      snippet: buildSearchSnippet(note.bodyMd, terms),
    });
  }

  return hits.sort((a, b) => b.score - a.score || b.note.updatedAtMs - a.note.updatedAtMs);
}
