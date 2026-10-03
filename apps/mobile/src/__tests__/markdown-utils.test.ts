import { describe, expect, it } from "vitest";
import {
  countMarkdownStats,
  handleSmartEnter,
  insertCodeBlock,
  insertHorizontalRule,
  toggleLinePrefix,
  toggleMarkdownCheckboxAtLine,
  wrapSelection,
} from "../lib/markdown-utils";

describe("markdown-utils", () => {
  it("wraps selected text and unwraps when already wrapped", () => {
    const wrapped = wrapSelection("hello world", { start: 6, end: 11 }, "**", "**", "bold");
    expect(wrapped.text).toBe("hello **world**");
    expect(wrapped.selection).toEqual({ start: 8, end: 13 });

    const unwrapped = wrapSelection(wrapped.text, wrapped.selection, "**", "**", "bold");
    expect(unwrapped.text).toBe("hello world");
    expect(unwrapped.selection).toEqual({ start: 6, end: 11 });
  });

  it("inserts placeholder when selection is collapsed", () => {
    const res = wrapSelection("hello ", { start: 6, end: 6 }, "`", "`", "code");
    expect(res.text).toBe("hello `code`");
    expect(res.selection).toEqual({ start: 7, end: 11 });
  });

  it("toggles line prefixes and replaces existing headings", () => {
    const added = toggleLinePrefix("alpha\nbeta", { start: 7, end: 7 }, "- [ ] ");
    expect(added.text).toBe("alpha\n- [ ] beta");

    const removed = toggleLinePrefix(added.text, added.selection, "- [ ] ");
    expect(removed.text).toBe("alpha\nbeta");

    const h2 = toggleLinePrefix("# Title", { start: 2, end: 2 }, "## ");
    expect(h2.text).toBe("## Title");
  });

  it("continues checklists, bullets, numbered lists, and exits on empty item", () => {
    expect(handleSmartEnter("- [ ] Buy milk", "- [ ] Buy milk\n")).toBe("- [ ] Buy milk\n- [ ] ");
    expect(handleSmartEnter("- [ ] Buy milk\n- [ ] ", "- [ ] Buy milk\n- [ ] \n")).toBe(
      "- [ ] Buy milk\n",
    );

    expect(handleSmartEnter("- first", "- first\n")).toBe("- first\n- ");
    expect(handleSmartEnter("1. first", "1. first\n")).toBe("1. first\n2. ");
    expect(handleSmartEnter("> quote", "> quote\n")).toBe("> quote\n> ");
    expect(handleSmartEnter("plain text", "plain text\n")).toBeNull();
  });

  it("inserts code blocks and horizontal rules cleanly", () => {
    const code = insertCodeBlock("line", { start: 4, end: 4 });
    expect(code.text).toBe("line\n```\ncode\n```");

    const hr = insertHorizontalRule("above", { start: 5, end: 5 });
    expect(hr.text).toBe("above\n---\n");
  });

  it("toggles checkboxes at a given line index while preserving indentation", () => {
    const md = "# Tasks\n  - [ ] Step 1\n- [x] Step 2";
    expect(toggleMarkdownCheckboxAtLine(md, 1)).toBe("# Tasks\n  - [x] Step 1\n- [x] Step 2");
    expect(toggleMarkdownCheckboxAtLine(md, 2)).toBe("# Tasks\n  - [ ] Step 1\n- [ ] Step 2");
  });

  it("counts words and characters accurately", () => {
    expect(countMarkdownStats("")).toEqual({ words: 0, chars: 0 });
    expect(countMarkdownStats("one two\nthree")).toEqual({ words: 3, chars: 13 });
  });
});
