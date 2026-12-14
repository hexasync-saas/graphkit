/** Internal invalidation state. A full request subsumes pending node requests. */
export function createWorkflowOverflowDirtySet() {
  let full = false; const ids = new Set<string>()
  return {
    invalidateAll() { full = true; ids.clear() },
    invalidate(idsToAdd: readonly string[]) { if (!full) for (const id of idsToAdd) ids.add(id) },
    take(): string[] | undefined { const result = full ? undefined : [...ids]; full = false; ids.clear(); return result },
    clear() { full = false; ids.clear() },
  }
}
