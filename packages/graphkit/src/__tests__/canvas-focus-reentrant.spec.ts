// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvas } from '../canvas.js';

it.each([false, true])('does not report focus when the navigation host removes the node, controlled=%s', controlled => {
  const host = document.createElement('div'); document.body.append(host);
  let canvas!: WorkflowCanvas;
  canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 500, y: 0 }, width: 100, height: 50 },
  ], edges: [] }, { controlled: { nodes: controlled }, navigation: { controlled: true, request: () => {
    const current = canvas.getSnapshot(); canvas.setGraph({ ...current, nodes: current.nodes.filter(node => node.id !== 'b') }); return 'reject';
  } } });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  try { expect(canvas.focusNode('b')).toBe(false); expect(canvas.getSnapshot().nodes.map(node => node.id)).toEqual(['a']); }
  finally { canvas.destroy(); host.remove(); }
});

it('does not report focus when the target removes itself during its focus event', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }], edges: [] });
  try {
    const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
    node.addEventListener('focus', () => canvas.graphState.removeNode('a'));
    expect(canvas.focusNode('a')).toBe(false); expect(canvas.getSnapshot().nodes).toEqual([]);
  } finally { canvas.destroy(); host.remove(); }
});

it('cancels focus when navigation changes target geometry, but not unrelated metadata', () => {
  for (const move of [true, false]) {
    const host = document.createElement('div'); document.body.append(host); let canvas!: WorkflowCanvas;
    canvas = createWorkflowCanvas(host, { nodes: [
      { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
      { id: 'b', label: 'B', position: { x: 500, y: 0 }, width: 100, height: 50 },
    ], edges: [] }, { navigation: { controlled: true, request: () => {
      canvas.graphState.updateNode('b', move ? { position: { x: 900, y: 0 } } : { label: 'Updated' }); return 'reject';
    } } });
    const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
    Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
    try { expect(canvas.focusNode('b')).toBe(!move); }
    finally { canvas.destroy(); host.remove(); }
  }
});

it.each(['request', 'start', 'change', 'end'] as const)('cancels focus safely when viewport %s destroys the canvas', phase => {
  const host = document.createElement('div'); document.body.append(host); let canvas!: WorkflowCanvas;
  const events: string[] = [];
  canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 50 },
    { id: 'b', label: 'B', position: { x: 500, y: 0 }, width: 100, height: 50 },
  ], edges: [] }, { navigation: { controlled: true, request: () => { if (phase === 'request') canvas.destroy(); return 'accept'; } } });
  canvas.on('viewport', event => { events.push(event.type); if (event.type === phase) canvas.destroy(); });
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!; Object.defineProperties(root, { clientWidth: { value: 800 }, clientHeight: { value: 600 } });
  try {
    expect(canvas.focusNode('b')).toBe(false);
    expect(host.querySelector('[data-node-id="b"]')).toBeNull();
    if (phase === 'start') expect(events).toEqual(['start']);
  } finally { canvas.destroy(); host.remove(); }
});
