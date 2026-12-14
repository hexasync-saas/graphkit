// @vitest-environment jsdom
import { describe, expect, it, vi } from 'vitest';
import { createWorkflowCanvas, type WorkflowCanvasNode, type WorkflowCanvasRendererContext } from '../canvas';
import { createWorkflowRendererRegistry } from '../renderer-registry';
import { registerWorkflowWhiteboardRenderers } from '../whiteboard-renderers';

const rectangle: WorkflowCanvasNode = { id: 'rectangle', label: 'Rectangle annotation', type: 'whiteboard-rectangle', position: { x: 10, y: 20 }, width: 100, height: 80, data: { whiteboard: { kind: 'rectangle' } } };
const freehand: WorkflowCanvasNode = { id: 'stroke', label: 'Freehand annotation', type: 'whiteboard-freehand', position: { x: 200, y: 20 }, width: 120, height: 90, data: { whiteboard: { kind: 'freehand', originalWidth: 120, originalHeight: 90, points: [{ x: 2, y: 4 }, { x: 40, y: 70 }] } } };

describe('whiteboard node renderers', () => {
  it('draws, updates and removes annotation graphics without taking canvas focus or selection', () => {
    const errors = vi.fn(); const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(errors);
    const unregister = registerWorkflowWhiteboardRenderers(registry);
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [rectangle, freehand], edges: [] }, { renderers: registry });
    const rectNode = host.querySelector<HTMLElement>('[data-node-id="rectangle"]')!;
    const strokeNode = host.querySelector<HTMLElement>('[data-node-id="stroke"]')!;
    expect(rectNode.getAttribute('aria-label')).toContain('Rectangle annotation');
    expect(rectNode.querySelector('svg[data-whiteboard-shape="rectangle"] rect')?.getAttribute('width')).toBe('100');
    expect(strokeNode.querySelector('polyline')?.getAttribute('points')).toBe('2,4 40,70');
    expect(strokeNode.querySelector('[data-renderer-node]')?.getAttribute('style')).toContain('pointer-events: none');
    rectNode.focus(); rectNode.click();
    expect(document.activeElement).toBe(rectNode); expect(rectNode.getAttribute('aria-selected')).toBe('true');
    canvas.graphState.updateNode('stroke', { width: 150, data: { whiteboard: { kind: 'freehand', originalWidth: 120, originalHeight: 90, points: [{ x: 10, y: 12 }] } } });
    expect(strokeNode.querySelector('svg')?.getAttribute('viewBox')).toBe('0 0 120 90');
    expect(strokeNode.querySelector('circle')?.getAttribute('cx')).toBe('10');
    expect(strokeNode.querySelector('polyline')).toBeNull();
    expect(errors).not.toHaveBeenCalled();
    canvas.destroy(); unregister(); expect(host.querySelector('svg[data-whiteboard-shape]')).toBeNull(); host.remove();
  });

  it('reports malformed annotation data through the registry instead of drawing invalid geometry', () => {
    const errors = vi.fn(); const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(errors);
    const unregister = registerWorkflowWhiteboardRenderers(registry);
    const host = document.createElement('div'); document.body.append(host);
    const canvas = createWorkflowCanvas(host, { nodes: [{ ...freehand, data: { whiteboard: { kind: 'freehand', points: [{ x: NaN, y: 1 }] } } }], edges: [] }, { renderers: registry });
    expect(errors).toHaveBeenCalledWith(expect.objectContaining({ kind: 'node', id: 'stroke', phase: 'mount' }));
    expect(host.querySelector('[role="alert"]')?.textContent).toContain('Unable to display');
    canvas.destroy(); unregister(); host.remove();
  });
});

it('updates annotation tone and width from persisted data while preserving node focus', () => {
  const errors=vi.fn();const registry=createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(errors);const unregister=registerWorkflowWhiteboardRenderers(registry);
  const host=document.createElement('div');document.body.append(host);const canvas=createWorkflowCanvas(host,{nodes:[freehand],edges:[]},{renderers:registry});
  const node=host.querySelector<HTMLElement>('[data-node-id="stroke"]')!;node.focus();
  const data={whiteboard:{kind:'freehand',originalWidth:120,originalHeight:90,points:[{x:2,y:4},{x:40,y:70}],style:{tone:'green',strokeWidth:8}}};
  canvas.graphState.updateNode('stroke',{data});const path=node.querySelector('polyline')!;
  expect(path.getAttribute('stroke')).toBe('var(--bh-color-green-9)');expect(path.getAttribute('stroke-width')).toBe('8');expect(path.getAttribute('vector-effect')).toBe('non-scaling-stroke');expect(document.activeElement).toBe(node);expect(errors).not.toHaveBeenCalled();
  canvas.destroy();unregister();host.remove();
});

it('keeps rectangle geometry aligned with its bounds for subunit, zero and resized dimensions', () => {
  const errors = vi.fn(); const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(errors);
  const unregister = registerWorkflowWhiteboardRenderers(registry); const host = document.createElement('div'); document.body.append(host);
  const canvas = createWorkflowCanvas(host, { nodes: [{ ...rectangle, width: .5, height: .25 }, { ...freehand, width: .5, height: .25, data: { whiteboard: { kind: 'freehand', originalWidth: .5, originalHeight: .25, points: [{ x: .25, y: .125 }] } } }], edges: [] }, { renderers: registry });
  const rect = host.querySelector('[data-node-id="rectangle"] svg')!;
  const stroke = host.querySelector('[data-node-id="stroke"] svg')!;
  expect(rect.getAttribute('viewBox')).toBe('0 0 0.5 0.25');
  expect(stroke.getAttribute('viewBox')).toBe('0 0 1 1');
  canvas.graphState.updateNode('rectangle', { width: 0, height: 2 });
  expect(rect.getAttribute('viewBox')).toBe('0 0 1 2');
  canvas.graphState.updateNode('rectangle', { width: 3, height: .25 });
  expect(rect.getAttribute('viewBox')).toBe('0 0 3 0.25');
  expect(errors).not.toHaveBeenCalled(); canvas.destroy(); unregister(); host.remove();
});
