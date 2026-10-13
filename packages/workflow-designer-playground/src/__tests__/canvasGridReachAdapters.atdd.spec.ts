// @vitest-environment jsdom
/// <reference lib="dom" />

import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { createApp, h, nextTick, shallowRef } from 'vue';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS,
  compile,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  type WorkflowDefinition,
  type WorkflowRendererScene,
} from '@beehexa/workflow-designer-core';
import { ReactWorkflowRenderer } from '@beehexa/workflow-designer-react';
import { createVanillaWorkflowRenderer } from '@beehexa/workflow-designer-vanilla';
import { VueWorkflowRenderer } from '@beehexa/workflow-designer-vue';

type Adapter = 'vanilla' | 'react' | 'vue';
type AuthoredGridStyle = Readonly<Record<string, string | number>>;
interface MountedSurface {
  readonly host: HTMLElement;
  readonly root: HTMLElement;
  readonly node: HTMLElement;
  readonly route: SVGElement;
  readonly update: (scene: WorkflowRendererScene) => Promise<MountedSurface>;
}
const adapters: readonly Adapter[] = ['vanilla', 'react', 'vue'];
const selectors = {
  vanilla: {
    root: '[data-hexasync-workflow-renderer]',
    node: '[data-hexasync-node-id="first"]',
    route: 'path[data-hexasync-route-id]',
  },
  react: { root: '.react-flow', node: '.react-flow__node[data-id="first"]', route: '.react-flow__edge-path' },
  vue: { root: '.vue-flow', node: '.vue-flow__node[data-id="first"]', route: '.vue-flow__edge-path' },
} as const;
const workflow = {
  id: 'canvas-grid-atdd',
  name: 'Canvas grid acceptance',
  steps: [
    { id: 'first', rootStep: true, name: 'First', next: 'second' },
    { id: 'second', name: 'Second' },
  ],
} as unknown as WorkflowDefinition;
const design = defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['canvas-grid-atdd'],
  nodes: {
    first: { workflowPath: ['canvas-grid-atdd'], nodeId: 'first', position: { x: 40, y: 40 } },
    second: { workflowPath: ['canvas-grid-atdd'], nodeId: 'second', position: { x: 340, y: 160 } },
  },
  edges: {},
});
const handlers = defineWorkflowInteractionHandlers({});

// Fixture authoring is checked against Story 1.11's product data, not a second property list or BMAD.
const gridStyle = (style: AuthoredGridStyle): AuthoredGridStyle => {
  const row = DESIGNER_THEME_STYLE_REGION_DISPOSITIONS.find(candidate => candidate.region === 'canvasGrid');
  if (row?.disposition !== 'projecting' || row.properties === 'all') {
    throw new Error('The product canvasGrid contract must declare its restricted properties.');
  }
  for (const property of Object.keys(style)) {
    if (!row.properties.some(allowed => allowed === property)) {
      throw new Error(`Fixture authors a property the product canvasGrid contract does not honor: ${property}`);
    }
  }
  return style;
};

const sceneFor = async (
  grid?: AuthoredGridStyle,
  gridToken = '#64748b',
  marker?: AuthoredGridStyle,
): Promise<WorkflowRendererScene> => {
  const result = await compile({
    profile: {
      schemaVersion: 1,
      metadata: { id: 'canvas-grid-atdd', name: 'Canvas grid acceptance' },
      activeThemeId: 'grid-test',
      themes: {
        'grid-test': {
          parentId: 'light',
          tokens: { 'canvas.grid.dot': gridToken },
          ...(grid === undefined && marker === undefined ? {} : {
            styles: {
              ...(grid === undefined ? {} : { canvasGrid: grid }),
              ...(marker === undefined ? {} : { connectionMarker: marker }),
            },
          }),
        },
      },
      tokens: {},
      shapes: {
        default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 260, height: 76 } },
        unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 260, height: 76 } },
      },
      nodeRules: [],
      connectivityRules: [],
      canvas: {},
      sampleWorkflows: [],
    },
    workflow,
    design,
    registrations: [{
      hostId: 'canvas-grid-atdd', routeId: 'canvas-grid-atdd', protocolVersion: 1,
      adapter: { id: 'canvas-grid-atdd', protocolVersion: 1, capabilities: [] },
    }],
  });
  if (!result.ok) throw new Error(`Grid fixture compilation failed: ${JSON.stringify(result.diagnostics)}`);
  return result.scene;
};

const cleanups: Array<() => void | Promise<void>> = [];

// jsdom has real CSS parsing but no layout. Only platform geometry/observer delivery is supplied;
// VueFlow, ReactFlow, their nodes/edges, and every CSSStyleDeclaration remain the real implementations.
const dimensions = (element: HTMLElement) => {
  const node = element.matches('.react-flow__node, .vue-flow__node, [data-hexasync-node-id]');
  const handle = element.matches('.react-flow__handle, .vue-flow__handle');
  return {
    width: handle ? 10 : node ? 260 : 640,
    height: handle ? 10 : node ? 76 : 480,
  };
};

beforeEach(() => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const previousBox = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true,
    value: () => ({ x: 0, y: 0, width: 100, height: 16 }),
  });
  cleanups.push(() => {
    if (previousBox === undefined) Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
    else Object.defineProperty(SVGElement.prototype, 'getBBox', previousBox);
  });
  vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return dimensions(this).width;
  });
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return dimensions(this).height;
  });
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (this: HTMLElement) {
    return dimensions(this).width;
  });
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockImplementation(function (this: HTMLElement) {
    return dimensions(this).height;
  });
  vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockImplementation(function (this: HTMLElement) {
    const { width, height } = dimensions(this);
    return { x: 0, y: 0, left: 0, top: 0, right: width, bottom: height, width, height, toJSON: () => ({}) };
  });
  vi.stubGlobal('DOMMatrixReadOnly', class {
    readonly m22: number;
    constructor(transform = '') {
      const scale = /scale\(([-\d.]+)\)/.exec(transform);
      const matrix = /^matrix\(([^)]+)\)$/.exec(transform);
      this.m22 = scale ? Number(scale[1]) : matrix ? Number(matrix[1]!.split(',')[3]) : 1;
    }
  });
  vi.stubGlobal('ResizeObserver', class {
    private readonly targets = new Set<Element>();
    constructor(private readonly callback: ResizeObserverCallback) {}
    observe(target: Element): void {
      this.targets.add(target);
      queueMicrotask(() => {
        if (!this.targets.has(target)) return;
        const contentRect = target.getBoundingClientRect();
        const size = { inlineSize: contentRect.width, blockSize: contentRect.height };
        this.callback([{
          target, contentRect, borderBoxSize: [size], contentBoxSize: [size], devicePixelContentBoxSize: [size],
        }], this as unknown as ResizeObserver);
      });
    }
    unobserve(target: Element): void { this.targets.delete(target); }
    disconnect(): void { this.targets.clear(); }
  });
});

afterEach(async () => {
  try {
    for (const dispose of cleanups.splice(0).reverse()) await dispose();
  } finally {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});

const mounted = async (adapter: Adapter, scene: WorkflowRendererScene) => {
  const host = document.createElement('div');
  host.style.width = '640px';
  host.style.height = '480px';
  document.body.append(host);
  cleanups.push(() => host.remove());
  const designer = createWorkflowDesignerFacade({
    initialDesign: design,
    topology: {
      nodes: scene.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })),
      edges: scene.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })),
      workflows: [],
    },
    layoutRequest: {
      scene: {
        workflowPath: scene.workflowPath, workflows: [], groups: [],
        nodes: scene.nodes.map(node => ({ id: node.id, workflowPath: node.workflowPath, size: node.bounds })),
        routes: scene.routes,
      },
      options: { direction: 'right', horizontalGap: 40, verticalGap: 40, workflowPadding: 20, groupPadding: 20, maxOperations: 250_000 },
    },
    navigationRequest: {
      scene, selection: scene.selection, diagnostics: [], preferences: scene.preferences,
      viewport: { x: 0, y: 0, width: 640, height: 480, scale: 1 },
      semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 },
      options: { maxOperations: 250_000, maxOverscan: 128 },
    },
    handlers,
    capabilities: { moveNode: false, resizeNode: false, editWaypoints: false, editNodeStyle: false, editEdgeStyle: false, collapseWorkflow: false },
  });
  cleanups.push(() => designer.dispose());
  const props = { workflow, scene, designer, handlers };
  let update: (nextScene: WorkflowRendererScene) => Promise<void>;
  if (adapter === 'vanilla') {
    const renderer = createVanillaWorkflowRenderer({ container: host, ...props });
    cleanups.push(() => renderer.dispose());
    update = async nextScene => renderer.update({ ...props, scene: nextScene });
  } else if (adapter === 'react') {
    const root = createRoot(host);
    cleanups.push(async () => { await act(async () => root.unmount()); });
    await act(async () => root.render(createElement(ReactWorkflowRenderer, props)));
    update = async nextScene => {
      await act(async () => root.render(createElement(ReactWorkflowRenderer, { ...props, scene: nextScene })));
    };
  } else {
    const currentProps = shallowRef(props);
    const app = createApp({ render: () => h(VueWorkflowRenderer, currentProps.value) });
    cleanups.push(() => app.unmount());
    app.mount(host);
    await nextTick();
    update = async nextScene => {
      currentProps.value = { ...props, scene: nextScene };
      await nextTick();
    };
  }
  // Await actual framework-produced node/route DOM rather than captured props or a fake Flow shell.
  const waitForSurface = async () => {
    await vi.waitFor(() => {
      if (!host.querySelector(selectors[adapter].node) || !host.querySelector(selectors[adapter].route)) {
        throw new Error(`${adapter} has not mounted the fixture's real node and route yet.`);
      }
    });
  };
  const surface = (): MountedSurface => {
    const root = host.querySelector<HTMLElement>(selectors[adapter].root);
    const node = host.querySelector<HTMLElement>(selectors[adapter].node);
    const route = host.querySelector<SVGElement>(selectors[adapter].route);
    if (!root || !node || !route) throw new Error(`Missing real ${adapter} renderer surface.`);
    return {
      host, root, node, route,
      update: async nextScene => {
        await update(nextScene);
        await waitForSurface();
        return surface();
      },
    };
  };
  await waitForSurface();
  return surface();
};

// Normalize only an independent legacy reference through the real DOM parser. This compares exact
// CSS bytes after the same CSSOM boundary, without prescribing a new opacity/color serialization.
const legacyGridBytes = (token: string | number) => {
  const reference = document.createElement('div');
  reference.style.backgroundImage = `radial-gradient(${token} 1px, transparent 1px)`;
  reference.style.backgroundSize = '16px 16px';
  return { image: reference.style.backgroundImage, size: reference.style.backgroundSize };
};

const rgba = (paint: string): readonly number[] => {
  const probe = document.createElement('span');
  probe.style.color = paint;
  if (probe.style.color === '') throw new Error(`DOM rejected dot paint: ${paint}`);
  document.body.append(probe);
  const color = getComputedStyle(probe).color;
  probe.remove();
  const match = /^rgba?\((.*)\)$/.exec(color);
  if (!match) throw new Error(`Cannot measure normalized dot color: ${color}`);
  const components = match[1]!.split(/[\s,/]+/).filter(Boolean).map(Number);
  return [components[0]!, components[1]!, components[2]!, components[3] ?? 1];
};

const gridPaint = (root: HTMLElement) => {
  const image = root.style.backgroundImage;
  // Color functions may contain commas; the length-delimited stops do not depend on hex/rgba spelling.
  const match = /^radial-gradient\((.+)\s+([\d.]+)(px)?\s*,\s*(.+)\s+([\d.]+)(px)?\)$/.exec(image);
  if (!match) throw new Error(`Cannot measure the root's two-stop dot gradient: ${image}`);
  const radius = Number(match[2]);
  const transparentRadius = Number(match[5]);
  if ((!match[3] && radius !== 0) || (!match[6] && transparentRadius !== 0)) {
    throw new Error(`Dot radii must use pixels, apart from CSS's equivalent unitless zero: ${image}`);
  }
  return { rgba: rgba(match[1]!), radius, transparentRadius, transparentAlpha: rgba(match[4]!)[3] };
};

const effectiveOpacity = (element: HTMLElement | SVGElement, host: HTMLElement): number => {
  let opacity = 1;
  let current: Element | null = element;
  while (current && current !== host) {
    const value = getComputedStyle(current).opacity || current.getAttribute('opacity') || '1';
    opacity *= Number(value);
    current = current.parentElement;
  }
  return opacity;
};
const isolatedOpacity = (surface: MountedSurface) => ({
  root: effectiveOpacity(surface.root, surface.host),
  node: effectiveOpacity(surface.node, surface.host),
  route: effectiveOpacity(surface.route, surface.host),
});

for (const adapter of adapters) {
  describe(`${adapter}: authored canvasGrid reaches the actual mounted canvas`, () => {
    it('no authored grid preserves legacy root grid bytes and root/node/route opacity', async () => {
      const scene = await sceneFor(undefined, '#d9dde7');
      const surface = await mounted(adapter, scene);
      const legacy = legacyGridBytes(scene.theme.tokens['canvas.grid.dot']);
      expect(surface.root.style.backgroundImage).toBe(legacy.image);
      expect(surface.root.style.backgroundSize).toBe(legacy.size);
      expect(gridPaint(surface.root)).toEqual({ rgba: [217, 221, 231, 1], radius: 1, transparentRadius: 1, transparentAlpha: 0 });
      expect(isolatedOpacity(surface)).toEqual({ root: 1, node: 1, route: 1 });
    });

    it.each(['#123456', 'rgb(18, 52, 86)'])('color-only %s repaints dots, not the root foreground/background', async color => {
      const plain = await mounted(adapter, await sceneFor());
      const styled = await mounted(adapter, await sceneFor(gridStyle({ color })));
      expect(gridPaint(styled.root)).toEqual({ rgba: [18, 52, 86, 1], radius: 1, transparentRadius: 1, transparentAlpha: 0 });
      expect(styled.root.style.backgroundImage).not.toBe(plain.root.style.backgroundImage);
      expect(styled.root.style.backgroundSize).toBe('16px 16px');
      expect(styled.root.style.backgroundColor).toBe(plain.root.style.backgroundColor);
      expect(styled.root.style.color).toBe(plain.root.style.color);
      expect(isolatedOpacity(styled)).toEqual(isolatedOpacity(plain));
    });

    it('admitted color none removes dot paint without hiding the canvas, nodes or routes', async () => {
      const plain = await mounted(adapter, await sceneFor());
      const styled = await mounted(adapter, await sceneFor(gridStyle({ color: 'none' })));
      const paint = gridPaint(styled.root);
      expect(paint.rgba[3]).toBe(0);
      expect(paint.transparentAlpha).toBe(0);
      expect(paint.radius).toBe(1);
      expect(styled.root.style.backgroundSize).toBe('16px 16px');
      expect(styled.root.style.backgroundColor).toBe(plain.root.style.backgroundColor);
      expect(styled.root.style.color).toBe(plain.root.style.color);
      expect(isolatedOpacity(styled)).toEqual({ root: 1, node: 1, route: 1 });
    });

    it.each([3.5, 0])('borderWidth-only %s is the dot radius in px, not a canvas border', async borderWidth => {
      const plain = await mounted(adapter, await sceneFor());
      const styled = await mounted(adapter, await sceneFor(gridStyle({ borderWidth })));
      expect(gridPaint(styled.root)).toEqual({ rgba: [100, 116, 139, 1], radius: borderWidth, transparentRadius: borderWidth, transparentAlpha: 0 });
      expect(styled.root.style.backgroundImage).not.toBe(plain.root.style.backgroundImage);
      expect(styled.root.style.backgroundSize).toBe('16px 16px');
      expect(styled.root.style.borderWidth).toBe(plain.root.style.borderWidth);
      expect(isolatedOpacity(styled)).toEqual(isolatedOpacity(plain));
    });

    it.each([0.25, 0])('opacity-only %s attenuates token dot alpha without fading the canvas, nodes or routes', async opacity => {
      const plain = await mounted(adapter, await sceneFor());
      const styled = await mounted(adapter, await sceneFor(gridStyle({ opacity })));
      expect(gridPaint(styled.root).rgba[3]).toBeCloseTo(opacity, 6);
      expect(gridPaint(styled.root).radius).toBe(1);
      expect(gridPaint(styled.root).transparentRadius).toBe(1);
      expect(styled.root.style.backgroundImage).not.toBe(plain.root.style.backgroundImage);
      expect(styled.root.style.backgroundSize).toBe('16px 16px');
      expect(styled.root.style.backgroundColor).toBe(plain.root.style.backgroundColor);
      expect(isolatedOpacity(styled)).toEqual({ root: 1, node: 1, route: 1 });
    });

    it('grid opacity multiplies an authored rgba dot alpha rather than replacing it', async () => {
      const styled = await mounted(adapter, await sceneFor(gridStyle({ color: 'rgba(18, 52, 86, 0.5)', opacity: 0.4 })));
      expect(gridPaint(styled.root).rgba.slice(0, 3)).toEqual([18, 52, 86]);
      expect(gridPaint(styled.root).rgba[3]).toBeCloseTo(0.2, 6);
      expect(gridPaint(styled.root).radius).toBe(1);
      expect(styled.root.style.backgroundSize).toBe('16px 16px');
      expect(isolatedOpacity(styled)).toEqual({ root: 1, node: 1, route: 1 });
    });

    it.each([
      { color: '#1236', alpha: 0.4 },
      { color: '#123456cc', alpha: 0.8 },
      { color: 'rgba(18, 52, 86, 50%)', alpha: 0.5 },
      { color: 'rgb(10% 20% 30% / 50%)', alpha: 0.5 },
      { color: 'hsla(0, 80%, 60%, 50%)', alpha: 0.5 },
      { color: 'hsl(0deg 80% 60% / 50%)', alpha: 0.5 },
      { color: 'rgba(18, 52, 86, 2)', alpha: 1 },
      { color: 'hsl(0deg 80% 60% / -50%)', alpha: 0 },
    ])('multiplies existing and clamped alpha for $color without fading workflow contents', async ({ color, alpha }) => {
      const styled = await mounted(adapter, await sceneFor(gridStyle({ color, opacity: 0.4 })));
      expect(gridPaint(styled.root).rgba.slice(0, 3)).toEqual(rgba(color).slice(0, 3));
      expect(gridPaint(styled.root).rgba[3]).toBeCloseTo(alpha * 0.4, 6);
      expect(gridPaint(styled.root).radius).toBe(1);
      expect(isolatedOpacity(styled)).toEqual({ root: 1, node: 1, route: 1 });
    });

    it('opacity-only authorship multiplies the fallback token alpha', async () => {
      const styled = await mounted(adapter, await sceneFor(gridStyle({ opacity: 0.4 }), 'rgba(18, 52, 86, 0.5)'));
      expect(gridPaint(styled.root).rgba).toEqual([18, 52, 86, 0.2]);
      expect(isolatedOpacity(styled)).toEqual({ root: 1, node: 1, route: 1 });
    });

    it('updates grid and actual SVG markers on the same full renderer instance, then restores empty regions', async () => {
      const baseline = await sceneFor({}, '#64748b', {});
      const expectMarkers = (host: HTMLElement, fill: string, stroke: string, width: number, opacity: number) => {
        const shapes = Array.from(host.querySelectorAll<SVGElement>(
          'marker[data-hexasync-route-marker] > path, marker[data-hexasync-route-marker] > circle, g[data-connection-marker] > path, g[data-connection-marker] > circle',
        ));
        expect(shapes).toHaveLength(1);
        for (const shape of shapes) {
          expect(shape.getAttribute('fill')).toBe(fill);
          expect(shape.getAttribute('stroke')).toBe(stroke);
          expect(Number(shape.getAttribute('stroke-width'))).toBe(width);
          expect(Number(shape.getAttribute('opacity') ?? 1)).toBe(opacity);
        }
      };
      let surface = await mounted(adapter, await sceneFor(
        { color: '#123456', borderWidth: 2.75, opacity: 0.3 }, '#64748b',
        { color: '#ef4444', strokeColor: '#10b981', strokeWidth: 5, opacity: 0.35 },
      ));
      const originalHost = surface.host;
      expect(gridPaint(surface.root)).toMatchObject({ rgba: [18, 52, 86, 0.3], radius: 2.75 });
      expectMarkers(surface.host, '#ef4444', '#10b981', 5, 0.35);
      surface = await surface.update(await sceneFor(
        { color: '#aabbcc', borderWidth: 0, opacity: 0.6 }, '#64748b',
        { color: '#a855f7', strokeColor: '#f59e0b', strokeWidth: 0, opacity: 0.6 },
      ));
      expect(surface.host).toBe(originalHost);
      expect(gridPaint(surface.root)).toMatchObject({ rgba: [170, 187, 204, 0.6], radius: 0 });
      expectMarkers(surface.host, '#a855f7', '#f59e0b', 0, 0.6);
      expect(isolatedOpacity(surface)).toEqual({ root: 1, node: 1, route: 1 });
      surface = await surface.update(baseline);
      expect(surface.host).toBe(originalHost);
      expect(surface.root.style.backgroundImage).toBe(legacyGridBytes(baseline.theme.tokens['canvas.grid.dot']).image);
      expectMarkers(surface.host, '#94a3b8', '#94a3b8', 2, 1);
      expect(isolatedOpacity(surface)).toEqual({ root: 1, node: 1, route: 1 });
    });

    it('simultaneous color, radius and opacity compose on the same existing canvas root', async () => {
      const plain = await mounted(adapter, await sceneFor());
      const styled = await mounted(adapter, await sceneFor(gridStyle({ color: '#123456', borderWidth: 2.75, opacity: 0.3 })));
      const paint = gridPaint(styled.root);
      expect(paint.rgba.slice(0, 3)).toEqual([18, 52, 86]);
      expect(paint.rgba[3]).toBeCloseTo(0.3, 6);
      expect(paint.radius).toBe(2.75);
      expect(paint.transparentRadius).toBe(2.75);
      expect(styled.root.style.backgroundSize).toBe('16px 16px');
      expect(styled.root.style.backgroundColor).toBe(plain.root.style.backgroundColor);
      expect(isolatedOpacity(styled)).toEqual({ root: 1, node: 1, route: 1 });
    });

    it('a restricted canvasGrid fontSize is not applied to the root or its rendered descendants', async () => {
      const plain = await mounted(adapter, await sceneFor());
      // Deliberately bypass the honored-property fixture guard to exercise the renderer restriction.
      const restricted = await mounted(adapter, await sceneFor({ fontSize: 99 }));
      expect(restricted.root.style.backgroundImage).toBe(plain.root.style.backgroundImage);
      expect(restricted.root.style.backgroundSize).toBe(plain.root.style.backgroundSize);
      expect(getComputedStyle(restricted.root).fontSize).toBe(getComputedStyle(plain.root).fontSize);
      expect(getComputedStyle(restricted.node).fontSize).toBe(getComputedStyle(plain.node).fontSize);
      expect(getComputedStyle(restricted.route).fontSize).toBe(getComputedStyle(plain.route).fontSize);
      expect(isolatedOpacity(restricted)).toEqual(isolatedOpacity(plain));
    });
  });
}
