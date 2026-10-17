import { describe, expect, it, vi } from "vitest";

vi.mock("@expo/vector-icons", () => ({
  Ionicons: () => null,
}));
vi.mock("expo-router", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("react-native", () => ({
  Platform: { select: (opts: { ios?: string; default?: string }) => opts.ios ?? opts.default },
  Pressable: () => null,
  Text: () => null,
  View: () => null,
  StyleSheet: { create: <T extends Record<string, unknown>>(s: T) => s, hairlineWidth: 1 },
}));
vi.mock("react-native-safe-area-context", () => ({
  useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }),
}));
vi.mock("expo-secure-store", () => ({
  getItemAsync: vi.fn().mockResolvedValue(null),
  setItemAsync: vi.fn().mockResolvedValue(undefined),
  deleteItemAsync: vi.fn().mockResolvedValue(undefined),
}));
vi.mock("../ui/system-states", () => ({
  SyncStatusPill: () => null,
}));

import { getAppHeaderTitle } from "../app-header";

describe("getAppHeaderTitle", () => {
  it("maps all top-level dock routes to canonical titles", () => {
    expect(getAppHeaderTitle("/")).toBe("Today");
    expect(getAppHeaderTitle("/modules/tasks")).toBe("Tasks");
    expect(getAppHeaderTitle("/modules/habits")).toBe("Habits");
    expect(getAppHeaderTitle("/modules/calendar")).toBe("Calendar");
    expect(getAppHeaderTitle("/modules/goals")).toBe("Goals");
    expect(getAppHeaderTitle("/modules/finance")).toBe("Finance");
    expect(getAppHeaderTitle("/modules/focus")).toBe("Focus");
    expect(getAppHeaderTitle("/modules/knowledge")).toBe("Knowledge");
    expect(getAppHeaderTitle("/modules/health")).toBe("Health");
    expect(getAppHeaderTitle("/modules/jobs")).toBe("Jobs");
    expect(getAppHeaderTitle("/modules/email")).toBe("Email");
    expect(getAppHeaderTitle("/modules/contacts")).toBe("Contacts");
    expect(getAppHeaderTitle("/modules/reviews")).toBe("Reviews");
    expect(getAppHeaderTitle("/modules/mac-pilot")).toBe("Remote Mac");
    expect(getAppHeaderTitle("/vault")).toBe("Vault");
    expect(getAppHeaderTitle("/automations")).toBe("Automations");
  });

  it("normalizes trailing slashes and falls back to Spine", () => {
    expect(getAppHeaderTitle("/modules/tasks/")).toBe("Tasks");
    expect(getAppHeaderTitle("/settings")).toBe("Spine");
  });
});
