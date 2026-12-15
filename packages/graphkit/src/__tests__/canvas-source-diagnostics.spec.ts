// @vitest-environment jsdom
import { afterEach, expect, it, vi } from 'vitest';
import {
  createWorkflowCanvas,
  type WorkflowCanvasOptions,
  type WorkflowCanvasRendererContext,
} from '../canvas.js';
import { createWorkflowRendererRegistry } from '../renderer-registry.js';

afterEach(() => {
  vi.restoreAllMocks();
  document.body.replaceChildren();
});
const node = { id: 'a', label: 'A', position: { x: 0, y: 0 } };

it('reports missing custom renderer types while preserving usable node and edge fallbacks', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const diagnostic = vi.fn();
  const canvas = createWorkflowCanvas(
    host,
    {
      nodes: [
        { ...node, type: 'unregistered-node' },
        { id: 'b', label: 'B', position: { x: 300, y: 0 } },
      ],
      edges: [
        { id: 'ab', source: 'a', target: 'b', type: 'unregistered-edge' },
      ],
    },
    {
      onDiagnostic: diagnostic,
      diagnostics: { missingRendererTypes: true },
    } as unknown as WorkflowCanvasOptions,
  );
  try {
    expect(host.querySelector('[data-node-id="a"]')).not.toBeNull();
    expect(host.querySelector('[data-edge-id="ab"]')).not.toBeNull();
    expect(diagnostic).toHaveBeenCalledWith(
      expect.objectContaining({ stage: 'render', elementId: 'a' }),
    );
    expect(diagnostic).toHaveBeenCalledWith(
      expect.objectContaining({ stage: 'render', elementId: 'ab' }),
    );
  } finally {
    canvas.destroy();
  }
});

it('distinguishes a missing lookup from an invalid mutation and preserves committed graph', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const diagnostic = vi.fn();
  const canvas = createWorkflowCanvas(
    host,
    { nodes: [node], edges: [] },
    { onDiagnostic: diagnostic },
  );
  const before = canvas.getSnapshot();
  expect(canvas.graphState.getNode('missing')).toBeUndefined();
  expect(canvas.graphState.getEdge('missing')).toBeUndefined();
  expect(() =>
    canvas.graphState.updateNode('missing', { label: 'Changed' }),
  ).toThrow(/unknown node/i);
  expect(() =>
    canvas.graphState.updateEdge('missing', { label: 'Changed' }),
  ).toThrow(/unknown edge/i);
  expect(canvas.getSnapshot()).toEqual(before);
  expect(diagnostic).not.toHaveBeenCalled();
  canvas.destroy();
});

it('leaves intentional built-ins and rich cards without missing-renderer warnings', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const diagnostic = vi.fn();
  const names = ['default', 'input', 'output', 'group', 'wf-group'];
  const nodes = names.map((type, i) => ({
    id: `n${i}`,
    label: type,
    type,
    position: { x: i * 300, y: 0 },
    ...(type === 'wf-group' ? { group: { expanded: true } } : {}),
  }));
  nodes.push({
    id: 'rich',
    label: 'Rich',
    type: 'domain-type',
    position: { x: 1500, y: 0 },
    cardLook: { title: 'Rich' },
  } as (typeof nodes)[number]);
  const edgeTypes = [
    'default',
    'straight',
    'bezier',
    'simplebezier',
    'step',
    'smoothstep',
  ];
  const edges = edgeTypes.map((type, i) => ({
    id: `e${i}`,
    source: 'n0',
    target: 'n1',
    type,
  }));
  const options = {
    onDiagnostic: diagnostic,
    diagnostics: { missingRendererTypes: true },
  } as unknown as WorkflowCanvasOptions;
  const canvas = createWorkflowCanvas(host, { nodes, edges }, options);
  try {
    expect(
      diagnostic.mock.calls.filter(([d]) => d.stage === 'render'),
    ).toHaveLength(0);
  } finally {
    canvas.destroy();
  }
});

it('resolves late renderer registration and reports a newly missing type after unregister', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const diagnostic = vi.fn();
  const registry =
    createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  const options = {
    onDiagnostic: diagnostic,
    renderers: registry,
    diagnostics: { missingRendererTypes: true },
  } as unknown as WorkflowCanvasOptions;
  const graph = {
    nodes: [
      { ...node, type: 'late-node' },
      { id: 'b', label: 'B', position: { x: 300, y: 0 } },
    ],
    edges: [],
  };
  const canvas = createWorkflowCanvas(host, graph, options);
  try {
    expect(
      diagnostic.mock.calls.filter(([d]) => d.elementId === 'a'),
    ).toHaveLength(1);
    const unregister = registry.register('node', 'late-node', (container) => {
      container.textContent = 'Ready';
      return { update() {}, dispose() {} };
    });
    expect(host.querySelector('[data-renderer-node="a"]')?.textContent).toBe(
      'Ready',
    );
    expect(canvas.getSnapshot()).toEqual(graph);
    expect(
      diagnostic.mock.calls.filter(([d]) => d.elementId === 'a'),
    ).toHaveLength(1);
    unregister();
    expect(host.querySelector('[data-node-id="a"]')?.textContent).toContain(
      'A',
    );
    expect(
      diagnostic.mock.calls.filter(([d]) => d.elementId === 'a'),
    ).toHaveLength(2);
    expect(canvas.getSnapshot()).toEqual(graph);
  } finally {
    canvas.destroy();
  }
});

it.each([false, true, undefined])(
  'reports a previously measured viewport that becomes zero only when visible (visible=%s)',
  (visible) => {
    let width = 0;
    let height = 0;
    const observed = new Map<Element, ResizeObserverCallback>();
    class MockResizeObserver {
      constructor(private readonly callback: ResizeObserverCallback) {}
      observe(target: Element) { observed.set(target, this.callback); }
      unobserve(target: Element) { observed.delete(target); }
      disconnect() { for (const [target, callback] of observed) if (callback === this.callback) observed.delete(target); }
    }
    vi.stubGlobal('ResizeObserver', MockResizeObserver);
    vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(
      () => width,
    );
    vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(
      () => height,
    );
    const original = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      'checkVisibility',
    );
    Object.defineProperty(HTMLElement.prototype, 'checkVisibility', {
      configurable: true,
      value: visible === undefined ? undefined : () => visible,
    });
    const host = document.createElement('div');
    document.body.append(host);
    const diagnostic = vi.fn();
    try {
      const options = {
        onDiagnostic: diagnostic,
        diagnostics: { visibleZeroViewport: true },
      } as unknown as WorkflowCanvasOptions;
      const canvas = createWorkflowCanvas(
        host,
        { nodes: [node], edges: [] },
        options,
      );
      try {
        const viewportEvents = () =>
          diagnostic.mock.calls
            .map(([d]) => d)
            .filter((d) => d.stage === 'viewport');
        expect(canvas.lifecycle.getSnapshot().viewport).toBeNull();
        expect(viewportEvents()).toHaveLength(0); // Initial deferred layout is not an error.
        const root = host.querySelector<HTMLElement>('.graphkit-canvas')!;
        const viewportObserver = observed.get(root);
        expect(viewportObserver).toBeDefined();
        width = 800;
        height = 400;
        viewportObserver!([], {} as ResizeObserver);
        expect(canvas.lifecycle.getSnapshot().viewport).toEqual({
          width,
          height,
        });
        width = 0;
        height = 0;
        viewportObserver!([], {} as ResizeObserver);
        if (visible) expect(viewportEvents()).toHaveLength(1);
        else expect(viewportEvents()).toHaveLength(0);
        expect(canvas.getSnapshot().nodes).toHaveLength(1);
      } finally {
        canvas.destroy();
      }
    } finally {
      if (original)
        Object.defineProperty(
          HTMLElement.prototype,
          'checkVisibility',
          original,
        );
      else
        delete (
          HTMLElement.prototype as unknown as { checkVisibility?: unknown }
        ).checkVisibility;
      vi.unstubAllGlobals();
    }
  },
);

it('resolves a late edge renderer and preserves the fallback and graph on unregister', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const diagnostic = vi.fn();
  const registry =
    createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  const options = {
    onDiagnostic: diagnostic,
    renderers: registry,
    diagnostics: { missingRendererTypes: true },
  } as unknown as WorkflowCanvasOptions;
  const graph = {
    nodes: [node, { id: 'b', label: 'B', position: { x: 300, y: 0 } }],
    edges: [{ id: 'ab', source: 'a', target: 'b', type: 'late-edge' }],
  };
  const canvas = createWorkflowCanvas(host, graph, options);
  try {
    expect(
      diagnostic.mock.calls.filter(([d]) => d.elementId === 'ab'),
    ).toHaveLength(1);
    const unregister = registry.register('edge', 'late-edge', (container) => {
      const path = document.createElementNS(
        'http://www.w3.org/2000/svg',
        'path',
      );
      path.setAttribute('data-late-edge', '');
      container.append(path);
      return {
        update() {},
        dispose() {
          path.remove();
        },
      };
    });
    expect(host.querySelector('[data-late-edge]')).not.toBeNull();
    expect(canvas.getSnapshot()).toEqual(graph);
    expect(
      diagnostic.mock.calls.filter(([d]) => d.elementId === 'ab'),
    ).toHaveLength(1);
    unregister();
    expect(host.querySelector('[data-edge-id="ab"]')).not.toBeNull();
    expect(
      diagnostic.mock.calls.filter(([d]) => d.elementId === 'ab'),
    ).toHaveLength(2);
    expect(canvas.getSnapshot()).toEqual(graph);
  } finally {
    canvas.destroy();
  }
});

it('keeps unknown type fallback silent unless the host opts into diagnostics', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const diagnostic = vi.fn();
  const canvas = createWorkflowCanvas(
    host,
    {
      nodes: [
        { ...node, type: 'domain-node' },
        { id: 'b', label: 'B', position: { x: 300, y: 0 } },
      ],
      edges: [{ id: 'ab', source: 'a', target: 'b', type: 'domain-edge' }],
    },
    { onDiagnostic: diagnostic },
  );
  try {
    expect(host.querySelector('[data-node-id="a"]')).not.toBeNull();
    expect(host.querySelector('[data-edge-id="ab"]')).not.toBeNull();
    expect(
      diagnostic.mock.calls.filter(([d]) => d.stage === 'render'),
    ).toHaveLength(0);
  } finally {
    canvas.destroy();
  }
});

it('does not repeat a missing-renderer advisory for unchanged fallback across measurement and viewport updates', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const diagnostic = vi.fn();
  const registry =
    createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  const options = {
    onDiagnostic: diagnostic,
    renderers: registry,
    diagnostics: { missingRendererTypes: true },
  } as unknown as WorkflowCanvasOptions;
  const graph = { nodes: [{ ...node, type: 'late-node' }], edges: [] };
  const canvas = createWorkflowCanvas(host, graph, options);
  try {
    expect(
      diagnostic.mock.calls.filter(([d]) => d.elementId === 'a'),
    ).toHaveLength(1);
    canvas.setGraph(graph);
    canvas.updateNodeInternals('a');
    canvas.panBy({ x: 5, y: 5 });
    expect(
      diagnostic.mock.calls.filter(([d]) => d.elementId === 'a'),
    ).toHaveLength(1);
    expect(canvas.getSnapshot()).toEqual(graph);
  } finally {
    canvas.destroy();
  }
});

it('allows a missing renderer to register synchronously inside the advisory callback', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const registry =
    createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  let notices = 0;
  const options = {
    renderers: registry,
    diagnostics: { missingRendererTypes: true },
    onDiagnostic: (diagnostic: { stage: string; elementId?: string }) => {
      if (diagnostic.stage === 'render' && diagnostic.elementId === 'a') {
        notices++;
        registry.register('node', 'late-node', (container) => {
          container.textContent = 'Installed';
          return { update() {}, dispose() {} };
        });
      }
    },
  } as unknown as WorkflowCanvasOptions;
  const graph = { nodes: [{ ...node, type: 'late-node' }], edges: [] };
  const canvas = createWorkflowCanvas(host, graph, options);
  try {
    expect(notices).toBe(1);
    expect(host.querySelector('[data-renderer-node="a"]')?.textContent).toBe(
      'Installed',
    );
    expect(canvas.getSnapshot()).toEqual(graph);
  } finally {
    canvas.destroy();
  }
});

it('cleans up safely when the host destroys the canvas from a missing-renderer advisory', () => {
  const host = document.createElement('div');
  document.body.append(host);
  const registry =
    createWorkflowRendererRegistry<WorkflowCanvasRendererContext>(() => {});
  const unregister = registry.register('node', 'late-node', (container) => {
    container.textContent = 'Installed';
    return { update() {}, dispose() {} };
  });
  let canvas: ReturnType<typeof createWorkflowCanvas> | undefined;
  const options = {
    renderers: registry,
    diagnostics: { missingRendererTypes: true },
    onDiagnostic: (diagnostic: { stage: string; elementId?: string }) => {
      if (diagnostic.stage === 'render' && diagnostic.elementId === 'a')
        canvas?.destroy();
    },
  } as unknown as WorkflowCanvasOptions;
  canvas = createWorkflowCanvas(
    host,
    { nodes: [{ ...node, type: 'late-node' }], edges: [] },
    options,
  );
  try {
    expect(() => unregister()).not.toThrow();
    expect(host.querySelector('.graphkit-canvas')).toBeNull();
    expect(() => canvas!.setGraph({ nodes: [], edges: [] })).toThrow(
      /destroyed/i,
    );
  } finally {
    canvas.destroy();
  }
});
