import { qaProjectionObserver } from './qaProjectionObservation.js';
import {
  CONTENT_LIFECYCLE_SCHEMA_VERSION,
  CONTENT_REGISTRATION_SCHEMA_VERSION,
  CONTENT_SLOT_ORDER,
  constrainWorkflowRendererShapeSize,
  createContentRenderDiagnostic,
  createWorkflowInteractionContext,
  dispatchWorkflowInteraction,
  isDesignerThemeDashArray,
  isDesignerThemePaint,
  isWorkflowRendererIdentity,
  projectWorkflowRendererId,
  resolveWorkflowRendererNodeContentContext,
  workflowRendererUsesScopedIds,
  type ContentContext,
  type ContentDelivery,
  type ContentLifecycleSignal,
  type ContentSlot,
  type DesignerDiagnostic,
  type NodeDesign,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowDesignerFacade,
  type WorkflowInteractionContextMap,
  type WorkflowInteractionDispatchResult,
  type WorkflowInteractionHandlers,
  type WorkflowInteractionKind,
  type WorkflowRendererNode,
  type WorkflowRendererRoute,
  type WorkflowRendererScene,
  type ResolvedDesignerTheme,
  type ResolvedConnectionAppearance,
  type WorkflowRoutingRoute,
  type WorkflowStep,
  projectDesignerThemeStyleRegion,
  projectDesignerThemeCanvasGrid,
  projectDesignerThemeConnectionMarker,
  projectDesignerThemeNodeContentStyles,
  projectDesignerThemeOutline,
  projectDesignerThemeDiagnosticError,
  type DesignerThemeDiagnosticErrorStyle,
  type DesignerThemeNodeContentStyles,
  type DesignerThemeInteractionStyles,
  type DesignerThemeConnectionMarkerStyle,
} from '@beehexa/workflow-designer-core';
import { applyRendererWorkflowDesign } from '@beehexa/workflow-designer-model/internal/renderer-design-commit';
import type {
  ActiveHostBusinessAction,
  ActiveHostRegistrationLease,
  HostRegistrationSubscription,
} from '@beehexa/workflow-designer-model';
import { projectRendererNodeDesignPosition } from '@beehexa/workflow-designer-core/internal/renderer-node-geometry';
import { createRendererProjectionSnapshot } from '@beehexa/workflow-designer-core/internal/renderer-projection-snapshot';
import type { RendererProjectionSnapshot } from '@beehexa/workflow-designer-core/internal/renderer-projection-snapshot';

const SVG_NAMESPACE = `http${'://'}www.w3.org/2000/svg`;

interface VanillaWorkflowRendererContextBase<TStep extends WorkflowStep> {
  readonly document: Document;
  readonly container: Element;
  readonly workflowPath: readonly string[];
  readonly sourceWorkflow: WorkflowDefinition<TStep>;
}

export interface VanillaWorkflowNodeRendererContext<TStep extends WorkflowStep = WorkflowStep>
  extends VanillaWorkflowRendererContextBase<TStep> {
  readonly kind: 'node';
  readonly sourceStep: TStep;
  readonly classification: WorkflowRendererNode<TStep>['classification'];
  readonly shape?: WorkflowRendererNode<TStep>['shape'];
}

export interface VanillaWorkflowRouteRendererContext<TStep extends WorkflowStep = WorkflowStep>
  extends VanillaWorkflowRendererContextBase<TStep> {
  readonly kind: 'route';
  readonly sourceRoute: WorkflowRoutingRoute<TStep>;
  readonly points: WorkflowRendererRoute<TStep>['points'];
  readonly localPoints: WorkflowRendererRoute<TStep>['localPoints'];
  readonly connectionAppearance: WorkflowRendererRoute<TStep>['connectionAppearance'];
  readonly connectionTrace: WorkflowRendererRoute<TStep>['connectionTrace'];
  readonly crossings: WorkflowRendererRoute<TStep>['crossings'];
  readonly label: WorkflowRendererRoute<TStep>['label'];
  readonly style: Readonly<Record<string, string | number>>;
}

export type VanillaWorkflowRendererContext<TStep extends WorkflowStep = WorkflowStep> =
  | VanillaWorkflowNodeRendererContext<TStep>
  | VanillaWorkflowRouteRendererContext<TStep>;

export interface VanillaWorkflowRendererDisposable {
  readonly dispose: () => void;
}

export type VanillaWorkflowRenderer<TStep extends WorkflowStep = WorkflowStep> = (
  context: VanillaWorkflowRendererContext<TStep>,
) => Node | VanillaWorkflowRendererDisposable;

export type VanillaWorkflowRendererRegistry<TStep extends WorkflowStep = WorkflowStep> = Readonly<
  Record<string, VanillaWorkflowRenderer<TStep>>
>;

export interface VanillaWorkflowContentRendererContext<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly document: Document;
  readonly container: Element;
  readonly key: string;
  readonly slot: ContentSlot;
  readonly context: ContentContext<TStep>;
}

export type VanillaWorkflowContentRenderer<TStep extends WorkflowStep = WorkflowStep> = (
  context: VanillaWorkflowContentRendererContext<TStep>
) => Node | VanillaWorkflowRendererDisposable;

export interface VanillaWorkflowContentRegistration<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly schemaVersion: typeof CONTENT_REGISTRATION_SCHEMA_VERSION;
  readonly adapter: 'vanilla';
  readonly slots: Readonly<Partial<Record<ContentSlot, VanillaWorkflowContentRenderer<TStep>>>>;
  readonly onLifecycle?: (signal: ContentLifecycleSignal<TStep>) => unknown;
}

export type VanillaWorkflowContentRegistry<TStep extends WorkflowStep = WorkflowStep> = Readonly<
  Record<string, VanillaWorkflowContentRegistration<TStep>>
>;

export type VanillaWorkflowRendererCallbacks = Readonly<{
  [TKind in WorkflowInteractionKind]?: (
    context: WorkflowInteractionContextMap[TKind],
  ) => unknown;
}>;

export interface VanillaWorkflowRendererOptions<TStep extends WorkflowStep = WorkflowStep> {
  readonly container: Element;
  readonly document?: Document;
  readonly scene: WorkflowRendererScene<TStep>;
  readonly workflow: WorkflowDefinition<TStep>;
  readonly designer: WorkflowDesignerFacade;
  readonly handlers: WorkflowInteractionHandlers;
  readonly callbacks?: VanillaWorkflowRendererCallbacks;
  readonly renderers?: VanillaWorkflowRendererRegistry<TStep>;
  readonly content?: VanillaWorkflowContentRegistry<TStep>;
  readonly hostRegistration?: ActiveHostRegistrationLease<ContentContext<TStep>>;
}

export type VanillaWorkflowRendererUpdate<TStep extends WorkflowStep = WorkflowStep> = Omit<
  VanillaWorkflowRendererOptions<TStep>,
  'container' | 'document'
>;

export interface VanillaWorkflowRendererHandle<TStep extends WorkflowStep = WorkflowStep> {
  readonly update: (input: VanillaWorkflowRendererUpdate<TStep>) => void;
  readonly getDesigner: () => WorkflowDesignerFacade;
  readonly dispose: () => void;
}

type RendererContext = WorkflowInteractionContextMap[WorkflowInteractionKind];
type RuntimeDispatch = (
  registry: WorkflowInteractionHandlers,
  request: Readonly<{ readonly kind: WorkflowInteractionKind; readonly context: RendererContext }>,
) => Promise<WorkflowInteractionDispatchResult>;
const dispatchInteraction = dispatchWorkflowInteraction as RuntimeDispatch;

interface VanillaContentCommit<TStep extends WorkflowStep = WorkflowStep> {
  readonly id: string;
  readonly nodeId: string;
  readonly registration: object;
  readonly key: string;
  readonly slot: ContentSlot;
  readonly context: ContentContext<TStep>;
  readonly implementation: VanillaWorkflowContentRenderer<TStep>;
  readonly observer?: (signal: ContentLifecycleSignal<TStep>) => unknown;
  readonly disposable?: VanillaWorkflowRendererDisposable;
}

interface VanillaContentFailure<TStep extends WorkflowStep = WorkflowStep> {
  readonly id: string;
  readonly nodeId: string;
  readonly registration: object;
  readonly key: string;
  readonly slot: ContentSlot;
  readonly context: ContentContext<TStep>;
  readonly implementation: VanillaWorkflowContentRenderer<TStep>;
  readonly diagnostic: DesignerDiagnostic;
}

interface RenderGeneration<TStep extends WorkflowStep = WorkflowStep> {
  readonly root: HTMLElement;
  readonly contentCommits: readonly VanillaContentCommit<TStep>[];
  readonly contentFailures: readonly VanillaContentFailure<TStep>[];
  readonly updateBuiltins: (options: VanillaWorkflowRendererOptions<TStep>) => boolean;
  readonly notifyInitial: (
    ready: boolean,
    knownContentDiagnosticIds: ReadonlySet<string>,
  ) => ReadonlySet<string>;
  readonly abortContent: () => void;
  readonly revokeHostActions: (
    registration: ActiveHostRegistrationLease<ContentContext<TStep>>,
  ) => void;
  readonly dispose: () => void;
}

const owns = (value: object, key: PropertyKey): boolean =>
  Object.prototype.hasOwnProperty.call(value, key);
type DescriptorValue =
  | Readonly<{ readonly kind: 'missing' | 'accessor' | 'error' }>
  | Readonly<{ readonly kind: 'data'; readonly value: unknown }>;

const ownDescriptorValue = (value: object, key: PropertyKey): DescriptorValue => {
  try {
    const descriptor = Object.getOwnPropertyDescriptor(value, key);
    if (descriptor === undefined) return { kind: 'missing' };
    return Object.prototype.hasOwnProperty.call(descriptor, 'value')
      ? { kind: 'data', value: descriptor.value }
      : { kind: 'accessor' };
  } catch {
    return { kind: 'error' };
  }
};

const ownFunction = <TFunction extends (...arguments_: never[]) => unknown>(
  value: object | undefined,
  key: PropertyKey,
): TFunction | undefined => {
  if (value === undefined || !owns(value, key)) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(value, key);
  return descriptor !== undefined && 'value' in descriptor && typeof descriptor.value === 'function'
    ? descriptor.value as TFunction
    : undefined;
};
type VanillaContentLookup<TStep extends WorkflowStep> =
  | Readonly<{ readonly kind: 'none' }>
  | Readonly<{
      readonly kind: 'failure';
      readonly reason: 'registration-missing' | 'registration-incompatible';
    }>
  | Readonly<{
      readonly kind: 'ready';
      readonly registration: VanillaWorkflowContentRegistration<TStep>;
      readonly slots: Readonly<
        Partial<Record<ContentSlot, VanillaWorkflowContentRenderer<TStep>>>
      >;
      readonly observer?: (signal: ContentLifecycleSignal<TStep>) => unknown;
    }>;

const createVanillaContentLookup = <TStep extends WorkflowStep>(
  registry: VanillaWorkflowContentRegistry<TStep> | undefined,
): ((delivery: ContentDelivery<TStep> | null) => VanillaContentLookup<TStep>) => {
  const cache = new Map<string, Exclude<VanillaContentLookup<TStep>, { readonly kind: 'none' }>>();
  return delivery => {
    if (delivery === null) return { kind: 'none' };
    const cached = cache.get(delivery.key);
    if (cached !== undefined) return cached;
    let result: Exclude<VanillaContentLookup<TStep>, { readonly kind: 'none' }>;
    if (registry === undefined) {
      result = { kind: 'failure', reason: 'registration-missing' };
    } else if (registry === null || typeof registry !== 'object') {
      result = { kind: 'failure', reason: 'registration-incompatible' };
    } else {
      const registrationEntry = ownDescriptorValue(registry, delivery.key);
      if (registrationEntry.kind === 'missing') {
        result = { kind: 'failure', reason: 'registration-missing' };
      } else if (
        registrationEntry.kind !== 'data'
        || registrationEntry.value === null
        || typeof registrationEntry.value !== 'object'
      ) {
        result = { kind: 'failure', reason: 'registration-incompatible' };
      } else {
        const registration = registrationEntry.value;
        const schemaVersion = ownDescriptorValue(registration, 'schemaVersion');
        if (
          schemaVersion.kind !== 'data'
          || schemaVersion.value !== CONTENT_REGISTRATION_SCHEMA_VERSION
        ) {
          result = { kind: 'failure', reason: 'registration-incompatible' };
        } else {
          const adapter = ownDescriptorValue(registration, 'adapter');
          if (adapter.kind !== 'data' || adapter.value !== 'vanilla') {
            result = { kind: 'failure', reason: 'registration-incompatible' };
          } else {
            const slotsEntry = ownDescriptorValue(registration, 'slots');
            if (
              slotsEntry.kind !== 'data'
              || slotsEntry.value === null
              || typeof slotsEntry.value !== 'object'
            ) {
              result = { kind: 'failure', reason: 'registration-incompatible' };
            } else {
              const slots: Partial<
                Record<ContentSlot, VanillaWorkflowContentRenderer<TStep>>
              > = {};
              let failedReflection = false;
              for (const slot of CONTENT_SLOT_ORDER) {
                const entry = ownDescriptorValue(slotsEntry.value, slot);
                if (entry.kind === 'error') {
                  failedReflection = true;
                  break;
                }
                if (entry.kind === 'data' && typeof entry.value === 'function') {
                  slots[slot] = entry.value as VanillaWorkflowContentRenderer<TStep>;
                }
              }
              const observerEntry = failedReflection
                ? { kind: 'missing' } as const
                : ownDescriptorValue(registration, 'onLifecycle');
              if (
                failedReflection
                || Object.keys(slots).length === 0
                || observerEntry.kind === 'error'
              ) {
                result = { kind: 'failure', reason: 'registration-incompatible' };
              } else {
                const observer = observerEntry.kind === 'data'
                  && typeof observerEntry.value === 'function'
                  ? observerEntry.value as (signal: ContentLifecycleSignal<TStep>) => unknown
                  : undefined;
                result = {
                  kind: 'ready',
                  registration: registration as VanillaWorkflowContentRegistration<TStep>,
                  slots: Object.freeze(slots),
                  ...(observer === undefined ? {} : { observer }),
                };
              }
            }
          }
        }
      }
    }
    cache.set(delivery.key, result);
    return result;
  };
};

const fallbackLabel = (node: WorkflowRendererNode): string => {
  if (node.visualLabel.trim().length > 0) return node.visualLabel;
  if (node.accessibleName.trim().length > 0) return node.accessibleName;
  return 'Workflow step';
};

export interface VanillaWorkflowProjection {
  readonly theme: ResolvedDesignerTheme;
  readonly canvasStyle: Readonly<Record<string, string | number>>;
  readonly nodeContentStyles: DesignerThemeNodeContentStyles;
  readonly nodes: readonly Readonly<{
    readonly id: string;
    readonly label: string;
    readonly classification: WorkflowRendererNode['classification'];
    readonly shape?: WorkflowRendererNode['shape'];
    readonly bounds: WorkflowRendererNode['bounds'];
    readonly ports: readonly Readonly<{
      readonly id: string;
      readonly style: Readonly<Record<string, string | number>>;
      readonly form?: ResolvedConnectionAppearance['sourceHandle']['form'];
    }>[];
    readonly selected: boolean;
    readonly focused: boolean;
    readonly style: Readonly<Record<string, unknown>>;
    readonly resizeHandleStyle: Readonly<Record<string, string | number>>;
  }>[];
  readonly routes: readonly Readonly<{
    readonly id: string;
    readonly label: string;
    readonly sourcePortId: string;
    readonly targetPortId: string;
    readonly selected: boolean;
    readonly focused: boolean;
    readonly pathForm: ResolvedConnectionAppearance['edge']['path'];
    readonly strokeForm: ResolvedConnectionAppearance['edge']['stroke'];
    readonly markerForm: ResolvedConnectionAppearance['marker']['form'];
    readonly markerPlacement: ResolvedConnectionAppearance['marker']['placement'];
    readonly markerStyle: DesignerThemeConnectionMarkerStyle;
    readonly style: Readonly<Record<string, unknown>>;
    readonly labelStyle: Readonly<Record<string, string | number>>;
    readonly labelBackgroundColor: DesignerThemePaint;
  }>[];
  readonly diagnosticMarkers: WorkflowRendererScene['diagnosticMarkers'];
}

type DesignerThemePaint = string | number;

const projectThemeStyles = (theme: ResolvedDesignerTheme) => {
  const tokens = theme.tokens;
  /**
   * ⛔ Authored style regions overlay the token-derived base, and are overlaid in turn by the
   * matched connectivity appearance, per-node presentation style and interaction state. A theme
   * that authors no region resolves to the frozen empty record, so this is a provable no-op for
   * every profile written before `styles` reached the renderer.
   */
  const region = projectDesignerThemeStyleRegion;
  const typography = {
    fontFamily: tokens['typography.fontFamily'],
    fontSize: tokens['typography.fontSize'],
    fontWeight: tokens['typography.fontWeight'],
    lineHeight: tokens['typography.lineHeight'],
  };
  return {
    nodeContent: projectDesignerThemeNodeContentStyles(theme),
    selection: projectDesignerThemeOutline(theme, 'selection'),
    focus: projectDesignerThemeOutline(theme, 'focus'),
    canvas: {
      ...typography,
      color: tokens['node.title.text'],
      backgroundColor: tokens['canvas.background'],
      ...region(theme, 'canvas'),
      ...projectDesignerThemeCanvasGrid(theme),
    },
    node: {
      ...typography,
      color: tokens['node.title.text'],
      backgroundColor: tokens['node.background'],
      borderColor: tokens['node.border'],
      borderStyle: 'solid',
      borderWidth: 1,
      borderRadius: tokens['node.radius'],
      boxShadow: `0 4px 12px ${tokens['node.shadow']}`,
      ...region(theme, 'node'),
    },
    route: {
      fill: 'none',
      stroke: tokens['connection.stroke'],
      strokeWidth: tokens['connection.strokeWidth'],
      ...region(theme, 'connection', 'fill'),
    },
    label: {
      ...typography,
      fill: tokens['connection.label.text'],
      ...region(theme, 'connectionLabel', 'fill'),
    },
    port: {
      backgroundColor: tokens['handle.background'],
      borderColor: tokens['handle.border'],
      borderStyle: 'solid',
      borderWidth: 1,
      ...region(theme, 'nodePort'),
    },
    resizeHandle: {
      backgroundColor: tokens['resize.handle.background'],
      borderColor: tokens['resize.handle.border'],
      borderStyle: 'solid',
      borderWidth: 1,
      ...region(theme, 'nodeResizeHandle'),
    },
  } as const;
};

const CONNECTION_STROKE_DASHARRAY: Readonly<
  Record<ResolvedConnectionAppearance['edge']['stroke'], string>
> = Object.freeze({
  solid: 'none',
  dashed: '6 4',
  dotted: '1 4',
  'dash-dot': '8 4 2 4',
});

const connectionRouteStyle = (
  appearance: ResolvedConnectionAppearance,
): Readonly<Record<string, string | number>> => ({
  stroke: appearance.color,
  strokeDasharray: CONNECTION_STROKE_DASHARRAY[appearance.edge.stroke],
});

const connectionHandleStyle = (
  appearance: ResolvedConnectionAppearance,
  endpoint: 'source' | 'target',
): Readonly<Record<string, string | number>> => {
  const form = endpoint === 'source'
    ? appearance.sourceHandle.form
    : appearance.targetHandle.form;
  const common = {
    backgroundColor: appearance.color,
    borderColor: appearance.color,
  };
  if (form === 'circle') return { ...common, borderRadius: '50%' };
  if (form === 'square') return { ...common, borderRadius: 0 };
  if (form === 'diamond') {
    return { ...common, borderRadius: 0, clipPath: 'polygon(50% 0,100% 50%,50% 100%,0 50%)' };
  }
  if (form === 'pill') return { ...common, borderRadius: '999px', width: 16, height: 8 };
  return { ...common, borderRadius: 0, clipPath: 'polygon(0 0,100% 50%,0 100%)' };
};

const routePortKey = (
  workflowPath: readonly string[],
  nodeId: string,
  portId: string,
): string => JSON.stringify([workflowPath, nodeId, portId]);
const interactionStyle = (
  styles: DesignerThemeInteractionStyles,
  selected: boolean,
  focused: boolean,
): Readonly<Record<string, string | number>> => {
  return focused ? styles.focus : selected ? styles.selection : {};
};

const routeInteractionStyle = (
  theme: ResolvedDesignerTheme,
  styles: DesignerThemeInteractionStyles,
  selected: boolean,
  focused: boolean,
): Readonly<Record<string, string | number>> => {
  if (focused) {
    return {
      strokeWidth: theme.tokens['connection.strokeWidth'] + 2,
      ...styles.focus,
    };
  }
  return selected
    ? { strokeWidth: theme.tokens['connection.strokeWidth'] + 1, ...styles.selection }
    : {};
};

interface VanillaThemeStyles {
  nodeContent: DesignerThemeNodeContentStyles;
  selection: DesignerThemeInteractionStyles['selection'];
  focus: DesignerThemeInteractionStyles['focus'];
  canvas: Readonly<Record<string, string | number>>;
  node: Readonly<Record<string, string | number>>;
  route: Readonly<Record<string, string | number>>;
  label: Readonly<Record<string, string | number>>;
  port: Readonly<Record<string, string | number>>;
  resizeHandle: Readonly<Record<string, string | number>>;
}
type ProjectionSnapshot = ((input: unknown, owner?: object, scope?: 'topology' | 'geometry') => string | undefined) & Pick<
  RendererProjectionSnapshot, 'beginFrame' | 'finishFrame' | 'clear'
>;

// A node/route can own a visual, topology and geometry tuple in the same frame.
// Keep their owner slots separate while sharing the exact Core snapshot engine.
const createProjectionSnapshot = (): ProjectionSnapshot => {
  const projection = createRendererProjectionSnapshot();
  const topology = createRendererProjectionSnapshot();
  const geometry = createRendererProjectionSnapshot();
  const snapshots = [projection, topology, geometry];
  return Object.assign((input: unknown, owner?: object, scope?: 'topology' | 'geometry') =>
    (scope === 'topology' ? topology : scope === 'geometry' ? geometry : projection)(input, owner), {
    beginFrame: (): void => { for (const snapshot of snapshots) snapshot.beginFrame(); },
    finishFrame: (): void => { for (const snapshot of snapshots) snapshot.finishFrame(); },
    clear: (): void => { for (const snapshot of snapshots) snapshot.clear(); },
  });
};


type CachedVanillaNodeProjection = {
  -readonly [TKey in keyof VanillaWorkflowProjection['nodes'][number]]: VanillaWorkflowProjection['nodes'][number][TKey];
};

interface VanillaProjectionCache { readonly snapshot: ProjectionSnapshot; themeStyles?: VanillaThemeStyles;
portStyles?: Map<string, Readonly<{ form: ResolvedConnectionAppearance['sourceHandle']['form']; style: Readonly<Record<string, string | number>> }>>;
nodes: Map<string, { key: string; source: WorkflowStep; value: CachedVanillaNodeProjection }>;
routes: Map<string, { key: string; value: VanillaWorkflowProjection['routes'][number] }>; }

/** Pure standards-DOM logical projection; rendering the result remains optional. */
const projectVanillaScene = (
  scene: WorkflowRendererScene,
  cache?: VanillaProjectionCache,
): VanillaWorkflowProjection => {
  const qaStarted = qaProjectionObserver === undefined ? -1 : performance.now();
  const scopedNodeIds = workflowRendererUsesScopedIds(scene.nodes);
  const scopedRouteIds = workflowRendererUsesScopedIds(scene.routes);
  const themeStyles = cache?.themeStyles ?? projectThemeStyles(scene.theme);
  const portStyles = cache?.portStyles ?? new Map<string, Readonly<{
    readonly form: ResolvedConnectionAppearance['sourceHandle']['form'];
    readonly style: Readonly<Record<string, string | number>>;
  }>>();
  if (cache?.portStyles === undefined) {
  for (const route of scene.routes) {
    portStyles.set(
      routePortKey(route.source.workflowPath, route.source.id, route.sourcePortId),
      {
        form: route.connectionAppearance.sourceHandle.form,
        style: { ...themeStyles.port, ...connectionHandleStyle(route.connectionAppearance, 'source') },
      },
    );
    portStyles.set(
      routePortKey(route.target.workflowPath, route.target.id, route.targetPortId),
      {
        form: route.connectionAppearance.targetHandle.form,
        style: { ...themeStyles.port, ...connectionHandleStyle(route.connectionAppearance, 'target') },
      },
    );
  }
  }
  if (cache !== undefined) { cache.themeStyles = themeStyles; cache.portStyles = portStyles; }
  const nextNodes: VanillaProjectionCache['nodes'] = new Map();
  const nextRoutes: VanillaProjectionCache['routes'] = new Map();

  const projection: VanillaWorkflowProjection = {
    theme: scene.theme,
    canvasStyle: themeStyles.canvas,
    nodeContentStyles: themeStyles.nodeContent,
    nodes: scene.nodes.map(node => {
      const selected = scene.selection.nodes.some(candidate =>
        isWorkflowRendererIdentity(candidate, 'node', node.workflowPath, node.id));
      const focused = scene.selection.focus !== undefined
        && isWorkflowRendererIdentity(scene.selection.focus, 'node', node.workflowPath, node.id);
      const id = projectWorkflowRendererId(scopedNodeIds, node.workflowPath, node.id);
      const key = cache?.snapshot([node.bounds, node.shape, node.ports, node.style, fallbackLabel(node), selected, focused], node);
      const previous = cache?.nodes.get(id);
      if (key !== undefined && previous?.key === key && previous.source === node.sourceStep) {
        // Intrinsic DOM equality does not freeze the public aliases at an older compile.
        previous.value.classification = node.classification;
        previous.value.bounds = node.bounds;
        if (node.shape !== undefined) previous.value.shape = node.shape;
        nextNodes.set(id, previous);
        return previous.value;
      }
      const value = {
        id: projectWorkflowRendererId(scopedNodeIds, node.workflowPath, node.id),
        label: fallbackLabel(node),
        classification: node.classification,
        ...(node.shape === undefined ? {} : { shape: node.shape }),
        bounds: node.bounds,
        ports: node.ports.map(port => {
          const connectionPort = portStyles.get(routePortKey(node.workflowPath, node.id, port.id));
          return {
            id: port.id,
            ...(connectionPort === undefined ? {} : { form: connectionPort.form }),
            style: connectionPort?.style ?? themeStyles.port,
          };
        }),
        selected,
        focused,
        style: {
          ...themeStyles.node,
          ...node.style,
          ...interactionStyle(themeStyles, selected, focused),
        },
        resizeHandleStyle: themeStyles.resizeHandle,
      };
      if (key !== undefined) nextNodes.set(id, { key, source: node.sourceStep, value });
      return value;
    }),
    routes: scene.routes.map(route => {
      const selected = scene.selection.routes.some(candidate =>
        isWorkflowRendererIdentity(candidate, 'route', route.workflowPath, route.id));
      const focused = scene.selection.focus !== undefined
        && isWorkflowRendererIdentity(scene.selection.focus, 'route', route.workflowPath, route.id);
      const id = projectWorkflowRendererId(scopedRouteIds, route.workflowPath, route.id);
      const key = cache?.snapshot([route.visualLabel, route.sourcePortId, route.targetPortId, selected, focused, route.connectionAppearance, route.style], route);
      const previous = cache?.routes.get(id);
      if (key !== undefined && previous?.key === key) { nextRoutes.set(id, previous); return previous.value; }
      const value = {
        id: projectWorkflowRendererId(scopedRouteIds, route.workflowPath, route.id),
        label: route.visualLabel,
        sourcePortId: route.sourcePortId,
        targetPortId: route.targetPortId,
        selected,
        focused,
        pathForm: route.connectionAppearance.edge.path,
        strokeForm: route.connectionAppearance.edge.stroke,
        markerForm: route.connectionAppearance.marker.form,
        markerPlacement: route.connectionAppearance.marker.placement,
        markerStyle: projectDesignerThemeConnectionMarker(scene.theme, route),
        style: {
          ...themeStyles.route,
          ...route.style,
          ...connectionRouteStyle(route.connectionAppearance),
          ...routeInteractionStyle(scene.theme, themeStyles, selected, focused),
        },
        labelStyle: themeStyles.label,
        labelBackgroundColor: scene.theme.tokens['connection.label.background'],
      };
      if (key !== undefined) nextRoutes.set(id, { key, value });
      return value;
    }),
    diagnosticMarkers: scene.diagnosticMarkers,
  };
  if (cache !== undefined) { cache.nodes = nextNodes; cache.routes = nextRoutes; }
  if (qaProjectionObserver !== undefined) qaProjectionObserver(performance.now() - qaStarted);
  return projection;
};

export const projectWorkflowSceneToVanilla = (scene: WorkflowRendererScene): VanillaWorkflowProjection => projectVanillaScene(scene);

const domId = (kind: 'node' | 'route', projectedId: string): string =>
  `hexasync-${kind}-${encodeURIComponent(projectedId)}`;

const connectionPath = (
  points: readonly Readonly<{ readonly x: number; readonly y: number }>[],
  form: ResolvedConnectionAppearance['edge']['path'],
): string => {
  const first = points[0];
  const last = points.at(-1);
  if (first === undefined || last === undefined) return '';
  if (form === 'straight') return `M ${first.x} ${first.y} L ${last.x} ${last.y}`;
  if (form === 'bezier') {
    const controlX = (first.x + last.x) / 2;
    return `M ${first.x} ${first.y} C ${controlX} ${first.y} ${controlX} ${last.y} ${last.x} ${last.y}`;
  }
  if (form === 'smooth-step') {
    return points.slice(1).reduce((path, point, index) => {
      const previous = points[index]!;
      const controlX = (previous.x + point.x) / 2;
      return `${path} C ${controlX} ${previous.y} ${controlX} ${point.y} ${point.x} ${point.y}`;
    }, `M ${first.x} ${first.y}`);
  }
  if (form === 'rounded-orthogonal' && points.length > 2) {
    let path = `M ${first.x} ${first.y}`;
    for (let index = 1; index < points.length - 1; index += 1) {
      const previous = points[index - 1]!;
      const corner = points[index]!;
      const next = points[index + 1]!;
      const beforeDistance = Math.hypot(corner.x - previous.x, corner.y - previous.y);
      const afterDistance = Math.hypot(next.x - corner.x, next.y - corner.y);
      const radius = Math.min(8, beforeDistance / 2, afterDistance / 2);
      const before = {
        x: corner.x + (previous.x - corner.x) * radius / beforeDistance,
        y: corner.y + (previous.y - corner.y) * radius / beforeDistance,
      };
      const after = {
        x: corner.x + (next.x - corner.x) * radius / afterDistance,
        y: corner.y + (next.y - corner.y) * radius / afterDistance,
      };
      path += ` L ${before.x} ${before.y} Q ${corner.x} ${corner.y} ${after.x} ${after.y}`;
    }
    return `${path} L ${last.x} ${last.y}`;
  }
  return points.slice(1).reduce(
    (path, point) => `${path} L ${point.x} ${point.y}`,
    `M ${first.x} ${first.y}`,
  );
};

const findDesignNode = (
  design: WorkflowDesign,
  sceneNode: WorkflowRendererNode,
): readonly [string, NodeDesign] | undefined => Object.entries(design.nodes).find(([, node]) =>
  node.nodeId === sceneNode.id
  && node.workflowPath.length === sceneNode.workflowPath.length
  && node.workflowPath.every((segment, index) => segment === sceneNode.workflowPath[index]));

const withNodeDesign = (
  design: WorkflowDesign,
  sceneNode: WorkflowRendererNode,
  update: Readonly<{
    readonly position?: Readonly<{ readonly x: number; readonly y: number }>;
    readonly size?: Readonly<{ readonly width: number; readonly height: number }>;
  }>,
): WorkflowDesign | undefined => {
  const entry = findDesignNode(design, sceneNode);
  if (entry === undefined) {
    if (
      update.size === undefined
      || Object.prototype.hasOwnProperty.call(design.nodes, sceneNode.id)
    ) return undefined;
    return {
      schemaVersion: design.schemaVersion,
      workflowPath: design.workflowPath,
      edges: {},
      nodes: {
        [sceneNode.id]: {
          workflowPath: sceneNode.workflowPath,
          nodeId: sceneNode.id,
          ...(update.position === undefined ? {} : { position: update.position }),
          size: update.size,
        },
      },
    };
  }
  const [key, node] = entry;
  return {
    schemaVersion: design.schemaVersion,
    workflowPath: design.workflowPath,
    edges: {},
    nodes: {
      [key]: {
        ...node,
        ...(update.position === undefined ? {} : { position: update.position }),
        ...(update.size === undefined ? {} : { size: update.size }),
      },
    },
  };
};

const isSafePaint = isDesignerThemePaint;
const isSafeFontFamily = (value: string): boolean =>
  /^[\w "',.-]+$/.test(value) && !/(?:url|var|expression)\s*\(/i.test(value);
const isSafeShadow = (value: string): boolean => {
  if (value === 'none') return true;
  const match = /^([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)(px)? ([+-]?\d+(?:\.\d+)?(?:e[+-]?\d+)?)(px)? (\d+(?:\.\d+)?(?:e[+-]?\d+)?)px (.+)$/.exec(value);
  if (match === null) return false;
  const offsetX = Number(match[1]);
  const offsetY = Number(match[3]);
  const blur = Number(match[5]);
  return Number.isFinite(offsetX)
    && Number.isFinite(offsetY)
    && Number.isFinite(blur)
    && (match[2] === 'px' || offsetX === 0)
    && (match[4] === 'px' || offsetY === 0)
    && match[6] !== undefined
    && isSafePaint(match[6]);
};

const isSafeNodeLength = (value: unknown, positive: boolean): value is string | number => {
  const numeric = typeof value === 'number'
    ? value
    : typeof value === 'string' && /^\d+(?:\.\d+)?(?:e[+-]?\d+)?px$/.test(value)
      ? Number(value.slice(0, -2))
      : NaN;
  return Number.isFinite(numeric) && (positive ? numeric > 0 : numeric >= 0);
};

type NodeStyleValueKind =
  | 'paint'
  | 'length'
  | 'number'
  | 'borderStyle'
  | 'fontFamily'
  | 'fontStyle'
  | 'fontWeight'
  | 'shadow'
  | 'strokeDashArray'
  | 'strokeLineCap'
  | 'strokeLineJoin'
  | 'textDecoration'
  | 'textTransform';
const NODE_STYLE_PROPERTIES: Readonly<Record<string, readonly [string, NodeStyleValueKind]>> =
  Object.freeze({
    backgroundColor: ['background-color', 'paint'],
    borderColor: ['border-color', 'paint'],
    borderRadius: ['border-radius', 'length'],
    borderWidth: ['border-width', 'length'],
    borderStyle: ['border-style', 'borderStyle'],
    boxShadow: ['box-shadow', 'shadow'],
    color: ['color', 'paint'],
    fontFamily: ['font-family', 'fontFamily'],
    fontSize: ['font-size', 'length'],
    fontStyle: ['font-style', 'fontStyle'],
    fontWeight: ['font-weight', 'fontWeight'],
    lineHeight: ['line-height', 'number'],
    opacity: ['opacity', 'number'],
    outlineColor: ['outline-color', 'paint'],
    outlineStyle: ['outline-style', 'borderStyle'],
    outlineWidth: ['outline-width', 'length'],
    stroke: ['stroke', 'paint'],
    strokeWidth: ['stroke-width', 'number'],
    strokeDasharray: ['stroke-dasharray', 'strokeDashArray'],
    strokeLinecap: ['stroke-linecap', 'strokeLineCap'],
    strokeLinejoin: ['stroke-linejoin', 'strokeLineJoin'],
    textDecoration: ['text-decoration', 'textDecoration'],
    textTransform: ['text-transform', 'textTransform'],
  });

const setNodeStyle = (
  element: HTMLElement,
  style: Readonly<Record<string, unknown>> | undefined,
): void => {
  if (style === undefined) return;
  for (const [key, value] of Object.entries(style)) {
    const target = NODE_STYLE_PROPERTIES[key];
    if (target === undefined) continue;
    if (target[1] === 'length' && isSafeNodeLength(value, key === 'fontSize')) {
      element.style.setProperty(target[0], typeof value === 'number' ? `${value}px` : value);
    } else if (
      target[1] === 'number'
      && typeof value === 'number'
      && Number.isFinite(value)
      && (key === 'opacity'
        ? value >= 0 && value <= 1
        : key === 'strokeWidth' ? value >= 0 : value > 0)
    ) {
      element.style.setProperty(target[0], String(value));
    } else if (target[1] === 'paint' && typeof value === 'string' && isSafePaint(value)) {
      element.style.setProperty(target[0], value);
    } else if (
      target[1] === 'borderStyle'
      && typeof value === 'string'
      && /^(?:none|solid|dashed|dotted|double)$/.test(value)
    ) {
      element.style.setProperty(target[0], value);
    } else if (target[1] === 'fontFamily' && typeof value === 'string' && isSafeFontFamily(value)) {
      element.style.setProperty(target[0], value);
    } else if (
      target[1] === 'fontStyle'
      && typeof value === 'string'
      && /^(?:normal|italic|oblique)$/.test(value)
    ) {
      element.style.setProperty(target[0], value);
    } else if (
      target[1] === 'fontWeight'
      && (
        (typeof value === 'number' && Number.isFinite(value) && value >= 1 && value <= 1000)
        || (typeof value === 'string' && /^(?:normal|bold|bolder|lighter)$/.test(value))
      )
    ) {
      element.style.setProperty(target[0], String(value));
    } else if (
      target[1] === 'strokeDashArray'
      && typeof value === 'string'
      && isDesignerThemeDashArray(value)
    ) {
      element.style.setProperty(target[0], value);
    } else if (
      target[1] === 'strokeLineCap'
      && typeof value === 'string'
      && /^(?:butt|round|square)$/.test(value)
    ) {
      element.style.setProperty(target[0], value);
    } else if (
      target[1] === 'strokeLineJoin'
      && typeof value === 'string'
      && /^(?:miter|round|bevel)$/.test(value)
    ) {
      element.style.setProperty(target[0], value);
    } else if (
      target[1] === 'textDecoration'
      && typeof value === 'string'
      && /^(?:none|underline|overline|line-through)$/.test(value)
    ) {
      element.style.setProperty(target[0], value);
    } else if (
      target[1] === 'textTransform'
      && typeof value === 'string'
      && /^(?:none|capitalize|uppercase|lowercase)$/.test(value)
    ) {
      element.style.setProperty(target[0], value);
    } else if (target[1] === 'shadow' && typeof value === 'string' && isSafeShadow(value)) {
      element.style.setProperty(target[0], value);
    }
  }
};

const setCanvasStyle = (
  root: HTMLElement,
  style: Readonly<Record<string, string | number>>,
): void => {
  const background = style.backgroundColor;
  const color = style.color;
  const fontFamily = style.fontFamily;
  if (typeof background === 'string' && isSafePaint(background)) {
    root.style.backgroundColor = background;
  }
  // The shared composer consumes validated paints; authored strings cannot inject a gradient.
  if (typeof style.backgroundImage === 'string') root.style.backgroundImage = style.backgroundImage;
  if (typeof style.backgroundSize === 'string') root.style.backgroundSize = style.backgroundSize;
  if (typeof color === 'string' && isSafePaint(color)) root.style.color = color;
  if (typeof fontFamily === 'string' && isSafeFontFamily(fontFamily)) {
    root.style.fontFamily = fontFamily;
  }
  if (typeof style.fontSize === 'number' && Number.isFinite(style.fontSize)) {
    root.style.fontSize = `${style.fontSize}px`;
  }
  if (typeof style.fontWeight === 'number' && Number.isFinite(style.fontWeight)) {
    root.style.fontWeight = String(style.fontWeight);
  }
  if (typeof style.lineHeight === 'number' && Number.isFinite(style.lineHeight)) {
    root.style.lineHeight = String(style.lineHeight);
  }
};
const routeDashArray = (
  style: Readonly<Record<string, unknown>> | undefined,
): string | undefined => {
  if (
    typeof style?.strokeDasharray === 'string'
    && isDesignerThemeDashArray(style.strokeDasharray)
  ) {
    return style.strokeDasharray;
  }
  return style?.dashed === true ? '6 4' : undefined;
};

const safeRouteStyle = (
  style: Readonly<Record<string, unknown>> | undefined,
): Readonly<Record<string, string | number>> => {
  if (style === undefined) return {};
  const result: Record<string, string | number> = {};
  if (typeof style.fill === 'string' && isSafePaint(style.fill)) result.fill = style.fill;
  if (typeof style.stroke === 'string' && isSafePaint(style.stroke)) result.stroke = style.stroke;
  if (typeof style.outlineColor === 'string' && isSafePaint(style.outlineColor)) {
    result.outlineColor = style.outlineColor;
  }
  if (typeof style.outlineStyle === 'string' && /^(?:none|solid|dashed|dotted|double)$/.test(style.outlineStyle)) {
    result.outlineStyle = style.outlineStyle;
  }
  if (isSafeNodeLength(style.outlineWidth, false)) result.outlineWidth = style.outlineWidth;
  if (typeof style.strokeWidth === 'number' && Number.isFinite(style.strokeWidth) && style.strokeWidth > 0) {
    result.strokeWidth = style.strokeWidth;
  }
  if (
    typeof style.opacity === 'number'
    && Number.isFinite(style.opacity)
    && style.opacity >= 0
    && style.opacity <= 1
  ) {
    result.opacity = style.opacity;
  }
  if (typeof style.strokeLinecap === 'string' && /^(?:butt|round|square)$/.test(style.strokeLinecap)) {
    result.strokeLinecap = style.strokeLinecap;
  }
  if (typeof style.strokeLinejoin === 'string' && /^(?:miter|round|bevel)$/.test(style.strokeLinejoin)) {
    result.strokeLinejoin = style.strokeLinejoin;
  }
  const dashArray = routeDashArray(style);
  if (dashArray !== undefined) result.strokeDasharray = dashArray;
  return result;
};

const setRouteStyle = (element: SVGPathElement, style: Readonly<Record<string, unknown>> | undefined): void => {
  const safe = safeRouteStyle(style);
  element.setAttribute('fill', typeof safe.fill === 'string' ? safe.fill : 'none');
  element.setAttribute('stroke', typeof safe.stroke === 'string' ? safe.stroke : 'currentColor');
  if (safe.strokeWidth !== undefined) element.setAttribute('stroke-width', String(safe.strokeWidth));
  if (safe.opacity !== undefined) element.setAttribute('opacity', String(safe.opacity));
  if (safe.strokeLinecap !== undefined) {
    element.setAttribute('stroke-linecap', String(safe.strokeLinecap));
  }
  if (safe.strokeLinejoin !== undefined) {
    element.setAttribute('stroke-linejoin', String(safe.strokeLinejoin));
  }
  if (safe.strokeDasharray !== undefined) {
    element.setAttribute('stroke-dasharray', String(safe.strokeDasharray));
  }
  if (safe.outlineColor !== undefined) element.style.outlineColor = String(safe.outlineColor);
  if (safe.outlineStyle !== undefined) element.style.outlineStyle = String(safe.outlineStyle);
  if (safe.outlineWidth !== undefined) {
    element.style.outlineWidth = typeof safe.outlineWidth === 'number'
      ? `${safe.outlineWidth}px` : safe.outlineWidth;
  }
};

const appendRouteMarker = (
  documentValue: Document,
  definitions: SVGDefsElement,
  route: VanillaWorkflowProjection['routes'][number],
): string | undefined => {
  const markerForm = route.markerForm;
  if (markerForm === 'none') return undefined;
  const markerId = `hexasync-route-marker-${encodeURIComponent(route.id)}`;
  const marker = documentValue.createElementNS(SVG_NAMESPACE, 'marker');
  marker.id = markerId;
  marker.dataset.hexasyncRouteMarker = route.id;
  marker.dataset.markerForm = markerForm;
  marker.setAttribute('viewBox', '-10 -6 10 12');
  marker.setAttribute('refX', '0');
  marker.setAttribute('refY', '0');
  marker.setAttribute('markerWidth', '10');
  marker.setAttribute('markerHeight', '12');
  marker.setAttribute('orient', 'auto-start-reverse');
  const { fill, stroke, strokeWidth, opacity } = route.markerStyle;
  if (strokeWidth !== undefined) marker.setAttribute('overflow', 'visible');
  const color = isSafePaint(fill) ? fill : 'currentColor';
  const strokeColor = isSafePaint(stroke) ? stroke : 'currentColor';
  if (markerForm === 'circle') {
    const circle = documentValue.createElementNS(SVG_NAMESPACE, 'circle');
    circle.setAttribute('cx', '-5');
    circle.setAttribute('cy', '0');
    circle.setAttribute('r', '5');
    circle.setAttribute('fill', color);
    circle.setAttribute('stroke', strokeColor);
    if (strokeWidth !== undefined) {
      circle.setAttribute('stroke-width', String(strokeWidth));
      circle.setAttribute('vector-effect', 'non-scaling-stroke');
    }
    if (opacity !== undefined) circle.setAttribute('opacity', String(opacity));
    marker.append(circle);
  } else {
    const shape = documentValue.createElementNS(SVG_NAMESPACE, 'path');
    const pathByForm: Readonly<Record<Exclude<typeof markerForm, 'circle' | 'none'>, string>> = {
      'closed-triangle': 'M -10 -5 L 0 0 L -10 5 Z',
      'open-chevron': 'M -10 -5 L 0 0 L -10 5',
      diamond: 'M 0 0 L -5 -5 L -10 0 L -5 5 Z',
      bar: 'M 0 -6 L 0 6',
    };
    shape.setAttribute('d', pathByForm[markerForm]);
    shape.setAttribute(
      'fill',
      markerForm === 'closed-triangle' || markerForm === 'diamond' ? color : 'none',
    );
    shape.setAttribute('stroke', strokeColor);
    shape.setAttribute('stroke-width', String(strokeWidth ?? 2));
    if (strokeWidth !== undefined) shape.setAttribute('vector-effect', 'non-scaling-stroke');
    if (opacity !== undefined) shape.setAttribute('opacity', String(opacity));
    marker.append(shape);
  }
  definitions.append(marker);
  return markerId;
};

const isNode = (value: unknown): value is Node => value !== null
  && typeof value === 'object'
  && typeof (value as Readonly<{ readonly nodeType?: unknown }>).nodeType === 'number'
  && typeof (value as Readonly<{ readonly cloneNode?: unknown }>).cloneNode === 'function';

const disposableFrom = (value: unknown): VanillaWorkflowRendererDisposable | undefined => {
  if (value === null || typeof value !== 'object' || !owns(value, 'dispose')) return undefined;
  const descriptor = Object.getOwnPropertyDescriptor(value, 'dispose');
  if (descriptor === undefined || !('value' in descriptor) || typeof descriptor.value !== 'function') {
    return undefined;
  }
  return {
    dispose: () => {
      Reflect.apply(descriptor.value as (...arguments_: never[]) => unknown, value, []);
    },
  };
};
const disposeVanillaContent = <TStep extends WorkflowStep>(
  commit: VanillaContentCommit<TStep>,
): void => {
  if (commit.disposable === undefined) return;
  try {
    commit.disposable.dispose();
  } catch {
    // Disposal continues independently for every host-owned slot resource.
  }
};

const notifyVanillaLifecycle = <TStep extends WorkflowStep>(
  commit: VanillaContentCommit<TStep>,
  phase: ContentLifecycleSignal<TStep>['phase'],
): void => {
  if (commit.observer === undefined) return;
  const signal = Object.freeze({
    schemaVersion: CONTENT_LIFECYCLE_SCHEMA_VERSION,
    phase,
    key: commit.key,
    slot: commit.slot,
    context: commit.context,
  }) satisfies ContentLifecycleSignal;
  try {
    commit.observer(signal);
  } catch {
    // Host lifecycle observers cannot invalidate a successfully committed slot.
  }
};

const sameVanillaContentImplementation = <TStep extends WorkflowStep>(
  previous: VanillaContentCommit<TStep>,
  next: VanillaContentCommit<TStep>,
): boolean => previous.nodeId === next.nodeId
  && previous.registration === next.registration
  && previous.key === next.key
  && previous.slot === next.slot
  && previous.implementation === next.implementation
  && previous.observer === next.observer;

const reconcileVanillaContent = <TStep extends WorkflowStep>(
  previous: readonly VanillaContentCommit<TStep>[],
  next: readonly VanillaContentCommit<TStep>[],
): void => {
  const previousById = new Map(previous.map(commit => [commit.id, commit]));
  const nextById = new Map(next.map(commit => [commit.id, commit]));

  for (const oldCommit of previous) {
    const nextCommit = nextById.get(oldCommit.id);
    if (
      nextCommit !== undefined
      && sameVanillaContentImplementation(oldCommit, nextCommit)
    ) {
      continue;
    }
    disposeVanillaContent(oldCommit);
    notifyVanillaLifecycle(oldCommit, 'unmount');
  }

  for (const nextCommit of next) {
    const oldCommit = previousById.get(nextCommit.id);
    if (
      oldCommit === undefined
      || !sameVanillaContentImplementation(oldCommit, nextCommit)
    ) {
      notifyVanillaLifecycle(nextCommit, 'mount');
      continue;
    }
    disposeVanillaContent(oldCommit);
    if (oldCommit.context !== nextCommit.context) {
      notifyVanillaLifecycle(nextCommit, 'update');
    }
  }
};

const unmountVanillaContent = <TStep extends WorkflowStep>(
  commits: readonly VanillaContentCommit<TStep>[],
): void => {
  for (const commit of commits) {
    disposeVanillaContent(commit);
    notifyVanillaLifecycle(commit, 'unmount');
  }
};

const eventName = (kind: WorkflowInteractionKind): string => {
  const names: Readonly<Record<WorkflowInteractionKind, string>> = {
    ready: 'ready',
    nodeClick: 'node-click',
    nodeDoubleClick: 'node-double-click',
    nodeDrag: 'node-drag',
    nodeResize: 'node-resize',
    edgeClick: 'edge-click',
    designChange: 'design-change',
    diagnostic: 'diagnostic',
    error: 'error',
  };
  return `hexasync:workflow:${names[kind]}`;
};

const customEvent = (documentValue: Document, kind: WorkflowInteractionKind, detail: RendererContext): Event => {
  const event = documentValue.createEvent('CustomEvent');
  event.initCustomEvent(eventName(kind), true, false, detail);
  return event;
};

const applyViewport = (root: HTMLElement, viewport: WorkflowDesign['viewport']): void => {
  root.style.transformOrigin = viewport === undefined ? '' : '0 0';
  root.style.transform = viewport === undefined
    ? ''
    : `translate(${-viewport.x * viewport.scale}px, ${-viewport.y * viewport.scale}px) scale(${viewport.scale})`;
};

// Only built-in rendering enters this reconciliation path. Trusted renderers/content keep
// their existing transactional generation and lifecycle contract.
interface BuiltinStructure {
  readonly environment: string;
  readonly nodes: readonly string[];
  readonly routes: readonly string[];
}

const sameBuiltinStructure = (left: BuiltinStructure, right: BuiltinStructure | undefined): boolean =>
  right !== undefined && left.environment === right.environment
  && left.nodes.length === right.nodes.length && left.routes.length === right.routes.length
  && left.nodes.every((key, index) => key === right.nodes[index])
  && left.routes.every((key, index) => key === right.routes[index]);

const builtinStructure = <TStep extends WorkflowStep>(
  options: VanillaWorkflowRendererOptions<TStep>,
  snapshot: VanillaProjectionCache['snapshot'],
): BuiltinStructure | undefined => {
  const availability = options.designer.getInteractionAvailability();
  let valid = true;
  const nodes = options.scene.nodes.map(node => {
    const ports = snapshot(node.ports.map(port => [port.id, port.side]), undefined, 'topology');
    if (ports === undefined) valid = false;
    const key = snapshot([node.workflowPath, node.id, node.shape, ports], node, 'topology');
    if (key === undefined) valid = false;
    return key ?? '';
  });
  const routes = options.scene.routes.map(route => {
    const key = snapshot([route.workflowPath, route.id, route.source, route.target, route.sourcePortId, route.targetPortId, route.connectionAppearance], route, 'topology');
    if (key === undefined) valid = false;
    return key ?? '';
  });
  const environment = snapshot([
    options.scene.theme, options.scene.preferences, availability.nodeDrag.enabled, availability.nodeResize.enabled,
  ]);
  return valid && environment !== undefined ? { environment, nodes, routes } : undefined;
};

const createGeneration = <TStep extends WorkflowStep>(
  documentValue: Document,
  initialOptions: VanillaWorkflowRendererOptions<TStep>,
  previousContentFailures: readonly VanillaContentFailure<TStep>[],
): RenderGeneration<TStep> => {
  let options = initialOptions;
  const availability = options.designer.getInteractionAvailability();
  const projectionCache: VanillaProjectionCache = { nodes: new Map(), routes: new Map(), snapshot: createProjectionSnapshot() };
  const snapshot = projectionCache.snapshot;
  snapshot.beginFrame();
  let projection = projectVanillaScene(options.scene, projectionCache);
  const structure = builtinStructure(options, snapshot);
  const nodeUpdates = new Map<string, (node: WorkflowRendererNode<TStep>, projected: VanillaWorkflowProjection['nodes'][number]) => void>();
  const routeUpdates = new Map<string, (route: WorkflowRendererRoute<TStep>, projected: VanillaWorkflowProjection['routes'][number]) => void>();
  const projectedRoutes = new Map(projection.routes.map(route => [route.id, route]));
  const projectedNodes = new Map(projection.nodes.map(node => [node.id, node]));
  const root = documentValue.createElement('section');
  root.dataset.hexasyncWorkflowRenderer = '';
  root.setAttribute('role', 'application');
  root.setAttribute('aria-label', `${options.workflow.name || options.workflow.id} workflow designer`);
  root.style.position = 'relative';
  root.style.width = '100%';
  root.style.height = '100%';
  root.dataset.hexasyncThemeId = projection.theme.id;
  setCanvasStyle(root, projection.canvasStyle);
  applyViewport(root, options.designer.getCurrentDesign().viewport);

  const svg = documentValue.createElementNS(SVG_NAMESPACE, 'svg');
  svg.dataset.hexasyncRoutes = '';
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', `${options.workflow.name || options.workflow.id} workflow routes`);
  svg.setAttribute('width', '100%');
  svg.setAttribute('height', '100%');
  // Hosts without a definite viewport height must not acquire SVG's default inner clip.
  // The embedding viewport remains responsible for clipping the complete world geometry.
  svg.style.overflow = 'visible';
  const definitions = documentValue.createElementNS(SVG_NAMESPACE, 'defs');
  svg.append(definitions);
  root.append(svg);

  const cleanups: Array<() => void> = [];
  const rendererDisposables: VanillaWorkflowRendererDisposable[] = [];
  const contentCommits: VanillaContentCommit<TStep>[] = [];
  const contentFailures: VanillaContentFailure<TStep>[] = [];
  const previousContentFailuresById = new Map(
    previousContentFailures.map(failure => [failure.id, failure]),
  );
  const lookupContent = createVanillaContentLookup(options.content);
  const contentDiagnostics: DesignerDiagnostic[] = [];
  const contentDiagnosticIds = new Set<string>();
  const hostBusinessActions: readonly ActiveHostBusinessAction<ContentContext<TStep>>[] =
    options.hostRegistration?.isActive() ? options.hostRegistration.getBusinessActions() : [];
  const hostActionRegions: HTMLElement[] = [];
  const revokeHostActions = (
    registration: ActiveHostRegistrationLease<ContentContext<TStep>>,
  ): void => {
    if (options.hostRegistration !== registration) return;
    for (const actionRegion of hostActionRegions) actionRegion.remove();
  };
  let active = true;

  const listen = (target: EventTarget, type: string, listener: EventListener): void => {
    target.addEventListener(type, listener);
    cleanups.push(() => target.removeEventListener(type, listener));
  };

  const emit = (kind: WorkflowInteractionKind, context: RendererContext): void => {
    if (active) root.dispatchEvent(customEvent(documentValue, kind, context));
  };

  const reportError = async (cause: unknown): Promise<void> => {
    if (!active) return;
    const error = new Error('Vanilla workflow renderer callback failed.', { cause });
    const context = createWorkflowInteractionContext('error', {
      workflowPath: options.scene.workflowPath,
      sourceWorkflow: options.workflow,
      error,
    });
    emit('error', context);
    const callback = ownFunction<(value: WorkflowInteractionContextMap['error']) => unknown>(
      options.callbacks,
      'error',
    );
    try {
      await callback?.(context);
    } catch {
      // Error reporting is terminal: a failing error callback must not recurse.
    }
    try {
      await dispatchInteraction(options.handlers, { kind: 'error', context });
    } catch {
      // Error reporting is terminal: a failing error handler must not recurse.
    }
  };

  const dispatchAndNotify = async <TKind extends WorkflowInteractionKind>(
    kind: TKind,
    context: WorkflowInteractionContextMap[TKind],
  ): Promise<void> => {
    if (!active) return;
    emit(kind, context);
    let callbackFailure: unknown;
    const callback = ownFunction<(value: WorkflowInteractionContextMap[TKind]) => unknown>(
      options.callbacks,
      kind,
    );
    try {
      await callback?.(context);
    } catch (cause) {
      callbackFailure = cause;
    }
    try {
      await dispatchInteraction(options.handlers, { kind, context });
    } catch (cause) {
      await reportError(cause);
    }
    if (callbackFailure !== undefined) await reportError(callbackFailure);
  };

  const applyNodeUpdate = (
    sceneNode: WorkflowRendererNode,
    update: Readonly<{
      readonly position?: Readonly<{ readonly x: number; readonly y: number }>;
      readonly size?: Readonly<{ readonly width: number; readonly height: number }>;
    }>,
  ): WorkflowDesign | undefined => {
    const next = withNodeDesign(options.designer.getCurrentDesign(), sceneNode, update);
    return next === undefined ? undefined : applyRendererWorkflowDesign(options.designer, next).design;
  };

  const emitDesignChange = async (designState: WorkflowDesign): Promise<void> => {
    const context = createWorkflowInteractionContext('designChange', {
      workflowPath: options.scene.workflowPath,
      sourceWorkflow: options.workflow,
      designState,
    });
    await dispatchAndNotify('designChange', context);
  };

  const renderTrusted = (
    key: string | undefined,
    context: VanillaWorkflowRendererContext<TStep>,
  ): boolean => {
    if (key === undefined) return false;
    const renderer = ownFunction<VanillaWorkflowRenderer<TStep>>(options.renderers, key);
    if (renderer === undefined) return false;
    const value = renderer(context);
    if (isNode(value)) {
      if (value.parentNode !== context.container) context.container.append(value);
      return true;
    }
    const disposable = disposableFrom(value);
    if (disposable !== undefined) {
      rendererDisposables.push(disposable);
      return true;
    }
    return false;
  };
  const retainContentDiagnostic = (diagnostic: DesignerDiagnostic): void => {
    if (contentDiagnosticIds.has(diagnostic.id)) return;
    contentDiagnosticIds.add(diagnostic.id);
    contentDiagnostics.push(diagnostic);
  };

  const abortContent = (): void => {
    for (const commit of contentCommits.splice(0)) disposeVanillaContent(commit);
  };

  const disposeOwned = (): void => {
    if (!active) return;
    active = false;
    for (const cleanup of cleanups.splice(0)) cleanup();
    for (const disposable of rendererDisposables.splice(0)) {
      try {
        disposable.dispose();
      } catch {
        // Disposal must continue so that every owned resource is released.
      }
    }
    nodeUpdates.clear();
    routeUpdates.clear();
    projectionCache.nodes.clear();
    projectionCache.routes.clear();
    projectionCache.portStyles?.clear();
    delete projectionCache.themeStyles;
    delete projectionCache.portStyles;
    snapshot.clear();
    projectedNodes.clear();
    projectedRoutes.clear();
    root.remove();
  };

  try {

  const scopedRouteIds = workflowRendererUsesScopedIds(options.scene.routes);
  for (const initialRoute of options.scene.routes) {
    let route = initialRoute;
    const projectedId = projectWorkflowRendererId(scopedRouteIds, route.workflowPath, route.id);
    let projectedRoute = projectedRoutes.get(projectedId)!;
    if (projectedRoute === undefined) {
      throw new TypeError(`Missing vanilla route projection '${projectedId}'.`);
    }
    const path = documentValue.createElementNS(SVG_NAMESPACE, 'path');
    path.id = domId('route', projectedId);
    path.dataset.hexasyncRouteId = route.id;
    path.dataset.sourcePortId = route.sourcePortId;
    path.dataset.targetPortId = route.targetPortId;
    const selected = options.scene.selection.routes.some(candidate =>
      isWorkflowRendererIdentity(candidate, 'route', route.workflowPath, route.id));
    const focused = options.scene.selection.focus !== undefined
      && isWorkflowRendererIdentity(options.scene.selection.focus, 'route', route.workflowPath, route.id);
    path.setAttribute('d', connectionPath(route.points, projectedRoute.pathForm));
    path.setAttribute('role', 'link');
    path.setAttribute('aria-label', route.accessibleName);
    path.setAttribute('aria-selected', String(selected));
    path.dataset.focused = String(focused);
    path.setAttribute('tabindex', '0');
    const crossingTreatment = route.crossings.find(crossing =>
      crossing.treatment.edgeId === route.id)?.treatment.mode;
    if (crossingTreatment !== undefined) path.dataset.crossingTreatment = crossingTreatment;
    setRouteStyle(path, projectedRoute.style);
    path.dataset.connectionPath = projectedRoute.pathForm;
    path.dataset.connectionStroke = projectedRoute.strokeForm;
    path.dataset.markerForm = projectedRoute.markerForm;
    path.dataset.markerPlacement = projectedRoute.markerPlacement;
    const markerId = appendRouteMarker(documentValue, definitions, projectedRoute);
    if (markerId !== undefined) {
      if (projectedRoute.markerPlacement === 'start' || projectedRoute.markerPlacement === 'both') {
        path.setAttribute('marker-start', `url(#${encodeURIComponent(markerId)})`);
      }
      if (projectedRoute.markerPlacement === 'end' || projectedRoute.markerPlacement === 'both') {
        path.setAttribute('marker-end', `url(#${encodeURIComponent(markerId)})`);
      }
    }
    const activateRoute = (event: Event): void => {
      const context = createWorkflowInteractionContext('edgeClick', {
        workflowPath: route.workflowPath,
        sourceWorkflow: options.workflow,
        sourceRoute: route.sourceRoute,
        nativeEvent: event,
      });
      void dispatchAndNotify('edgeClick', context);
    };
    listen(path, 'click', activateRoute);
    listen(path, 'keydown', event => {
      const keyboard = event as KeyboardEvent;
      if (keyboard.key !== 'Enter') return;
      keyboard.preventDefault();
      activateRoute(event);
    });
    svg.append(path);

    const annotations = documentValue.createElementNS(SVG_NAMESPACE, 'g');
    svg.append(annotations);
    const renderAnnotations = (): void => {
    const svg = annotations;
    annotations.replaceChildren();
    const labelAnchor = route.label.anchor;
    if (labelAnchor !== undefined && route.visualLabel.length > 0) {
      const fontSizeValue = projectedRoute.labelStyle.fontSize;
      const fontSize = typeof fontSizeValue === 'number' && Number.isFinite(fontSizeValue)
        ? fontSizeValue
        : 14;
      const lineHeightValue = projectedRoute.labelStyle.lineHeight;
      const lineHeight = typeof lineHeightValue === 'number' && Number.isFinite(lineHeightValue)
        ? lineHeightValue
        : 1.5;
      const label = documentValue.createElementNS(SVG_NAMESPACE, 'text');
      label.dataset.hexasyncRouteLabel = route.id;
      label.setAttribute('aria-hidden', 'true');
      label.setAttribute('x', String(labelAnchor.x));
      label.setAttribute('y', String(labelAnchor.y));
      label.setAttribute('text-anchor', 'middle');
      label.setAttribute('dominant-baseline', 'middle');
      const fill = projectedRoute.labelStyle.fill;
      if (typeof fill === 'string' && isSafePaint(fill)) label.setAttribute('fill', fill);
      const fontFamily = projectedRoute.labelStyle.fontFamily;
      if (typeof fontFamily === 'string' && isSafeFontFamily(fontFamily)) {
        label.style.fontFamily = fontFamily;
      }
      label.style.fontSize = `${fontSize}px`;
      const fontWeight = projectedRoute.labelStyle.fontWeight;
      if (
        (typeof fontWeight === 'number' && Number.isFinite(fontWeight))
        || (typeof fontWeight === 'string' && /^(?:normal|bold|bolder|lighter)$/.test(fontWeight))
      ) {
        label.style.fontWeight = String(fontWeight);
      }
      label.style.lineHeight = String(lineHeight);
      label.textContent = route.visualLabel;
      svg.append(label);
    
      const fallbackTextWidth = Math.max(
        fontSize * 0.6 * Array.from(route.visualLabel).length,
        fontSize,
      );
      const fallbackTextHeight = fontSize * lineHeight;
      let textX = labelAnchor.x - (fallbackTextWidth / 2);
      let textY = labelAnchor.y - (fallbackTextHeight / 2);
      let textWidth = fallbackTextWidth;
      let textHeight = fallbackTextHeight;
      let bboxSucceeded = false;
      let textLengthSucceeded = false;
      try {
        if (typeof label.getBBox === 'function') {
          const bounds = label.getBBox();
          if (
            Number.isFinite(bounds.x)
            && Number.isFinite(bounds.y)
            && Number.isFinite(bounds.width)
            && Number.isFinite(bounds.height)
            && bounds.width > 0
            && bounds.height > 0
          ) {
            textX = bounds.x;
            textY = bounds.y;
            textWidth = bounds.width;
            textHeight = bounds.height;
            bboxSucceeded = true;
          }
        }
      } catch {
        // DOM implementations without SVG layout use the deterministic fallback below.
      }
      if (!bboxSucceeded) {
        try {
          if (typeof label.getComputedTextLength === 'function') {
            const measuredWidth = label.getComputedTextLength();
            if (Number.isFinite(measuredWidth) && measuredWidth > 0) {
              textWidth = measuredWidth;
              textX = labelAnchor.x - (measuredWidth / 2);
              textLengthSucceeded = true;
            }
          }
        } catch {
          // DOM implementations without SVG layout use the deterministic fallback above.
        }
      }
      if (!bboxSucceeded && !textLengthSucceeded) {
        textX = labelAnchor.x - (fallbackTextWidth / 2);
        textY = labelAnchor.y - (fallbackTextHeight / 2);
        textWidth = fallbackTextWidth;
        textHeight = fallbackTextHeight;
      }
      const labelBackground = projectedRoute.labelBackgroundColor;
      if (typeof labelBackground === 'string' && isSafePaint(labelBackground)) {
        const background = documentValue.createElementNS(SVG_NAMESPACE, 'rect');
        background.dataset.hexasyncRouteLabelBackground = route.id;
        background.setAttribute('aria-hidden', 'true');
        background.setAttribute('x', String(textX - 6));
        background.setAttribute('y', String(textY - 4));
        background.setAttribute('width', String(textWidth + 12));
        background.setAttribute('height', String(textHeight + 8));
        background.setAttribute('rx', '4');
        background.setAttribute('ry', '4');
        background.setAttribute('fill', labelBackground);
        svg.insertBefore(background, label);
      }
    }
    
    const rendererContainer = documentValue.createElementNS(SVG_NAMESPACE, 'g');
    rendererContainer.dataset.hexasyncRouteRenderer = route.id;
    if (renderTrusted(route.componentKey, {
      kind: 'route',
      document: documentValue,
      container: rendererContainer,
      workflowPath: route.workflowPath,
      sourceWorkflow: options.workflow,
      sourceRoute: route.sourceRoute,
      points: route.points,
      localPoints: route.localPoints,
      connectionAppearance: route.connectionAppearance,
      connectionTrace: route.connectionTrace,
      crossings: route.crossings,
      label: route.label,
      style: safeRouteStyle(projectedRoute.style),
    })) svg.append(rendererContainer);
    
    for (const crossing of route.crossings) {
      const crossingStyle = crossing.treatment;
      if (crossingStyle.edgeId !== route.id) continue;
      const crossingMidpoint = {
        x: (crossingStyle.from.x + crossingStyle.to.x) / 2,
        y: (crossingStyle.from.y + crossingStyle.to.y) / 2,
      };
      const bridgeControl = crossingStyle.axis === 'horizontal'
        ? { x: crossingMidpoint.x, y: crossingMidpoint.y - crossingStyle.size / 2 }
        : { x: crossingMidpoint.x + crossingStyle.size / 2, y: crossingMidpoint.y };
      const treatment = documentValue.createElementNS(SVG_NAMESPACE, 'path');
      treatment.dataset.hexasyncCrossing = crossingStyle.mode;
      treatment.dataset.crossingEdgeId = crossingStyle.edgeId;
      treatment.setAttribute('d', crossingStyle.mode === 'bridge'
        ? `M ${crossingStyle.from.x} ${crossingStyle.from.y} Q ${bridgeControl.x} ${bridgeControl.y} ${crossingStyle.to.x} ${crossingStyle.to.y}`
        : `M ${crossingStyle.from.x} ${crossingStyle.from.y} L ${crossingStyle.to.x} ${crossingStyle.to.y}`);
      treatment.setAttribute('aria-hidden', 'true');
      setRouteStyle(treatment, projectedRoute.style);
      if (crossingStyle.mode === 'gap') {
        const background = projection.theme.tokens['canvas.background'];
        treatment.setAttribute('stroke', String(background));
        treatment.setAttribute('stroke-width', '8');
      } else if (crossingStyle.mode === 'halo') {
        const halo = treatment.cloneNode(false) as SVGPathElement;
        halo.removeAttribute('data-hexasync-crossing');
        halo.dataset.hexasyncCrossingHalo = crossingStyle.edgeId;
        halo.setAttribute('stroke', String(projection.theme.tokens['canvas.background']));
        halo.setAttribute('stroke-width', '6');
        svg.append(halo);
      } else if (crossingStyle.mode === 'elevation') {
        treatment.style.filter = 'drop-shadow(0 2px 1px rgba(0,0,0,0.35))';
      }
      svg.append(treatment);
    }
    };
    renderAnnotations();
    let routeKey = snapshot([route.points, route.label, route.crossings, route.visualLabel, route.accessibleName], route, 'geometry');
    routeUpdates.set(projectedId, (nextRoute, nextProjected) => {
      const projectionChanged = projectedRoute !== nextProjected;
      route = nextRoute;
      projectedRoute = nextProjected;
      const nextKey = snapshot([route.points, route.label, route.crossings, route.visualLabel, route.accessibleName], route, 'geometry');
      if (!projectionChanged && nextKey !== undefined && routeKey === nextKey) return;
      routeKey = nextKey;
      path.setAttribute('d', connectionPath(route.points, projectedRoute.pathForm));
      path.setAttribute('aria-label', route.accessibleName);
      path.setAttribute('aria-selected', String(projectedRoute.selected));
      path.dataset.focused = String(projectedRoute.focused);
      const treatment = route.crossings.find(crossing => crossing.treatment.edgeId === route.id)?.treatment.mode;
      if (treatment === undefined) delete path.dataset.crossingTreatment;
      else path.dataset.crossingTreatment = treatment;
      path.removeAttribute('style');
      setRouteStyle(path, projectedRoute.style);
      renderAnnotations();
    });
  }

  const diagnosticsGroup = documentValue.createElementNS(SVG_NAMESPACE, 'g');
  svg.append(diagnosticsGroup);
  const renderDiagnosticMarkers = (): void => {
  diagnosticsGroup.replaceChildren();
  let diagnosticErrorStyle: DesignerThemeDiagnosticErrorStyle | undefined;
  for (const marker of projection.diagnosticMarkers) {
    diagnosticErrorStyle ??= projectDesignerThemeDiagnosticError(projection.theme);
    const markerGroup = documentValue.createElementNS(SVG_NAMESPACE, 'g');
    markerGroup.dataset.hexasyncDiagnosticMarker = marker.kind;
    markerGroup.dataset.sourcePortId = marker.sourcePortId;
    markerGroup.dataset.routeId = marker.routeId;
    markerGroup.dataset.targetIdentity = marker.targetIdentity;
    markerGroup.dataset.diagnosticId = marker.diagnosticId;
    markerGroup.setAttribute('role', 'img');
    markerGroup.setAttribute('aria-label', marker.accessibleName);
    const connector = documentValue.createElementNS(SVG_NAMESPACE, 'line');
    connector.setAttribute('x1', String(marker.sourcePoint.x));
    connector.setAttribute('y1', String(marker.sourcePoint.y));
    connector.setAttribute('x2', String(marker.point.x));
    connector.setAttribute('y2', String(marker.point.y));
    connector.setAttribute('stroke', diagnosticErrorStyle.stroke);
    if (diagnosticErrorStyle.strokeWidth !== undefined) {
      connector.setAttribute('stroke-width', String(diagnosticErrorStyle.strokeWidth));
    }
    connector.setAttribute('stroke-dasharray', '4 3');
    connector.setAttribute('aria-hidden', 'true');
    markerGroup.append(connector);
    const terminus = documentValue.createElementNS(SVG_NAMESPACE, 'circle');
    terminus.setAttribute('cx', String(marker.point.x));
    terminus.setAttribute('cy', String(marker.point.y));
    terminus.setAttribute('r', '6');
    terminus.setAttribute('fill', diagnosticErrorStyle.circleFill);
    terminus.setAttribute('stroke', diagnosticErrorStyle.stroke);
    terminus.setAttribute('aria-hidden', 'true');
    markerGroup.append(terminus);
    const text = documentValue.createElementNS(SVG_NAMESPACE, 'text');
    text.setAttribute('x', String(marker.point.x + 10));
    text.setAttribute('y', String(marker.point.y));
    text.setAttribute('dominant-baseline', 'middle');
    text.setAttribute('fill', diagnosticErrorStyle.labelFill);
    text.setAttribute('aria-hidden', 'true');
    text.textContent = marker.accessibleName;
    markerGroup.append(text);
    diagnosticsGroup.append(markerGroup);
  }
  };
  renderDiagnosticMarkers();
  let diagnosticsKey = snapshot(projection.diagnosticMarkers);

  const scopedNodeIds = workflowRendererUsesScopedIds(options.scene.nodes);
  const nodeElements: HTMLElement[] = [];
  for (const initialNode of options.scene.nodes) {
    let node = initialNode;
    const projectedId = projectWorkflowRendererId(scopedNodeIds, node.workflowPath, node.id);
    let projectedNode = projectedNodes.get(projectedId)!;
    if (projectedNode === undefined) {
      throw new TypeError(`Missing vanilla node projection '${projectedId}'.`);
    }
    const element = documentValue.createElement('article');
    nodeElements.push(element);
    element.id = domId('node', projectedId);
    element.dataset.hexasyncNodeId = node.id;
    const selected = options.scene.selection.nodes.some(candidate =>
      isWorkflowRendererIdentity(candidate, 'node', node.workflowPath, node.id));
    const focused = options.scene.selection.focus !== undefined
      && isWorkflowRendererIdentity(options.scene.selection.focus, 'node', node.workflowPath, node.id);
    let position = node.localBounds === undefined ? node.designState?.position ?? node.bounds : node.bounds;
    let size = { width: node.bounds.width, height: node.bounds.height };
    element.setAttribute('role', 'group');
    element.setAttribute('aria-label', node.accessibleName);
    element.setAttribute('aria-selected', String(selected));
    element.dataset.focused = String(focused);
    element.tabIndex = 0;
    element.style.position = 'absolute';
    element.style.left = `${position.x}px`;
    element.style.top = `${position.y}px`;
    element.style.width = `${size.width}px`;
    element.style.height = `${size.height}px`;
    element.dataset.draggable = String(availability.nodeDrag.enabled);
    setNodeStyle(element, projectedNode.style);

    const content = documentValue.createElement('div');
    content.dataset.hexasyncNodeContent = '';
    element.append(content);
    const fallback = documentValue.createElement('span');
    fallback.dataset.hexasyncTextFallback = '';
    fallback.setAttribute('role', 'group');
    fallback.setAttribute('aria-label', node.accessibleName);
    fallback.textContent = fallbackLabel(node);
    setNodeStyle(fallback, projection.nodeContentStyles.title);
    content.append(fallback);

    const delivery = node.content.delivery;
    if (delivery !== null) {
      const safeArea = delivery.context.presentation.contentSafeArea;
      content.style.position = 'absolute';
      content.style.left = `${safeArea.x}px`;
      content.style.top = `${safeArea.y}px`;
      content.style.width = `${safeArea.width}px`;
      content.style.height = `${safeArea.height}px`;
      content.style.overflow = 'hidden';
      const lookup = lookupContent(delivery);
      if (lookup.kind === 'failure') {
        retainContentDiagnostic(createContentRenderDiagnostic({
          nodeId: node.id,
          delivery,
          slot: 'full-content',
          reason: lookup.reason,
        }));
      } else if (lookup.kind === 'ready') {
        const registration = lookup.registration;
        const slots = lookup.slots;
        const observer = lookup.observer;
        const renderSlot = (
          slot: ContentSlot,
          implementation: VanillaWorkflowContentRenderer<TStep>,
        ): HTMLElement | undefined => {
          const id = JSON.stringify([node.workflowPath, node.id, slot]);
          const previousFailure = previousContentFailuresById.get(id);
          if (
            previousFailure !== undefined
            && previousFailure.nodeId === node.id
            && previousFailure.registration === registration
            && previousFailure.key === delivery.key
            && previousFailure.slot === slot
            && previousFailure.context === delivery.context
            && previousFailure.implementation === implementation
          ) {
            contentFailures.push(previousFailure);
            retainContentDiagnostic(previousFailure.diagnostic);
            return undefined;
          }
          const slotContainer = documentValue.createElement('span');
          slotContainer.dataset.hexasyncContentSlot = slot;
          setNodeStyle(slotContainer, projection.nodeContentStyles[slot]);
          try {
            const value = implementation({
              document: documentValue,
              container: slotContainer,
              key: delivery.key,
              slot,
              context: delivery.context,
            });
            let disposable: VanillaWorkflowRendererDisposable | undefined;
            if (isNode(value)) {
              if (value.parentNode !== slotContainer) slotContainer.append(value);
            } else {
              disposable = disposableFrom(value);
              if (disposable === undefined) {
                throw new TypeError('Vanilla workflow content must return a Node or disposable.');
              }
            }
            contentCommits.push({
              id,
              nodeId: node.id,
              registration,
              key: delivery.key,
              slot,
              context: delivery.context,
              implementation,
              observer,
              ...(disposable === undefined ? {} : { disposable }),
            });
            return slotContainer;
          } catch {
            const diagnostic = createContentRenderDiagnostic({
              nodeId: node.id,
              delivery,
              slot,
              reason: 'render-failed',
            });
            contentFailures.push({
              id,
              nodeId: node.id,
              registration,
              key: delivery.key,
              slot,
              context: delivery.context,
              implementation,
              diagnostic,
            });
            retainContentDiagnostic(diagnostic);
            return undefined;
          }
        };

        const full = slots['full-content'];
        if (full !== undefined) {
          const rendered = renderSlot('full-content', full);
          if (rendered !== undefined) content.replaceChildren(rendered);
        } else {
          const structured = documentValue.createElement('span');
          structured.dataset.hexasyncStructuredContent = '';
          for (const slot of CONTENT_SLOT_ORDER.slice(1)) {
            const implementation = slots[slot];
            const slotContainer = implementation === undefined
              ? undefined
              : renderSlot(slot, implementation);
            if (slotContainer !== undefined) {
              structured.append(slotContainer);
            } else if (slot === 'title') {
              const titleContainer = documentValue.createElement('span');
              titleContainer.dataset.hexasyncContentSlot = slot;
              setNodeStyle(titleContainer, projection.nodeContentStyles.title);
              const titleFallback = documentValue.createElement('span');
              titleFallback.dataset.hexasyncTextFallback = '';
              titleFallback.textContent = fallbackLabel(node);
              titleContainer.append(titleFallback);
              structured.append(titleContainer);
            }
          }
          content.replaceChildren(structured);
        }
      }
    }
    const nodeHostBusinessActions = options.hostRegistration?.isActive()
      ? hostBusinessActions
      : [];
    const hostActionContext = nodeHostBusinessActions.length === 0
      ? undefined
      : resolveWorkflowRendererNodeContentContext(node, options.scene.diagnostics);
    if (hostActionContext !== undefined) {
      const actionRegion = documentValue.createElement('div');
      actionRegion.dataset.hexasyncBusinessActions = '';
      actionRegion.setAttribute('role', 'group');
      actionRegion.setAttribute('aria-label', 'Business actions');
      actionRegion.classList.add('nodrag', 'nopan');
      actionRegion.draggable = false;
      listen(actionRegion, 'pointerdown', event => event.stopPropagation());
      listen(actionRegion, 'dblclick', event => event.stopPropagation());
      listen(actionRegion, 'keydown', event => event.stopPropagation());
      actionRegion.style.position = 'absolute';
      actionRegion.style.left = '4px';
      actionRegion.style.bottom = '4px';
      actionRegion.style.zIndex = '1';
      actionRegion.style.pointerEvents = 'auto';
      for (const action of nodeHostBusinessActions) {
        const button = documentValue.createElement('button');
        button.type = 'button';
        button.classList.add('nodrag', 'nopan');
        button.draggable = false;
        button.textContent = action.label;
        listen(button, 'click', event => {
          event.stopPropagation();
          try {
            Promise.resolve(action.invoke(hostActionContext)).catch(cause => {
              void reportError(cause);
            });
          } catch (cause) {
            void reportError(cause);
          }
        });
        actionRegion.append(button);
      }
      element.append(actionRegion);
      hostActionRegions.push(actionRegion);
    }


    for (const port of node.ports) {
      const projectedPort = projectedNode.ports.find(candidate => candidate.id === port.id);
      if (projectedPort === undefined) {
        throw new TypeError(`Missing vanilla port projection '${port.id}'.`);
      }
      const portElement = documentValue.createElement('span');
      portElement.dataset.hexasyncPortId = port.id;
      portElement.setAttribute('role', 'img');
      portElement.setAttribute('aria-label', port.accessibleName);
      // Consume the whole admitted bucket before endpoint geometry/border conventions win.
      setNodeStyle(portElement, projectedPort.style);
      portElement.style.position = 'absolute';
      portElement.style.left = `${port.point.x - position.x}px`;
      portElement.style.top = `${port.point.y - position.y}px`;
      portElement.style.width = '10px';
      portElement.style.height = '10px';
      portElement.style.borderRadius = '50%';
      portElement.style.boxSizing = 'border-box';
      portElement.style.transform = 'translate(-50%, -50%)';
      if (projectedPort.form !== undefined) {
        portElement.dataset.handleForm = projectedPort.form;
      }
      const handleWidth = projectedPort.style.width;
      const handleHeight = projectedPort.style.height;
      const handleRadius = projectedPort.style.borderRadius;
      const handleClipPath = projectedPort.style.clipPath;
      if (typeof handleWidth === 'number' && Number.isFinite(handleWidth) && handleWidth > 0) {
        portElement.style.width = `${handleWidth}px`;
      }
      if (typeof handleHeight === 'number' && Number.isFinite(handleHeight) && handleHeight > 0) {
        portElement.style.height = `${handleHeight}px`;
      }
      if (typeof handleRadius === 'number' && Number.isFinite(handleRadius) && handleRadius >= 0) {
        portElement.style.borderRadius = `${handleRadius}px`;
      } else if (typeof handleRadius === 'string') {
        portElement.style.borderRadius = handleRadius;
      }
      if (typeof handleClipPath === 'string') portElement.style.clipPath = handleClipPath;
      const handleBackground = projectedPort.style.backgroundColor;
      const handleBorder = projectedPort.style.borderColor;
      if (typeof handleBackground === 'string' && isSafePaint(handleBackground)) {
        portElement.style.backgroundColor = handleBackground;
      }
      if (typeof handleBorder === 'string' && isSafePaint(handleBorder)) {
        portElement.style.borderColor = handleBorder;
        portElement.style.borderStyle = 'solid';
        portElement.style.borderWidth = '1px';
      }
      element.append(portElement);
    }

    let dragStart: Readonly<{ x: number; y: number; worldX: number; worldY: number; left: number; top: number }> | undefined;
    let dragMoved = false;
    let suppressNextClick = false;
    if (availability.nodeDrag.enabled) {
      listen(element, 'pointerdown', event => {
        const pointer = event as PointerEvent;
        const scale = options.designer.getCurrentDesign().viewport?.scale ?? 1;
        const rootBounds = root.getBoundingClientRect();
        dragStart = {
          x: pointer.clientX, y: pointer.clientY, left: position.x, top: position.y,
          worldX: (pointer.clientX - rootBounds.left) / scale,
          worldY: (pointer.clientY - rootBounds.top) / scale,
        };
        dragMoved = false;
        if (typeof pointer.pointerId === 'number' && typeof element.setPointerCapture === 'function') {
          try {
            element.setPointerCapture(pointer.pointerId);
          } catch {
            // Pointer capture is optional for synthetic and already-ended pointers.
          }
        }
      });
      listen(element, 'pointermove', event => {
        if (dragStart === undefined) return;
        const pointer = event as PointerEvent;
        dragMoved = Math.abs(pointer.clientX - dragStart.x) >= 3
          || Math.abs(pointer.clientY - dragStart.y) >= 3;
      });
      listen(element, 'pointerup', event => {
        if (dragStart === undefined) return;
        const start = dragStart;
        dragStart = undefined;
        const pointer = event as PointerEvent;
        if (typeof pointer.pointerId === 'number' && typeof element.releasePointerCapture === 'function') {
          try {
            element.releasePointerCapture(pointer.pointerId);
          } catch {
            // The browser may release capture before delivering the terminal event.
          }
        }
        const moved = dragMoved
          || Math.abs(pointer.clientX - start.x) >= 3
          || Math.abs(pointer.clientY - start.y) >= 3;
        dragMoved = false;
        if (!moved) return;
        suppressNextClick = true;
        let designState: WorkflowDesign | undefined;
        try {
          if (!options.designer.getInteractionAvailability().nodeDrag.enabled) return;
          const scale = options.designer.getCurrentDesign().viewport?.scale ?? 1;
          const rootBounds = root.getBoundingClientRect();
          designState = applyNodeUpdate(node, {
            position: projectRendererNodeDesignPosition(
              node,
              start.left + (pointer.clientX - rootBounds.left) / scale - start.worldX,
              start.top + (pointer.clientY - rootBounds.top) / scale - start.worldY,
            ),
          });
        } catch (cause) {
          void reportError(cause);
          return;
        }
        if (designState === undefined) return;
        void (async () => {
          await emitDesignChange(designState);
          const context = createWorkflowInteractionContext('nodeDrag', {
            workflowPath: node.workflowPath,
            sourceWorkflow: options.workflow,
            sourceStep: node.sourceStep,
            designState,
            nativeEvent: event,
          });
          await dispatchAndNotify('nodeDrag', context);
        })();
      });
      listen(element, 'pointercancel', () => {
        dragStart = undefined;
        dragMoved = false;
      });
    }
    if (
      availability.nodeResize.enabled
      && (node.shape === undefined || node.shape.resize !== undefined)
    ) {
      const resize = documentValue.createElement('button');
      resize.type = 'button';
      resize.dataset.hexasyncResizeHandle = '';
      resize.setAttribute('aria-label', `Resize ${node.accessibleName}`);
      resize.style.position = 'absolute';
      resize.style.right = '-6px';
      resize.style.bottom = '-6px';
      resize.style.width = '12px';
      resize.style.height = '12px';
      resize.style.padding = '0px';
      resize.style.borderRadius = '2px';
      resize.style.boxSizing = 'border-box';
      const resizeBackground = projectedNode.resizeHandleStyle.backgroundColor;
      const resizeBorder = projectedNode.resizeHandleStyle.borderColor;
      if (typeof resizeBackground === 'string' && isSafePaint(resizeBackground)) {
        resize.style.backgroundColor = resizeBackground;
      }
      if (typeof resizeBorder === 'string' && isSafePaint(resizeBorder)) {
        resize.style.borderColor = resizeBorder;
        resize.style.borderStyle = 'solid';
        resize.style.borderWidth = '1px';
      }
      let resizeStart: Readonly<{ worldX: number; worldY: number; width: number; height: number }> | undefined;
      listen(resize, 'pointerdown', event => {
        event.stopPropagation();
        const pointer = event as PointerEvent;
        const scale = options.designer.getCurrentDesign().viewport?.scale ?? 1;
        const rootBounds = root.getBoundingClientRect();
        resizeStart = {
          worldX: (pointer.clientX - rootBounds.left) / scale,
          worldY: (pointer.clientY - rootBounds.top) / scale,
          width: size.width, height: size.height,
        };
        if (typeof pointer.pointerId === 'number' && typeof resize.setPointerCapture === 'function') {
          try {
            resize.setPointerCapture(pointer.pointerId);
          } catch {
            // Pointer capture is optional for synthetic and already-ended pointers.
          }
        }
      });
      listen(resize, 'pointerup', event => {
        event.stopPropagation();
        if (resizeStart === undefined) return;
        const start = resizeStart;
        resizeStart = undefined;
        const pointer = event as PointerEvent;
        if (typeof pointer.pointerId === 'number' && typeof resize.releasePointerCapture === 'function') {
          try {
            resize.releasePointerCapture(pointer.pointerId);
          } catch {
            // The browser may release capture before delivering the terminal event.
          }
        }
        let designState: WorkflowDesign | undefined;
        try {
          if (!options.designer.getInteractionAvailability().nodeResize.enabled) return;
          const scale = options.designer.getCurrentDesign().viewport?.scale ?? 1;
          const rootBounds = root.getBoundingClientRect();
          const requestedSize = {
            width: start.width + (pointer.clientX - rootBounds.left) / scale - start.worldX,
            height: start.height + (pointer.clientY - rootBounds.top) / scale - start.worldY,
          };
          if (
            !Number.isFinite(requestedSize.width)
            || !Number.isFinite(requestedSize.height)
            || requestedSize.width <= 0
            || requestedSize.height <= 0
          ) return;
          const size = node.shape === undefined
            ? requestedSize
            : constrainWorkflowRendererShapeSize(node.shape, requestedSize);
          designState = applyNodeUpdate(node, { size });
        } catch (cause) {
          void reportError(cause);
          return;
        }
        if (designState === undefined) return;
        void (async () => {
          await emitDesignChange(designState);
          const context = createWorkflowInteractionContext('nodeResize', {
            workflowPath: node.workflowPath,
            sourceWorkflow: options.workflow,
            sourceStep: node.sourceStep,
            designState,
          });
          await dispatchAndNotify('nodeResize', context);
        })();
      });
      listen(resize, 'pointercancel', event => {
        event.stopPropagation();
        resizeStart = undefined;
      });
      listen(resize, 'click', event => {
        event.stopPropagation();
      });
      element.append(resize);
    }

    listen(element, 'click', event => {
      if (suppressNextClick) {
        suppressNextClick = false;
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      const context = createWorkflowInteractionContext('nodeClick', {
        workflowPath: node.workflowPath,
        sourceWorkflow: options.workflow,
        sourceStep: node.sourceStep,
        nativeEvent: event,
      });
      void dispatchAndNotify('nodeClick', context);
    });
    listen(element, 'dblclick', event => {
      const context = createWorkflowInteractionContext('nodeDoubleClick', {
        workflowPath: node.workflowPath,
        sourceWorkflow: options.workflow,
        sourceStep: node.sourceStep,
        nativeEvent: event,
      });
      void dispatchAndNotify('nodeDoubleClick', context);
    });
    listen(element, 'keydown', event => {
      const keyboard = event as KeyboardEvent;
      const currentIndex = nodeElements.indexOf(element);
      let nextIndex: number | undefined;
      if (keyboard.key === 'ArrowRight' || keyboard.key === 'ArrowDown') {
        nextIndex = Math.min(currentIndex + 1, options.scene.nodes.length - 1);
      } else if (keyboard.key === 'ArrowLeft' || keyboard.key === 'ArrowUp') {
        nextIndex = Math.max(currentIndex - 1, 0);
      } else if (keyboard.key === 'Home') {
        nextIndex = 0;
      } else if (keyboard.key === 'End') {
        nextIndex = options.scene.nodes.length - 1;
      }
      if (nextIndex !== undefined) {
        keyboard.preventDefault();
        nodeElements[nextIndex]?.focus();
      }
    });
    root.append(element);
    let nodeGeometry = [position.x, position.y, size.width, size.height, node.accessibleName] as const;
    nodeUpdates.set(projectedId, (nextNode, nextProjected) => {
      const projectionChanged = projectedNode !== nextProjected;
      node = nextNode;
      projectedNode = nextProjected;
      position = node.localBounds === undefined ? node.designState?.position ?? node.bounds : node.bounds;
      size = { width: node.bounds.width, height: node.bounds.height };
      const nextGeometry = [position.x, position.y, size.width, size.height, node.accessibleName] as const;
      if (!projectionChanged && nodeGeometry.every((value, index) => Object.is(value, nextGeometry[index]))) return;
      nodeGeometry = nextGeometry;
      element.setAttribute('aria-label', node.accessibleName);
      element.setAttribute('aria-selected', String(projectedNode.selected));
      element.dataset.focused = String(projectedNode.focused);
      element.removeAttribute('style');
      element.style.position = 'absolute';
      element.style.left = `${position.x}px`;
      element.style.top = `${position.y}px`;
      element.style.width = `${size.width}px`;
      element.style.height = `${size.height}px`;
      setNodeStyle(element, projectedNode.style);
      fallback.setAttribute('aria-label', node.accessibleName);
      fallback.textContent = fallbackLabel(node);
      const portElements = element.querySelectorAll<HTMLElement>('[data-hexasync-port-id]');
      node.ports.forEach((port, index) => {
        const portElement = portElements[index]!;
        portElement.setAttribute('aria-label', port.accessibleName);
        portElement.style.left = `${port.point.x - position.x}px`;
        portElement.style.top = `${port.point.y - position.y}px`;
      });
      element.querySelector('[data-hexasync-resize-handle]')?.setAttribute('aria-label', `Resize ${node.accessibleName}`);
    });
  }
  projectedNodes.clear();
  projectedRoutes.clear();
  snapshot.finishFrame();

  if (options.hostRegistration !== undefined && !options.hostRegistration.isActive()) {
    revokeHostActions(options.hostRegistration);
  }
  return {
    root,
    contentCommits,
    contentFailures,
    revokeHostActions,
    updateBuiltins: nextOptions => {
      if (options.renderers !== undefined || nextOptions.renderers !== undefined
        || options.content !== undefined || nextOptions.content !== undefined
        || options.hostRegistration !== undefined || nextOptions.hostRegistration !== undefined
        || options.scene.nodes.some(node => node.content.delivery !== null)
        || nextOptions.scene.nodes.some(node => node.content.delivery !== null)
        || structure === undefined) return false;
      snapshot.beginFrame();
      try {
        if (!sameBuiltinStructure(structure, builtinStructure(nextOptions, snapshot))) return false;
        options = nextOptions;
        projection = projectVanillaScene(options.scene, projectionCache);
        options.scene.nodes.forEach((node, index) => nodeUpdates.get(projection.nodes[index]!.id)!(node, projection.nodes[index]!));
        options.scene.routes.forEach((route, index) => routeUpdates.get(projection.routes[index]!.id)!(route, projection.routes[index]!));
        const nextDiagnosticsKey = snapshot(projection.diagnosticMarkers);
        if (nextDiagnosticsKey === undefined || diagnosticsKey !== nextDiagnosticsKey) {
          diagnosticsKey = nextDiagnosticsKey;
          renderDiagnosticMarkers();
        }
        root.setAttribute('aria-label', `${options.workflow.name || options.workflow.id} workflow designer`);
        svg.setAttribute('aria-label', `${options.workflow.name || options.workflow.id} workflow routes`);
        applyViewport(root, options.designer.getCurrentDesign().viewport);
        return true;
      } finally {
        snapshot.finishFrame();
      }
    },
    notifyInitial: (ready, knownContentDiagnosticIds) => {
      if (ready) {
        const context = createWorkflowInteractionContext('ready', {
          workflowPath: options.scene.workflowPath,
          sourceWorkflow: options.workflow,
        });
        void dispatchAndNotify('ready', context);
      }
      for (const diagnostic of options.scene.diagnostics) {
        const context = createWorkflowInteractionContext('diagnostic', {
          workflowPath: diagnostic.workflowPath.length > 0
            ? diagnostic.workflowPath : options.scene.workflowPath,
          sourceWorkflow: options.workflow,
          diagnostic,
        });
        void dispatchAndNotify('diagnostic', context);
      }
      const activeIds = new Set<string>();
      for (const diagnostic of contentDiagnostics) {
        activeIds.add(diagnostic.id);
        if (knownContentDiagnosticIds.has(diagnostic.id)) continue;
        const context = createWorkflowInteractionContext('diagnostic', {
          workflowPath: diagnostic.workflowPath,
          sourceWorkflow: options.workflow,
          diagnostic,
        });
        void dispatchAndNotify('diagnostic', context);
      }
      return activeIds;
    },
    abortContent,
    dispose: disposeOwned,
  };
  } catch (cause) {
    abortContent();
    disposeOwned();
    throw cause;
  }
  };

/** Creates a controlled standards-DOM workflow renderer suitable for browsers and VS Code webviews. */
export function createVanillaWorkflowRenderer<TStep extends WorkflowStep = WorkflowStep>(
  options: VanillaWorkflowRendererOptions<TStep>,
): VanillaWorkflowRendererHandle<TStep> {
  if (options === null || typeof options !== 'object') {
    throw new TypeError('Vanilla workflow renderer options are required.');
  }
  const documentValue = options.document ?? options.container.ownerDocument;
  if (documentValue === null || typeof documentValue.createElement !== 'function') {
    throw new TypeError('A standards Document is required.');
  }
  const container = options.container;
  let designer = options.designer;
  let latestOptions = options;
  let current: RenderGeneration<TStep> | undefined = createGeneration(documentValue, options, []);
  let disposed = false;
  let activeContentDiagnosticIds: ReadonlySet<string> = new Set();
  let hostRegistrationSubscription: HostRegistrationSubscription | undefined;
  try {
    container.append(current.root);
  } catch (cause) {
    current.abortContent();
    current.dispose();
    throw cause;
  }
  reconcileVanillaContent([], current.contentCommits);
  activeContentDiagnosticIds = current.notifyInitial(true, activeContentDiagnosticIds);

  const renderUpdate = (nextOptions: VanillaWorkflowRendererOptions<TStep>): void => {
    if (disposed || current === undefined) return;
    if (current.updateBuiltins(nextOptions)) {
      designer = nextOptions.designer;
      activeContentDiagnosticIds = current.notifyInitial(false, activeContentDiagnosticIds);
      return;
    }
    const next = createGeneration(documentValue, nextOptions, current.contentFailures);
    try {
      current.root.replaceWith(next.root);
    } catch (cause) {
      next.abortContent();
      next.dispose();
      throw cause;
    }
    reconcileVanillaContent(current.contentCommits, next.contentCommits);
    current.dispose();
    current = next;
    designer = nextOptions.designer;
    activeContentDiagnosticIds = current.notifyInitial(false, activeContentDiagnosticIds);
  };
  const subscribeToHostRegistration = (): void => {
    hostRegistrationSubscription?.dispose();
    const registration = latestOptions.hostRegistration;
    hostRegistrationSubscription = registration?.subscribe(() => {
      current?.revokeHostActions(registration);
    });
  };
  const reconcileRevokedHostActions = (): void => {
    const registration = latestOptions.hostRegistration;
    if (registration !== undefined && !registration.isActive()) {
      current?.revokeHostActions(registration);
    }
  };
  subscribeToHostRegistration();
  reconcileRevokedHostActions();

  let updating = false;
  let pendingUpdate: VanillaWorkflowRendererUpdate<TStep> | undefined;
  const applyUpdate = (input: VanillaWorkflowRendererUpdate<TStep>): void => {
    if (disposed || current === undefined) throw new Error('Vanilla workflow renderer is disposed.');
    const previousHostRegistration = latestOptions.hostRegistration;
    const nextOptions = {
      ...input,
      container,
      document: documentValue,
    };
    renderUpdate(nextOptions);
    if (disposed || current === undefined) return;
    latestOptions = nextOptions;
    if (latestOptions.hostRegistration !== previousHostRegistration) {
      subscribeToHostRegistration();
    }
    reconcileRevokedHostActions();
  };

  const handle: VanillaWorkflowRendererHandle<TStep> = {
    update: input => {
      if (updating) {
        pendingUpdate = input;
        return;
      }
      updating = true;
      try {
        let nextUpdate: VanillaWorkflowRendererUpdate<TStep> | undefined = input;
        while (nextUpdate !== undefined) {
          pendingUpdate = undefined;
          applyUpdate(nextUpdate);
          nextUpdate = pendingUpdate;
        }
      } finally {
        pendingUpdate = undefined;
        updating = false;
      }
    },
    getDesigner: () => designer,
    dispose: () => {
      if (disposed || current === undefined) return;
      disposed = true;
      hostRegistrationSubscription?.dispose();
      hostRegistrationSubscription = undefined;
      unmountVanillaContent(current.contentCommits);
      current.dispose();
      current = undefined;
      activeContentDiagnosticIds = new Set();
    },
  };
  return Object.freeze(handle);
}

/* The package's own released version, generated by the Workflow Designer release-cohort generator. */
export { HEXASYNC_WORKFLOW_VANILLA_PACKAGE_VERSION } from './packageVersion.js';
