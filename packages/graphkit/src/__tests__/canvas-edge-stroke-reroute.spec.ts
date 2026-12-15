// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { createWorkflowCanvas } from '../index.js';

afterEach(() => { document.body.replaceChildren(); });

// Routing again without a trace step, as `updateNodeInternals` does, must keep the stroke that the trace step gave an edge.
it.each([
  ['a failure edge', { variant: 'failure' as const }, 'var(--graphkit-edge-failure, var(--bh-diagram-fail-stroke))'],
  ['a selected edge', { selected: true }, undefined],
])('keeps the stroke of %s when its nodes are measured again', (_, extra, expected) => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'e', source: 'a', target: 'b', ...extra }] });
  const stroke = () => host.querySelector<SVGPathElement>('path[data-edge-id=e]')!.style.stroke;
  const before = stroke(); expect(before).not.toBe(''); if (expected) expect(before).toBe(expected);
  canvas.updateNodeInternals('a'); canvas.updateNodeInternals(['a', 'b']);
  expect(stroke()).toBe(before);
  canvas.destroy();
});
