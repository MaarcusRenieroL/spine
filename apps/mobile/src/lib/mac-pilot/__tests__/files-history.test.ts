import { describe, expect, it } from "vitest";
import { popFolderHistory, pushFolderHistory } from "../files-history";

describe("files-history", () => {
  it("pushes nested folders and pops back step by step until roots", () => {
    let stack: string[] = [];
    stack = pushFolderHistory(stack, "roots", "~/Desktop");
    expect(stack).toEqual(["roots"]);

    stack = pushFolderHistory(stack, "~/Desktop", "~/Desktop/projects");
    expect(stack).toEqual(["roots", "~/Desktop"]);

    stack = pushFolderHistory(stack, "~/Desktop/projects", "~/Desktop/projects/spine");
    expect(stack).toEqual(["roots", "~/Desktop", "~/Desktop/projects"]);

    const pop1 = popFolderHistory(stack, "~/Desktop/projects/spine");
    expect(pop1).toEqual({
      handled: true,
      nextStack: ["roots", "~/Desktop"],
      targetDir: "~/Desktop/projects",
      isRoots: false,
    });

    const pop2 = popFolderHistory(pop1.nextStack, "~/Desktop/projects");
    expect(pop2).toEqual({
      handled: true,
      nextStack: ["roots"],
      targetDir: "~/Desktop",
      isRoots: false,
    });

    const pop3 = popFolderHistory(pop2.nextStack, "~/Desktop");
    expect(pop3).toEqual({
      handled: true,
      nextStack: [],
      targetDir: undefined,
      isRoots: true,
    });

    const popAtRoots = popFolderHistory(pop3.nextStack, "roots");
    expect(popAtRoots.handled).toBe(false);
  });

  it("recovers to roots even when stack is empty but currentDir is non-roots", () => {
    const pop = popFolderHistory([], "search: notes");
    expect(pop).toEqual({
      handled: true,
      nextStack: [],
      targetDir: undefined,
      isRoots: true,
    });
  });
});
