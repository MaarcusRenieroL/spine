import type { JournalTemplate, NoteProperty } from "@spine/types";

export interface SerializableNote {
  title: string;
  bodyMd: string;
  statusId: string;
  tags: string[];
  isPinnedHub: boolean;
  properties: NoteProperty[];
}

export function serializeNoteToMarkdown(note: SerializableNote): string {
  const lines: string[] = ["---"];
  lines.push(`title: ${JSON.stringify(note.title)}`);
  lines.push(`status: ${note.statusId}`);
  lines.push(`pinned: ${note.isPinnedHub ? "true" : "false"}`);
  if (note.tags.length > 0) {
    lines.push(`tags: [${note.tags.map((t) => JSON.stringify(t)).join(", ")}]`);
  } else {
    lines.push("tags: []");
  }
  if (note.properties.length > 0) {
    lines.push("properties:");
    for (const prop of note.properties) {
      lines.push(`  ${prop.key}: ${JSON.stringify(prop.value)} # ${prop.type}`);
    }
  }
  lines.push("---", "");
  lines.push(note.bodyMd);
  return lines.join("\n");
}

function unquoteYaml(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    try {
      return JSON.parse(trimmed.replace(/^'|'$/g, '"')) as string;
    } catch {
      return trimmed.slice(1, -1);
    }
  }
  return trimmed;
}

export function parseMarkdownWithFrontmatter(
  raw: string,
  fallbackTitle: string,
): {
  title: string;
  tags: string[];
  properties: NoteProperty[];
  bodyMd: string;
} {
  const normalized = raw.replace(/\r\n/g, "\n");
  if (!normalized.startsWith("---\n")) {
    return {
      title: fallbackTitle,
      tags: [],
      properties: [],
      bodyMd: normalized.trim(),
    };
  }

  const endIdx = normalized.indexOf("\n---\n", 4);
  if (endIdx === -1) {
    return {
      title: fallbackTitle,
      tags: [],
      properties: [],
      bodyMd: normalized.trim(),
    };
  }

  const fmBlock = normalized.slice(4, endIdx);
  const bodyMd = normalized.slice(endIdx + 5).trim();
  let title = fallbackTitle;
  const tags: string[] = [];
  const properties: NoteProperty[] = [];
  let inProperties = false;

  for (const line of fmBlock.split("\n")) {
    if (inProperties && /^\s{2,}/.test(line)) {
      const m = line.trim().match(/^([^:]+):\s*(.+?)(?:\s+#\s*(TEXT|NUMBER|DATE|BOOL|SELECT))?$/);
      if (m) {
        const key = (m[1] ?? "").trim();
        const value = unquoteYaml(m[2] ?? "");
        const type = (m[3] ?? "TEXT") as NoteProperty["type"];
        if (key) properties.push({ key, value, type });
      }
      continue;
    }

    inProperties = false;
    const kv = line.match(/^([A-Za-z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    const key = (kv[1] ?? "").toLowerCase();
    const val = (kv[2] ?? "").trim();

    if (key === "title" && val) {
      title = unquoteYaml(val);
    } else if (key === "tags" && val.startsWith("[") && val.endsWith("]")) {
      const inner = val.slice(1, -1).trim();
      if (inner) {
        for (const part of inner.split(",")) {
          const clean = unquoteYaml(part).replace(/^#+/, "").trim();
          if (clean) tags.push(clean);
        }
      }
    } else if (key === "properties") {
      inProperties = true;
    }
  }

  return { title, tags, properties, bodyMd };
}

export const JOURNAL_TEMPLATES: Readonly<
  Record<Exclude<JournalTemplate, "CUSTOM">, { label: string; bodyMd: string }>
> = {
  MORNING: {
    label: "Morning Intention",
    bodyMd: `## Top 3 Outcomes
- [ ] 
- [ ] 
- [ ] 

## Gratitude & Focus
- Grateful for: 
- One distraction to avoid today: `,
  },
  EVENING: {
    label: "Evening Shutdown",
    bodyMd: `## Wins Today
- 

## Lessons & Friction
- What worked: 
- What dragged: 

## Tomorrow's First Step
- `,
  },
  DAILY_LOG: {
    label: "Daily Log",
    bodyMd: `## Stream
- 

## Notes & Observations
- `,
  },
  WEEKLY_REVIEW: {
    label: "Weekly Review",
    bodyMd: `## Highlights
- 

## Habits & Discipline
- 

## Next Week's Anchor
- `,
  },
};
