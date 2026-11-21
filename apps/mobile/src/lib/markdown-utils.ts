export type SelectionRange = { start: number; end: number };

export type MarkdownEditResult = {
  text: string;
  selection: SelectionRange;
};

function clampSelection(text: string, selection: SelectionRange): SelectionRange {
  const start = Math.max(0, Math.min(selection.start, text.length));
  const end = Math.max(start, Math.min(selection.end, text.length));
  return { start, end };
}

export function wrapSelection(
  text: string,
  selection: SelectionRange,
  before: string,
  after: string,
  placeholder: string,
): MarkdownEditResult {
  const { start, end } = clampSelection(text, selection);
  if (start !== end) {
    const selected = text.slice(start, end);
    const hasBefore = start >= before.length && text.slice(start - before.length, start) === before;
    const hasAfter = text.slice(end, end + after.length) === after;
    if (hasBefore && hasAfter) {
      const nextText =
        text.slice(0, start - before.length) + selected + text.slice(end + after.length);
      return {
        text: nextText,
        selection: { start: start - before.length, end: end - before.length },
      };
    }
    const nextText = text.slice(0, start) + before + selected + after + text.slice(end);
    return {
      text: nextText,
      selection: { start: start + before.length, end: end + before.length },
    };
  }

  const nextText = text.slice(0, start) + before + placeholder + after + text.slice(end);
  const cursorStart = start + before.length;
  return {
    text: nextText,
    selection: { start: cursorStart, end: cursorStart + placeholder.length },
  };
}

export function toggleLinePrefix(
  text: string,
  selection: SelectionRange,
  prefix: string,
): MarkdownEditResult {
  const { start, end } = clampSelection(text, selection);
  const lineStart = text.lastIndexOf("\n", Math.max(0, start - 1)) + 1;
  const lineEndIdx = text.indexOf("\n", lineStart);
  const lineEnd = lineEndIdx === -1 ? text.length : lineEndIdx;
  const line = text.slice(lineStart, lineEnd);

  let nextLine: string;
  let delta: number;

  if (line.startsWith(prefix)) {
    nextLine = line.slice(prefix.length);
    delta = -prefix.length;
  } else if (/^#{1,3} $/.test(prefix) && /^#{1,3} /.test(line)) {
    const match = line.match(/^(#{1,3} )/);
    const existing = match?.[1] ?? "";
    nextLine = prefix + line.slice(existing.length);
    delta = prefix.length - existing.length;
  } else {
    nextLine = prefix + line;
    delta = prefix.length;
  }

  const nextText = text.slice(0, lineStart) + nextLine + text.slice(lineEnd);
  return {
    text: nextText,
    selection: {
      start: Math.max(lineStart, start + delta),
      end: Math.max(lineStart, end + delta),
    },
  };
}

export function insertCodeBlock(text: string, selection: SelectionRange): MarkdownEditResult {
  const { start, end } = clampSelection(text, selection);
  const selected = start !== end ? text.slice(start, end) : "code";
  const needsLeadingNl = start > 0 && text[start - 1] !== "\n";
  const needsTrailingNl = end < text.length && text[end] !== "\n";
  const lead = needsLeadingNl ? "\n" : "";
  const trail = needsTrailingNl ? "\n" : "";
  const blockStart = `${lead}\`\`\`\n`;
  const blockEnd = `\n\`\`\`${trail}`;
  const nextText = text.slice(0, start) + blockStart + selected + blockEnd + text.slice(end);
  const contentStart = start + blockStart.length;
  return {
    text: nextText,
    selection: { start: contentStart, end: contentStart + selected.length },
  };
}

export function insertHorizontalRule(text: string, selection: SelectionRange): MarkdownEditResult {
  const { start, end } = clampSelection(text, selection);
  const atStart = start === 0 || text[start - 1] === "\n";
  const snippet = atStart ? "---\n" : "\n---\n";
  const nextText = text.slice(0, start) + snippet + text.slice(end);
  const cursor = start + snippet.length;
  return {
    text: nextText,
    selection: { start: cursor, end: cursor },
  };
}

export function handleSmartEnter(prevText: string, nextText: string): string | null {
  if (nextText.length !== prevText.length + 1) return null;

  let diffIdx = prevText.length;
  for (let i = 0; i < prevText.length; i++) {
    if (prevText[i] !== nextText[i]) {
      diffIdx = i;
      break;
    }
  }

  if (nextText[diffIdx] !== "\n") return null;
  if (prevText.slice(diffIdx) !== nextText.slice(diffIdx + 1)) return null;

  const lineStart = prevText.lastIndexOf("\n", Math.max(0, diffIdx - 1)) + 1;
  const lineBeforeEnter = prevText.slice(lineStart, diffIdx);

  const checklistMatch = lineBeforeEnter.match(/^(\s*)-\s\[[ xX]\]\s(.*)$/);
  if (checklistMatch) {
    const indent = checklistMatch[1] ?? "";
    const content = checklistMatch[2] ?? "";
    if (!content.trim()) {
      return prevText.slice(0, lineStart) + prevText.slice(diffIdx);
    }
    return `${nextText.slice(0, diffIdx + 1)}${indent}- [ ] ${nextText.slice(diffIdx + 1)}`;
  }

  const bulletMatch = lineBeforeEnter.match(/^(\s*)([-*])\s(.*)$/);
  if (bulletMatch) {
    const indent = bulletMatch[1] ?? "";
    const marker = bulletMatch[2] ?? "-";
    const content = bulletMatch[3] ?? "";
    if (!content.trim()) {
      return prevText.slice(0, lineStart) + prevText.slice(diffIdx);
    }
    return `${nextText.slice(0, diffIdx + 1)}${indent}${marker} ${nextText.slice(diffIdx + 1)}`;
  }

  const orderedMatch = lineBeforeEnter.match(/^(\s*)(\d+)\.\s(.*)$/);
  if (orderedMatch) {
    const indent = orderedMatch[1] ?? "";
    const num = Number(orderedMatch[2] ?? "1");
    const content = orderedMatch[3] ?? "";
    if (!content.trim()) {
      return prevText.slice(0, lineStart) + prevText.slice(diffIdx);
    }
    return `${nextText.slice(0, diffIdx + 1)}${indent}${num + 1}. ${nextText.slice(diffIdx + 1)}`;
  }

  const quoteMatch = lineBeforeEnter.match(/^(\s*)>\s(.*)$/);
  if (quoteMatch) {
    const indent = quoteMatch[1] ?? "";
    const content = quoteMatch[2] ?? "";
    if (!content.trim()) {
      return prevText.slice(0, lineStart) + prevText.slice(diffIdx);
    }
    return `${nextText.slice(0, diffIdx + 1)}${indent}> ${nextText.slice(diffIdx + 1)}`;
  }

  return null;
}

export function toggleMarkdownCheckboxAtLine(markdown: string, lineIndex: number): string {
  const lines = markdown.split("\n");
  const target = lines[lineIndex];
  if (target === undefined) return markdown;

  const match = target.match(/^(\s*-\s\[)([ xX])(\]\s.*)$/);
  if (!match) return markdown;

  const nextCheck = match[2] === " " ? "x" : " ";
  lines[lineIndex] = `${match[1]}${nextCheck}${match[3]}`;
  return lines.join("\n");
}

export function countMarkdownStats(markdown: string): { words: number; chars: number } {
  const trimmed = markdown.trim();
  const words = trimmed ? trimmed.split(/\s+/).length : 0;
  return { words, chars: markdown.length };
}
