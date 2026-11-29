export function pushFolderHistory(
  stack: readonly string[],
  currentDir: string,
  nextDir?: string,
): string[] {
  const target = nextDir ?? "roots";
  if (!currentDir || currentDir === target) {
    return [...stack];
  }
  return [...stack, currentDir];
}

export function popFolderHistory(
  stack: readonly string[],
  currentDir: string,
): {
  handled: boolean;
  nextStack: string[];
  targetDir: string | undefined;
  isRoots: boolean;
} {
  if (stack.length > 0) {
    const prevDir = stack[stack.length - 1];
    const nextStack = stack.slice(0, -1);
    const isRoots = prevDir === "roots";
    return {
      handled: true,
      nextStack,
      targetDir: isRoots ? undefined : prevDir,
      isRoots,
    };
  }
  if (currentDir !== "roots") {
    return {
      handled: true,
      nextStack: [],
      targetDir: undefined,
      isRoots: true,
    };
  }
  return {
    handled: false,
    nextStack: [],
    targetDir: undefined,
    isRoots: true,
  };
}
