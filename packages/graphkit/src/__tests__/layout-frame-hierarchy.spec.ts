import { expect, it } from 'vitest';
import { ancestorIn, containerOf } from '../routing/hierarchy.js';
import { createLayoutFrameHierarchy } from '../layout-frame-hierarchy.js';

it('matches the original container and ancestor lookups across nested and disconnected frames', () => {
  const parents = new Map([['a', 'f'], ['b', 'f'], ['c', 'a'], ['d', 'a'], ['e', 'g'], ['f', 'root']]);
  const index = createLayoutFrameHierarchy(parents);
  const ids = ['root', 'f', 'a', 'b', 'c', 'd', 'g', 'e', 'orphan', ''];
  for (const source of ids) for (const target of ids) {
    const container = containerOf(parents, source, target);
    expect(index.container(source, target)).toBe(container);
    for (const candidate of [undefined, ...ids]) expect(index.ancestor(source, candidate)).toBe(ancestorIn(parents, source, candidate));
  }
});

it('falls back to the original lookups when runtime ancestry is not string-valued', () => {
  const parents = new Map<unknown, unknown>([['leaf', 42], [42, 'root']]) as Map<string, string>;
  const index = createLayoutFrameHierarchy(parents);
  expect(index.container('leaf', 'root')).toBe(containerOf(parents, 'leaf', 'root'));
  expect(index.ancestor('leaf', 'root')).toBe(ancestorIn(parents, 'leaf', 'root'));
});
