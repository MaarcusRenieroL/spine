import { describe, expect, it } from "vitest";
import {
  bulkDeleteMessage,
  emptySelection,
  isFullySelected,
  isPartiallySelected,
  orderedSelection,
  pruneSelection,
  selectAll,
  toggleSelection,
} from "../selection";

const IDS = ["a", "b", "c", "d"];

describe("toggleSelection", () => {
  it("adds an id that is not selected", () => {
    expect(toggleSelection(emptySelection(), "a")).toEqual(new Set(["a"]));
  });

  it("removes an id that is already selected", () => {
    const once = toggleSelection(emptySelection(), "a");
    expect(toggleSelection(once, "a").size).toBe(0);
  });

  it("never mutates the input — returns a new Set", () => {
    const before = emptySelection();
    const after = toggleSelection(before, "a");
    expect(after).not.toBe(before);
    expect(before.size).toBe(0);
  });

  it("accumulates across rows", () => {
    let sel = emptySelection();
    for (const id of ["a", "b", "c"]) sel = toggleSelection(sel, id);
    expect(sel.size).toBe(3);
  });
});

describe("selectAll", () => {
  it("selects every provided id", () => {
    expect(selectAll(IDS).size).toBe(4);
  });

  it("is empty for an empty list", () => {
    expect(selectAll([]).size).toBe(0);
  });
});

describe("pruneSelection — the core invariant", () => {
  it("drops ids that are no longer rendered, so an invisible row can never be acted on", () => {
    const sel = selectAll(["a", "b", "c"]);
    const visible = ["a", "c"];
    const pruned = pruneSelection(sel, visible);

    expect([...pruned].sort()).toEqual(["a", "c"]);
    // The whole point: `b` is gone from the screen and from the selection.
    expect(orderedSelection(pruned, visible)).not.toContain("b");
  });

  it("keeps selection empty when nothing was selected", () => {
    const sel = emptySelection();
    expect(pruneSelection(sel, [])).toBe(sel);
  });

  it("returns the SAME reference when nothing changed, to avoid a needless re-render", () => {
    const sel = selectAll(["a", "b"]);
    expect(pruneSelection(sel, ["a", "b", "c"])).toBe(sel);
    expect(pruneSelection(sel, ["a", "b"])).toBe(sel);
  });

  it("returns a NEW reference when something was dropped", () => {
    const sel = selectAll(["a", "b"]);
    expect(pruneSelection(sel, ["a"])).not.toBe(sel);
  });

  it("empties completely when the visible list no longer overlaps", () => {
    const sel = selectAll(["a", "b"]);
    expect(pruneSelection(sel, ["x", "y"]).size).toBe(0);
  });
});

describe("select-all / partial state", () => {
  it("is fully selected only when every visible row is in the selection", () => {
    expect(isFullySelected(selectAll(IDS), IDS)).toBe(true);
    expect(isFullySelected(selectAll(["a"]), IDS)).toBe(false);
  });

  it("is never fully selected on an empty list", () => {
    expect(isFullySelected(selectAll([]), [])).toBe(false);
  });

  it("is partially selected when some but not all visible rows are chosen", () => {
    expect(isPartiallySelected(selectAll(["a"]), IDS)).toBe(true);
    expect(isPartiallySelected(selectAll(IDS), IDS)).toBe(false);
    expect(isPartiallySelected(emptySelection(), IDS)).toBe(false);
  });

  it("is not partially selected when the selection has left the visible list", () => {
    // selection holds `z`, which no longer renders — must not read as "partial"
    expect(isPartiallySelected(selectAll(["z"]), IDS)).toBe(false);
  });
});

describe("orderedSelection", () => {
  it("returns selected ids in on-screen order, not insertion order", () => {
    const sel = selectAll(["c", "a", "d"]);
    expect(orderedSelection(sel, IDS)).toEqual(["a", "c", "d"]);
  });

  it("omits selected ids that are not visible", () => {
    const sel = selectAll(["a", "zzz"]);
    expect(orderedSelection(sel, IDS)).toEqual(["a"]);
  });
});

describe("bulkDeleteMessage", () => {
  it("pluralises the count", () => {
    expect(bulkDeleteMessage(1, "task").title).toBe("Delete 1 task?");
    expect(bulkDeleteMessage(3, "task").title).toBe("Delete 3 tasks?");
  });

  it("states plainly that the action cannot be undone", () => {
    expect(bulkDeleteMessage(3, "task").body).toMatch(/cannot be undone/);
    expect(bulkDeleteMessage(1, "goal").body).toMatch(/cannot be undone/);
  });

  it("agrees between title and body on the singular form", () => {
    const msg = bulkDeleteMessage(1, "contact");
    expect(msg.body.startsWith("This contact")).toBe(true);
  });
});
