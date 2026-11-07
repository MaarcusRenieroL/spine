/**
 * Pure selection state for bulk actions.
 *
 * Kept free of React and of the theme so the rules below can be unit-tested
 * directly. The invariant this module exists to enforce: **a selection may
 * never reference an item that is not currently rendered.** Without it, a user
 * who selects three rows, then types a search term, would silently delete rows
 * they can no longer see.
 */

/** Immutable-by-convention. Always return a new Set; never mutate in place. */
export type Selection = ReadonlySet<string>;

export const emptySelection = (): Selection => new Set<string>();

/** Alias of {@link emptySelection}, named for the "leave selection mode" call site. */
export const clearSelection = emptySelection;

export function toggleSelection(selection: Selection, id: string): Selection {
  const next = new Set(selection);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
}

export function selectAll(ids: readonly string[]): Selection {
  return new Set(ids);
}

/**
 * Drop anything no longer rendered. Returns the *same* reference when nothing
 * changed so callers can skip a re-render.
 */
export function pruneSelection(selection: Selection, visibleIds: readonly string[]): Selection {
  if (selection.size === 0) return selection;
  const visible = new Set(visibleIds);
  const next = new Set<string>();
  for (const id of selection) {
    if (visible.has(id)) next.add(id);
  }
  return next.size === selection.size ? selection : next;
}

/** True when every visible row is selected — the "select all" indeterminate case. */
export function isFullySelected(selection: Selection, visibleIds: readonly string[]): boolean {
  return visibleIds.length > 0 && visibleIds.every((id) => selection.has(id));
}

/** True when some but not all visible rows are selected. */
export function isPartiallySelected(selection: Selection, visibleIds: readonly string[]): boolean {
  if (selection.size === 0) return false;
  return !isFullySelected(selection, visibleIds) && visibleIds.some((id) => selection.has(id));
}

/** Selected ids in the order they appear on screen, so bulk ops are deterministic. */
export function orderedSelection(selection: Selection, visibleIds: readonly string[]): string[] {
  return visibleIds.filter((id) => selection.has(id));
}

/** A destructive bulk op must be gated behind an explicit confirmation. */
export function bulkDeleteMessage(count: number, noun: string): { title: string; body: string } {
  const plural = count === 1 ? "" : "s";
  return {
    title: `Delete ${count} ${noun}${plural}?`,
    body:
      count === 1
        ? `This ${noun} will be deleted. This cannot be undone.`
        : `These ${count} ${noun}s will be deleted. This cannot be undone.`,
  };
}
