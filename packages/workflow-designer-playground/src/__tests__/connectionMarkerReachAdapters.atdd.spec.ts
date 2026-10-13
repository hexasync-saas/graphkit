// @vitest-environment jsdom
/// <reference lib="dom" />

import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { act, createElement, type ComponentType } from 'react';
import { createRoot } from 'react-dom/client';
import { createApp, h, nextTick } from 'vue';
import {
  compile,
  createWorkflowDesignerFacade,
  defineWorkflowInteractionHandlers,
  type WorkflowDefinition,
  type WorkflowRendererScene,
} from '@beehexa/workflow-designer-core';
import { projectWorkflowSceneToReactFlow } from '@beehexa/workflow-designer-react';
import { createVanillaWorkflowRenderer } from '@beehexa/workflow-designer-vanilla';
import { projectWorkflowSceneToVueFlow } from '@beehexa/workflow-designer-vue';

type Region = Readonly<Record<string, string | number>>;
type Form = 'closed-triangle' | 'open-chevron' | 'diamond' | 'circle' | 'bar' | 'none';
type Mode = 'vanilla' | 'react' | 'vue';
const modes = ['vanilla', 'react', 'vue'] as const;
const workflow = {
  id: 'marker-acceptance', name: 'Marker acceptance',
  steps: [{ id: 'first', rootStep: true, name: 'First', next: 'second' }, { id: 'second', name: 'Second' }],
} as unknown as WorkflowDefinition;
const design = { schemaVersion: 1, workflowPath: ['marker-acceptance'], nodes: {}, edges: {} } as const;
const handlers = defineWorkflowInteractionHandlers({});
const registration = {
  hostId: 'marker-acceptance', routeId: 'marker-acceptance', protocolVersion: 1,
  adapter: { id: 'headless-contract', protocolVersion: 1, capabilities: [] },
} as const;
const shape = { geometry: 'rectangle', sizing: { mode: 'fixed', width: 260, height: 76 } };
const appearance = (form: Form = 'closed-triangle') => ({
  color: '#2563eb', edge: { path: 'orthogonal', stroke: 'solid' },
  marker: { form, placement: 'both' }, sourceHandle: { form: 'circle' }, targetHandle: { form: 'circle' },
});
const rule = (id: string, sourceShapeId: string, enabled: boolean, form: Form = 'closed-triangle') => ({
  id, enabled, priority: 50, selector: { sourceShapeId, targetShapeId: 'default' }, appearance: appearance(form),
});

// Rules and route appearance always come from the real compiler, never synthetic trace IDs.
const sceneFor = async (region?: Region, matched = false, form: Form = 'closed-triangle', emptyRegion = false) => {
  const result = await compile({
    profile: {
      schemaVersion: 1, metadata: { id: 'marker-acceptance', name: 'Marker acceptance' },
      activeThemeId: 'custom',
      themes: { custom: { parentId: 'light', ...(region === undefined && !emptyRegion
        ? {} : { styles: { connectionMarker: region ?? {} } }) } },
      tokens: {}, shapes: { default: shape, unknown: shape, other: shape }, nodeRules: [],
      connectivityRules: matched
        ? [rule('matched-default-pair', 'default', true, form)]
        : [rule('wrong-source', 'other', true), rule('disabled-default-pair', 'default', false)],
      canvas: {}, sampleWorkflows: [],
    },
    workflow, design, registrations: [registration],
  } as never);
  if (!result.ok) throw new Error(`Marker fixture compilation failed: ${JSON.stringify(result.diagnostics)}`);
  return result.scene;
};

const cleanup: Array<() => void | Promise<void>> = [];
let bboxDescriptor: PropertyDescriptor | undefined;
let actDescriptor: PropertyDescriptor | undefined;
beforeEach(() => {
  bboxDescriptor = Object.getOwnPropertyDescriptor(SVGElement.prototype, 'getBBox');
  actDescriptor = Object.getOwnPropertyDescriptor(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
  // jsdom lacks text layout. Supply geometry only; marker SVG and framework primitives remain real.
  Object.defineProperty(SVGElement.prototype, 'getBBox', {
    configurable: true, value: () => ({ x: 0, y: 0, width: 40, height: 12 }),
  });
  Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', { configurable: true, value: true });
});
afterEach(async () => {
  try {
    for (const dispose of cleanup.splice(0).reverse()) await dispose();
  } finally {
    if (bboxDescriptor) Object.defineProperty(SVGElement.prototype, 'getBBox', bboxDescriptor);
    else Reflect.deleteProperty(SVGElement.prototype, 'getBBox');
    if (actDescriptor) Object.defineProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT', actDescriptor);
    else Reflect.deleteProperty(globalThis, 'IS_REACT_ACT_ENVIRONMENT');
  }
});

const availability = { nodeDrag: { enabled: false, notifiesHost: true }, nodeResize: { enabled: false, notifiesHost: true } };
const mount = async (mode: Mode, scene: WorkflowRendererScene) => {
  const container = document.createElement('div');
  document.body.append(container);
  cleanup.push(() => container.remove());
  const route = scene.routes[0]!;
  const source = route.points[0]!;
  const target = route.points.at(-1)!;
  const coordinates = { sourceX: source.x, sourceY: source.y, targetX: target.x, targetY: target.y };
  if (mode === 'react') {
    const projection = projectWorkflowSceneToReactFlow({ workflow, scene, availability } as never);
    const edge = projection.edges[0]!;
    const Edge = projection.edgeTypes[edge.type!]! as ComponentType<Record<string, unknown>>;
    const root = createRoot(container);
    cleanup.push(async () => { await act(async () => root.unmount()); });
    // Mount the shipped public edge renderer with its compiler-derived adapter data.
    // No mocked ReactFlow, BaseEdge, EdgeText, or captured-props-only assertions.
    await act(async () => root.render(createElement('svg', null,
      createElement(Edge, { data: edge.data, style: edge.style, labelStyle: edge.labelStyle,
        labelBgStyle: edge.labelBgStyle, ...coordinates }))));
    return { container, descriptor: edge };
  }
  if (mode === 'vue') {
    const projection = projectWorkflowSceneToVueFlow({ workflow, scene, availability } as never);
    const edge = projection.edges[0]!;
    const Edge = projection.edgeTypes[edge.type!]!;
    const app = createApp({ render: () => h('svg', [h(Edge, {
      data: edge.data, style: edge.style, labelStyle: edge.labelStyle,
      labelBgStyle: edge.labelBgStyle, ...coordinates,
    })]) });
    cleanup.push(() => app.unmount());
    app.mount(container);
    await nextTick();
    return { container, descriptor: edge };
  }
  const designer = createWorkflowDesignerFacade({
    initialDesign: design,
    topology: {
      nodes: scene.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })),
      edges: scene.routes.map(edge => ({ workflowPath: edge.workflowPath, edgeId: edge.id })), workflows: [],
    },
    // This paint-only mount never invokes layout/navigation; use existing public facade seam.
    layoutRequest: {} as never, navigationRequest: {} as never, handlers,
    capabilities: { moveNode: false, resizeNode: false, editWaypoints: false, editNodeStyle: false,
      editEdgeStyle: false, collapseWorkflow: false },
  });
  cleanup.push(() => designer.dispose());
  const renderer = createVanillaWorkflowRenderer({ container, scene, workflow, designer, handlers, renderers: {} });
  cleanup.push(() => renderer.dispose());
  return { container, descriptor: undefined };
};
const markerShapes = (mode: Mode, container: Element) => Array.from(container.querySelectorAll<SVGElement>(
  mode === 'vanilla' ? 'defs marker[data-hexasync-route-marker] > path, defs marker[data-hexasync-route-marker] > circle'
    : 'g[data-connection-marker][data-marker-form] > path, g[data-connection-marker][data-marker-form] > circle',
));
const value = (shape: SVGElement, property: string, fallback = '') =>
  shape.style.getPropertyValue(property) || shape.getAttribute(property) || fallback;
// Use the real CSS color parser on both sides: attributes may retain #hex/hsl while
// style assignments serialize as rgb. SVG none/currentColor retain their paint semantics.
const normalizePaint = (paint: string) => {
  if (paint === 'none' || paint === 'currentColor' || paint === '') return paint;
  const probe = document.createElement('span');
  probe.style.color = paint;
  if (probe.style.color === '') throw new Error(`CSS color parser cannot measure paint: ${paint}`);
  return probe.style.color;
};
// Opacity can legitimately live on the marker parent; report the actual emitted effective opacity.
const opacity = (shape: SVGElement) => {
  let result = 1;
  for (let element: Element | null = shape; element; element = element.parentElement) {
    result *= Number((element as SVGElement).style?.getPropertyValue('opacity') || element.getAttribute('opacity') || 1);
  }
  return result;
};
const paint = (mode: Mode, container: Element) => markerShapes(mode, container).map(shape => ({
  fill: normalizePaint(value(shape, 'fill')), stroke: normalizePaint(value(shape, 'stroke')), width: Number(value(shape, 'stroke-width', '1')),
  opacity: opacity(shape),
}));
const descriptorColor = (descriptor: unknown, placement: 'markerStart' | 'markerEnd') =>
  (descriptor as Record<string, { color?: string }> | undefined)?.[placement]?.color;

for (const mode of modes) {
  describe(`Story 1.12 AC2 connectionMarker rendered by ${mode}`, () => {
    it('unmatched and disabled rules leave authored fill/stroke live; changing authored color repaints', async () => {
      const firstScene = await sceneFor({ color: '#ef4444', strokeColor: '#10b981', strokeWidth: 5, opacity: 0.35 });
      expect(firstScene.routes[0]!.connectionTrace).toMatchObject({ matches: [], winner: null });
      expect(firstScene.routes[0]!.connectionAppearance.color).toBe(firstScene.theme.tokens['connection.stroke']);
      const first = await mount(mode, firstScene);
      expect(paint(mode, first.container)).toEqual([{ fill: normalizePaint('#ef4444'), stroke: normalizePaint('#10b981'), width: 5, opacity: 0.35 }]);
      const second = await mount(mode, await sceneFor({ color: '#a855f7', strokeColor: '#10b981', strokeWidth: 5, opacity: 0.35 }));
      expect(paint(mode, second.container)).toEqual([{ fill: normalizePaint('#a855f7'), stroke: normalizePaint('#10b981'), width: 5, opacity: 0.35 }]);
      expect(descriptorColor(first.descriptor, 'markerEnd')).toBe(mode === 'vanilla' ? undefined : '#ef4444');
      expect(descriptorColor(second.descriptor, 'markerEnd')).toBe(mode === 'vanilla' ? undefined : '#a855f7');
      expect(descriptorColor(first.descriptor, 'markerStart')).toBeUndefined();
    });

    it('genuine matched paint beats authored paint at both ends but retains authored width/opacity', async () => {
      const scene = await sceneFor({ color: '#ef4444', strokeColor: '#10b981', strokeWidth: 5, opacity: 0.35 }, true);
      expect(scene.routes[0]!.connectionTrace.winner).toMatchObject({ ruleId: 'matched-default-pair', outcome: 'matched' });
      expect(scene.routes[0]!.connectionAppearance.color).toBe('#2563eb');
      const mounted = await mount(mode, scene);
      const expected = { fill: normalizePaint('#2563eb'), stroke: normalizePaint('#2563eb'), width: 5, opacity: 0.35 };
      expect(paint(mode, mounted.container)).toEqual(mode === 'vanilla' ? [expected] : [expected, expected]);
      expect(descriptorColor(mounted.descriptor, 'markerStart')).toBe(mode === 'vanilla' ? undefined : '#2563eb');
      expect(descriptorColor(mounted.descriptor, 'markerEnd')).toBe(mode === 'vanilla' ? undefined : '#2563eb');
      if (mode === 'vanilla') {
        const route = mounted.container.querySelector('[data-hexasync-route-id]')!;
        expect(route.getAttribute('marker-start')).toBe(route.getAttribute('marker-end'));
        expect(route.getAttribute('marker-end')).toMatch(/^url\(#hexasync-route-marker-/);
      } else {
        expect(Array.from(mounted.container.querySelectorAll('g[data-connection-marker]')).map(group => group.getAttribute('data-connection-marker')))
          .toEqual(['start', 'end']);
      }
    });

    it('no authored region and an empty region retain identical actual marker bytes', async () => {
      const plain = await mount(mode, await sceneFor());
      const empty = await mount(mode, await sceneFor(undefined, false, 'closed-triangle', true));
      expect(markerShapes(mode, plain.container).map(shape => shape.outerHTML))
        .toEqual(markerShapes(mode, empty.container).map(shape => shape.outerHTML));
      expect(paint(mode, plain.container)).toEqual([{ fill: normalizePaint('#94a3b8'), stroke: normalizePaint('#94a3b8'), width: 2, opacity: 1 }]);
      expect(descriptorColor(plain.descriptor, 'markerEnd')).toBe(mode === 'vanilla' ? undefined : '#94a3b8');
    });

    it('partial stroke authorship preserves unauthored fill and scalar defaults', async () => {
      const mounted = await mount(mode, await sceneFor({ strokeColor: '#10b981' }));
      expect(paint(mode, mounted.container)).toEqual([{ fill: normalizePaint('#94a3b8'), stroke: normalizePaint('#10b981'), width: 2, opacity: 1 }]);
      expect(descriptorColor(mounted.descriptor, 'markerEnd')).toBe(mode === 'vanilla' ? undefined : '#94a3b8');
    });

    it('partial fill authorship preserves unauthored stroke and scalar defaults', async () => {
      const mounted = await mount(mode, await sceneFor({ color: '#ef4444' }));
      expect(paint(mode, mounted.container)).toEqual([{ fill: normalizePaint('#ef4444'), stroke: normalizePaint('#94a3b8'), width: 2, opacity: 1 }]);
      expect(descriptorColor(mounted.descriptor, 'markerEnd')).toBe(mode === 'vanilla' ? undefined : '#ef4444');
    });

    it('zero width/opacity are authored values, not falsy defaults', async () => {
      const mounted = await mount(mode, await sceneFor({ color: '#ef4444', strokeWidth: 0, opacity: 0 }));
      const shapes = markerShapes(mode, mounted.container);
      expect(shapes.map(shape => normalizePaint(value(shape, 'fill')))).toEqual([normalizePaint('#ef4444')]);
      expect(shapes.map(shape => Number(value(shape, 'stroke-width', '1')))).toEqual([0]);
      expect(shapes.map(opacity)).toEqual([0]);
    });

    it.each(['#f43', '#f438', '#ef444480', 'rgb(239, 68, 68)', 'rgba(239, 68, 68, 0.5)',
      'hsl(0, 80%, 60%)', 'hsla(0, 80%, 60%, 0.5)', 'rgb(90% 20% 30% / 50%)',
      'hsl(0deg 80% 60% / 50%)', 'none', 'transparent', 'currentColor'])
      ('supported authored paint %s reaches actual SVG, not an unused marker key', async color => {
        const mounted = await mount(mode, await sceneFor({ color, strokeColor: color }));
        const shapes = markerShapes(mode, mounted.container);
        expect(shapes.map(shape => normalizePaint(value(shape, 'fill')))).toEqual([normalizePaint(color)]);
        expect(shapes.map(shape => normalizePaint(value(shape, 'stroke')))).toEqual([normalizePaint(color)]);
        expect(descriptorColor(mounted.descriptor, 'markerEnd')).toBe(mode === 'vanilla' ? undefined : color);
      });

    it.each(['open-chevron', 'bar', 'diamond', 'circle'] as const)
      ('%s preserves open/closed geometry while matched paint retains authored scalars', async form => {
        const scene = await sceneFor({ color: '#ef4444', strokeColor: '#10b981', strokeWidth: 4, opacity: 0.6 }, true, form);
        expect(scene.routes[0]!.connectionTrace.winner?.ruleId).toBe('matched-default-pair');
        const mounted = await mount(mode, scene);
        const expected = { fill: form === 'open-chevron' || form === 'bar' ? 'none' : normalizePaint('#2563eb'),
          stroke: normalizePaint('#2563eb'), width: 4, opacity: 0.6 };
        expect(paint(mode, mounted.container)).toEqual(mode === 'vanilla' ? [expected] : [expected, expected]);
        const frameworkColor = mode !== 'vanilla' && form === 'open-chevron' ? '#2563eb' : undefined;
        expect(descriptorColor(mounted.descriptor, 'markerStart')).toBe(frameworkColor);
        expect(descriptorColor(mounted.descriptor, 'markerEnd')).toBe(frameworkColor);
      });

    it('matched none marker remains absent despite authored paint', async () => {
      const scene = await sceneFor({ color: '#ef4444', strokeWidth: 4, opacity: 0.6 }, true, 'none');
      expect(scene.routes[0]!.connectionTrace.winner?.ruleId).toBe('matched-default-pair');
      const mounted = await mount(mode, scene);
      expect(markerShapes(mode, mounted.container)).toEqual([]);
      expect(descriptorColor(mounted.descriptor, 'markerStart')).toBeUndefined();
      expect(descriptorColor(mounted.descriptor, 'markerEnd')).toBeUndefined();
    });
  });
}
