// @vitest-environment jsdom
import { expect, it } from 'vitest';
import { createWorkflowCanvas } from '../canvas.js';

it('keeps the first group screen anchor when the host applies a combined layout for outstanding flips', () => {
  const host = document.createElement('div'); document.body.append(host);
  const nodes = ['a', 'b'].map((id, index) => ({ id, label: id, position: { x: index * 300, y: 50 }, width: 160, height: 80, group: { expanded: false } }));
  const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false }); canvas.setViewport({ x: 20, y: 30, zoom: 1.5 });
  try {
    const anchor = canvas.flowToScreenPosition(canvas.getNodeBounds('a')!);
    const first = canvas.requestGroupToggle('a')!; const latest = canvas.requestGroupToggle('b')!;
    const firstOnly = { nodes: nodes.map(node => node.id === 'a' ? { ...node, group: { expanded: true } } : node), edges: [] };
    const combined = { nodes: nodes.map(node => ({ ...node, position: node.id === 'a' ? { ...node.position, x: node.position.x + 100 } : node.position, group: { expanded: true } })), edges: [] };
    expect(canvas.applyGroupLayout(first, firstOnly)).toBe(false);
    expect(canvas.applyGroupLayout(latest, combined)).toBe(true);
    expect(canvas.getSnapshot().nodes.map(node => node.group?.expanded)).toEqual([true, true]);
    expect(canvas.flowToScreenPosition(canvas.getNodeBounds('a')!)).toEqual(anchor);
  } finally { canvas.destroy(); host.remove(); }
});

it('keeps the first anchor when a group listener requests another flip reentrantly', () => {
  const host = document.createElement('div'); document.body.append(host);
  const nodes = ['a', 'b'].map((id, index) => ({ id, label: id, position: { x: index * 300, y: 50 }, width: 160, height: 80, group: { expanded: false } }));
  const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false }); canvas.setViewport({ x: 20, y: 30, zoom: 1.5 });
  try {
    let latest = 0; canvas.on('groupToggle', event => { latest = event.requestId; if (event.id === 'a') canvas.requestGroupToggle('b'); });
    const first = canvas.requestGroupToggle('a')!; expect(latest).not.toBe(first);
    canvas.setViewport({ x: 40, y: 60, zoom: 1.5 }); const anchor = canvas.flowToScreenPosition(canvas.getNodeBounds('a')!);
    const combined = { nodes: nodes.map(node => ({ ...node, position: node.id === 'a' ? { ...node.position, x: node.position.x + 100 } : node.position, group: { expanded: true } })), edges: [] };
    expect(canvas.applyGroupLayout(first, combined)).toBe(false); expect(canvas.applyGroupLayout(latest, combined)).toBe(true);
    expect(canvas.flowToScreenPosition(canvas.getNodeBounds('a')!)).toEqual(anchor);
  } finally { canvas.destroy(); host.remove(); }
});

it('uses the latest group as anchor if the host removes the first group', () => {
  const host = document.createElement('div'); document.body.append(host);
  const nodes = ['a', 'b'].map((id, index) => ({ id, label: id, position: { x: index * 300, y: 50 }, width: 160, height: 80, group: { expanded: false } }));
  const canvas = createWorkflowCanvas(host, { nodes, edges: [] }, { jumps: false }); canvas.setViewport({ x: 20, y: 30, zoom: 1.5 });
  try {
    canvas.requestGroupToggle('a'); const latest = canvas.requestGroupToggle('b')!; const anchor = canvas.flowToScreenPosition(canvas.getNodeBounds('b')!);
    const next = { nodes: [{ ...nodes[1]!, position: { x: 500, y: 50 }, group: { expanded: true } }], edges: [] };
    expect(canvas.applyGroupLayout(latest, next)).toBe(true); expect(canvas.flowToScreenPosition(canvas.getNodeBounds('b')!)).toEqual(anchor);
  } finally { canvas.destroy(); host.remove(); }
});
