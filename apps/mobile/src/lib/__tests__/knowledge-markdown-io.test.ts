import { describe, expect, it } from "vitest";
import { parseMarkdownWithFrontmatter, serializeNoteToMarkdown } from "../knowledge-markdown-io";

describe("knowledge markdown import/export", () => {
  it("round-trips frontmatter title, tags, properties, and body", () => {
    const md = serializeNoteToMarkdown({
      title: "Local-First Sync",
      statusId: "stage-reference",
      tags: ["spine", "sqlite"],
      isPinnedHub: true,
      properties: [
        { key: "owner", value: "maarcus", type: "TEXT" },
        { key: "confidence", value: "95", type: "NUMBER" },
      ],
      bodyMd: "# Overview\nEverything writes locally first.",
    });

    const parsed = parseMarkdownWithFrontmatter(md, "Fallback");
    expect(parsed.title).toBe("Local-First Sync");
    expect(parsed.tags).toEqual(["spine", "sqlite"]);
    expect(parsed.properties).toEqual([
      { key: "owner", value: "maarcus", type: "TEXT" },
      { key: "confidence", value: "95", type: "NUMBER" },
    ]);
    expect(parsed.bodyMd).toBe("# Overview\nEverything writes locally first.");
  });

  it("falls back cleanly for plain markdown without frontmatter", () => {
    const parsed = parseMarkdownWithFrontmatter("# Raw Note\nHello world.", "raw-note");
    expect(parsed.title).toBe("raw-note");
    expect(parsed.tags).toEqual([]);
    expect(parsed.properties).toEqual([]);
    expect(parsed.bodyMd).toBe("# Raw Note\nHello world.");
  });
});
