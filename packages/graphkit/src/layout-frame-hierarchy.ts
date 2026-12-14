import { ancestorIn, containerOf } from './routing/hierarchy.js';

/** Index the private parent snapshot only; inputs with unsupported ancestry use the original lookups. */
export function createLayoutFrameHierarchy(parents: ReadonlyMap<string, string>) {
  type Entry = { depth: number; root: string; up: string[] };
  const entries = new Map<string, Entry>();
  const ensure = (start: string): Entry | undefined => {
    const existing = entries.get(start); if (existing) return existing;
    const path: string[] = []; const visiting = new Set<string>(); let at: string | undefined = start;
    while (at !== undefined && !entries.has(at)) {
      if (typeof at !== 'string' || visiting.has(at)) return undefined;
      visiting.add(at); path.push(at); at = parents.get(at);
    }
    for (let i = path.length - 1; i >= 0; i--) {
      const id = path[i]!; const parent = parents.get(id); const previous = parent === undefined ? undefined : entries.get(parent)!;
      const up: string[] = parent === undefined ? [] : [parent];
      for (let level = 1; up[level - 1] !== undefined; level++) {
        const next = entries.get(up[level - 1]!)?.up[level - 1]; if (next === undefined) break; up.push(next);
      }
      entries.set(id, { depth: previous ? previous.depth + 1 : 0, root: previous?.root ?? id, up });
    }
    return entries.get(start);
  };
  const lift = (id: string, distance: number): string => {
    let current = id; let level = 0;
    while (distance > 0) { if (distance % 2) current = entries.get(current)!.up[level]!; distance = Math.floor(distance / 2); level++; }
    return current;
  };
  return {
    container(source: string, target: string): string | undefined {
      if (source === target) return parents.get(source);
      if (typeof source !== 'string' || typeof target !== 'string') return containerOf(parents, source, target);
      const a = ensure(source); const b = ensure(target);
      if (!a || !b) return containerOf(parents, source, target);
      if (a.root !== b.root) return undefined;
      let left = lift(source, Math.max(0, a.depth - b.depth)); let right = lift(target, Math.max(0, b.depth - a.depth));
      if (left === right) return left;
      for (let level = Math.max(entries.get(left)!.up.length, entries.get(right)!.up.length) - 1; level >= 0; level--) {
        const nextLeft = entries.get(left)!.up[level]; const nextRight = entries.get(right)!.up[level];
        if (nextLeft !== undefined && nextRight !== undefined && nextLeft !== nextRight) { left = nextLeft; right = nextRight; }
      }
      return parents.get(left);
    },
    ancestor(id: string, container: string | undefined): string | undefined {
      if (typeof id !== 'string' || (container !== undefined && typeof container !== 'string')) return ancestorIn(parents, id, container);
      const entry = ensure(id); const parent = container === undefined ? undefined : ensure(container);
      if (!entry || (container !== undefined && !parent)) return ancestorIn(parents, id, container);
      if (id === container) return undefined;
      if (container === undefined) return lift(id, entry.depth);
      if (entry.root !== parent!.root || entry.depth <= parent!.depth || lift(id, entry.depth - parent!.depth) !== container) return undefined;
      return lift(id, entry.depth - parent!.depth - 1);
    },
  };
}
