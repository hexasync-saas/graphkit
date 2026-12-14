// @vitest-environment jsdom
import { expect, it, vi } from 'vitest';
import { createWorkflowCanvas, createWorkflowRendererRegistry, type WorkflowCanvasRendererContext } from '../index';

it('drops queued commands and stale commands from a disposed renderer', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  let commands!: WorkflowCanvasRendererContext['commands'];
  registry.register('node', 'custom', (_container, context) => {
    commands = context.commands;
    context.commands.selectNode('a');
    return { update() {}, dispose() {} };
  });
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', type: 'custom', label: 'A', position: { x: 0, y: 0 } },
    { id: 'b', label: 'B', selected: true, position: { x: 300, y: 0 } },
  ], edges: [] }, { renderers: registry });
  canvas.graphState.removeNode('a');
  await Promise.resolve();
  expect(canvas.getSelectedNodes().map((node) => node.id)).toEqual(['b']);
  commands.selectNode('b');
  canvas.graphState.updateNode('b', { selected: false });
  await Promise.resolve();
  expect(canvas.getSelectedNodes()).toEqual([]);
  canvas.destroy(); host.remove();
});

it('does not clear selection when a live renderer selects a missing node', async () => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  let commands!: WorkflowCanvasRendererContext['commands'];
  registry.register('node', 'custom', (_container, context) => { commands = context.commands; return { update() {}, dispose() {} }; });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', type: 'custom', label: 'A', selected: true, position: { x: 0, y: 0 } }], edges: [] }, { renderers: registry });
  commands.selectNode('missing'); await Promise.resolve();
  expect(canvas.getSelectedNodes().map((node) => node.id)).toEqual(['a']);
  canvas.destroy(); host.remove();
});

it('cleans up earlier renderers and the host when an initial renderer error callback throws', () => {
  const host = document.createElement('div'); document.body.append(host);
  const disposal = vi.fn();
  const failure = new Error('diagnostic failed');
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => { throw failure; });
  registry.register('node', 'good', () => ({ update() {}, dispose: disposal }));
  registry.register('node', 'bad', () => { throw new Error('mount failed'); });
  expect(() => createWorkflowCanvas(host, { nodes: [
    { id: 'a', type: 'good', label: 'A', position: { x: 0, y: 0 } },
    { id: 'b', type: 'bad', label: 'B', position: { x: 300, y: 0 } },
  ], edges: [] }, { renderers: registry })).toThrow(failure);
  expect(disposal).toHaveBeenCalledTimes(1);
  expect(host.querySelector('.graphkit-canvas')).toBeNull();
  host.remove();
});

it('reports both the mount failure and cleanup failure while removing the root', () => {
  const host = document.createElement('div'); document.body.append(host);
  const failure = new Error('diagnostic failed'); const cleanupFailure = new Error('dispose failed');
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>((event) => { if (event.phase === 'mount') throw failure; });
  registry.register('node', 'good', () => ({ update() {}, dispose() { throw cleanupFailure; } }));
  registry.register('node', 'bad', () => { throw new Error('mount failed'); });
  let thrown: unknown;
  try { createWorkflowCanvas(host, { nodes: [
    { id: 'a', type: 'good', label: 'A', position: { x: 0, y: 0 } },
    { id: 'b', type: 'bad', label: 'B', position: { x: 300, y: 0 } },
  ], edges: [] }, { renderers: registry }); } catch (error) { thrown = error; }
  expect(thrown).toBeInstanceOf(AggregateError);
  expect((thrown as AggregateError).errors).toEqual([failure, cleanupFailure]);
  expect(host.querySelector('.graphkit-canvas')).toBeNull();
  host.remove();
});

it('retains a custom node renderer through updates and disposes it when replaced or removed', () => {
  const host = document.createElement('div'); document.body.append(host);
  const error = vi.fn(); const mounts = vi.fn(); const updates = vi.fn(); const disposes = vi.fn();
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(error);
  const factory = (container: Element) => {
    mounts(); const button = document.createElement('button'); button.textContent = 'Interact'; container.append(button);
    return { update: updates, dispose: disposes };
  };
  registry.register('node', 'custom', factory);
  const canvas = createWorkflowCanvas(host, { nodes: [
    { id: 'a', type: 'custom', label: 'A', position: { x: 0, y: 0 } },
    { id: 'b', label: 'B', position: { x: 300, y: 0 } },
  ], edges: [] }, { renderers: registry });
  const button = host.querySelector<HTMLButtonElement>('[data-renderer-node="a"] button')!;
  button.focus(); button.click();
  expect(canvas.getSelectedNodes()).toEqual([]);
  canvas.graphState.updateNode('b', { label: 'Changed' });
  expect(host.querySelector('[data-renderer-node="a"] button')).toBe(button);
  expect(document.activeElement).toBe(button);
  expect(mounts).toHaveBeenCalledTimes(1);
  expect(updates).toHaveBeenCalled();
  registry.register('node', 'custom', factory);
  expect(disposes).toHaveBeenCalledTimes(1);
  expect(mounts).toHaveBeenCalledTimes(2);
  canvas.graphState.removeNode('a');
  expect(disposes).toHaveBeenCalledTimes(2);
  canvas.destroy(); host.remove();
  expect(error).not.toHaveBeenCalled();
});

it('mounts and updates a custom SVG edge with route geometry and disposes on removal', () => {
  const host = document.createElement('div'); document.body.append(host);
  const registry = createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(vi.fn());
  const dispose = vi.fn(); const updates = vi.fn();
  registry.register('edge', 'special', (container, context) => {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', context.geometry.path ?? ''); container.append(path);
    return { update: updates, dispose };
  });
  const canvas = createWorkflowCanvas(host, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 } }, { id: 'b', label: 'B', position: { x: 300, y: 0 } }], edges: [{ id: 'edge', type: 'special', source: 'a', target: 'b' }] }, { renderers: registry, jumps: false });
  const group = host.querySelector('[data-renderer-edge="edge"]')!;
  expect(group.querySelector('path')?.getAttribute('d')).toBeTruthy();
  expect((host.querySelector('[data-edge-id="edge"]') as SVGElement).style.display).toBe('none');
  canvas.graphState.updateNode('b', { position: { x: 500, y: 0 } });
  expect(host.querySelector('[data-renderer-edge="edge"]')).toBe(group);
  expect(updates).toHaveBeenCalled();
  canvas.graphState.removeEdge('edge');
  expect(dispose).toHaveBeenCalledTimes(1);
  canvas.destroy(); host.remove();
});
