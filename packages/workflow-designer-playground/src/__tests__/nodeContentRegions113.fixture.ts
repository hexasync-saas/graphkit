/// <reference lib="dom" />
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { createApp, defineComponent, h, nextTick, shallowRef } from 'vue';
import { afterEach, beforeEach, vi } from 'vitest';
import {
  compile, defineWorkflowDesign, defineWorkflowInteractionHandlers, createWorkflowDesignerFacade,
  type WorkflowDefinition, type WorkflowDesign, type WorkflowRendererScene, type ContentContext,
  type ContentLifecycleSignal, type DesignerDiagnostic,
  type WorkflowInteractionContextMap,
} from '@beehexa/workflow-designer-core';
import { ReactWorkflowRenderer, type ReactWorkflowContentRegistry } from '@beehexa/workflow-designer-react';
import { VueWorkflowRenderer, type VueWorkflowContentRegistry } from '@beehexa/workflow-designer-vue';
import { createVanillaWorkflowRenderer, type VanillaWorkflowContentRegistry, type VanillaWorkflowRendererHandle } from '@beehexa/workflow-designer-vanilla';

export type Adapter = 'vanilla' | 'react' | 'vue';
export const adapters: readonly Adapter[] = ['vanilla', 'react', 'vue'];
export type Style = Readonly<Record<string, unknown>>;
export type Styles = Readonly<Record<string, Style>>;
export type ContentMode = 'all' | 'title-only' | 'title-missing' | 'title-fails' | 'missing' | 'full';
export const regions = [
  ['nodeLeadingIcon', 'leading-icon'], ['nodeEyebrow', 'eyebrow'], ['nodeTitle', 'title'],
  ['nodeBody', 'body'], ['nodeTrailingIcon', 'trailing-icon'], ['nodeBadge', 'badges'],
] as const;
export const slotOrder = ['leading-icon', 'trailing-icon', 'eyebrow', 'title', 'body', 'badges', 'footer'] as const;
export const fullStyle = {
  backgroundColor: '#123456', borderColor: '#345678', borderStyle: 'dashed', borderWidth: 3,
  color: '#654321', fontFamily: 'Georgia', fontSize: 19, fontStyle: 'italic', fontWeight: 650,
  lineHeight: 1.75, opacity: 0.65, strokeColor: '#abcdef', strokeDashArray: '4 2',
  strokeLineCap: 'round', strokeLineJoin: 'bevel', strokeWidth: 2,
  textDecoration: 'underline', textTransform: 'uppercase',
  shadowOffsetX: 2, shadowOffsetY: -3, shadowBlur: 5, shadowColor: '#102030',
} as const;
export const allStyles: Styles = Object.fromEntries(regions.map(([region]) => [region, fullStyle]));
export const workflow = {
  id: 'node-regions-113', name: 'Node region acceptance',
  steps: [{ id: 'first', rootStep: true, name: 'First', next: 'second' }, { id: 'second', name: 'Second' }],
} as unknown as WorkflowDefinition;
const design = defineWorkflowDesign({
  schemaVersion: 1, workflowPath: ['node-regions-113'],
  nodes: {
    first: { workflowPath: ['node-regions-113'], nodeId: 'first', position: { x: 40, y: 40 } },
    second: { workflowPath: ['node-regions-113'], nodeId: 'second', position: { x: 340, y: 160 } },
  }, edges: {},
});
export interface SceneOptions {
  readonly noDelivery?: boolean;
  readonly precedence?: 'inline' | 'rule' | 'shape' | 'global';
  readonly tokens?: Readonly<Record<string, string | number>>;
  readonly resizable?: boolean;
}
export const profileFor = (styles?: Styles, options: SceneOptions = {}) => ({
  schemaVersion: 1, metadata: { id: 'node-regions-113', name: 'Node region acceptance' },
  activeThemeId: 'regions-test',
  themes: { 'regions-test': { parentId: 'light', tokens: options.tokens ?? {}, ...(styles === undefined ? {} : { styles }) } },
  tokens: {},
  ...(options.noDelivery ? {} : { fallbackContentKey: options.precedence ? 'global.card' : 'regions.card' }),
  shapes: {
    default: {
      geometry: 'rectangle', sizing: options.resizable
        ? { mode: 'resizable', initialWidth: 260, initialHeight: 76 }
        : { mode: 'fixed', width: 260, height: 76 },
      ...(['inline', 'rule', 'shape'].includes(options.precedence ?? '') ? { contentKey: 'shape.card' } : {}),
    },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 260, height: 76 } },
  },
  nodeRules: ['inline', 'rule'].includes(options.precedence ?? '') ? [{
    id: 'content-rule', enabled: true, priority: 10, matcher: { id: 'first' },
    result: { shapeId: 'default', contentKey: 'rule.card' },
  }] : [],
  connectivityRules: [], canvas: {}, sampleWorkflows: [],
});
export const sceneFor = async (styles?: Styles, options: SceneOptions = {}): Promise<WorkflowRendererScene> => {
  const nextDesign = options.precedence === 'inline' ? defineWorkflowDesign({
    ...design, nodes: { ...design.nodes, first: { ...design.nodes.first!, contentKey: 'inline.card' } },
  }) : design;
  const result = await compile({
    profile: profileFor(styles, options), workflow, design: nextDesign,
    registrations: [{ hostId: 'node-regions-113', routeId: 'node-regions-113', protocolVersion: 1,
      adapter: { id: 'node-regions-113', protocolVersion: 1, capabilities: [] } }],
  });
  if (!result.ok) throw new Error(`Region fixture compilation failed: ${JSON.stringify(result.diagnostics)}`);
  return result.scene;
};
export const slot = (node: HTMLElement, name: string): HTMLElement => {
  const element = node.querySelector<HTMLElement>(`[data-hexasync-content-slot="${name}"]`);
  if (!element) throw new Error(`Missing rendered slot ${name}`);
  return element;
};
export const fallback = (node: HTMLElement): HTMLElement => {
  const element = node.querySelector<HTMLElement>('[data-hexasync-text-fallback]');
  if (!element) throw new Error('Missing real title fallback');
  return element;
};
// Normalize independently authored reference CSS through the platform parser, never the product projector.
export const cssValue = (property: string, value: string): string => {
  const reference = document.createElement('span');
  reference.style.setProperty(property, value);
  return reference.style.getPropertyValue(property);
};

/** Compare resolved paints with resolved reference CSS, not authored keyword serialization. */
export const computedPaint = (property: 'color' | 'backgroundColor', value: string): string => {
  const reference = document.createElement('span');
  reference.style[property] = value;
  document.body.append(reference);
  try { return getComputedStyle(reference)[property]; }
  finally { reference.remove(); }
};

/**
 * jsdom omits inherited fontSize/fontWeight on unstyled nested spans. Observe the actual
 * ancestor declaration in that case; native inherited typography is verified separately.
 */
export const inheritedTypography = (
  element: HTMLElement,
  property: 'fontSize' | 'fontWeight',
): string => {
  for (let target: HTMLElement | null = element; target !== null; target = target.parentElement) {
    const value = getComputedStyle(target)[property];
    if (value !== '') return value;
  }
  return '';
};
export const styleBytes = (element: HTMLElement) => ({
  backgroundColor: element.style.backgroundColor, borderColor: element.style.borderColor,
  borderStyle: element.style.borderStyle, borderWidth: element.style.borderWidth,
  color: element.style.color, fontFamily: element.style.fontFamily, fontSize: element.style.fontSize,
  fontStyle: element.style.fontStyle, fontWeight: element.style.fontWeight, lineHeight: element.style.lineHeight,
  opacity: element.style.opacity, stroke: element.style.stroke, strokeDasharray: element.style.strokeDasharray,
  strokeLinecap: element.style.strokeLinecap, strokeLinejoin: element.style.strokeLinejoin,
  strokeWidth: element.style.strokeWidth, textDecoration: element.style.textDecoration,
  textTransform: element.style.textTransform, boxShadow: element.style.boxShadow,
});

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


export const mounted = async (
  adapter: Adapter, scene: WorkflowRendererScene, mode: ContentMode = 'all',
  source: { workflow: WorkflowDefinition; design: WorkflowDesign } = { workflow, design },
  capabilities: { readonly resizeNode?: boolean } = {},
) => {
  const host = document.createElement('div');
  host.style.width = '640px'; host.style.height = '480px'; document.body.append(host);
  cleanups.push(() => host.remove());
  const signals: ContentLifecycleSignal[] = [];
  const renderCalls: string[] = [];
  const diagnostics: DesignerDiagnostic[] = [];
  const deliveredDiagnostics: DesignerDiagnostic[] = [];
  const diagnosticContexts: WorkflowInteractionContextMap['diagnostic'][] = [];
  const readyContexts: WorkflowInteractionContextMap['ready'][] = [];
  const lifecycle = (signal: ContentLifecycleSignal): void => { signals.push(signal); };
  const label = (key: string, name: string, context: ContentContext): string => {
    renderCalls.push(`${key}/${name}/${context.sourceStep.id}`);
    if (mode === 'title-fails' && name === 'title') throw new Error('Authored title failed');
    return `${key}/${name}/${context.presentation.visualLabel}`;
  };
  const activeSlots = mode === 'full' ? ['full-content', ...slotOrder] as const
    : mode === 'title-only' ? ['title'] as const : slotOrder;
  const keys = ['regions.card', 'inline.card', 'rule.card', 'shape.card', 'global.card'];
  const reactContent: ReactWorkflowContentRegistry = {};
  const vueContent: VueWorkflowContentRegistry = {};
  const vanillaContent: VanillaWorkflowContentRegistry = {};
  const reactEntries: Record<string, ReactWorkflowContentRegistry[string]> = {};
  const vueEntries: Record<string, VueWorkflowContentRegistry[string]> = {};
  const vanillaEntries: Record<string, VanillaWorkflowContentRegistry[string]> = {};
  for (const key of keys) {
    const reactSlots: Record<string, ReactWorkflowContentRegistry[string]['slots'][ 'title' ]> = {};
    const vueSlots: Record<string, VueWorkflowContentRegistry[string]['slots'][ 'title' ]> = {};
    const vanillaSlots: Record<string, VanillaWorkflowContentRegistry[string]['slots'][ 'title' ]> = {};
    for (const name of activeSlots) {
      if (mode === 'title-missing' && name === 'title') continue;
      reactSlots[name] = ({ context }) => createElement('span', { 'data-atdd-content': name }, label(key, name, context));
      vueSlots[name] = defineComponent({
        props: ['context'], setup: props => () => h('span', { 'data-atdd-content': name }, label(key, name, props.context as ContentContext)),
      });
      vanillaSlots[name] = ({ document: suppliedDocument, context }) => {
        const child = suppliedDocument.createElement('span');
        child.dataset.atddContent = name; child.textContent = label(key, name, context); return child;
      };
    }
    reactEntries[key] = { schemaVersion: 1, adapter: 'react', slots: reactSlots, onLifecycle: lifecycle };
    vueEntries[key] = { schemaVersion: 1, adapter: 'vue', slots: vueSlots, onLifecycle: lifecycle };
    vanillaEntries[key] = { schemaVersion: 1, adapter: 'vanilla', slots: vanillaSlots, onLifecycle: lifecycle };
  }
  if (mode !== 'missing') {
    Object.assign(reactContent, reactEntries); Object.assign(vueContent, vueEntries); Object.assign(vanillaContent, vanillaEntries);
  }
  const handlers = defineWorkflowInteractionHandlers({
    ready: context => { readyContexts.push(context); },
    diagnostic: context => {
      diagnosticContexts.push(context);
      deliveredDiagnostics.push(context.diagnostic as DesignerDiagnostic);
      if (context.diagnostic.code.startsWith('DESIGNER_CONTENT_')) diagnostics.push(context.diagnostic as DesignerDiagnostic);
    },
  });
  const designer = createWorkflowDesignerFacade({
    initialDesign: source.design,
    topology: {
      nodes: scene.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })),
      edges: scene.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })), workflows: [],
    },
    layoutRequest: {
      scene: {
        workflowPath: scene.workflowPath, workflows: [], groups: [],
        nodes: scene.nodes.map(node => ({ id: node.id, workflowPath: node.workflowPath, size: node.bounds })), routes: scene.routes,
      },
      options: { direction: 'right', horizontalGap: 40, verticalGap: 40, workflowPadding: 20, groupPadding: 20, maxOperations: 250_000 },
    },
    navigationRequest: {
      scene, selection: scene.selection, diagnostics: [], preferences: scene.preferences,
      viewport: { x: 0, y: 0, width: 640, height: 480, scale: 1 },
      semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 }, options: { maxOperations: 250_000, maxOverscan: 128 },
    }, handlers,
    capabilities: { moveNode: false, resizeNode: capabilities.resizeNode ?? false, editWaypoints: false, editNodeStyle: false, editEdgeStyle: false, collapseWorkflow: false },
  });
  let designerDisposed = false;
  const disposeDesigner = () => {
    if (designerDisposed) return;
    designerDisposed = true;
    designer.dispose();
  };
  cleanups.push(disposeDesigner);
  const props = { workflow: source.workflow, scene, designer, handlers };
  let update: (nextScene: WorkflowRendererScene) => Promise<void>;
  let disposeRenderer: () => void | Promise<void>;
  let rendererDisposed = false;
  const disposeMountedRenderer = async () => {
    if (rendererDisposed) return;
    rendererDisposed = true;
    await disposeRenderer();
  };
  if (adapter === 'vanilla') {
    let renderer: VanillaWorkflowRendererHandle | undefined;
    disposeRenderer = () => renderer?.dispose();
    cleanups.push(disposeMountedRenderer);
    renderer = createVanillaWorkflowRenderer({ container: host, ...props, content: vanillaContent });
    const currentRenderer = renderer;
    update = async nextScene => currentRenderer.update({ ...props, scene: nextScene, content: vanillaContent });
  } else if (adapter === 'react') {
    const root = createRoot(host);
    disposeRenderer = async () => { await act(async () => root.unmount()); };
    cleanups.push(disposeMountedRenderer);
    await act(async () => root.render(createElement(ReactWorkflowRenderer, { ...props, content: reactContent })));
    update = async nextScene => { await act(async () => root.render(createElement(ReactWorkflowRenderer, { ...props, scene: nextScene, content: reactContent }))); };
  } else {
    const currentProps = shallowRef({ ...props, content: vueContent });
    const app = createApp({ render: () => h(VueWorkflowRenderer, currentProps.value) });
    disposeRenderer = () => app.unmount();
    cleanups.push(disposeMountedRenderer);
    app.mount(host); await nextTick();
    update = async nextScene => { currentProps.value = { ...props, scene: nextScene, content: vueContent }; await nextTick(); };
  }
  let disposed = false;
  const dispose = async () => {
    if (disposed) return;
    disposed = true;
    try { await disposeMountedRenderer(); } finally { disposeDesigner(); host.remove(); }
  };
  cleanups.push(dispose);
  const selector = adapter === 'vanilla' ? '[data-hexasync-node-id="first"]'
    : adapter === 'react' ? '.react-flow__node[data-id="first"]' : '.vue-flow__node[data-id="first"]';
  const readNode = () => {
    const node = host.querySelector<HTMLElement>(selector);
    if (!node) throw new Error(`Missing actual ${adapter} node`);
    return node;
  };
  const waitForSurface = async () => { await vi.waitFor(() => {
    const node = readNode();
    const routeSelector = adapter === 'vanilla' ? 'path[data-hexasync-route-id]'
      : adapter === 'react' ? '.react-flow__edge-path' : '.vue-flow__edge-path';
    if (!host.querySelector(routeSelector)) throw new Error('Real route not committed');
    if (!node.querySelector('[data-atdd-content], [data-hexasync-text-fallback]')) throw new Error('Content not committed');
  }); };
  const surface = () => ({
    host, node: readNode(), signals, renderCalls, diagnostics, deliveredDiagnostics, diagnosticContexts, readyContexts, dispose,
    update: async (nextScene: WorkflowRendererScene) => { await update(nextScene); await waitForSurface(); return surface(); },
  });
  await waitForSurface(); return surface();
};
