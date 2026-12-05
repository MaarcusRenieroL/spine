import type { MarkdownEditResult, SelectionRange } from "./markdown-utils";

export type CalloutKind = "NOTE" | "TIP" | "WARNING" | "IMPORTANT" | "INFO";

export interface MermaidEdge {
  fromId: string;
  fromLabel: string;
  toId: string;
  toLabel: string;
  edgeLabel?: string;
}

export type RichMarkdownBlock =
  | { type: "heading"; level: 1 | 2 | 3; text: string; key: string }
  | { type: "paragraph"; text: string; key: string }
  | { type: "hr"; key: string }
  | { type: "quote"; text: string; key: string }
  | { type: "checkbox"; checked: boolean; text: string; lineIndex: number; key: string }
  | { type: "bullet"; text: string; key: string }
  | { type: "ordered"; num: string; text: string; key: string }
  | { type: "callout"; kind: CalloutKind; title: string; bodyLines: string[]; key: string }
  | { type: "toggle"; summary: string; body: string; key: string }
  | { type: "table"; headers: string[]; rows: string[][]; key: string }
  | { type: "code"; lang: string; content: string; key: string }
  | {
      type: "mermaid";
      raw: string;
      direction: "TD" | "LR" | "OTHER";
      edges: MermaidEdge[];
      key: string;
    }
  | { type: "math"; expression: string; key: string }
  | { type: "embed"; target: string; heading?: string; key: string };

const LATEX_SYMBOLS: ReadonlyArray<readonly [RegExp, string]> = [
  [/\\alpha(?![A-Za-z])/g, "α"],
  [/\\beta(?![A-Za-z])/g, "β"],
  [/\\gamma(?![A-Za-z])/g, "γ"],
  [/\\delta(?![A-Za-z])/g, "δ"],
  [/\\epsilon(?![A-Za-z])/g, "ε"],
  [/\\theta(?![A-Za-z])/g, "θ"],
  [/\\lambda(?![A-Za-z])/g, "λ"],
  [/\\mu(?![A-Za-z])/g, "μ"],
  [/\\pi(?![A-Za-z])/g, "π"],
  [/\\sigma(?![A-Za-z])/g, "σ"],
  [/\\phi(?![A-Za-z])/g, "φ"],
  [/\\omega(?![A-Za-z])/g, "ω"],
  [/\\Delta(?![A-Za-z])/g, "Δ"],
  [/\\Sigma(?![A-Za-z])/g, "Σ"],
  [/\\Omega(?![A-Za-z])/g, "Ω"],
  [/\\sum(?![A-Za-z])/g, "∑"],
  [/\\prod(?![A-Za-z])/g, "∏"],
  [/\\int(?![A-Za-z])/g, "∫"],
  [/\\infty(?![A-Za-z])/g, "∞"],
  [/\\leq(?![A-Za-z])/g, "≤"],
  [/\\geq(?![A-Za-z])/g, "≥"],
  [/\\neq(?![A-Za-z])/g, "≠"],
  [/\\approx(?![A-Za-z])/g, "≈"],
  [/\\pm(?![A-Za-z])/g, "±"],
  [/\\times(?![A-Za-z])/g, "×"],
  [/\\cdot(?![A-Za-z])/g, "·"],
  [/\\div(?![A-Za-z])/g, "÷"],
  [/\\rightarrow(?![A-Za-z])/g, "→"],
  [/\\to(?![A-Za-z])/g, "→"],
  [/\\leftarrow(?![A-Za-z])/g, "←"],
  [/\\Rightarrow(?![A-Za-z])/g, "⇒"],
  [/\\iff(?![A-Za-z])/g, "⇔"],
  [/\\in(?![A-Za-z])/g, "∈"],
  [/\\notin(?![A-Za-z])/g, "∉"],
  [/\\subset(?![A-Za-z])/g, "⊂"],
  [/\\forall(?![A-Za-z])/g, "∀"],
  [/\\exists(?![A-Za-z])/g, "∃"],
  [/\\partial(?![A-Za-z])/g, "∂"],
  [/\\nabla(?![A-Za-z])/g, "∇"],
];

const SUPERSCRIPT_MAP: Readonly<Record<string, string>> = {
  "0": "⁰",
  "1": "¹",
  "2": "²",
  "3": "³",
  "4": "⁴",
  "5": "⁵",
  "6": "⁶",
  "7": "⁷",
  "8": "⁸",
  "9": "⁹",
  n: "ⁿ",
  i: "ⁱ",
  "+": "⁺",
  "-": "⁻",
};

const SUBSCRIPT_MAP: Readonly<Record<string, string>> = {
  "0": "₀",
  "1": "₁",
  "2": "₂",
  "3": "₃",
  "4": "₄",
  "5": "₅",
  "6": "₆",
  "7": "₇",
  "8": "₈",
  "9": "₉",
  i: "ᵢ",
  j: "ⱼ",
  n: "ₙ",
  k: "ₖ",
};

export function formatLatexToUnicode(expr: string): string {
  let out = expr.trim();

  // Convert \frac{a}{b} -> (a) / (b) (handles non-nested braces cleanly)
  for (let pass = 0; pass < 3; pass++) {
    const next = out.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, "($1) / ($2)");
    if (next === out) break;
    out = next;
  }

  // Convert \sqrt{x} -> √(x)
  out = out.replace(/\\sqrt\{([^{}]+)\}/g, "√($1)");

  // Convert symbols
  for (const [pattern, replacement] of LATEX_SYMBOLS) {
    out = out.replace(pattern, replacement);
  }

  // Convert ^{...} or ^x
  out = out.replace(/\^\{([^{}]+)\}/g, (_, inner: string) =>
    inner
      .split("")
      .map((ch) => SUPERSCRIPT_MAP[ch] ?? ch)
      .join(""),
  );
  out = out.replace(/\^([0-9ni+-])/g, (_, ch: string) => SUPERSCRIPT_MAP[ch] ?? `^${ch}`);

  // Convert _{...} or _x
  out = out.replace(/_\{([^{}]+)\}/g, (_, inner: string) =>
    inner
      .split("")
      .map((ch) => SUBSCRIPT_MAP[ch] ?? ch)
      .join(""),
  );
  out = out.replace(/_([0-9ijnk])/g, (_, ch: string) => SUBSCRIPT_MAP[ch] ?? `_${ch}`);

  // Clean up remaining braces around simple tokens
  out = out.replace(/\\text\{([^{}]+)\}/g, "$1");
  out = out.replace(/\\left\(/g, "(").replace(/\\right\)/g, ")");
  out = out.replace(/\\left\[/g, "[").replace(/\\right\]/g, "]");

  return out.replace(/\s+/g, " ").trim();
}

function parseMermaidNodeToken(token: string): { id: string; label: string } {
  const trimmed = token.trim();
  const bracketMatch = trimmed.match(/^([A-Za-z0-9_-]+)\s*[[({](.+?)[\])}]$/);
  if (bracketMatch) {
    const id = bracketMatch[1] ?? trimmed;
    const rawLabel = (bracketMatch[2] ?? id).replace(/^["']|["']$/g, "");
    return { id, label: rawLabel };
  }
  return { id: trimmed, label: trimmed };
}

export function parseMermaidDiagram(raw: string): {
  direction: "TD" | "LR" | "OTHER";
  edges: MermaidEdge[];
} {
  const lines = raw
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !l.startsWith("%%"));

  let direction: "TD" | "LR" | "OTHER" = "OTHER";
  const nodeLabels = new Map<string, string>();
  const edges: MermaidEdge[] = [];

  for (const line of lines) {
    const headerMatch = line.match(/^(?:flowchart|graph)\s+(TD|TB|LR|RL|BT)/i);
    if (headerMatch) {
      const dir = (headerMatch[1] ?? "").toUpperCase();
      direction = dir === "LR" || dir === "RL" ? "LR" : "TD";
      continue;
    }

    // Match A -->|label| B or A -- label --> B or A --> B
    const labeledPipe = line.match(/^(.+?)\s*-->\|([^|]+)\|\s*(.+)$/);
    const labeledDash = line.match(/^(.+?)\s*--\s+(.+?)\s*-->\s*(.+)$/);
    const plainArrow = line.match(/^(.+?)\s*-->\s*(.+)$/);

    let fromRaw: string | undefined;
    let toRaw: string | undefined;
    let edgeLabel: string | undefined;

    if (labeledPipe) {
      fromRaw = labeledPipe[1];
      edgeLabel = labeledPipe[2]?.trim();
      toRaw = labeledPipe[3];
    } else if (labeledDash) {
      fromRaw = labeledDash[1];
      edgeLabel = labeledDash[2]?.trim();
      toRaw = labeledDash[3];
    } else if (plainArrow) {
      fromRaw = plainArrow[1];
      toRaw = plainArrow[2];
    }

    if (fromRaw && toRaw) {
      const from = parseMermaidNodeToken(fromRaw);
      const to = parseMermaidNodeToken(toRaw);
      if (from.label !== from.id) nodeLabels.set(from.id, from.label);
      if (to.label !== to.id) nodeLabels.set(to.id, to.label);

      edges.push({
        fromId: from.id,
        fromLabel: nodeLabels.get(from.id) ?? from.label,
        toId: to.id,
        toLabel: nodeLabels.get(to.id) ?? to.label,
        ...(edgeLabel ? { edgeLabel } : {}),
      });
    }
  }

  return { direction, edges };
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return trimmed.split("|").map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes("|")) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{2,}:?$/.test(c));
}

export function parseRichMarkdown(markdown: string): RichMarkdownBlock[] {
  const lines = markdown.split("\n");
  const blocks: RichMarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i] ?? "";
    const trimmed = line.trim();

    // 1. Fenced code / Mermaid blocks
    if (trimmed.startsWith("```")) {
      const lang = trimmed.slice(3).trim().toLowerCase();
      const contentLines: string[] = [];
      const startIdx = i;
      i += 1;
      while (i < lines.length && !(lines[i] ?? "").trim().startsWith("```")) {
        contentLines.push(lines[i] ?? "");
        i += 1;
      }
      const rawContent = contentLines.join("\n");
      if (lang === "mermaid") {
        const parsed = parseMermaidDiagram(rawContent);
        blocks.push({
          type: "mermaid",
          raw: rawContent,
          direction: parsed.direction,
          edges: parsed.edges,
          key: `mermaid-${startIdx}`,
        });
      } else {
        blocks.push({
          type: "code",
          lang,
          content: rawContent,
          key: `code-${startIdx}`,
        });
      }
      i += 1;
      continue;
    }

    // 2. Display LaTeX math block $$ ... $$
    if (trimmed.startsWith("$$")) {
      const startIdx = i;
      if (trimmed.length > 4 && trimmed.endsWith("$$")) {
        blocks.push({
          type: "math",
          expression: trimmed.slice(2, -2).trim(),
          key: `math-${startIdx}`,
        });
        i += 1;
        continue;
      }
      const mathLines: string[] = [];
      const firstRest = trimmed.slice(2).trim();
      if (firstRest) mathLines.push(firstRest);
      i += 1;
      while (i < lines.length) {
        const cur = (lines[i] ?? "").trim();
        if (cur.endsWith("$$")) {
          const lastPart = cur.slice(0, -2).trim();
          if (lastPart) mathLines.push(lastPart);
          break;
        }
        mathLines.push(lines[i] ?? "");
        i += 1;
      }
      blocks.push({
        type: "math",
        expression: mathLines.join("\n").trim(),
        key: `math-${startIdx}`,
      });
      i += 1;
      continue;
    }

    // 3. Collapsible Toggle: :::toggle Summary ... :::
    const toggleFenceMatch = trimmed.match(/^:::toggle\s+(.+)$/i);
    if (toggleFenceMatch) {
      const startIdx = i;
      const summary = (toggleFenceMatch[1] ?? "Details").trim();
      const bodyLines: string[] = [];
      i += 1;
      while (i < lines.length && (lines[i] ?? "").trim() !== ":::") {
        bodyLines.push(lines[i] ?? "");
        i += 1;
      }
      blocks.push({
        type: "toggle",
        summary,
        body: bodyLines.join("\n").trim(),
        key: `toggle-${startIdx}`,
      });
      i += 1;
      continue;
    }

    // 4. Collapsible Toggle: <details><summary>...</summary>...</details>
    if (trimmed.startsWith("<details")) {
      const startIdx = i;
      const collected: string[] = [];
      while (i < lines.length) {
        collected.push(lines[i] ?? "");
        if ((lines[i] ?? "").includes("</details>")) break;
        i += 1;
      }
      const joined = collected.join("\n");
      const summaryMatch = joined.match(/<summary>([\s\S]*?)<\/summary>/i);
      const summary = (summaryMatch?.[1] ?? "Details").trim();
      const body = joined
        .replace(/<details[^>]*>/i, "")
        .replace(/<\/details>/i, "")
        .replace(/<summary>[\s\S]*?<\/summary>/i, "")
        .trim();
      blocks.push({
        type: "toggle",
        summary,
        body,
        key: `toggle-html-${startIdx}`,
      });
      i += 1;
      continue;
    }

    // 5. GFM Pipe Table
    if (trimmed.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? "")) {
      const startIdx = i;
      const headers = splitTableRow(trimmed);
      const rows: string[][] = [];
      i += 2;
      while (i < lines.length) {
        const rowLine = (lines[i] ?? "").trim();
        if (!rowLine.includes("|") || rowLine.length === 0) break;
        rows.push(splitTableRow(rowLine));
        i += 1;
      }
      blocks.push({
        type: "table",
        headers,
        rows,
        key: `table-${startIdx}`,
      });
      continue;
    }

    // 6. Callout block: > [!NOTE|TIP|WARNING|IMPORTANT|INFO] Title
    const calloutMatch = trimmed.match(/^>\s*\[!(NOTE|TIP|WARNING|IMPORTANT|INFO)\]\s*(.*)$/i);
    if (calloutMatch) {
      const startIdx = i;
      const kind = (calloutMatch[1] ?? "NOTE").toUpperCase() as CalloutKind;
      const customTitle = (calloutMatch[2] ?? "").trim();
      const title = customTitle || kind.charAt(0) + kind.slice(1).toLowerCase();
      const bodyLines: string[] = [];
      i += 1;
      while (i < lines.length) {
        const nextLine = (lines[i] ?? "").trim();
        if (!nextLine.startsWith(">")) break;
        bodyLines.push(nextLine.replace(/^>\s?/, ""));
        i += 1;
      }
      blocks.push({
        type: "callout",
        kind,
        title,
        bodyLines,
        key: `callout-${startIdx}`,
      });
      continue;
    }

    // 6b. Standalone Transclusion / Embed: ![[Note]] or ![[Note#Section]]
    const embedMatch = trimmed.match(/^!\[\[([^\]|#\n]+?)(?:#([^\]|\n]+?))?\]\]$/);
    if (embedMatch) {
      const target = (embedMatch[1] ?? "").trim();
      const heading = embedMatch[2]?.trim() || undefined;
      if (target) {
        blocks.push({
          type: "embed",
          target,
          ...(heading ? { heading } : {}),
          key: `embed-${i}`,
        });
        i += 1;
        continue;
      }
    }

    // 7. Standard blocks
    if (trimmed.length === 0) {
      i += 1;
      continue;
    }

    if (/^---+$/.test(trimmed) || /^\*\*\*+$/.test(trimmed)) {
      blocks.push({ type: "hr", key: `hr-${i}` });
      i += 1;
      continue;
    }

    const headingMatch = line.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = (headingMatch[1]?.length ?? 1) as 1 | 2 | 3;
      blocks.push({
        type: "heading",
        level,
        text: (headingMatch[2] ?? "").trim(),
        key: `h-${i}`,
      });
      i += 1;
      continue;
    }

    const checkboxMatch = line.match(/^\s*-\s+\[([ xX])\]\s+(.*)$/);
    if (checkboxMatch) {
      blocks.push({
        type: "checkbox",
        checked: (checkboxMatch[1] ?? "").toLowerCase() === "x",
        text: checkboxMatch[2] ?? "",
        lineIndex: i,
        key: `chk-${i}`,
      });
      i += 1;
      continue;
    }

    const bulletMatch = line.match(/^\s*[-*]\s+(.*)$/);
    if (bulletMatch) {
      blocks.push({
        type: "bullet",
        text: bulletMatch[1] ?? "",
        key: `ul-${i}`,
      });
      i += 1;
      continue;
    }

    const orderedMatch = line.match(/^\s*(\d+)\.\s+(.*)$/);
    if (orderedMatch) {
      blocks.push({
        type: "ordered",
        num: orderedMatch[1] ?? "1",
        text: orderedMatch[2] ?? "",
        key: `ol-${i}`,
      });
      i += 1;
      continue;
    }

    if (trimmed.startsWith(">")) {
      blocks.push({
        type: "quote",
        text: trimmed.replace(/^>\s?/, ""),
        key: `q-${i}`,
      });
      i += 1;
      continue;
    }

    blocks.push({ type: "paragraph", text: line, key: `p-${i}` });
    i += 1;
  }

  return blocks;
}

export type RichSnippetKind =
  | "toggle"
  | "callout"
  | "table"
  | "latex"
  | "mermaid"
  | "wikilink"
  | "embed";

const SNIPPETS: Readonly<Record<RichSnippetKind, string>> = {
  toggle: ":::toggle Section Title\nHidden details go here.\n:::",
  callout: "> [!NOTE] Key Takeaway\n> Write your callout summary here.",
  table: "| Column A | Column B | Status |\n| --- | --- | --- |\n| Item 1 | Value | Active |",
  latex: "$$\nE = mc^2 \\quad \\Rightarrow \\quad \\Delta E = \\Delta m \\cdot c^2\n$$",
  mermaid: "```mermaid\nflowchart TD\n  A[Capture] --> B[Distill]\n  B --> C[Link]\n```",
  wikilink: "[[",
  embed: "![[",
};

export function insertRichSnippet(
  text: string,
  selection: SelectionRange,
  kind: RichSnippetKind,
): MarkdownEditResult {
  const start = Math.max(0, Math.min(selection.start, text.length));
  const end = Math.max(start, Math.min(selection.end, text.length));
  const snippet = SNIPPETS[kind];
  const needsLead = start > 0 && text[start - 1] !== "\n";
  const needsTrail = end < text.length && text[end] !== "\n";
  const lead = needsLead ? "\n\n" : start > 0 && text[start - 2] !== "\n" ? "\n" : "";
  const trail = needsTrail ? "\n" : "";
  const inserted = `${lead}${snippet}${trail}`;
  const nextText = text.slice(0, start) + inserted + text.slice(end);
  const cursor = start + inserted.length;
  return { text: nextText, selection: { start: cursor, end: cursor } };
}

export function extractPlainExcerpt(markdown: string, maxLen = 110): string {
  const cleaned = markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/\$\$[\s\S]*?\$\$/g, " ")
    .replace(/!\[\[([^\]\n]+)\]\]/g, "$1")
    .replace(/\[\[([^\]|\n]+)\|([^\]\n]+)\]\]/g, "$2")
    .replace(/\[\[([^\]\n]+)\]\]/g, "$1")
    .replace(/:::toggle\s+/g, "")
    .replace(/:::/g, "")
    .replace(/^>\s*\[![A-Z]+\]\s*/gm, "")
    .replace(/^#{1,3}\s+/gm, "")
    .replace(/^\s*[-*]\s+\[[ xX]\]\s+/gm, "")
    .replace(/^\s*[-*]\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/\|/g, " ")
    .replace(/[*_`~]/g, "")
    .replace(/\s+/g, " ")
    .trim();

  if (cleaned.length <= maxLen) return cleaned;
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}…`;
}
