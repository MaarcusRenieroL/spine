import { describe, expect, it } from "vitest";
import {
  extractPlainExcerpt,
  formatLatexToUnicode,
  insertRichSnippet,
  parseRichMarkdown,
} from "../knowledge-markdown";

describe("parseRichMarkdown", () => {
  it("parses collapsible toggles in :::toggle and <details> syntax", () => {
    const md = [
      ":::toggle Architecture Decisions",
      "- Local SQLite WAL first",
      ":::",
      "",
      "<details><summary>Legacy Format</summary>",
      "Still supported cleanly.",
      "</details>",
    ].join("\n");

    const blocks = parseRichMarkdown(md);
    expect(blocks).toHaveLength(2);
    expect(blocks[0]).toMatchObject({
      type: "toggle",
      summary: "Architecture Decisions",
      body: "- Local SQLite WAL first",
    });
    expect(blocks[1]).toMatchObject({
      type: "toggle",
      summary: "Legacy Format",
      body: "Still supported cleanly.",
    });
  });

  it("parses GitHub-style callouts with kind, title, and body lines", () => {
    const md = [
      "> [!WARNING] Zero-Knowledge Boundary",
      "> Never send DEK to the server.",
      "> Encrypt before queuing.",
    ].join("\n");

    const blocks = parseRichMarkdown(md);
    expect(blocks).toEqual([
      {
        type: "callout",
        kind: "WARNING",
        title: "Zero-Knowledge Boundary",
        bodyLines: ["Never send DEK to the server.", "Encrypt before queuing."],
        key: "callout-0",
      },
    ]);
  });

  it("parses GFM pipe tables", () => {
    const md = [
      "| Layer | Storage | Mode |",
      "| --- | --- | --- |",
      "| Local | SQLite | WAL |",
      "| Server | Postgres | Sync |",
    ].join("\n");

    const blocks = parseRichMarkdown(md);
    expect(blocks).toEqual([
      {
        type: "table",
        headers: ["Layer", "Storage", "Mode"],
        rows: [
          ["Local", "SQLite", "WAL"],
          ["Server", "Postgres", "Sync"],
        ],
        key: "table-0",
      },
    ]);
  });

  it("parses display LaTeX blocks and formats math tokens", () => {
    const md = ["$$", "\\frac{a + b}{2} \\geq \\sqrt{ab}", "$$"].join("\n");
    const blocks = parseRichMarkdown(md);
    expect(blocks).toEqual([
      {
        type: "math",
        expression: "\\frac{a + b}{2} \\geq \\sqrt{ab}",
        key: "math-0",
      },
    ]);

    expect(formatLatexToUnicode("\\frac{a + b}{2} \\geq \\sqrt{ab}")).toBe("(a + b) / (2) ≥ √(ab)");
    expect(formatLatexToUnicode("\\sum_{i=1}^{n} x_i \\leq \\infty")).toBe(
      "∑ᵢ₌₁ⁿ xᵢ ≤ ∞".replace("₌", "="),
    );
  });

  it("parses Mermaid flowchart edges and direction", () => {
    const md = [
      "```mermaid",
      "flowchart LR",
      "  A[Inbox] -->|Triage| B[Note]",
      "  B --> C[Hub]",
      "```",
    ].join("\n");

    const blocks = parseRichMarkdown(md);
    expect(blocks).toEqual([
      {
        type: "mermaid",
        raw: "flowchart LR\n  A[Inbox] -->|Triage| B[Note]\n  B --> C[Hub]",
        direction: "LR",
        edges: [
          { fromId: "A", fromLabel: "Inbox", toId: "B", toLabel: "Note", edgeLabel: "Triage" },
          { fromId: "B", fromLabel: "Note", toId: "C", toLabel: "Hub" },
        ],
        key: "mermaid-0",
      },
    ]);
  });

  it("parses interactive checklists with accurate lineIndex", () => {
    const md = ["# Checklist", "- [ ] Draft spec", "- [x] Review UI"].join("\n");
    const blocks = parseRichMarkdown(md);
    expect(blocks[1]).toMatchObject({
      type: "checkbox",
      checked: false,
      text: "Draft spec",
      lineIndex: 1,
    });
    expect(blocks[2]).toMatchObject({
      type: "checkbox",
      checked: true,
      text: "Review UI",
      lineIndex: 2,
    });
  });
});

describe("insertRichSnippet & extractPlainExcerpt", () => {
  it("inserts rich snippets cleanly and extracts plain excerpts", () => {
    const res = insertRichSnippet("Hello", { start: 5, end: 5 }, "callout");
    expect(res.text).toContain("> [!NOTE]");
    const excerpt = extractPlainExcerpt("# Title\n> [!TIP] Pro Tip\nKeep notes atomic.");
    expect(excerpt).toBe("Title Pro Tip Keep notes atomic.");
  });
});
