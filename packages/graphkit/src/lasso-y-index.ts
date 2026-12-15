/** Internal immutable y-interval index for lasso snapshots. */
interface Item<T> { low: number; high: number; order: number; value: T }
interface Tree<T> { center: number; lowOrder: Item<T>[]; highOrder: Item<T>[]; left?: Tree<T>; right?: Tree<T> }

/**
 * Build O(N log N) time / O(N) space. A query reports K intersecting
 * intervals in O(log N + K); returning false from the visitor stops traversal.
 * Callers supply finite, already-validated interval endpoints.
 */
export function createLassoYIndex<T>(intervals: readonly { low: number; high: number; value: T }[]): {
  query(low: number, high: number, visit: (value: T) => boolean | void): void;
} {
  const build = (entries: Item<T>[]): Tree<T> | undefined => {
    if (!entries.length) return undefined;
    const center = entries[Math.floor(entries.length / 2)]!.low;
    const left: Item<T>[] = []; const right: Item<T>[] = []; const crossing: Item<T>[] = [];
    for (const entry of entries) {
      if (entry.high < center) left.push(entry);
      else if (entry.low > center) right.push(entry);
      else crossing.push(entry);
    }
    return { center, lowOrder: crossing, highOrder: [...crossing].sort((a, b) => b.high - a.high || a.order - b.order), left: build(left), right: build(right) };
  };
  const tree = build(intervals.map((entry, order) => ({ ...entry, order })).sort((a, b) => a.low - b.low || a.order - b.order));
  const search = (node: Tree<T> | undefined, low: number, high: number, visit: (value: T) => boolean | void): boolean => {
    if (!node) return true;
    if (high < node.center) {
      for (const entry of node.lowOrder) { if (entry.low > high) break; if (visit(entry.value) === false) return false; }
      return search(node.left, low, high, visit);
    }
    if (low > node.center) {
      for (const entry of node.highOrder) { if (entry.high < low) break; if (visit(entry.value) === false) return false; }
      return search(node.right, low, high, visit);
    }
    for (const entry of node.lowOrder) if (visit(entry.value) === false) return false;
    return search(node.left, low, high, visit) && search(node.right, low, high, visit);
  };
  return { query: (low, high, visit) => { search(tree, low, high, visit); } };
}
