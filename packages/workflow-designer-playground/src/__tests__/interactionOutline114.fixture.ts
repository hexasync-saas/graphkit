/// <reference lib="dom" />
import type { WorkflowRendererScene } from '@beehexa/workflow-designer-core';
import { sceneFor, type Adapter, type Styles } from './nodeContentRegions113.fixture.js';

export type InteractionTarget = 'node' | 'route';
export type InteractionRegion = 'selection' | 'focus';
export type InteractionState = 'ordinary' | 'selected' | 'focused' | 'selected-focused';
export const targets: readonly InteractionTarget[] = ['node', 'route'];
export const interactionRegions: readonly InteractionRegion[] = ['selection', 'focus'];

// Deliberately different from authored rings and the built-in light theme. These are real
// controlled scene inputs, not projector output or expected values read back from tokens.
export const interactionScene = async (
  styles: Styles | undefined,
  target: InteractionTarget,
  state: InteractionState,
): Promise<WorkflowRendererScene> => {
  const scene = await sceneFor(styles, { tokens: {
    'selection.outline': '#387456', 'focus.outline': '#682496',
    'focus.ringStyle': 'dotted', 'connection.strokeWidth': 7,
  } });
  const entity = target === 'node' ? scene.nodes[0] : scene.routes[0];
  if (!entity) throw new Error(`Missing compiled ${target} fixture identity`);
  const identity = { kind: target, workflowPath: entity.workflowPath, id: entity.id };
  const selected = state === 'selected' || state === 'selected-focused';
  const focused = state === 'focused' || state === 'selected-focused';
  return {
    ...scene,
    nodes: scene.nodes.map(node => ({
      ...node,
      style: {
        ...node.style, backgroundColor: '#e8dabc', outlineColor: '#010203',
        outlineStyle: 'none', outlineWidth: 29, opacity: 0.09,
      },
    })),
    routes: scene.routes.map(route => ({
      ...route, style: { ...route.style, strokeWidth: 31, opacity: 0.08 },
    })),
    // Never inherit compiler's initially selected/focused first node.
    selection: {
      nodes: selected && target === 'node' ? [identity] : [],
      routes: selected && target === 'route' ? [identity] : [],
      ...(focused ? { focus: identity } : {}),
    },
  };
};

export const routePath = (host: HTMLElement, adapter: Adapter, scene: WorkflowRendererScene): SVGPathElement => {
  const route = scene.routes[0];
  if (!route) throw new Error('Missing compiled route');
  if (adapter === 'vanilla') {
    const path = Array.from(host.querySelectorAll<SVGPathElement>('path[data-hexasync-route-id]'))
      .find(candidate => candidate.dataset.hexasyncRouteId === route.id);
    if (path) return path;
  } else {
    const prefix = adapter === 'react' ? 'react-flow' : 'vue-flow';
    const edge = Array.from(host.querySelectorAll<SVGGElement>(`.${prefix}__edge[data-id]`))
      .find(candidate => candidate.getAttribute('data-id') === route.id);
    const path = edge?.querySelector<SVGPathElement>(`.${prefix}__edge-path`);
    if (path) return path;
  }
  throw new Error(`Missing actual ${adapter} route path ${route.id}`);
};

export const interactionElement = (
  surface: { host: HTMLElement; node: HTMLElement },
  adapter: Adapter,
  scene: WorkflowRendererScene,
  target: InteractionTarget,
): HTMLElement | SVGPathElement => target === 'node' ? surface.node : routePath(surface.host, adapter, scene);

// SVG presentation attributes and CSS declarations are equivalent alternatives here. A
// CSS declaration wins over the attribute; do not multiply duplicated opacity declarations.
export const actualOpacity = (element: HTMLElement | SVGPathElement): string =>
  element.style.opacity || element.getAttribute('opacity') || '';
export const actualStrokeWidth = (path: SVGPathElement): number =>
  Number.parseFloat(path.style.strokeWidth || path.getAttribute('stroke-width') || 'NaN');
export const actualSelection = (element: HTMLElement | SVGPathElement, adapter: Adapter, target: InteractionTarget): boolean => {
  if (adapter === 'vanilla') return element.getAttribute('aria-selected') === 'true';
  const wrapper = target === 'node' ? element : element.closest(`.${adapter === 'react' ? 'react-flow' : 'vue-flow'}__edge`);
  if (!wrapper) throw new Error('Missing real framework edge wrapper');
  return wrapper.classList.contains('selected');
};
