import { createWorkflowCanvas, type WorkflowCanvas, type WorkflowCanvasNode } from '../../../packages/graphkit/src/canvas.js';
import type { WorkflowLifecycleHookEvent } from '../../../packages/graphkit/src/lifecycle-events.js';
import '@beehexa/design-tokens/css';
const old = window.ResizeObserver; Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: undefined });
const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#canvas')!, { nodes: [
  { id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100, data: { values: new Map([['x', 1]]) } },
  { id: 'hidden', label: 'Hidden', hidden: true, position: { x: 500, y: 0 }, width: 100, height: 100 },
], edges: [] }, { jumps: false });
const hooks = canvas as unknown as { on(type: 'init' | 'nodesInitialized' | 'updateNodeInternals' | 'error', listener: (event: WorkflowLifecycleHookEvent<WorkflowCanvasNode, WorkflowCanvas>) => void): () => void };
const seen: unknown[] = [];
hooks.on('init', event => { if (event.type === 'init') seen.push({ type: event.type, instance: event.instance === canvas }); });
hooks.on('nodesInitialized', event => { if (event.type === 'nodesInitialized') (event.nodes[0]!.data as { values: Map<string, number> }).values.set('x', 7); });
hooks.on('nodesInitialized', event => { if (event.type === 'nodesInitialized') seen.push({ type: event.type, ids: event.nodes.map(n => n.id), value: (event.nodes[0]!.data as { values: Map<string, number> }).values.get('x') }); });
hooks.on('updateNodeInternals', event => { if (event.type === 'updateNodeInternals') seen.push({ type: event.type, ids: event.ids }); });
hooks.on('error', event => { if (event.type === 'error') seen.push({ type: event.type, code: event.diagnostic.code }); });
const pending = canvas.fitViewAsync({ nodes: [{ id: 'a' }], padding: 0, timeoutMs: 1000 });
Object.defineProperty(window, 'ResizeObserver', { configurable: true, value: old });
const observed = createWorkflowCanvas(document.querySelector<HTMLElement>('#observed')!, { nodes: [{ id: 'a', label: 'A', position: { x: 0, y: 0 }, width: 100, height: 100 }], edges: [] }, { jumps: false });
const observedHooks = observed as unknown as { on(type: 'init', listener: (event: WorkflowLifecycleHookEvent<WorkflowCanvasNode, WorkflowCanvas>) => void): () => void };
const observedInit: boolean[] = []; observedHooks.on('init', event => { if (event.type === 'init') observedInit.push(event.instance === observed); });
Object.assign(window, { canvasLifecycleFixture: { canvas, seen, pending, observed, observedInit } });
