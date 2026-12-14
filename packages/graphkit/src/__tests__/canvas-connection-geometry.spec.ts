// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import {
  createWorkflowCanvas,
  type WorkflowCanvas,
  type WorkflowCanvasRendererContext,
} from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';
import type { observeWorkflowConnectionGeometry } from '../connection-geometry-observer.js';

type GeometryObserver = ReturnType<typeof observeWorkflowConnectionGeometry>;
type GeometryCanvas = WorkflowCanvas & {
  createConnectionGeometryObserver(): GeometryObserver;
};
type GeometryCommands = {
  createConnectionGeometryObserver(): GeometryObserver;
};
const graph = () => ({
  nodes: [
    {
      id: 'a',
      label: 'A',
      position: { x: 0, y: 0 },
      handles: [{ id: 'out', kind: 'source' as const, side: 'right' as const }],
    },
    {
      id: 'b',
      label: 'B',
      position: { x: 200, y: 0 },
      handles: [{ id: 'in', kind: 'target' as const, side: 'left' as const }],
    },
  ],
  edges: [],
});
function pointer(type: string, x: number, y = 10) {
  const event = new MouseEvent(type, {
    bubbles: true,
    button: 0,
    clientX: x,
    clientY: y,
  });
  Object.defineProperty(event, 'pointerId', { value: 7 });
  return event;
}
function rect(x: number, y: number, width: number, height: number): DOMRect {
  return {
    x,
    y,
    left: x,
    top: y,
    right: x + width,
    bottom: y + height,
    width,
    height,
    toJSON() {},
  } as DOMRect;
}
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  document.body.replaceChildren();
});

it('observes an existing gesture, live node and handle measurements, viewport, scroll and isolation', () => {
  let left = 0;
  let handleX = 100;
  let handleWidth = 10;
  const observed = new Map<Element, ResizeObserverCallback>();
  class MockResizeObserver {
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element) { observed.set(target, this.callback); }
    unobserve(target: Element) { observed.delete(target); }
    disconnect() { for (const [target, callback] of observed) if (callback === this.callback) observed.delete(target); }
  }
  vi.stubGlobal('ResizeObserver', MockResizeObserver);
  const host = document.createElement('div');
  const secondHost = document.createElement('div');
  document.body.append(host, secondHost);
  const canvas = createWorkflowCanvas(host, graph()) as GeometryCanvas;
  const other = createWorkflowCanvas(secondHost, graph()) as GeometryCanvas;
  const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
  const node = host.querySelector<HTMLElement>('[data-node-id="a"]')!;
  const handle = node.querySelector<HTMLElement>(
    '[data-handle-kind="source"]',
  )!;
  vi.spyOn(root, 'getBoundingClientRect').mockImplementation(() =>
    rect(left, 0, 800, 400),
  );
  vi.spyOn(node, 'getBoundingClientRect').mockImplementation(() =>
    rect(left, 0, 120, 50),
  );
  vi.spyOn(handle, 'getBoundingClientRect').mockImplementation(() =>
    rect(left + handleX, 5, handleWidth, 10),
  );
  canvas.updateNodeInternals('a');
  handle.dispatchEvent(pointer('pointerdown', 10));
  root.dispatchEvent(pointer('pointermove', 50));
  const observer = canvas.createConnectionGeometryObserver();
  const otherObserver = other.createConnectionGeometryObserver();
  expect(observer.get()).toMatchObject({
    inProgress: true,
    fromNode: { userNode: { id: 'a' } },
    from: { x: 105, y: 10 },
    pointer: { x: 50, y: 10 },
    to: { x: 50, y: 10 },
  });
  expect(otherObserver.get().inProgress).toBe(false);
  const changes = vi.fn();
  observer.subscribe(changes);
  handleX = 120;
  handleWidth = 20;
  canvas.updateNodeInternals('a');
  expect(observer.get().from).toEqual({ x: 130, y: 10 });
  handleX = 140;
  const canvasResize = observed.get(root);
  expect(canvasResize).toBeDefined();
  canvasResize!([], {} as ResizeObserver);
  expect(observer.get().from).toEqual({ x: 150, y: 10 });
  canvas.setViewport({ x: 10, y: 0, zoom: 2 });
  expect(observer.get()).toMatchObject({
    pointer: { x: 50, y: 10 },
    to: { x: 50, y: 10 },
    toFlow: { x: 20, y: 5 },
  });
  left = 20;
  document.dispatchEvent(new Event('scroll'));
  expect(observer.get()).toMatchObject({
    pointer: { x: 30, y: 10 },
    to: { x: 30, y: 10 },
    toFlow: { x: 10, y: 5 },
  });
  expect(changes).toHaveBeenCalled();
  canvas.destroy();
  expect(() => observer.refresh()).toThrow(/destroyed/);
  other.destroy();
  expect(() => otherObserver.refresh()).toThrow(/destroyed/);
});

it('gives renderer-owned observers a lease before canvas return and disposes them on replacement', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const registry =
    createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  let leased: GeometryObserver | undefined;
  registry.register('node', 'custom', (_element, context) => {
    leased = (
      context.commands as unknown as GeometryCommands
    ).createConnectionGeometryObserver();
    return { update() {}, dispose() {} };
  });
  const canvas = createWorkflowCanvas(
    host,
    {
      nodes: [{ id: 'a', label: 'A', type: 'custom', position: { x: 0, y: 0 } }],
      edges: [],
    },
    { renderers: registry },
  ) as GeometryCanvas;
  expect(leased?.get().inProgress).toBe(false);
  canvas.graphState.updateNode('a', { type: undefined });
  expect(() => leased!.refresh()).toThrow(/destroyed/);
  canvas.destroy();
});

it.each([false, true])(
  'reports %s controlled outcome and permits reentrant disposal',
  (controlled) => {
    const host = document.createElement('div');
    document.body.append(host);
    const canvas = createWorkflowCanvas(
      host,
      graph(),
      controlled ? { controlled: { edges: true } } : {},
    ) as GeometryCanvas;
    const observer = canvas.createConnectionGeometryObserver();
    const events: string[] = [];
    observer.subscribe((state, event) => {
      if (!state.inProgress && event?.outcome) {
        events.push(event.outcome);
        observer.destroy();
      }
    });
    host
      .querySelector<HTMLElement>(
        '[data-node-id="a"] [data-handle-kind="source"]',
      )!
      .click();
    host
      .querySelector<HTMLElement>(
        '[data-node-id="b"] [data-handle-kind="target"]',
      )!
      .click();
    expect(events).toEqual([controlled ? 'proposed' : 'committed']);
    expect(canvas.getSnapshot().edges).toHaveLength(controlled ? 0 : 1);
    expect(() => observer.refresh()).toThrow(/destroyed/);
    canvas.destroy();
  },
);
