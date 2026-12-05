import { describe, expect, it } from "vitest";
import { MODULE_LIST } from "./modules";
import {
  COACHMARK_MODULE_IDS,
  MODULE_ONBOARDING_GUIDES,
  WIZARD_MODULE_IDS,
  getRecommendedModulesForGoals,
  resolveModuleIdFromPathname,
} from "./onboarding-catalog";

describe("onboarding-catalog", () => {
  it("provides a 3-step guide for every module in MODULE_LIST plus inbox", () => {
    const expectedIds = [...MODULE_LIST.map((m) => m.id), "inbox"];
    for (const id of expectedIds) {
      const guide = MODULE_ONBOARDING_GUIDES[id];
      expect(guide, `missing guide for ${id}`).toBeDefined();
      expect(guide?.steps).toHaveLength(3);
      for (const step of guide?.steps ?? []) {
        expect(step.title.length).toBeGreaterThan(0);
        expect(step.description.length).toBeGreaterThan(0);
        expect(step.tip.length).toBeGreaterThan(0);
      }
    }
  });

  it("partitions the 17 locations into 6 setup wizards and 11 coachmarks", () => {
    expect(WIZARD_MODULE_IDS).toHaveLength(6);
    expect(COACHMARK_MODULE_IDS).toHaveLength(11);
    expect(new Set(WIZARD_MODULE_IDS)).toEqual(
      new Set(["vault", "mac-pilot", "finance", "calendar", "focus", "automations"]),
    );
  });

  it("resolves root module pathnames and ignores detail sub-routes", () => {
    expect(resolveModuleIdFromPathname("/")).toBe("today");
    expect(resolveModuleIdFromPathname("/inbox")).toBe("inbox");
    expect(resolveModuleIdFromPathname("/vault/")).toBe("vault");
    expect(resolveModuleIdFromPathname("/automations")).toBe("automations");
    expect(resolveModuleIdFromPathname("/modules/tasks")).toBe("tasks");
    expect(resolveModuleIdFromPathname("/modules/mac-pilot/")).toBe("mac-pilot");
    expect(resolveModuleIdFromPathname("/modules/tasks/123")).toBeNull();
    expect(resolveModuleIdFromPathname("/settings/appearance")).toBeNull();
    expect(resolveModuleIdFromPathname("/welcome")).toBeNull();
  });

  it("recommends deduplicated modules from selected goals and always includes today", () => {
    expect(getRecommendedModulesForGoals([])).toEqual(["today"]);
    const mods = getRecommendedModulesForGoals(["deep_work", "remote_mac"]);
    expect(mods[0]).toBe("today");
    expect(mods).toContain("tasks");
    expect(mods).toContain("mac-pilot");
    expect(new Set(mods).size).toBe(mods.length);
  });
});
