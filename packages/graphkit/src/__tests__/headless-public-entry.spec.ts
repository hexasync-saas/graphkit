// @vitest-environment node
import { expect, it } from 'vitest';
// Static import: the cold transform of the entry graph (~4 s) belongs to collection, not to the 5 s test budget.
import * as api from '../index.js';

it('imports the public entry and operates independent graph state without a browser DOM', async () => {
  expect(typeof globalThis.document).toBe('undefined');
  expect(typeof globalThis.window).toBe('undefined');
  const initial = { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 100, y: 0 } }], edges: [{ id: 'ab', source: 'a', target: 'b' }] };
  const first = api.createGraphState(initial); const second = api.createGraphState(initial);
  try {
    first.updateNode('a', { label: 'Changed' });
    expect(first.getNode('a')?.label).toBe('Changed'); expect(second.getNode('a')?.label).toBe('A');
    expect(first.getSnapshot().edges.map(edge => [edge.source, edge.target])).toEqual([['a', 'b']]);
    const registry = api.createWorkflowRendererRegistry(() => {});
    const unregister = registry.register('node', 'custom', () => ({ update() {}, dispose() {} }));
    expect(registry.has('node', 'custom')).toBe(true); unregister(); expect(registry.has('node', 'custom')).toBe(false);
  } finally { first.destroy(); second.destroy(); }
});
