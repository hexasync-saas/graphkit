// @vitest-environment jsdom
import { afterEach, expect, it } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasEdge } from '../canvas.js';

afterEach(() => document.body.replaceChildren());
const nodes = [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }];

it('removes explicit null node labels and restores authored or fallback names on updates', () => {
  const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ ...nodes[0]!, ariaLabel: null } as WorkflowCanvasNode, nodes[1]!], edges: [] });
  try {
    const node = host.querySelector('[data-node-id=a]')!;
    expect(node.hasAttribute('aria-label')).toBe(false);
    canvas.graphState.updateNode('a', { ariaLabel: 'Explicit' }); expect(node.getAttribute('aria-label')).toBe('Explicit');
    canvas.graphState.updateNode('a', { ariaLabel: undefined }); expect(node.getAttribute('aria-label')).toContain('A');
    canvas.graphState.updateNode('a', { ariaLabel: null } as Partial<WorkflowCanvasNode>); expect(node.hasAttribute('aria-label')).toBe(false);
  } finally { canvas.destroy(); }
});

it('mirrors referenced edge names to the focusable hit element and removes them on updates', () => {
  const host = document.createElement('div'); document.body.append(host);
  const edge = { id: 'e', source: 'a', target: 'b', ariaLabel: null, domAttributes: { 'aria-labelledby': 'external-name' } } as WorkflowCanvasEdge;
  const canvas = createWorkflowCanvas(host, { nodes, edges: [edge] }, { jumps: false });
  try {
    const hit = host.querySelector('[data-edge-hit=e]')!, path = host.querySelector('[data-edge-id=e]')!;
    expect(hit.hasAttribute('aria-label')).toBe(false); expect(path.hasAttribute('aria-label')).toBe(false);
    expect(hit.getAttribute('aria-labelledby')).toBe('external-name');
    canvas.trace('a', { direction: 'out', depth: 'all' }); expect(hit.hasAttribute('aria-label')).toBe(false);
    canvas.graphState.updateEdge('e', { ariaLabel: 'Authored', domAttributes: { 'aria-labelledby': 'second-name' } });
    expect(hit.getAttribute('aria-label')).toBe('Authored'); expect(hit.getAttribute('aria-labelledby')).toBe('second-name');
    canvas.graphState.updateEdge('e', { ariaLabel: undefined, domAttributes: {} });
    expect(hit.hasAttribute('aria-labelledby')).toBe(false); expect(hit.getAttribute('aria-label')).toContain('a');
    canvas.graphState.updateEdge('e', { ariaLabel: null }); expect(hit.hasAttribute('aria-label')).toBe(false); expect(hit.hasAttribute('aria-labelledby')).toBe(false);
  } finally { canvas.destroy(); }
});
