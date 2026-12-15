type Guarded = (changes: unknown, guard: () => void, measure: () => void) => boolean;
const operations = new WeakMap<object, Guarded>();
export function registerGuardedProposals(state: object, operation: Guarded): void { operations.set(state, operation); }
export function guardedPropose(state: object, changes: unknown, guard: () => void, measure: () => void): boolean {
  const operation = operations.get(state);
  if (!operation) throw new Error('Guarded graph proposals are unavailable.');
  return operation(changes, guard, measure);
}
