import { describe, expect, it, vi } from "vitest";

vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn().mockResolvedValue(null),
  setItemAsync: vi.fn().mockResolvedValue(undefined),
  deleteItemAsync: vi.fn().mockResolvedValue(undefined),
}));

import { useDockStore } from "../dock-store";

describe("useDockStore", () => {
  it("supports starring mac-pilot and reordering starred modules", async () => {
    useDockStore.setState({
      starredModules: ["tasks", "habits", "finance"],
      hydrated: true,
      switcherOpen: false,
      dockHint: null,
    });

    await useDockStore.getState().toggleStarModule("finance");
    expect(useDockStore.getState().starredModules).toEqual(["tasks", "habits"]);

    await useDockStore.getState().toggleStarModule("mac-pilot");
    expect(useDockStore.getState().starredModules).toEqual(["tasks", "habits", "mac-pilot"]);

    await useDockStore.getState().reorderStarredModule("mac-pilot", "left");
    expect(useDockStore.getState().starredModules).toEqual(["tasks", "mac-pilot", "habits"]);

    await useDockStore.getState().reorderStarredModule("mac-pilot", "right");
    expect(useDockStore.getState().starredModules).toEqual(["tasks", "habits", "mac-pilot"]);
  });
});
