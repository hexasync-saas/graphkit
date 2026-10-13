/// <reference path="./styleImports.d.ts" />
import { createApp, defineComponent, h, shallowRef, nextTick } from 'vue';
import { createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import '@xyflow/react/dist/style.css';
import { VueWorkflowRenderer, projectWorkflowSceneToVueFlow, type VueWorkflowContentRegistry } from '../../packages/workflow-designer-vue/src/index.js';
import { ReactWorkflowRenderer, projectWorkflowSceneToReactFlow, type ReactWorkflowContentRegistry } from '../../packages/workflow-designer-react/src/index.js';
import { createVanillaWorkflowRenderer, projectWorkflowSceneToVanilla, type VanillaWorkflowContentRegistry } from '../../packages/workflow-designer-vanilla/src/index.js';
import { setQaProjectionObserver as observeVueProjection } from '../../packages/workflow-designer-vue/src/qaProjectionObservation.js';
import { setQaProjectionObserver as observeReactProjection } from '../../packages/workflow-designer-react/src/qaProjectionObservation.js';
import { setQaProjectionObserver as observeVanillaProjection } from '../../packages/workflow-designer-vanilla/src/qaProjectionObservation.js';
import { compile, projectWorkflowRendererId, workflowRendererUsesScopedIds, type WorkflowRendererScene } from '../../packages/workflow-designer-core/src/index.js';
import { createWorkflowDesignerFacade, WorkflowNavigationError, type WorkflowDesign, type WorkflowDesignerFacade, type WorkflowInteractionHandlers } from '../../packages/workflow-designer-model/src/index.js';
import { prepareDesignerProfileYamlImport } from '../../packages/workflow-designer-profile/src/index.js';
import { stringify } from 'yaml';
import { createPipelineFixture, assertFixtureScene, type PipelineTier, type PipelineStep, type PipelineFixture } from './fixtures.js';
import {
  createStory115VisualScene,
  story115VisualDesign,
  story115VisualWorkflow,
  type Story115CorpusCase,
} from '../../packages/workflow-designer-playground/src/__tests__/story115VisualParityCorpus.fixture.js';

export type PipelineAdapter = 'vue' | 'react' | 'vanilla';
export interface BrowserMountResult { readonly elapsed: number; readonly compile: number; readonly project: number; readonly render: number; readonly nodes: number; readonly routes: number }
export interface BrowserInteractionResult { readonly samples: readonly number[]; readonly frameIntervals: readonly number[]; readonly clicks: number; readonly drags: number; readonly errors: readonly string[]; readonly zoomSupported: boolean; readonly canonicalDrag?: Readonly<Record<string, unknown>> }
// The public navigation suite pins these request budgets for the same complete tiers.
// Node/route/depth/point/text safety ceilings remain enforced by public admission.
const navigationOperationBudgets: Readonly<Record<PipelineTier, number>> = { T1: 1_000_000, T2: 5_000_000, T3: 25_000_000 };
const interactionError = (cause: unknown): string => cause instanceof WorkflowNavigationError
  ? `${cause.name}: ${cause.message}; ${JSON.stringify({ diagnostics: cause.diagnostics, operationCount: cause.operationCount })}`
  : cause instanceof Error ? cause.message : String(cause);
const settle = async (): Promise<void> => { await frame(); await frame(); };
const frame = (): Promise<number> => {
  const { promise, resolve } = Promise.withResolvers<number>();
  requestAnimationFrame(resolve);
  return promise;
};
let release: (() => void) | undefined;
let apply: (() => Promise<void>) | undefined;
let publishScene: (() => Promise<void>) | undefined;
let visibleScene: (() => boolean) | undefined;
let fixture: PipelineFixture | undefined;
let scene: WorkflowRendererScene<PipelineStep> | undefined;
let designer: WorkflowDesignerFacade | undefined;
let activeAdapter: PipelineAdapter | undefined;
const eventTimes = new WeakMap<object, number>();
const pendingInteractions = new Set<Promise<void>>();
let dragOrigin: Readonly<{ attribute: 'id' | 'data-id'; identity: string; box: DOMRect }> | undefined;
let canonicalDrag: Readonly<Record<string, unknown>> | undefined;
let zooms = 0;
let samples: number[] = [];
let frames: number[] = [];
let lastFrame = 0;
let tracing = false;
let clicks = 0;
let drags = 0;
let errors: string[] = [];
let frameHandle = 0;
const nodeSelector = (): string => activeAdapter === 'vanilla' ? '[data-hexasync-node-id]' : activeAdapter === 'vue' ? '.vue-flow__node' : '.react-flow__node';
const finiteBox = (box: DOMRect): boolean => [box.x, box.y, box.width, box.height].every(Number.isFinite);
const positiveBox = (element: Element): boolean => {
  const box = element.getBoundingClientRect();
  if (!finiteBox(box) || box.width <= 0 || box.height <= 0) return false;
  const style = getComputedStyle(element);
  return style.visibility === 'visible' && style.display !== 'none' && Number(style.opacity) > 0;
};

type PaintClip = Readonly<{ box: DOMRect | undefined; x: boolean; y: boolean }>;
type PaintContext = {
  readonly clips: Map<Element, PaintClip>;
  viewport?: Readonly<{ left: number; top: number; right: number; bottom: number }>;
};
/** A positive path box does not prove painting outside an inner SVG/HTML viewport. */
const visiblePathIsUnclipped = (path: SVGPathElement, box: DOMRect, length: number, surface: Element, context: PaintContext): boolean => {
  if (context.viewport === undefined) {
    const viewport = surface.getBoundingClientRect();
    context.viewport = {
      left: Math.max(0, viewport.left), top: Math.max(0, viewport.top),
      right: Math.min(innerWidth, viewport.right), bottom: Math.min(innerHeight, viewport.bottom),
    };
  }
  const { left, top, right, bottom } = context.viewport;
  const visibleLeft = Math.max(left, box.left), visibleTop = Math.max(top, box.top);
  const visibleRight = Math.min(right, box.right), visibleBottom = Math.min(bottom, box.bottom);
  if (visibleLeft > visibleRight || visibleTop > visibleBottom) return true;
  let matrix: DOMMatrix | null | undefined;
  let sampledPoints: DOMPoint[] | undefined;
  for (let ancestor: Node | null = path.parentNode; ancestor && ancestor !== surface; ancestor = ancestor.parentNode) {
    if (!(ancestor instanceof HTMLElement) && !(ancestor instanceof SVGSVGElement)) continue;
    let clip = context.clips.get(ancestor);
    if (!clip) {
      const style = getComputedStyle(ancestor);
      const x = style.overflowX !== 'visible', y = style.overflowY !== 'visible';
      clip = { box: x || y ? ancestor.getBoundingClientRect() : undefined, x, y };
      context.clips.set(ancestor, clip);
    }
    if (clip.box === undefined) continue;
    if ((!clip.x || (visibleLeft >= clip.box.left - 1 && visibleRight <= clip.box.right + 1))
      && (!clip.y || (visibleTop >= clip.box.top - 1 && visibleBottom <= clip.box.bottom + 1))) continue;
    matrix ??= path.getScreenCTM();
    if (!matrix) return false;
    // Sample real path geometry only when its visible bounds may cross an inner clip.
    for (let index = 0; index <= 16; index += 1) {
      sampledPoints ??= [];
      const point = sampledPoints[index] ??= path.getPointAtLength(length * index / 16).matrixTransform(matrix);
      if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return false;
      if (point.x < left || point.x > right || point.y < top || point.y > bottom) continue;
      if ((clip.x && (point.x < clip.box.left - 1 || point.x > clip.box.right + 1))
        || (clip.y && (point.y < clip.box.top - 1 || point.y > clip.box.bottom + 1))) return false;
    }
  }
  return true;
};

async function waitForVisible(check: () => boolean, description: string, timeout = 30000): Promise<void> {
  const { promise, resolve, reject } = Promise.withResolvers<void>();
  const deadline = performance.now() + timeout;
  let handle = 0;
  const fail = (): void => {
    cancelAnimationFrame(handle);
    clearTimeout(timer);
    reject(new Error(`Visible completion deadline exceeded: ${description}`));
  };
  const timer = setTimeout(fail, timeout);
  const tick = (): void => {
    if (performance.now() >= deadline) { fail(); return; }
    try {
      const visible = check();
      if (performance.now() >= deadline) { fail(); return; }
      if (visible) { clearTimeout(timer); resolve(); return; }
    } catch (cause) { clearTimeout(timer); reject(cause); return; }
    handle = requestAnimationFrame(tick);
  };
  handle = requestAnimationFrame(tick);
  await promise;
}

function trackInteraction(operation: Promise<void>): Promise<void> {
  const tracked = operation.catch(cause => { errors.push(interactionError(cause)); });
  pendingInteractions.add(tracked);
  void tracked.then(() => pendingInteractions.delete(tracked));
  return tracked;
}

function interactionStarted(event: object | undefined): number {
  const native = event && 'nativeEvent' in event ? event.nativeEvent : event;
  const started = native && typeof native === 'object' ? eventTimes.get(native) : undefined;
  if (started === undefined) throw new Error('Native interaction start was not captured');
  return started;
}

const capture = (event: Event): void => {
  if (!tracing) return;
  const started = performance.now();
  eventTimes.set(event, started);
  if (event.type === 'pointerdown' || event.type === 'mousedown') {
    const node = event.target instanceof Element ? event.target.closest(nodeSelector()) : null;
    if (node) {
      const attribute = activeAdapter === 'vanilla' ? 'id' : 'data-id';
      const identity = node.getAttribute(attribute);
      if (identity) dragOrigin = { attribute, identity, box: node.getBoundingClientRect() };
    }
  }
  if (event.type === 'wheel' && activeAdapter !== 'vanilla') {
    const viewport = document.querySelector<HTMLElement>(activeAdapter === 'vue' ? '.vue-flow__transformationpane' : '.react-flow__viewport');
    const node = document.querySelector<HTMLElement>(nodeSelector());
    if (!viewport || !node) { errors.push('Wheel viewport or node missing'); return; }
    const transform = getComputedStyle(viewport).transform;
    const before = node.getBoundingClientRect();
    trackInteraction((async () => {
      await waitForVisible(() => {
        const after = node.getBoundingClientRect();
        return node.isConnected && positiveBox(node)
          && getComputedStyle(viewport).transform !== transform
          && (Math.abs(after.width - before.width) > 0.01 || Math.abs(after.height - before.height) > 0.01);
      }, 'native wheel zoom');
      samples.push(performance.now() - started);
      zooms += 1;
    })());
  }
};
for (const kind of ['click', 'pointerdown', 'mousedown', 'pointerup', 'mouseup', 'wheel']) window.addEventListener(kind, capture, true);

function renderedNode(node: WorkflowRendererScene<PipelineStep>['nodes'][number]): HTMLElement | null {
  const id = projectWorkflowRendererId(workflowRendererUsesScopedIds(scene!.nodes), node.workflowPath, node.id);
  return activeAdapter === 'vanilla'
    ? document.getElementById(`hexasync-node-${encodeURIComponent(id)}`)
    : document.querySelector<HTMLElement>(`${nodeSelector()}[data-id="${CSS.escape(id)}"]`);
}

function makeDesigner(sourceDesign: WorkflowDesign, resolved: WorkflowRendererScene<PipelineStep>, handlers: WorkflowInteractionHandlers, maxNavigationOperations: number): WorkflowDesignerFacade {
  const paths = new Map(resolved.nodes.map(node => [JSON.stringify(node.workflowPath), node.workflowPath]));
  return createWorkflowDesignerFacade({
    initialDesign: sourceDesign,
    topology: { nodes: resolved.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })), edges: resolved.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })), workflows: [...paths.values()].filter(path => path.length > 1).map(path => ({ workflowPath: path.slice(0, -1), workflowId: path[path.length - 1]! })) },
    layoutRequest: { scene: { workflowPath: resolved.workflowPath, workflows: [...paths.values()].map(path => ({ workflowPath: path, ...(path.length > 1 ? { parentWorkflowPath: path.slice(0, -1) } : {}), entryStepIdentity: 'node-0' })), groups: [], nodes: resolved.nodes.map(node => ({ id: node.id, workflowPath: node.workflowPath, size: { width: node.bounds.width, height: node.bounds.height } })), routes: resolved.routes.map(route => ({ id: route.id, workflowPath: route.workflowPath, source: { workflowPath: route.workflowPath, id: route.sourceRoute.sourceStepIdentity }, target: { workflowPath: route.workflowPath, id: route.sourceRoute.targetIdentity! } })) }, options: { direction: 'right', horizontalGap: 96, verticalGap: 56, workflowPadding: 32, groupPadding: 20, maxOperations: 250000 } },
    navigationRequest: { scene: { workflowPath: resolved.workflowPath, nodes: resolved.nodes.map(node => ({ id: node.id, workflowPath: node.workflowPath, kind: node.kind, bounds: node.bounds, accessibleName: node.accessibleName, visualLabel: node.visualLabel })), routes: resolved.routes.map(route => ({ id: route.id, workflowPath: route.workflowPath, source: { workflowPath: route.source.workflowPath, id: route.source.id }, target: { workflowPath: route.target.workflowPath, id: route.target.id }, points: route.points, accessibleName: route.accessibleName, visualLabel: route.visualLabel })) }, viewport: { x: 0, y: 0, width: 1280, height: 800, scale: 1 }, selection: resolved.selection, diagnostics: [], preferences: resolved.preferences, semanticZoom: { overviewBelow: 0.35, detailAt: 0.85 }, options: { maxOperations: maxNavigationOperations, maxOverscan: 256 } },
    handlers, capabilities: { moveNode: true, resizeNode: true, editNodeStyle: true, editEdgeStyle: true, editWaypoints: true, collapseWorkflow: true },
  });
}

function applyCurrentDesign(): void {
  const result = designer!.applyDesign(fixture!.design);
  if (result.applied.nodes !== fixture!.counts.nodes || result.applied.edges !== fixture!.counts.routes || result.diagnostics.length !== 0) throw new Error('T2 applyDesign lost semantic identities');
}

async function dispose(): Promise<void> {
  await Promise.all(pendingInteractions);
  tracing = false;
  cancelAnimationFrame(frameHandle);
  dragOrigin = undefined;
  observeVueProjection(undefined); observeReactProjection(undefined); observeVanillaProjection(undefined);
  release?.();
  release = undefined;
  apply = undefined;
  publishScene = undefined;
  visibleScene = undefined;
  canonicalDrag = undefined;
  designer?.dispose();
  designer = undefined;
  fixture = undefined;
  scene = undefined;
  document.getElementById('surface')!.replaceChildren();
  await settle();
}

async function mount(adapter: PipelineAdapter, tier: PipelineTier): Promise<BrowserMountResult> {
  await dispose();
  activeAdapter = adapter;
  fixture = createPipelineFixture(tier);
  const prepared = prepareDesignerProfileYamlImport(new TextEncoder().encode(stringify(fixture.profileV0, { aliasDuplicateObjects: false })));
  if (!prepared.ok) throw new Error(`Browser profile import rejected: ${JSON.stringify(prepared.diagnostics)}`);
  const started = performance.now();
  const compiled = await compile({ profile: prepared.preview.profile, workflow: fixture.workflow, design: fixture.design, registrations: [] });
  const compiledAt = performance.now();
  if (!compiled.ok) throw new Error(`Browser compile rejected: ${JSON.stringify(compiled.diagnostics)}`);
  scene = compiled.scene;
  const handlers: WorkflowInteractionHandlers = {
    nodeClick: context => trackInteraction((async () => {
      if (!designer || !scene || !publishScene) throw new Error('No mounted designer');
      const started = tracing ? interactionStarted(context.nativeEvent) : 0;
      const target = scene.nodes.find(node => node.sourceStep === context.sourceStep);
      if (!target) throw new Error('Click target missing from controlled scene');
      const identity = { kind: 'node' as const, workflowPath: target.workflowPath, id: target.id };
      designer.focus(identity);
      scene = { ...scene, selection: { nodes: [identity], routes: [], focus: identity } };
      await publishScene();
      await waitForVisible(() => {
        const node = renderedNode(target);
        return !!node && positiveBox(node) && (node.getAttribute('aria-selected') === 'true' || node.classList.contains('selected'));
      }, 'node selection');
      if (tracing) { samples.push(performance.now() - started); clicks += 1; }
    })()),
    nodeDrag: context => trackInteraction((async () => {
      if (!designer || !scene || !publishScene) throw new Error('No mounted designer');
      const started = tracing ? interactionStarted(context.nativeEvent) : 0;
      const origin = dragOrigin;
      const target = scene.nodes.find(node => node.sourceStep === context.sourceStep);
      const current = designer.getCurrentDesign();
      if (!target || context.designState !== current) throw new Error('Drag did not commit the facade design');
      const designState = Object.values(current.nodes).find(node => node.nodeId === target.id
        && node.workflowPath.length === target.workflowPath.length
        && node.workflowPath.every((segment, index) => segment === target.workflowPath[index]));
      if (!designState?.position || !origin) throw new Error('Drag position or pre-gesture geometry missing');
      const element = renderedNode(target);
      if (!element || element.getAttribute(origin.attribute) !== origin.identity) throw new Error('Drag origin identity changed');
      const prior = target.localBounds ?? target.designState?.position ?? target.bounds;
      const dx = designState.position.x - prior.x, dy = designState.position.y - prior.y;
      if (!Number.isFinite(dx) || !Number.isFinite(dy) || (dx === 0 && dy === 0)) throw new Error('Drag did not change the design position');
      const scaleX = origin.box.width / target.bounds.width, scaleY = origin.box.height / target.bounds.height;
      const compileStarted = performance.now();
      const updated = await compile({ profile: prepared.preview.profile, workflow: fixture!.workflow, design: current, registrations: [] });
      const compileElapsed = performance.now() - compileStarted;
      canonicalDrag = {
        identity: { workflowPath: target.workflowPath, id: target.id },
        sourceWorkflowPath: target.workflowPath, originalDesign: target.designState, committedDesign: designState,
        originalBounds: target.bounds, compileElapsed, compiledDiagnostics: updated.ok ? updated.scene.diagnostics : updated.diagnostics,
      };
      if (!updated.ok) throw new Error(`Canonical drag compilation failed: ${JSON.stringify(canonicalDrag)}`);
      assertFixtureScene(fixture!, updated.scene);
      const compiledTarget = updated.scene.nodes.find(node => node.sourceStep === context.sourceStep);
      // T3 must preserve the inherited whole-layout fallback, not partially apply a drag.
      const boundedLayoutFallback = fixture!.tier === 'T3'
        && updated.scene.diagnostics.some(diagnostic => diagnostic.phase === 'layout'
          && diagnostic.code === 'LAYOUT_OPERATION_BUDGET_EXHAUSTED');
      canonicalDrag = {
        ...canonicalDrag, compiledBounds: compiledTarget?.bounds, compiledDesign: compiledTarget?.designState,
        sourceStepIdentityPreserved: !!compiledTarget,
        geometryOutcome: boundedLayoutFallback ? 'bounded-layout-fallback' : 'committed-position',
      };
      scene = { ...updated.scene, selection: scene.selection };
      await publishScene();
      if (!compiledTarget
        || compiledTarget.designState?.position?.x !== designState.position.x
        || compiledTarget.designState?.position?.y !== designState.position.y) {
        throw new Error(`Canonical compiler lost the committed design: ${JSON.stringify(canonicalDrag)}`);
      }
      const publishedDx = compiledTarget.bounds.x - target.bounds.x;
      const publishedDy = compiledTarget.bounds.y - target.bounds.y;
      if (!boundedLayoutFallback
        && (Math.abs(publishedDx - dx) > 0.01 || Math.abs(publishedDy - dy) > 0.01)) {
        throw new Error(`Canonical compiler did not retain the committed drag position: ${JSON.stringify(canonicalDrag)}`);
      }
      await waitForVisible(() => {
        const rendered = renderedNode(target);
        if (!rendered || !positiveBox(rendered)) return false;
        const box = rendered.getBoundingClientRect();
        const viewport = rendered.closest<HTMLElement>(
          '.vue-flow__transformationpane, .react-flow__viewport',
        );
        if (viewport) {
          // Native auto-pan can change the camera during a drag; verify canonical world bounds.
          const matrix = new DOMMatrixReadOnly(getComputedStyle(viewport).transform);
          const origin = viewport.getBoundingClientRect();
          return matrix.a > 0 && matrix.d > 0 && matrix.b === 0 && matrix.c === 0
            && Math.abs(box.x - origin.x - compiledTarget.bounds.x * matrix.a) <= 1
            && Math.abs(box.y - origin.y - compiledTarget.bounds.y * matrix.d) <= 1
            && (boundedLayoutFallback || Math.hypot(publishedDx, publishedDy) > 0.5)
            && visibleScene?.() === true;
        }
        return (boundedLayoutFallback || Math.hypot(box.x - origin.box.x, box.y - origin.box.y) > 0.5)
          && Math.abs(box.x - origin.box.x - publishedDx * scaleX) <= 1
          && Math.abs(box.y - origin.box.y - publishedDy * scaleY) <= 1
          && visibleScene?.() === true;
      }, `controlled drag position ${JSON.stringify([target.workflowPath, target.id])}; delta=${dx},${dy}; scale=${scaleX},${scaleY}; origin=${origin.box.x},${origin.box.y}`);
      dragOrigin = undefined;
      if (tracing) { samples.push(performance.now() - started); drags += 1; }
    })()),
    error: context => { errors.push(interactionError(context.error)); },
  };
  designer = makeDesigner(fixture.design, scene, handlers, navigationOperationBudgets[fixture.tier]);
  const input = { workflow: fixture.workflow, scene, availability: designer.getInteractionAvailability() };
  let projectElapsed = 0;
  const observeProjection = (milliseconds: number): void => { projectElapsed += milliseconds; };
  (adapter === 'vue' ? observeVueProjection : adapter === 'react' ? observeReactProjection : observeVanillaProjection)(observeProjection);
  const renderedAt = performance.now();
  const surface = document.getElementById('surface')!;
  const props = { workflow: fixture.workflow, scene, designer, handlers };
  if (adapter === 'vanilla') {
    const handle = createVanillaWorkflowRenderer({ ...props, container: surface });
    release = () => handle.dispose();
    publishScene = async () => { handle.update({ ...props, scene: scene! }); };
    apply = async () => { applyCurrentDesign(); await publishScene!(); await settle(); };
  } else if (adapter === 'vue') {
    const controlled = shallowRef(props);
    const app = createApp({ render: () => h(VueWorkflowRenderer, controlled.value) });
    app.mount(surface);
    release = () => app.unmount();
    publishScene = async () => { controlled.value = { ...props, scene: scene! }; await nextTick(); };
    apply = async () => { applyCurrentDesign(); await publishScene!(); await settle(); };
  } else {
    const root = createRoot(surface);
    flushSync(() => root.render(createElement(ReactWorkflowRenderer, props)));
    release = () => root.unmount();
    publishScene = async () => { flushSync(() => root.render(createElement(ReactWorkflowRenderer, { ...props, scene: scene! }))); };
    apply = async () => { applyCurrentDesign(); await publishScene!(); await settle(); };
  }
  const selector = nodeSelector();
  const edgeSelector = adapter === 'vanilla' ? '[data-hexasync-route-id]' : adapter === 'vue' ? '.vue-flow__edge' : '.react-flow__edge';
  visibleScene = () => {
    if (!surface.firstElementChild || !positiveBox(surface.firstElementChild)) return false;
    const paintContext: PaintContext = { clips: new Map() };
    const nodes = [...surface.querySelectorAll(selector)];
    const routes = [...surface.querySelectorAll(edgeSelector)];
    return nodes.length === fixture!.counts.nodes && nodes.every(positiveBox)
      && routes.length === fixture!.counts.routes && routes.every(route => {
        const path = route instanceof SVGPathElement ? route : route.querySelector<SVGPathElement>('path.vue-flow__edge-path, path.react-flow__edge-path');
        if (!path || !path.isConnected) return false;
        const box = path.getBoundingClientRect();
        const style = getComputedStyle(path);
        if (style.visibility !== 'visible' || style.display === 'none' || Number(style.opacity) <= 0) return false;
        try {
          const length = path.getTotalLength();
          return finiteBox(box) && (box.width > 0 || box.height > 0) && Number.isFinite(length) && length > 0
            && visiblePathIsUnclipped(path, box, length, surface, paintContext);
        } catch { return false; }
      });
  };
  await waitForVisible(visibleScene, `all ${fixture.counts.nodes} nodes and ${fixture.counts.routes} routes for ${adapter}/${tier}`);
  const usableAt = performance.now();
  const nodeCount = surface.querySelectorAll(selector).length;
  const edgeCount = surface.querySelectorAll(edgeSelector).length;
  observeVueProjection(undefined); observeReactProjection(undefined); observeVanillaProjection(undefined);
  if (!Number.isFinite(projectElapsed) || projectElapsed <= 0) throw new Error('Actual mounted projection phase unavailable');
  // Untimed public projection oracle; it is not substituted for the observed mounted phase.
  const projection = adapter === 'vue' ? projectWorkflowSceneToVueFlow(input) : adapter === 'react' ? projectWorkflowSceneToReactFlow(input) : projectWorkflowSceneToVanilla(scene);
  assertFixtureScene(fixture, scene);
  const scopedNodeIds = workflowRendererUsesScopedIds(scene.nodes);
  const scopedRouteIds = workflowRendererUsesScopedIds(scene.routes);
  const expectedNodeIds = new Set(scene.nodes.map(node => projectWorkflowRendererId(scopedNodeIds, node.workflowPath, node.id)));
  if (projection.nodes.length !== expectedNodeIds.size || projection.nodes.some(node => !expectedNodeIds.delete(node.id)) || expectedNodeIds.size) throw new Error('Adapter projection lost node identities');
  const projectedRoutes = 'routes' in projection ? projection.routes : projection.edges;
  const expectedRouteIds = new Set(scene.routes.map(route => projectWorkflowRendererId(scopedRouteIds, route.workflowPath, route.id)));
  if (projectedRoutes.length !== expectedRouteIds.size || projectedRoutes.some(route => !expectedRouteIds.delete(route.id)) || expectedRouteIds.size) throw new Error('Adapter projection lost route identities');
  return { elapsed: usableAt - started, compile: compiledAt - started, project: projectElapsed, render: usableAt - renderedAt, nodes: nodeCount, routes: edgeCount };
}

const visualSlotNames = ['leading-icon', 'trailing-icon', 'eyebrow', 'title', 'body', 'badges', 'footer'] as const;

const visualContentRegistries = (): {
  readonly react: ReactWorkflowContentRegistry;
  readonly vue: VueWorkflowContentRegistry;
  readonly vanilla: VanillaWorkflowContentRegistry;
} => {
  const reactSlots: Record<string, ReactWorkflowContentRegistry[string]['slots']['title']> = {};
  const vueSlots: Record<string, VueWorkflowContentRegistry[string]['slots']['title']> = {};
  const vanillaSlots: Record<string, VanillaWorkflowContentRegistry[string]['slots']['title']> = {};
  for (const name of visualSlotNames) {
    reactSlots[name] = ({ context }) => createElement('span', { 'data-visual-slot': name }, `${name}: ${context.presentation.visualLabel}`);
    vueSlots[name] = defineComponent({
      props: ['context'],
      setup: props => () => h('span', { 'data-visual-slot': name }, `${name}: ${props.context.presentation.visualLabel}`),
    });
    vanillaSlots[name] = ({ document: suppliedDocument, context }) => {
      const element = suppliedDocument.createElement('span');
      element.dataset.visualSlot = name;
      element.textContent = `${name}: ${context.presentation.visualLabel}`;
      return element;
    };
  }
  return {
    react: { 'regions.card': { schemaVersion: 1, adapter: 'react', slots: reactSlots } },
    vue: { 'regions.card': { schemaVersion: 1, adapter: 'vue', slots: vueSlots } },
    vanilla: { 'regions.card': { schemaVersion: 1, adapter: 'vanilla', slots: vanillaSlots } },
  };
};

export interface VisualCorpusMountResult {
  readonly sceneIdentity: string;
  readonly nodes: number;
  readonly routes: number;
}

async function mountVisualCorpus(adapter: PipelineAdapter, corpusCase: Story115CorpusCase): Promise<VisualCorpusMountResult> {
  await dispose();
  activeAdapter = adapter;
  fixture = undefined;
  scene = await createStory115VisualScene(corpusCase);
  const handlers: WorkflowInteractionHandlers = {};
  designer = makeDesigner(story115VisualDesign, scene, handlers, 250_000);
  const surface = document.getElementById('surface')!;
  const registries = visualContentRegistries();
  const props = { workflow: story115VisualWorkflow, scene, designer, handlers };
  if (adapter === 'vanilla') {
    const handle = createVanillaWorkflowRenderer({ ...props, container: surface, content: registries.vanilla });
    release = () => handle.dispose();
    publishScene = async () => { handle.update({ ...props, scene: scene!, content: registries.vanilla }); };
  } else if (adapter === 'vue') {
    const controlled = shallowRef({ ...props, content: registries.vue });
    const app = createApp({ render: () => h(VueWorkflowRenderer, controlled.value) });
    app.mount(surface);
    release = () => app.unmount();
    publishScene = async () => {
      controlled.value = { ...props, scene: scene!, content: registries.vue };
      await nextTick();
    };
  } else {
    const root = createRoot(surface);
    flushSync(() => root.render(createElement(ReactWorkflowRenderer, { ...props, content: registries.react })));
    release = () => root.unmount();
    publishScene = async () => {
      flushSync(() => root.render(createElement(ReactWorkflowRenderer, { ...props, scene: scene!, content: registries.react })));
    };
  }
  await settle();
  const nodeSelectorForAdapter = nodeSelector();
  const edgeSelector = adapter === 'vanilla' ? '[data-hexasync-route-id]' : adapter === 'vue' ? '.vue-flow__edge' : '.react-flow__edge';
  await waitForVisible(() => {
    const nodes = [...surface.querySelectorAll(nodeSelectorForAdapter)];
    const routes = [...surface.querySelectorAll(edgeSelector)];
    return nodes.length === scene!.nodes.length && nodes.every(positiveBox)
      && routes.length === scene!.routes.length
      && routes.every(route => {
        const path = route instanceof SVGPathElement ? route
          : route.querySelector<SVGPathElement>('path.vue-flow__edge-path, path.react-flow__edge-path');
        if (!path) return false;
        const box = path.getBoundingClientRect();
        return finiteBox(box) && (box.width > 0 || box.height > 0);
      });
  }, `Story 1.15 visual corpus ${adapter}/${corpusCase}`);
  const sceneIdentity = JSON.stringify({
    corpusCase,
    workflowPath: scene.workflowPath,
    nodes: scene.nodes.map(node => ({
      id: node.id, workflowPath: node.workflowPath, bounds: node.bounds,
      style: node.style, ports: node.ports, shape: node.shape, content: node.content,
    })),
    routes: scene.routes.map(route => ({
      id: route.id, workflowPath: route.workflowPath, points: route.points,
      style: route.style, connectionAppearance: route.connectionAppearance, label: route.label, crossings: route.crossings,
    })),
    selection: scene.selection,
    diagnostics: scene.diagnostics,
  });
  return { sceneIdentity, nodes: scene.nodes.length, routes: scene.routes.length };
}

function startInteractions(): void {
  if (pendingInteractions.size) throw new Error('Previous interaction completion still pending');
  samples = []; frames = []; errors = []; clicks = 0; drags = 0; zooms = 0; dragOrigin = undefined; canonicalDrag = undefined; lastFrame = 0; tracing = true;
  const tick = (time: number): void => { if (!tracing) return; if (lastFrame) frames.push(time - lastFrame); lastFrame = time; frameHandle = requestAnimationFrame(tick); };
  frameHandle = requestAnimationFrame(tick);
}
async function finishInteractions(): Promise<BrowserInteractionResult> {
  await Promise.all(pendingInteractions);
  await settle(); tracing = false; cancelAnimationFrame(frameHandle);
  return { samples, frameIntervals: frames, clicks, drags, errors, zoomSupported: zooms > 0, ...(canonicalDrag ? { canonicalDrag } : {}) };
}
async function cycle(): Promise<{ dom: number; documentDom: number }> {
  if (!apply) throw new Error('Mount required before applying design');
  await apply(); await dispose();
  const dom = document.getElementById('surface')!.querySelectorAll('*').length;
  if (dom !== 0) throw new Error('Renderer retained mounted DOM after disposal');
  return { dom, documentDom: document.querySelectorAll('*').length };
}
async function zoomVanilla(): Promise<{ before: number; after: number; scale: number }> {
  if (activeAdapter !== 'vanilla' || !designer || !publishScene) throw new Error('Mounted vanilla designer required');
  const element = document.querySelector<HTMLElement>('[data-hexasync-node-id]');
  if (!element) throw new Error('Zoom node missing');
  const before = element.getBoundingClientRect().width;
  const current = designer.getCurrentDesign();
  const priorScale = current.viewport?.scale ?? 1;
  const scale = priorScale === 1 ? 1.1 : 1;
  const started = performance.now();
  designer.applyDesign({ schemaVersion: 1, workflowPath: current.workflowPath, nodes: {}, edges: {}, viewport: { x: 0, y: 0, width: 1280, height: 800, scale } });
  await publishScene();
  await waitForVisible(() => {
    const node = document.querySelector<HTMLElement>('[data-hexasync-node-id]');
    if (!node || !positiveBox(node)) return false;
    const after = node.getBoundingClientRect().width;
    return Math.abs(after - before) > 0.01 && Math.abs(after - before * scale / priorScale) <= 0.5;
  }, 'vanilla applied viewport zoom');
  const after = document.querySelector<HTMLElement>('[data-hexasync-node-id]')!.getBoundingClientRect().width;
  if (tracing) { samples.push(performance.now() - started); zooms += 1; }
  return { before, after, scale };
}
export interface BrowserInteractionTarget {
  readonly selector: string;
  readonly identity: Readonly<{ kind: 'node'; workflowPath: readonly string[]; id: string }>;
  readonly bounds: Readonly<{ x: number; y: number; width: number; height: number }>;
  readonly selected: boolean;
}

function interactionTarget(): readonly BrowserInteractionTarget[] {
  if (!scene || !activeAdapter) throw new Error('Mounted scene required for interaction targets');
  const surface = document.getElementById('surface')!;
  const clip = surface.getBoundingClientRect();
  const left = Math.max(0, clip.left), top = Math.max(0, clip.top);
  const right = Math.min(innerWidth, clip.right), bottom = Math.min(innerHeight, clip.bottom);
  const scoped = workflowRendererUsesScopedIds(scene.nodes);
  const targets: BrowserInteractionTarget[] = [];
  for (const element of surface.querySelectorAll<HTMLElement>(nodeSelector())) {
    if (!positiveBox(element)) continue;
    const box = element.getBoundingClientRect();
    if (box.left < left || box.top < top || box.right > right || box.bottom > bottom) continue;
    const x = box.x + box.width / 2;
    if (x + 24 >= right || box.y + 32 >= bottom
      || !element.contains(document.elementFromPoint(x, box.y + box.height / 2))
      || !element.contains(document.elementFromPoint(x, box.y + 12))) continue;
    const attribute = activeAdapter === 'vanilla' ? 'id' : 'data-id';
    const renderedId = element.getAttribute(attribute)!;
    const node = scene.nodes.find(candidate => {
      const id = projectWorkflowRendererId(scoped, candidate.workflowPath, candidate.id);
      return renderedId === (activeAdapter === 'vanilla' ? `hexasync-node-${encodeURIComponent(id)}` : id);
    });
    if (!node) throw new Error('Visible interaction target lost its qualified scene identity');
    targets.push({
      selector: `${nodeSelector()}[${attribute}="${CSS.escape(renderedId)}"]`,
      identity: { kind: 'node', workflowPath: node.workflowPath, id: node.id },
      bounds: { x: box.x, y: box.y, width: box.width, height: box.height },
      selected: element.getAttribute('aria-selected') === 'true' || element.classList.contains('selected'),
    });
    if (targets.length === 2) return targets;
  }
  throw new Error(`Full mounted scene has fewer than two visible hit-testable interaction targets: ${targets.length}`);
}

export interface PipelineBrowserApi {
  mount: typeof mount; mountVisualCorpus: typeof mountVisualCorpus; dispose: typeof dispose; cycle: typeof cycle; startInteractions: typeof startInteractions; finishInteractions: typeof finishInteractions; zoomVanilla: typeof zoomVanilla; interactionTarget: typeof interactionTarget;
  counters: () => { clicks: number; drags: number; zooms: number; pending: number; errors: readonly string[] };
}
declare global { interface Window { designerPipelineQa: PipelineBrowserApi } }
window.designerPipelineQa = { mount, mountVisualCorpus, dispose, cycle, startInteractions, finishInteractions, zoomVanilla, interactionTarget, counters: () => ({ clicks, drags, zooms, pending: pendingInteractions.size, errors: [...errors] }) };
