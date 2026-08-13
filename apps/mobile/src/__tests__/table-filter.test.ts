import { describe, expect, it } from "vitest";
import {
  type FacetGroup,
  buildActiveFilterChips,
  countActiveFilters,
  toggleFacetValue,
} from "../lib/table-filter.js";

describe("@spine/mobile table filter helpers", () => {
  it("toggles facet values, builds active chips, and counts active filters", () => {
    expect(toggleFacetValue(["PENDING"], "TRIAGED")).toEqual(["PENDING", "TRIAGED"]);
    expect(toggleFacetValue(["PENDING", "TRIAGED"], "PENDING")).toEqual(["TRIAGED"]);

    const groups: FacetGroup[] = [
      {
        id: "status",
        label: "Status",
        selected: ["PENDING", "TRIAGED"],
        options: [
          { value: "PENDING", label: "Pending" },
          { value: "TRIAGED", label: "Triaged" },
        ],
      },
      {
        id: "type",
        label: "Type",
        selected: ["LINK"],
        options: [
          { value: "TEXT", label: "Text" },
          { value: "LINK", label: "Link" },
        ],
      },
    ];

    expect(countActiveFilters(groups, "")).toBe(3);
    expect(countActiveFilters(groups, "hono")).toBe(4);
    expect(buildActiveFilterChips(groups)).toEqual([
      { groupId: "status", groupLabel: "Status", value: "PENDING", label: "Pending" },
      { groupId: "status", groupLabel: "Status", value: "TRIAGED", label: "Triaged" },
      { groupId: "type", groupLabel: "Type", value: "LINK", label: "Link" },
    ]);
  });
});
