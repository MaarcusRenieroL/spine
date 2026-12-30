export interface DiagnosticEntry {
  id: string;
  scope: string;
  message: string;
  timestampMs: number;
}

const MAX_DIAGNOSTIC_ENTRIES = 50;
const entries: DiagnosticEntry[] = [];

/**
 * Records non-fatal background errors (e.g. native sync, widget refresh,
 * background XP award) so failures are observable instead of silently swallowed.
 */
export function recordDiagnosticError(scope: string, err: unknown): void {
  const message = err instanceof Error ? err.message : String(err ?? "Unknown error");
  entries.unshift({
    id: `${Date.now()}-${entries.length}`,
    scope,
    message,
    timestampMs: Date.now(),
  });
  if (entries.length > MAX_DIAGNOSTIC_ENTRIES) {
    entries.length = MAX_DIAGNOSTIC_ENTRIES;
  }
}

export function getDiagnosticErrors(): readonly DiagnosticEntry[] {
  return entries;
}

export function clearDiagnosticErrors(): void {
  entries.length = 0;
}
