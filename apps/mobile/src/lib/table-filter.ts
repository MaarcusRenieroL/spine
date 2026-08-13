export interface FacetOption<T extends string = string> {
  value: T;
  label: string;
  count?: number;
}

export interface FacetGroup<T extends string = string> {
  id: string;
  label: string;
  selected: readonly T[];
  options: readonly FacetOption<T>[];
}

export interface ActiveFilterChip {
  groupId: string;
  groupLabel: string;
  value: string;
  label: string;
}

export function toggleFacetValue<T extends string>(current: readonly T[], value: T): T[] {
  return current.includes(value) ? current.filter((v) => v !== value) : [...current, value];
}

export function countActiveFilters(groups: readonly FacetGroup[], searchQuery = ""): number {
  let total = searchQuery.trim().length > 0 ? 1 : 0;
  for (const group of groups) {
    total += group.selected.length;
  }
  return total;
}

export function buildActiveFilterChips(groups: readonly FacetGroup[]): ActiveFilterChip[] {
  const chips: ActiveFilterChip[] = [];
  for (const group of groups) {
    const labelMap = new Map(group.options.map((opt) => [opt.value, opt.label]));
    for (const value of group.selected) {
      chips.push({
        groupId: group.id,
        groupLabel: group.label,
        value,
        label: labelMap.get(value) ?? value,
      });
    }
  }
  return chips;
}
