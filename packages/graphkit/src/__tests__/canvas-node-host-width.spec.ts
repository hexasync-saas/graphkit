// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode } from '../canvas.js';

afterEach(() => { document.body.replaceChildren(); });

// Owner ruling 16:03: the Beehexa token limit (--bh-diagram-card-width) bounds only intrinsic stadium sizing; a declared
// host style width sizes the node (Vue Flow capability). An absent or null style width keeps the token clamps.
it.each([
  ['no style', undefined, true],
  ['style width undefined', { width: undefined }, true],
  ['style width null', { width: null }, true],
  ['style width 260px', { width: '260px' }, false],
] as const)('stadium with %s', (_name, style, clamped) => {
  const host = document.createElement('div'); document.body.append(host);
  const node = { id: 's', label: 'Stadium', position: { x: 0, y: 0 }, shape: 'stadium', cardLook: { title: 'Stadium' }, ...(style ? { style } : {}) } as unknown as WorkflowCanvasNode;
  const canvas = createWorkflowCanvas(host, { nodes: [node], edges: [] });
  try {
    const element = host.querySelector<HTMLElement>('[data-node-id="s"]')!;
    if (clamped) { expect(element.style.maxWidth).toBe('var(--bh-diagram-card-width, 15rem)'); expect(element.style.minWidth).toBe('112px'); }
    else { expect(element.style.width).toBe('260px'); expect(element.style.maxWidth).toBe(''); expect(element.style.minWidth).toBe(''); }
  } finally { canvas.destroy(); }
});
