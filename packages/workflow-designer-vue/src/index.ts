import { qaProjectionObserver } from './qaProjectionObservation.js';
import {
  CONTENT_LIFECYCLE_SCHEMA_VERSION,
  CONTENT_REGISTRATION_SCHEMA_VERSION,
  CONTENT_SLOT_ORDER,
  constrainWorkflowRendererShapeSize,
  createContentRenderDiagnostic,
  createWorkflowInteractionContext,
  dispatchWorkflowInteraction,
  isWorkflowRendererIdentity,
  isDesignerThemePaint,
  projectWorkflowRendererId,
  resolveWorkflowRendererNodeContentContext,
  workflowRendererUsesScopedIds,
  type ContentContext,
  type ContentDelivery,
  type ContentLifecycleSignal,
  type ContentSlot,
  type DesignerDiagnostic,
  type EdgeCrossingInstruction,
  type EdgeLabelInstruction,
  type NodeDesign,
  type RoutedEdge,
  type WorkflowRendererNode,
  type WorkflowRendererRoute,
  type WorkflowRendererDiagnosticMarker,
  type WorkflowRendererScene,
  type ResolvedConnectionAppearance,
  type ResolvedDesignerTheme,
  type WorkflowRoutingRoute,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowDesignerFacade,
  type WorkflowInteractionAvailability,
  type WorkflowInteractionContextMap,
  type WorkflowInteractionDispatchResult,
  type WorkflowInteractionHandlers,
  type WorkflowInteractionKind,
  type WorkflowStep,
  projectDesignerThemeStyleRegion,
  projectDesignerThemeCanvasGrid,
  projectDesignerThemeConnectionMarker,
  projectDesignerThemeNodeContentStyles,
  projectDesignerThemeOutline,
  projectDesignerThemeDiagnosticError,
  type DesignerThemeDiagnosticErrorStyle,
  type DesignerThemeInteractionStyles,
  type DesignerThemeNodeContentStyles,
  type DesignerThemeConnectionMarkerStyle,
} from '@beehexa/workflow-designer-core';
import { applyRendererWorkflowDesign } from '@beehexa/workflow-designer-model/internal/renderer-design-commit';
import type {
  ActiveHostBusinessAction,
  ActiveHostRegistrationLease,
  HostRegistrationSubscription,
} from '@beehexa/workflow-designer-model';
import { projectRendererNodeDesignPosition } from '@beehexa/workflow-designer-core/internal/renderer-node-geometry';
import { createRendererProjectionSnapshot, type RendererProjectionSnapshot } from '@beehexa/workflow-designer-core/internal/renderer-projection-snapshot';
import {
  BaseEdge,
  Handle,
  MarkerType,
  Position,
  VueFlow,
  applyNodeChanges,
  useNodeId,
  useVueFlow,
  type Edge,
  type EdgeChange,
  type EdgeMouseEvent,
  type GraphNode,
  type Node,
  type NodeChange,
  type NodeDragEvent,
  type NodeMouseEvent,
  type VueFlowStore,
} from '@vue-flow/core';
import {
  computed,
  defineComponent,
  h,
  onBeforeUnmount,
  onErrorCaptured,
  onMounted,
  ref,
  shallowRef,
  watch,
  markRaw,
  type Component,
  type CSSProperties,
  type VNode,
  type PropType,
  type Slots,
} from 'vue';

const TEXT_FALLBACK_TYPE = '__hexasync_text_fallback__';
const EDGE_FALLBACK_TYPE = '__hexasync_edge_fallback__';

export type VueWorkflowEdgeComponentRegistry = Readonly<Record<string, Component>>;

export interface VueWorkflowContentRegistration<TStep extends WorkflowStep = WorkflowStep> {
  readonly schemaVersion: typeof CONTENT_REGISTRATION_SCHEMA_VERSION;
  readonly adapter: 'vue';
  readonly slots: Readonly<Partial<Record<ContentSlot, Component>>>;
  readonly onLifecycle?: (signal: ContentLifecycleSignal<TStep>) => unknown;
}

export type VueWorkflowContentRegistry<TStep extends WorkflowStep = WorkflowStep> = Readonly<
  Record<string, VueWorkflowContentRegistration<TStep>>
>;

export interface VueWorkflowProjectionInput<TStep extends WorkflowStep = WorkflowStep> {
  readonly workflow: WorkflowDefinition<TStep>;
  readonly scene: WorkflowRendererScene<TStep>;
  readonly availability: WorkflowInteractionAvailability;
  readonly content?: VueWorkflowContentRegistry<TStep>;
  readonly edgeComponents?: VueWorkflowEdgeComponentRegistry;
  readonly onContentDiagnostic?: (diagnostic: DesignerDiagnostic) => unknown;
  readonly hostBusinessActions?: readonly ActiveHostBusinessAction<ContentContext<TStep>>[];
  readonly onHostBusinessActionError?: (cause: unknown) => void;
}

export interface VueWorkflowNodeData<TStep extends WorkflowStep = WorkflowStep> {
  readonly nodeId: string;
  readonly sourceStep: TStep;
  readonly classification: WorkflowRendererNode<TStep>['classification'];
  readonly shape?: WorkflowRendererNode<TStep>['shape'];
  readonly designState?: NodeDesign;
  readonly ports: readonly (WorkflowRendererNode<TStep>['ports'][number] & Readonly<{ handleType?: 'source' | 'target' }>)[];
  readonly focused: boolean;
  readonly accessibleName: string;
  readonly fallbackText: string;
  readonly resizable: boolean;
  readonly portStyle: Readonly<Record<string, string | number>>;
  readonly portStyles: Readonly<Record<string, Readonly<Record<string, string | number>>>>;
  readonly resizeHandleStyle: Readonly<Record<string, string | number>>;
  readonly contentStyles: DesignerThemeNodeContentStyles;
  readonly contentContext?: ContentContext<TStep>;
  readonly hostBusinessActionContext?: ContentContext<TStep>;
  readonly contentDelivery?: ContentDelivery<TStep>;
  readonly contentRegistration?: VueWorkflowContentRegistration<TStep>;
  readonly contentSlots?: Readonly<Partial<Record<ContentSlot, Component>>>;
  readonly contentLifecycle?: (signal: ContentLifecycleSignal<TStep>) => unknown;
  readonly contentDiagnostic?: DesignerDiagnostic;
  readonly onContentDiagnostic?: (diagnostic: DesignerDiagnostic) => unknown;
  readonly hostBusinessActions?: readonly ActiveHostBusinessAction<ContentContext<TStep>>[];
  readonly onHostBusinessActionError?: (cause: unknown) => void;
}

export interface VueWorkflowEdgeData<TStep extends WorkflowStep = WorkflowStep> {
  readonly sourceRoute: WorkflowRoutingRoute<TStep>;
  readonly points: RoutedEdge['points'];
  readonly localPoints: RoutedEdge['localPoints'];
  readonly sourcePort: RoutedEdge['sourcePort'];
  readonly targetPort: RoutedEdge['targetPort'];
  readonly crossings: readonly EdgeCrossingInstruction[];
  readonly label: EdgeLabelInstruction;
  readonly connectionAppearance: ResolvedConnectionAppearance;
  readonly markerStyle: DesignerThemeConnectionMarkerStyle;
  readonly focused: boolean;
  readonly crossingBackgroundColor: string | number;
  readonly crossingTreatment?: EdgeCrossingInstruction['treatment']['mode'];
  readonly fallbackText: string;
}

export interface VueWorkflowFlowProjection<TStep extends WorkflowStep = WorkflowStep> {
  readonly theme: ResolvedDesignerTheme;
  readonly canvasStyle: Readonly<Record<string, string | number>>;
  readonly nodes: readonly Node<VueWorkflowNodeData<TStep>>[];
  readonly edges: readonly Edge<VueWorkflowEdgeData<TStep>>[];
  readonly diagnosticMarkers: readonly WorkflowRendererDiagnosticMarker[];
  readonly nodeTypes: Readonly<Record<string, Component>>;
  readonly edgeTypes: Readonly<Record<string, Component>>;
}

export interface VueWorkflowRendererProps<TStep extends WorkflowStep = WorkflowStep> {
  readonly workflow: WorkflowDefinition<TStep>;
  readonly scene: WorkflowRendererScene<TStep>;
  readonly designer: WorkflowDesignerFacade;
  readonly handlers: WorkflowInteractionHandlers;
  readonly content?: VueWorkflowContentRegistry<TStep>;
  readonly hostRegistration?: ActiveHostRegistrationLease<ContentContext<TStep>>;
  readonly edgeComponents?: VueWorkflowEdgeComponentRegistry;
}

export interface VueWorkflowRendererExpose {
  readonly getDesigner: () => WorkflowDesignerFacade;
}

type RendererContext = WorkflowInteractionContextMap[WorkflowInteractionKind];
type RendererInteractionEmit =
  | 'node-click'
  | 'node-double-click'
  | 'node-drag'
  | 'node-resize'
  | 'edge-click'
  | 'design-change'
  | 'diagnostic';
type RuntimeDispatch = (
  registry: WorkflowInteractionHandlers,
  request: Readonly<{ readonly kind: WorkflowInteractionKind; readonly context: RendererContext }>,
) => Promise<WorkflowInteractionDispatchResult>;
const dispatchInteraction = dispatchWorkflowInteraction as RuntimeDispatch;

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

const isVueContentComponent = (value: unknown): value is Component =>
  typeof value === 'function' || (value !== null && typeof value === 'object');

type VueContentLookup<TStep extends WorkflowStep> =
  | Readonly<{ readonly kind: 'none' }>
  | Readonly<{
      readonly kind: 'failure';
      readonly reason: 'registration-missing' | 'registration-incompatible';
    }>
  | Readonly<{
      readonly kind: 'ready';
      readonly registration: VueWorkflowContentRegistration<TStep>;
      readonly slots: Readonly<Partial<Record<ContentSlot, Component>>>;
      readonly observer?: (signal: ContentLifecycleSignal<TStep>) => unknown;
    }>;

const createVueContentLookup = <TStep extends WorkflowStep>(
  registry: VueWorkflowContentRegistry<TStep> | undefined,
): ((delivery: ContentDelivery<TStep> | null) => VueContentLookup<TStep>) => {
  const cache = new Map<string, Exclude<VueContentLookup<TStep>, { readonly kind: 'none' }>>();
  return delivery => {
    if (delivery === null) return { kind: 'none' };
    const cached = cache.get(delivery.key);
    if (cached !== undefined) return cached;
    let result: Exclude<VueContentLookup<TStep>, { readonly kind: 'none' }>;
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
          if (adapter.kind !== 'data' || adapter.value !== 'vue') {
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
              const slots: Partial<Record<ContentSlot, Component>> = {};
              let failedReflection = false;
              for (const slot of CONTENT_SLOT_ORDER) {
                const entry = ownDescriptorValue(slotsEntry.value, slot);
                if (entry.kind === 'error') {
                  failedReflection = true;
                  break;
                }
                if (entry.kind === 'data' && isVueContentComponent(entry.value)) {
                  slots[slot] = entry.value;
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
                  registration: registration as VueWorkflowContentRegistration<TStep>,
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
const SAFE_FONT_FAMILY = /^[\w "',.-]+$/;
const SAFE_BORDER_STYLE = /^(?:none|solid|dashed|dotted|double)$/;
const SAFE_FONT_STYLE = /^(?:normal|italic|oblique)$/;
const SAFE_FONT_WEIGHT = /^(?:normal|bold|bolder|lighter)$/;
const SAFE_TEXT_DECORATION = /^(?:none|underline|overline|line-through)$/;
const SAFE_TEXT_TRANSFORM = /^(?:none|capitalize|uppercase|lowercase)$/;

const translateNodeInstanceStyle = (
  style: Readonly<Record<string, unknown>> | undefined,
): Readonly<Record<string, string | number>> => {
  if (style === undefined) return {};
  const translated: Record<string, string | number> = {};
  for (const property of ['backgroundColor', 'borderColor', 'color', 'outlineColor'] as const) {
    const value = style[property];
    if (typeof value === 'string' && isDesignerThemePaint(value)) translated[property] = value;
  }
  for (const property of ['borderRadius', 'borderWidth', 'outlineWidth'] as const) {
    const value = style[property];
    if (typeof value === 'number' && Number.isFinite(value) && value >= 0) translated[property] = value;
  }
  const fontSize = style.fontSize;
  if (typeof fontSize === 'number' && Number.isFinite(fontSize) && fontSize > 0) {
    translated.fontSize = fontSize;
  }
  const lineHeight = style.lineHeight;
  if (typeof lineHeight === 'number' && Number.isFinite(lineHeight) && lineHeight > 0) {
    translated.lineHeight = lineHeight;
  }
  const opacity = style.opacity;
  if (typeof opacity === 'number' && Number.isFinite(opacity) && opacity >= 0 && opacity <= 1) {
    translated.opacity = opacity;
  }
  const fontWeight = style.fontWeight;
  if (
    (typeof fontWeight === 'number'
      && Number.isFinite(fontWeight)
      && fontWeight >= 1
      && fontWeight <= 1000)
    || (typeof fontWeight === 'string' && SAFE_FONT_WEIGHT.test(fontWeight))
  ) {
    translated.fontWeight = fontWeight;
  }
  const fontFamily = style.fontFamily;
  if (
    typeof fontFamily === 'string'
    && SAFE_FONT_FAMILY.test(fontFamily)
    && !/(?:url|var|expression)\s*\(/i.test(fontFamily)
  ) {
    translated.fontFamily = fontFamily;
  }
  const borderStyle = style.borderStyle;
  if (typeof borderStyle === 'string' && SAFE_BORDER_STYLE.test(borderStyle)) {
    translated.borderStyle = borderStyle;
  }
  const outlineStyle = style.outlineStyle;
  if (typeof outlineStyle === 'string' && SAFE_BORDER_STYLE.test(outlineStyle)) {
    translated.outlineStyle = outlineStyle;
  }
  const fontStyle = style.fontStyle;
  if (typeof fontStyle === 'string' && SAFE_FONT_STYLE.test(fontStyle)) {
    translated.fontStyle = fontStyle;
  }
  const textDecoration = style.textDecoration;
  if (typeof textDecoration === 'string' && SAFE_TEXT_DECORATION.test(textDecoration)) {
    translated.textDecoration = textDecoration;
  }
  const textTransform = style.textTransform;
  if (typeof textTransform === 'string' && SAFE_TEXT_TRANSFORM.test(textTransform)) {
    translated.textTransform = textTransform;
  }
  return translated;
};

const translateRouteInstanceStyle = (
  style: Readonly<Record<string, unknown>> | undefined,
): Readonly<Record<string, string | number>> => {
  if (style === undefined) return {};
  const translated: Record<string, string | number> = {};
  const fill = style.fill;
  if (typeof fill === 'string' && isDesignerThemePaint(fill)) translated.fill = fill;
  const strokeWidth = style.strokeWidth;
  if (typeof strokeWidth === 'number' && Number.isFinite(strokeWidth) && strokeWidth > 0) {
    translated.strokeWidth = strokeWidth;
  }
  const opacity = style.opacity;
  if (typeof opacity === 'number' && Number.isFinite(opacity) && opacity >= 0 && opacity <= 1) {
    translated.opacity = opacity;
  }
  const strokeLinecap = style.strokeLinecap;
  if (typeof strokeLinecap === 'string' && /^(?:butt|round|square)$/.test(strokeLinecap)) {
    translated.strokeLinecap = strokeLinecap;
  }
  const strokeLinejoin = style.strokeLinejoin;
  if (typeof strokeLinejoin === 'string' && /^(?:miter|round|bevel)$/.test(strokeLinejoin)) {
    translated.strokeLinejoin = strokeLinejoin;
  }
  return translated;
};

const portOffsetStyle = (
  port: WorkflowRendererNode['ports'][number],
  themeStyle: Readonly<Record<string, string | number>>,
): Readonly<Record<string, string | number>> => ({
  ...themeStyle,
  ...(port.side === 'left' || port.side === 'right'
    ? { top: `${port.offset * 100}%` }
    : { left: `${port.offset * 100}%` }),
});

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



const fallbackLabel = (node: WorkflowRendererNode): string => {
  if (node.visualLabel.trim().length > 0) return node.visualLabel;
  if (node.accessibleName.trim().length > 0) return node.accessibleName;
  return 'Workflow step';
};

const portPosition = (side: WorkflowRendererNode['ports'][number]['side']): Position => {
  switch (side) {
    case 'left': return Position.Left;
    case 'right': return Position.Right;
    case 'top': return Position.Top;
    case 'bottom': return Position.Bottom;
  }
};

const notifyVueLifecycle = (
  observer: ((signal: ContentLifecycleSignal) => unknown) | undefined,
  phase: ContentLifecycleSignal['phase'],
  key: string,
  slot: ContentSlot,
  context: ContentContext,
): void => {
  if (observer === undefined) return;
  const signal = Object.freeze({
    schemaVersion: CONTENT_LIFECYCLE_SCHEMA_VERSION,
    phase,
    key,
    slot,
    context,
  }) satisfies ContentLifecycleSignal;
  try {
    observer(signal);
  } catch {
    // Host lifecycle observers cannot invalidate a successfully committed slot.
  }
};

const VueContentSlot = defineComponent({
  name: 'HexasyncWorkflowContentSlot',
  props: {
    nodeId: { type: String, required: true },
    nodeIdentity: { type: String, required: true },
    registry: { type: Object, required: true },
    keyValue: { type: String, required: true },
    slot: { type: String as PropType<ContentSlot>, required: true },
    context: { type: Object as PropType<ContentContext>, required: true },
    implementation: { type: [Object, Function] as PropType<Component>, required: true },
    observer: {
      type: Function as PropType<(signal: ContentLifecycleSignal) => unknown>,
      default: undefined,
    },
    fallback: { type: Function as PropType<() => VNode | null>, required: true },
    onFailure: { type: Function as PropType<() => void>, required: true },
    onCommit: { type: Function as PropType<() => void>, required: true },
  },
  setup(props) {
    const failed = ref(false);
    let active = false;
    let committed = {
      nodeId: props.nodeId,
      nodeIdentity: props.nodeIdentity,
      registry: props.registry,
      keyValue: props.keyValue,
      slot: props.slot,
      context: props.context,
      implementation: props.implementation,
      observer: props.observer,
    };

    onErrorCaptured(() => {
      failed.value = true;
      if (active) {
        notifyVueLifecycle(
          committed.observer,
          'unmount',
          committed.keyValue,
          committed.slot,
          committed.context,
        );
        active = false;
      }
      props.onFailure();
      return false;
    });

    onMounted(() => {
      if (failed.value) return;
      active = true;
      notifyVueLifecycle(props.observer, 'mount', props.keyValue, props.slot, props.context);
      props.onCommit();
    });

    watch(
      () => [
        props.nodeId,
        props.nodeIdentity,
        props.registry,
        props.keyValue,
        props.slot,
        props.context,
        props.implementation,
        props.observer,
      ] as const,
      () => {
        failed.value = false;
      },
      { flush: 'pre' },
    );

    watch(
      () => [
        props.nodeId,
        props.nodeIdentity,
        props.registry,
        props.keyValue,
        props.slot,
        props.context,
        props.implementation,
        props.observer,
      ] as const,
      () => {
        if (failed.value) return;
        const replaced = committed.nodeId !== props.nodeId
          || committed.nodeIdentity !== props.nodeIdentity
          || committed.registry !== props.registry
          || committed.keyValue !== props.keyValue
          || committed.slot !== props.slot
          || committed.implementation !== props.implementation
          || committed.observer !== props.observer;
        if (active && replaced) {
          notifyVueLifecycle(
            committed.observer,
            'unmount',
            committed.keyValue,
            committed.slot,
            committed.context,
          );
          notifyVueLifecycle(props.observer, 'mount', props.keyValue, props.slot, props.context);
          props.onCommit();
        } else if (active && committed.context !== props.context) {
          notifyVueLifecycle(props.observer, 'update', props.keyValue, props.slot, props.context);
          props.onCommit();
        } else if (!active) {
          active = true;
          notifyVueLifecycle(props.observer, 'mount', props.keyValue, props.slot, props.context);
          props.onCommit();
        }
        committed = {
          nodeId: props.nodeId,
          nodeIdentity: props.nodeIdentity,
          registry: props.registry,
          keyValue: props.keyValue,
          slot: props.slot,
          context: props.context,
          implementation: props.implementation,
          observer: props.observer,
        };
      },
      { flush: 'post' },
    );

    onBeforeUnmount(() => {
      if (!active) return;
      notifyVueLifecycle(
        committed.observer,
        'unmount',
        committed.keyValue,
        committed.slot,
        committed.context,
      );
      active = false;
    });

    return () => failed.value
      ? props.fallback()
      : h(props.implementation, { slot: props.slot, context: props.context });
  },
});

const invokeHostBusinessAction = <TContext,>(
  action: ActiveHostBusinessAction<TContext>,
  context: TContext,
  onError?: (cause: unknown) => void,
): void => {
  try {
    Promise.resolve(action.invoke(context)).catch(cause => onError?.(cause));
  } catch (cause) {
    onError?.(cause);
  }
};

const hostBusinessActionOverlay = <TStep extends WorkflowStep>(
  data: VueWorkflowNodeData<TStep>,
): VNode | null => {
  if (
    data.hostBusinessActionContext === undefined
    || data.hostBusinessActions === undefined
    || data.hostBusinessActions.length === 0
  ) return null;
  return h('div', {
    key: 'business-actions',
    role: 'group',
    'aria-label': 'Business actions',
    'data-hexasync-business-actions': '',
    class: ['nodrag', 'nopan'],
    draggable: false,
    onPointerdown: (event: Readonly<{ stopPropagation(): void }>) => event.stopPropagation(),
    onDblclick: (event: Readonly<{ stopPropagation(): void }>) => event.stopPropagation(),
    onKeydown: (event: Readonly<{ stopPropagation(): void }>) => event.stopPropagation(),
    style: { position: 'absolute', left: '4px', bottom: '4px', zIndex: 1, pointerEvents: 'auto' },
  }, data.hostBusinessActions.map(action => h('button', {
    key: action.id,
    type: 'button',
    draggable: false,
    onPointerdown: (event: Readonly<{ stopPropagation(): void }>) => event.stopPropagation(),
    onClick: (event: Readonly<{ stopPropagation(): void }>) => {
      event.stopPropagation();
      invokeHostBusinessAction(
        action,
        data.hostBusinessActionContext!,
        data.onHostBusinessActionError,
      );
    },
  }, action.label)));
};

const TextFallbackNode = markRaw(defineComponent({
  name: 'HexasyncWorkflowTextFallbackNode',
  props: {
    data: { type: Object as PropType<VueWorkflowNodeData>, required: true },
    onUpdateNodeInternals: { type: Function as PropType<() => void> },
  },
  setup(props) {
    const nativeNodeId = useNodeId();
    const nativeFlow = nativeNodeId.length === 0 ? undefined : useVueFlow();
    if (nativeFlow !== undefined) watch(
      () => [props.data.ports, props.data.portStyles, props.data.portStyle],
      () => {
        if (props.onUpdateNodeInternals !== undefined) props.onUpdateNodeInternals();
        else nativeFlow.updateNodeInternals([nativeNodeId]);
      },
      { flush: 'post' },
    );
    const emittedFailures = new Map<string, ContentSlot>();
    let projectedFailure: string | undefined;
    const emitFailure = (slot: ContentSlot, diagnostic?: DesignerDiagnostic): void => {
      const data = props.data;
      const failure = diagnostic ?? createContentRenderDiagnostic({
        nodeId: data.nodeId,
        delivery: data.contentDelivery!,
        slot,
        reason: 'render-failed',
      });
      (props.data as VueWorkflowNodeData & {
        contentDiagnostic?: DesignerDiagnostic;
      }).contentDiagnostic = failure;
      if (emittedFailures.has(failure.id)) return;
      emittedFailures.set(failure.id, slot);
      try {
        data.onContentDiagnostic?.(failure);
      } catch {
        // Diagnostic observers do not replace the safe content fallback.
      }
    };
    const clearFailure = (slot: ContentSlot): void => {
      for (const [id, failedSlot] of emittedFailures) {
        if (failedSlot === slot) emittedFailures.delete(id);
      }
      const mutable = props.data as VueWorkflowNodeData & {
        contentDiagnostic?: DesignerDiagnostic;
      };
      if (mutable.contentDiagnostic?.safeDetails.slot === slot) {
        mutable.contentDiagnostic = undefined;
      }
    };

    watch(
      () => props.data.contentDiagnostic,
      diagnostic => {
        if (projectedFailure !== undefined && projectedFailure !== diagnostic?.id) {
          emittedFailures.delete(projectedFailure);
        }
        projectedFailure = diagnostic?.id;
        if (diagnostic === undefined) return;
        const slotValue = diagnostic.safeDetails.slot;
        const slot = typeof slotValue === 'string'
          && (CONTENT_SLOT_ORDER as readonly string[]).includes(slotValue)
          ? slotValue as ContentSlot
          : 'full-content';
        emitFailure(slot, diagnostic);
      },
      { immediate: true, flush: 'post' },
    );

    return () => {
      const data = props.data;
      const connecting = nativeFlow !== undefined && (
        nativeFlow.connectionStartHandle.value !== null
        || nativeFlow.connectionEndHandle.value !== null
        || nativeFlow.connectionClickStartHandle.value !== null
      );
      const completeFallback = (): VNode => h('span', {
        'data-hexasync-text-fallback': '',
        role: 'group',
        'aria-label': data.accessibleName,
        style: data.contentStyles.title,
      }, data.fallbackText);
      const structuredFallback = (slot: ContentSlot): VNode | null => slot === 'title'
        ? h('span', { 'data-hexasync-text-fallback': '' }, data.fallbackText)
        : null;
      const controls: Array<VNode | null> = [
        ...data.ports.map(port => {
          const type = port.handleType ?? (port.side === 'right' || port.side === 'bottom' ? 'source' : 'target');
          const position = portPosition(port.side);
          const style = portOffsetStyle(port, data.portStyles[port.id] ?? data.portStyle);
          if (nativeFlow === undefined || connecting) return h(Handle, {
            key: port.id, id: port.id, type, position,
            connectable: false, connectableStart: false, connectableEnd: false,
            style, 'aria-label': port.accessibleName,
          });
          return h('div', {
            key: port.id,
            'data-id': `${nativeFlow.id}-${nativeNodeId}-${port.id}-${type}`,
            'data-handleid': port.id,
            'data-nodeid': nativeNodeId,
            'data-handlepos': position,
            class: [
              'vue-flow__handle', `vue-flow__handle-${position}`, `vue-flow__handle-${port.id}`,
              nativeFlow.noDragClassName.value, nativeFlow.noPanClassName.value, type,
            ],
            style,
            'aria-label': port.accessibleName,
          });
        }),
        data.resizable
          ? h('span', {
              key: 'resize',
              'aria-hidden': 'true',
              'data-hexasync-resize-handle': '',
              style: {
                ...data.resizeHandleStyle,
                position: 'absolute',
                right: '-6px',
                bottom: '-6px',
                width: '12px',
                height: '12px',
                padding: 0,
                borderRadius: '2px',
                boxSizing: 'border-box',
              },
            })
          : null,
      ];

      const delivery = data.contentDelivery;
      const registration = data.contentRegistration;
      const slots = data.contentSlots;
      const observer = data.contentLifecycle;
      const nodeIdentity = JSON.stringify([delivery?.context.workflowPath, data.nodeId]);
      let interior: VNode | VNode[] = completeFallback();
      if (
        delivery !== undefined
        && registration !== undefined
        && slots !== undefined
      ) {
        const activeSlots = new Set<ContentSlot>();
        const fullSlot = slots['full-content'];
        if (fullSlot !== undefined) {
          activeSlots.add('full-content');
        } else {
          for (const slot of CONTENT_SLOT_ORDER.slice(1)) {
            if (slots[slot] !== undefined) activeSlots.add(slot);
          }
        }
        for (const [id, failedSlot] of emittedFailures) {
          if (!activeSlots.has(failedSlot)) emittedFailures.delete(id);
        }
        const mutable = data as VueWorkflowNodeData & {
          contentDiagnostic?: DesignerDiagnostic;
        };
        const currentFailedSlot = mutable.contentDiagnostic?.safeDetails.slot;
        if (
          currentFailedSlot !== undefined
          && !activeSlots.has(currentFailedSlot as ContentSlot)
        ) {
          mutable.contentDiagnostic = undefined;
        }
        const full = slots['full-content'];
        if (full !== undefined) {
          interior = h(VueContentSlot, {
            nodeId: data.nodeId,
            nodeIdentity,
            registry: registration,
            keyValue: delivery.key,
            slot: 'full-content',
            context: delivery.context,
            implementation: full,
            observer,
            fallback: completeFallback,
            onFailure: () => emitFailure('full-content'),
            onCommit: () => clearFailure('full-content'),
          });
        } else {
          interior = CONTENT_SLOT_ORDER.slice(1).map(slot => {
            const implementation = slots[slot];
            const child = implementation !== undefined
              ? h(VueContentSlot, {
                  nodeId: data.nodeId,
                  nodeIdentity,
                  registry: registration,
                  keyValue: delivery.key,
                  slot,
                  context: delivery.context,
                  implementation,
                  observer,
                  fallback: () => structuredFallback(slot),
                  onFailure: () => emitFailure(slot),
                  onCommit: () => clearFailure(slot),
                })
              : structuredFallback(slot);
            return h('span', {
              key: slot,
              'data-hexasync-content-slot': slot,
              style: implementation !== undefined || slot === 'title' ? data.contentStyles[slot] : undefined,
            }, child ?? undefined);
          });
        }
      }

      const safeArea = data.contentContext?.presentation.contentSafeArea;
      const actionOverlay = hostBusinessActionOverlay(data);
      return h('div', {
        role: 'group',
        'aria-label': data.accessibleName,
        style: { position: 'relative', display: 'block', width: '100%', height: '100%' },
      }, [
        h('div', {
          key: 'content',
          'data-hexasync-node-content': '',
          style: safeArea === undefined ? { overflow: 'hidden' } : {
            position: 'absolute',
            left: `${safeArea.x}px`,
            top: `${safeArea.y}px`,
            width: `${safeArea.width}px`,
            height: `${safeArea.height}px`,
            overflow: 'hidden',
          },
        }, interior),
        ...(actionOverlay === null ? [] : [actionOverlay]),
        ...controls,
      ]);
    };
  },
}));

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
const appendDistinctConnectionPoint = (
  points: Array<{ x: number; y: number }>,
  point: Readonly<{ x: number; y: number }>,
): void => {
  const previous = points.at(-1);
  if (previous?.x !== point.x || previous.y !== point.y) points.push(point);
};


const liveConnectionPoints = (
  points: RoutedEdge['points'],
  form: ResolvedConnectionAppearance['edge']['path'],
  sourceX: number,
  sourceY: number,
  targetX: number,
  targetY: number,
): RoutedEdge['points'] => {
  const source = { x: sourceX, y: sourceY };
  const target = { x: targetX, y: targetY };
  if (form !== 'orthogonal' && form !== 'rounded-orthogonal') {
    return points.length <= 2 ? [source, target] : [source, ...points.slice(1, -1), target];
  }
  if (points.length <= 2) {
    const middleX = (sourceX + targetX) / 2;
    return [source, { x: middleX, y: sourceY }, { x: middleX, y: targetY }, target];
  }
  const compiledSource = points[0]!;
  const firstInterior = points[1]!;
  const compiledTarget = points.at(-1)!;
  const lastInterior = points.at(-2)!;
  const sourceJoin = compiledSource.x === firstInterior.x
    ? { x: sourceX, y: firstInterior.y }
    : { x: firstInterior.x, y: sourceY };
  const targetJoin = compiledTarget.x === lastInterior.x
    ? { x: targetX, y: lastInterior.y }
    : { x: lastInterior.x, y: targetY };
  const joined: Array<{ x: number; y: number }> = [source];
  appendDistinctConnectionPoint(joined, sourceJoin);
  for (let index = 1; index < points.length - 1; index += 1) {
    appendDistinctConnectionPoint(joined, points[index]!);
  }
  appendDistinctConnectionPoint(joined, targetJoin);
  appendDistinctConnectionPoint(joined, target);
  return joined;
};

const connectionMarker = (
  points: RoutedEdge['points'],
  data: VueWorkflowEdgeData,
  placement: 'start' | 'end',
): VNode | null => {
  const point = placement === 'start' ? points[0] : points.at(-1);
  const neighbor = placement === 'start' ? points[1] : points.at(-2);
  const marker = data.connectionAppearance.marker;
  if (
    point === undefined
    || neighbor === undefined
    || marker.form === 'none'
    || (marker.placement !== placement && marker.placement !== 'both')
  ) return null;
  const angle = Math.atan2(point.y - neighbor.y, point.x - neighbor.x) * 180 / Math.PI;
  const color = data.markerStyle.fill;
  const common = {
    stroke: data.markerStyle.stroke,
    'stroke-width': data.markerStyle.strokeWidth ?? 2,
    ...(data.markerStyle.opacity === undefined ? {} : { opacity: data.markerStyle.opacity }),
    'vector-effect': 'non-scaling-stroke',
  };
  const shape = marker.form === 'closed-triangle'
    ? h('path', { d: 'M -10 -5 L 0 0 L -10 5 Z', fill: color, ...common })
    : marker.form === 'open-chevron'
      ? h('path', { d: 'M -10 -5 L 0 0 L -10 5', fill: 'none', ...common })
      : marker.form === 'diamond'
        ? h('path', { d: 'M 0 0 L -5 -5 L -10 0 L -5 5 Z', fill: color, ...common })
        : marker.form === 'circle'
          ? h('circle', { cx: -5, cy: 0, r: 5, fill: color, ...common })
          : h('path', { d: 'M 0 -6 L 0 6', fill: 'none', ...common });
  return h('g', {
    key: `marker-${placement}`,
    transform: `translate(${point.x} ${point.y}) rotate(${angle})`,
    'data-connection-marker': placement,
    'data-marker-form': marker.form,
  }, [shape]);
};

const connectionCrossings = (
  data: VueWorkflowEdgeData,
): VNode[] => data.crossings.flatMap((crossing, index) => {
  const treatment = crossing.treatment;
  if (treatment.edgeId !== data.sourceRoute.id) return [];
  const crossingMidpoint = {
    x: (treatment.from.x + treatment.to.x) / 2,
    y: (treatment.from.y + treatment.to.y) / 2,
  };
  const bridgeControl = treatment.axis === 'horizontal'
    ? { x: crossingMidpoint.x, y: crossingMidpoint.y - treatment.size / 2 }
    : { x: crossingMidpoint.x + treatment.size / 2, y: crossingMidpoint.y };
  const path = treatment.mode === 'bridge'
    ? `M ${treatment.from.x} ${treatment.from.y} Q ${bridgeControl.x} ${bridgeControl.y} ${treatment.to.x} ${treatment.to.y}`
    : `M ${treatment.from.x} ${treatment.from.y} L ${treatment.to.x} ${treatment.to.y}`;
  const color = data.connectionAppearance.color;
  const common = {
    key: `crossing-${index}`,
    d: path,
    'aria-hidden': true,
    'data-crossing-edge-id': treatment.edgeId,
  };
  if (treatment.mode === 'halo') {
    return [
      h('path', {
        ...common,
        key: `crossing-${index}-halo`,
        style: { stroke: data.crossingBackgroundColor, strokeWidth: 6, fill: 'none' },
        'data-crossing-halo': '',
      }),
      h('path', {
        ...common,
        style: { stroke: color, strokeWidth: 2, fill: 'none' },
        'data-crossing-treatment': treatment.mode,
      }),
    ];
  }
  const style = treatment.mode === 'gap'
    ? { stroke: data.crossingBackgroundColor, strokeWidth: 8, fill: 'none' }
    : treatment.mode === 'elevation'
      ? { stroke: color, strokeWidth: 3, fill: 'none', filter: 'drop-shadow(0 2px 1px rgba(0,0,0,0.35))' }
      : { stroke: color, strokeWidth: 2, fill: 'none' };
  return [h('path', {
    ...common,
    style,
    'data-crossing-treatment': treatment.mode,
  })];
});

type EdgeLabelBox = Readonly<{ width: number; height: number }>;

const TextFallbackEdgeLabel = markRaw(defineComponent({
  name: 'HexasyncWorkflowTextFallbackEdgeLabel',
  props: {
    x: { type: Number, required: true },
    y: { type: Number, required: true },
    label: { type: String, required: true },
    labelStyle: { type: Object as PropType<CSSProperties>, default: undefined },
    labelBgStyle: { type: Object as PropType<CSSProperties>, default: undefined },
  },
  setup: props => {
    const text = ref<{ getBBox(): EdgeLabelBox } | null>(null);
    const box = shallowRef<EdgeLabelBox>({ width: 0, height: 0 });
    const measure = (): void => {
      if (text.value === null) return;
      const measured = text.value.getBBox();
      if (measured.width !== box.value.width || measured.height !== box.value.height) {
        box.value = measured;
      }
    };
    // Translation never changes text metrics; measure only after the text's DOM commit.
    onMounted(measure);
    watch([() => props.label, () => props.labelStyle], measure, { flush: 'post' });
    return () => h('g', {
      class: 'vue-flow__edge-textwrapper',
      transform: `translate(${props.x - box.value.width / 2} ${props.y - box.value.height / 2})`,
    }, [
      h('rect', {
        class: 'vue-flow__edge-textbg',
        width: `${box.value.width + 4}px`,
        height: `${box.value.height + 8}px`,
        x: -2,
        y: -4,
        rx: 2,
        ry: 2,
        style: props.labelBgStyle,
      }),
      h('text', {
        ref: text,
        class: 'vue-flow__edge-text',
        y: box.value.height / 2,
        dy: '0.3em',
        style: props.labelStyle,
      }, props.label),
    ]);
  },
}));

const TextFallbackEdge = markRaw(defineComponent({
  name: 'HexasyncWorkflowTextFallbackEdge',
  props: {
    data: { type: Object as PropType<VueWorkflowEdgeData>, required: true },
    sourceX: { type: Number, required: true },
    sourceY: { type: Number, required: true },
    targetX: { type: Number, required: true },
    targetY: { type: Number, required: true },
    style: { type: Object as PropType<CSSProperties>, default: undefined },
    labelStyle: { type: Object as PropType<CSSProperties>, default: undefined },
    labelBgStyle: { type: Object as PropType<CSSProperties>, default: undefined },
    markerStart: { type: String, default: undefined },
    markerEnd: { type: String, default: undefined },
  },
  setup: props => () => {
    const points = liveConnectionPoints(
      props.data.points,
      props.data.connectionAppearance.edge.path,
      props.sourceX,
      props.sourceY,
      props.targetX,
      props.targetY,
    );
    const path = connectionPath(points, props.data.connectionAppearance.edge.path);
    return h('g', {
      role: 'group',
      'aria-label': props.data.fallbackText,
      'data-focused': props.data.focused || undefined,
      'data-connection-path': props.data.connectionAppearance.edge.path,
      'data-connection-stroke': props.data.connectionAppearance.edge.stroke,
    }, [
      h(BaseEdge, {
        path,
        style: props.style,
      }),
      ...connectionCrossings(props.data),
      connectionMarker(points, props.data, 'start'),
      connectionMarker(points, props.data, 'end'),
      h(TextFallbackEdgeLabel, {
        x: props.data.label.anchor.x,
        y: props.data.label.anchor.y,
        label: props.data.fallbackText,
        labelStyle: props.labelStyle,
        labelBgStyle: props.labelBgStyle,
      }),
    ]);
  },
}));

const registeredType = (
  key: string | undefined,
  registry: VueWorkflowEdgeComponentRegistry,
  fallback: string,
): string => key !== undefined && owns(registry, key) ? key : fallback;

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
    content: projectDesignerThemeNodeContentStyles(theme),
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
      color: tokens['connection.label.text'],
      ...region(theme, 'connectionLabel', 'fill'),
    },
    labelBackground: {
      fill: tokens['connection.label.background'],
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

/** Pure deterministic translation from current core renderer data into Vue Flow props. */
interface VueThemeStyles {
  content: DesignerThemeNodeContentStyles;
  selection: DesignerThemeInteractionStyles['selection'];
  focus: DesignerThemeInteractionStyles['focus'];
  canvas: Readonly<Record<string, string | number>>;
  node: CSSProperties;
  route: CSSProperties;
  label: CSSProperties;
  labelBackground: CSSProperties;
  port: Readonly<Record<string, string | number>>;
  resizeHandle: Readonly<Record<string, string | number>>;
}



interface VueProjectionCache<TStep extends WorkflowStep> { readonly snapshot: RendererProjectionSnapshot; themeKey?: string;
themeStyles?: VueThemeStyles;
themeVersion?: number;
portVersion?: number;
portKey?: string;
ports?: Map<string, Readonly<{ type: 'source' | 'target'; style: Readonly<Record<string, string | number>> }>>;
nodes: Map<string, { key: string; source: TStep; aliases: readonly unknown[]; context: {
  classification: WorkflowRendererNode<TStep>['classification'];
  designState: WorkflowRendererNode<TStep>['designState'];
  onContentDiagnostic: VueWorkflowProjectionInput<TStep>['onContentDiagnostic'];
}; value: Node<VueWorkflowNodeData<TStep>> }>;
edges: Map<string, { key: string; source: TStep; aliases: readonly unknown[]; context: { sourceRoute: WorkflowRendererRoute<TStep>['sourceRoute'] }; value: Edge<VueWorkflowEdgeData<TStep>> }>;
nodeTypes?: Record<string, Component>;
edgeTypes?: Record<string, Component>;
components?: Array<readonly [string, Component]>; }

const projectVueScene = <TStep extends WorkflowStep>(
  input: VueWorkflowProjectionInput<TStep>,
  cache?: VueProjectionCache<TStep>,
): VueWorkflowFlowProjection<TStep> => {
  const qaStarted = qaProjectionObserver === undefined ? -1 : performance.now();
  cache?.snapshot.beginFrame();
  const edgeComponents = input.edgeComponents ?? {};
  const selectedNodes = input.scene.selection.nodes;
  const selectedRoutes = input.scene.selection.routes;
  const focus = input.scene.selection.focus;
  const scopedNodeIds = workflowRendererUsesScopedIds(input.scene.nodes);
  const themeKey = cache?.snapshot(input.scene.theme);
  const themeStyles = themeKey !== undefined && cache?.themeKey === themeKey && cache.themeStyles !== undefined
    ? cache.themeStyles : projectThemeStyles(input.scene.theme);
  if (cache !== undefined && cache.themeKey !== themeKey) cache.themeVersion = (cache.themeVersion ?? 0) + 1;
  if (cache !== undefined) { cache.themeKey = themeKey; cache.themeStyles = themeStyles; }
  const scopedRouteIds = workflowRendererUsesScopedIds(input.scene.routes);
  const nodeTypes: Record<string, Component> = cache?.nodeTypes ?? markRaw(Object.create(null) as Record<string, Component>);
  nodeTypes[TEXT_FALLBACK_TYPE] = TextFallbackNode as Component;
  if (cache !== undefined) cache.nodeTypes = nodeTypes;
  const components = Object.entries(edgeComponents);
  const sameComponents = cache?.components !== undefined
    && components.length === cache.components.length
    && components.every(([key, value], index) => key === cache.components![index]![0] && value === cache.components![index]![1]);
  const edgeTypes: Record<string, Component> = sameComponents ? cache!.edgeTypes! : markRaw(Object.create(null) as Record<string, Component>);
  if (!sameComponents) {
    edgeTypes[EDGE_FALLBACK_TYPE] = TextFallbackEdge as Component;
    for (const [key, component] of components) edgeTypes[key] = component;
  }
  if (cache !== undefined) { cache.components = components; cache.edgeTypes = edgeTypes; }
  // Port metadata depends on endpoint identity, color and handle form, not route
  // geometry, labels, crossings or the remainder of the appearance context.
  let portKey: string | undefined;
  if (cache !== undefined && themeKey !== undefined) {
    const portInputs: unknown[] = [themeKey, input.scene.routes.length];
    for (const route of input.scene.routes) {
      portInputs.push(
        routePortKey(route.source.workflowPath, route.source.id, route.sourcePortId),
        routePortKey(route.target.workflowPath, route.target.id, route.targetPortId),
        route.connectionAppearance.color,
        route.connectionAppearance.sourceHandle.form,
        route.connectionAppearance.targetHandle.form,
      );
    }
    for (const marker of input.scene.diagnosticMarkers) {
      portInputs.push(routePortKey(marker.workflowPath, marker.sourceNodeId, marker.sourcePortId));
    }
    portKey = cache.snapshot(portInputs, cache, 'ports');
  }
  const samePorts = cache !== undefined && portKey !== undefined && cache.portKey === portKey && cache.ports !== undefined;
  const portMetadata = samePorts ? cache!.ports! : new Map<string, Readonly<{ type: 'source' | 'target'; style: Readonly<Record<string, string | number>> }>>();
  if (!samePorts) {
  for (const route of input.scene.routes) {
    portMetadata.set(
      routePortKey(route.source.workflowPath, route.source.id, route.sourcePortId),
      { type: 'source', style: { ...themeStyles.port, ...connectionHandleStyle(route.connectionAppearance, 'source') } },
    );
    portMetadata.set(
      routePortKey(route.target.workflowPath, route.target.id, route.targetPortId),
      { type: 'target', style: { ...themeStyles.port, ...connectionHandleStyle(route.connectionAppearance, 'target') } },
    );
  }
  for (const marker of input.scene.diagnosticMarkers) {
    const key = routePortKey(marker.workflowPath, marker.sourceNodeId, marker.sourcePortId);
    if (!portMetadata.has(key)) portMetadata.set(key, { type: 'source', style: themeStyles.port });
  }
  }
  if (cache !== undefined && !samePorts) cache.portVersion = (cache.portVersion ?? 0) + 1;
  if (cache !== undefined) { cache.portKey = portKey; cache.ports = portMetadata; }
  const nextNodes: VueProjectionCache<TStep>['nodes'] = new Map();
  const nextEdges: VueProjectionCache<TStep>['edges'] = new Map();


  const lookupContent = createVueContentLookup(input.content);
  const hostBusinessActions = input.hostBusinessActions !== undefined
    && input.hostBusinessActions.length > 0
    ? input.hostBusinessActions
    : undefined;
  const nodes: Node<VueWorkflowNodeData<TStep>>[] = input.scene.nodes.map(node => {
    const id = projectWorkflowRendererId(scopedNodeIds, node.workflowPath, node.id);
    const { shape, ports, sourceStep } = node;
    const position = node.localBounds === undefined ? node.designState?.position ?? node.bounds : node.bounds;
    // Classification/design remain live getter-cell aliases; only the resolved
    // position contributes to intrinsic node props.
    const selected = selectedNodes.some(candidate => isWorkflowRendererIdentity(candidate, 'node', node.workflowPath, node.id));
    const nodeKey = cache === undefined || themeKey === undefined || portKey === undefined
      || node.content.delivery !== null || hostBusinessActions !== undefined ? undefined : cache.snapshot([
      cache.themeVersion, cache.portVersion, position.x, position.y, node.bounds.width, node.bounds.height, shape, node.style, ports,
      node.accessibleName, fallbackLabel(node), selected,
      focus !== undefined && isWorkflowRendererIdentity(focus, 'node', node.workflowPath, node.id),
      input.availability.nodeResize.enabled, input.availability.nodeDrag.enabled,
    ], node);
    // Ports are shallow-copied; a mutable container can retire a nested alias without changing its value.
    const copiedPortsStable = nodeKey !== undefined && (cache!.snapshot.isImmutable(ports) || ports.length === 0);
    const previous = cache?.nodes.get(id);
    if (nodeKey !== undefined && previous?.key === nodeKey
      && previous.source === sourceStep && copiedPortsStable
      && cache!.snapshot.canReuse(previous.aliases[0], shape)
      && cache!.snapshot.canReuse(previous.aliases[1], ports)
      && previous.aliases[2] === copiedPortsStable) {
      previous.context.classification = node.classification;
      previous.context.designState = node.designState;
      previous.context.onContentDiagnostic = input.onContentDiagnostic;
      nextNodes.set(id, previous);
      return previous.value;
    }
    const aliases = nodeKey === undefined ? undefined : [shape, ports, copiedPortsStable];
    const size = {
      width: node.bounds.width,
      height: node.bounds.height,
    };
    const focused = focus !== undefined
      && isWorkflowRendererIdentity(focus, 'node', node.workflowPath, node.id);
    const delivery = node.content.delivery;
    const lookup = lookupContent(delivery);
    const contentContext = delivery?.context;
    const hostBusinessActionContext = hostBusinessActions === undefined
      ? undefined
      : resolveWorkflowRendererNodeContentContext(node, input.scene.diagnostics);
    const contentDiagnostic = delivery !== null && lookup.kind === 'failure'
      ? createContentRenderDiagnostic({
          nodeId: node.id,
          delivery,
          slot: 'full-content',
          reason: lookup.reason,
        })
      : undefined;
    const data: VueWorkflowNodeData<TStep> = {
      nodeId: node.id,
      sourceStep,
      classification: node.classification,
      designState: node.designState,
      ...(shape === undefined ? {} : { shape }),
      ports: ports.map(port => {
        const metadata = portMetadata.get(routePortKey(node.workflowPath, node.id, port.id));
        return { ...port, ...(metadata === undefined ? {} : { handleType: metadata.type }) };
      }),
      focused,
      accessibleName: node.accessibleName,
      fallbackText: fallbackLabel(node),
      resizable: input.availability.nodeResize.enabled
        && (shape === undefined || shape.resize !== undefined),
      portStyle: themeStyles.port,
      portStyles: Object.fromEntries(ports.map(port => [
        port.id,
        portMetadata.get(routePortKey(node.workflowPath, node.id, port.id))?.style ?? themeStyles.port,
      ])),
      resizeHandleStyle: themeStyles.resizeHandle,
      contentStyles: themeStyles.content,
      ...(contentContext === undefined ? {} : { contentContext }),
      ...(hostBusinessActionContext === undefined ? {} : { hostBusinessActionContext }),
      ...(delivery === null ? {} : { contentDelivery: delivery }),
      ...(hostBusinessActionContext === undefined || hostBusinessActions === undefined
        ? {}
        : { hostBusinessActions }),
      ...(input.onHostBusinessActionError === undefined
        ? {}
        : { onHostBusinessActionError: input.onHostBusinessActionError }),
      ...(lookup.kind === 'ready' ? {
        contentRegistration: lookup.registration,
        contentSlots: lookup.slots,
        ...(lookup.observer === undefined ? {} : { contentLifecycle: lookup.observer }),
      } : {}),
      ...(contentDiagnostic === undefined ? {} : { contentDiagnostic }),
      ...(input.onContentDiagnostic === undefined
        ? {}
        : { onContentDiagnostic: input.onContentDiagnostic }),
    };
    const value = {
      id: projectWorkflowRendererId(scopedNodeIds, node.workflowPath, node.id),
      type: TEXT_FALLBACK_TYPE,
      position: { x: position.x, y: position.y },
      width: size.width,
      height: size.height,
      ...(shape?.resize?.minWidth === undefined ? {} : { minWidth: shape.resize.minWidth }),
      ...(shape?.resize?.minHeight === undefined ? {} : { minHeight: shape.resize.minHeight }),
      ...(shape?.resize?.maxWidth === undefined ? {} : { maxWidth: shape.resize.maxWidth }),
      ...(shape?.resize?.maxHeight === undefined ? {} : { maxHeight: shape.resize.maxHeight }),
      draggable: input.availability.nodeDrag.enabled,
      selectable: true,
      connectable: false,
      focusable: true,
      selected,
      ariaLabel: node.accessibleName,
      style: {
        ...themeStyles.node,
        ...translateNodeInstanceStyle(node.style),
        ...interactionStyle(themeStyles, selected, focused),
      },
      data,
    } as Node<VueWorkflowNodeData<TStep>>;
    if (cache !== undefined) {
      if (nodeKey !== undefined && aliases !== undefined) {
        const context = { classification: data.classification, designState: data.designState, onContentDiagnostic: input.onContentDiagnostic };
        // Intrinsic rows stay reusable across recompiles; public context aliases stay current.
        Object.defineProperties(data, {
          classification: { enumerable: true, configurable: true, get: () => context.classification },
          designState: { enumerable: true, configurable: true, get: () => context.designState },
          onContentDiagnostic: { enumerable: true, configurable: true, get: () => context.onContentDiagnostic },
        });
        nextNodes.set(id, { key: nodeKey, source: sourceStep, aliases, context, value });
      }
      markRaw(value.data!);
      markRaw(value.style as object);
    }
    return value;
  });

  const edges: Edge<VueWorkflowEdgeData<TStep>>[] = input.scene.routes.map(route => {
    const id = projectWorkflowRendererId(scopedRouteIds, route.workflowPath, route.id);
    const { points, localPoints, sourcePort, targetPort, crossings, label, connectionAppearance } = route;
    const selected = selectedRoutes.some(candidate => isWorkflowRendererIdentity(candidate, 'route', route.workflowPath, route.id));
    const sourceStep = nextNodes.get(projectWorkflowRendererId(scopedNodeIds, route.source.workflowPath, route.source.id))?.source;
    const edgeKey = sourceStep === undefined || themeKey === undefined || registeredType(route.componentKey, edgeComponents, EDGE_FALLBACK_TYPE) !== EDGE_FALLBACK_TYPE
      ? undefined : cache?.snapshot([
      cache?.themeVersion, route.source, route.target, route.sourcePortId, route.targetPortId,
      points, localPoints, sourcePort, targetPort, crossings,
      label, connectionAppearance, route.componentKey, route.visualLabel,
      route.accessibleName, route.style, selected, input.scene.preferences.pointer, scopedNodeIds,
      focus !== undefined && isWorkflowRendererIdentity(focus, 'route', route.workflowPath, route.id),
    ], route);
    const copiedCrossingsStable = edgeKey !== undefined && (cache!.snapshot.isImmutable(crossings) || crossings.length === 0);
    const aliases = edgeKey === undefined ? undefined : [
      points, localPoints, sourcePort, targetPort, crossings, label, connectionAppearance, copiedCrossingsStable,
    ];
    const previous = cache?.edges.get(id);
    if (sameComponents && edgeKey !== undefined && previous?.key === edgeKey && previous.source === sourceStep
      && copiedCrossingsStable && aliases !== undefined && previous.aliases.every((value, index) => cache!.snapshot.canReuse(value, aliases[index]))) {
      previous.context.sourceRoute = route.sourceRoute;
      nextEdges.set(id, previous);
      return previous.value;
    }
    const crossingTreatment = crossings.find(crossing =>
      crossing.treatment.edgeId === route.id)?.treatment.mode;
    const markerStyle = projectDesignerThemeConnectionMarker(input.scene.theme, route);
    const data: VueWorkflowEdgeData<TStep> = {
      sourceRoute: route.sourceRoute,
      points,
      localPoints,
      sourcePort,
      targetPort,
      crossings: crossings.map(crossing => ({ ...crossing })),
      label,
      connectionAppearance,
      markerStyle,
      crossingBackgroundColor: input.scene.theme.tokens['canvas.background'],
      focused: focus !== undefined
        && isWorkflowRendererIdentity(focus, 'route', route.workflowPath, route.id),
      crossingTreatment,
      fallbackText: route.visualLabel || route.accessibleName || route.id,
    };
    // Selection is resolved once before consulting the owned projection cache.
    const marker = connectionAppearance.marker.form === 'closed-triangle'
      ? { type: MarkerType.ArrowClosed, color: markerStyle.fill }
      : connectionAppearance.marker.form === 'open-chevron'
        ? { type: MarkerType.Arrow, color: markerStyle.stroke }
        : undefined;
    const markerPlacement = connectionAppearance.marker.placement;
    const value = {
      id: projectWorkflowRendererId(scopedRouteIds, route.workflowPath, route.id),
      type: registeredType(route.componentKey, edgeComponents, EDGE_FALLBACK_TYPE),
      source: projectWorkflowRendererId(scopedNodeIds, route.source.workflowPath, route.source.id),
      target: projectWorkflowRendererId(scopedNodeIds, route.target.workflowPath, route.target.id),
      sourceHandle: route.sourcePortId,
      targetHandle: route.targetPortId,
      label: route.visualLabel,
      labelStyle: themeStyles.label,
      labelShowBg: true,
      labelBgStyle: themeStyles.labelBackground,
      ...(marker !== undefined && (markerPlacement === 'start' || markerPlacement === 'both')
        ? { markerStart: marker }
        : {}),
      ...(marker !== undefined && (markerPlacement === 'end' || markerPlacement === 'both')
        ? { markerEnd: marker }
        : {}),
      focusable: true,
      selectable: true,
      selected,
      ariaLabel: route.accessibleName,
      interactionWidth: input.scene.preferences.pointer === 'coarse' ? 24 : 12,
      style: {
        ...themeStyles.route,
        ...translateRouteInstanceStyle(route.style),
        ...connectionRouteStyle(connectionAppearance),
        ...routeInteractionStyle(input.scene.theme, themeStyles, selected, data.focused),
      },
      data,
    } as Edge<VueWorkflowEdgeData<TStep>>;
    if (cache !== undefined) {
      if (edgeKey !== undefined && sourceStep !== undefined && aliases !== undefined) {
        const context = { sourceRoute: data.sourceRoute };
        Object.defineProperty(data, 'sourceRoute', {
          enumerable: true, configurable: true, get: () => context.sourceRoute,
        });
        nextEdges.set(id, { key: edgeKey, source: sourceStep, aliases, context, value });
      }
      markRaw(value.data!);
      markRaw(value.style as object);
    }
    return value;
  });

  const projection: VueWorkflowFlowProjection<TStep> = {
    theme: input.scene.theme,
    canvasStyle: themeStyles.canvas,
    nodes,
    edges,
    diagnosticMarkers: input.scene.diagnosticMarkers,
    nodeTypes,
    edgeTypes,
  };
  if (cache !== undefined) { cache.nodes = nextNodes; cache.edges = nextEdges; }
  cache?.snapshot.finishFrame();
  if (qaProjectionObserver !== undefined) qaProjectionObserver(performance.now() - qaStarted);
  return projection;
};

export const projectWorkflowSceneToVueFlow = <TStep extends WorkflowStep>(
  input: VueWorkflowProjectionInput<TStep>,
): VueWorkflowFlowProjection<TStep> => projectVueScene(input);



const slotComponent = (
  name: string,
  slot: Slots[string] | undefined,
  fallback: Component,
  includeHostBusinessActions = false,
): Component => slot === undefined ? fallback : markRaw(defineComponent({
  name,
  inheritAttrs: false,
  props: { data: { type: Object as PropType<VueWorkflowNodeData>, required: true } },
  setup: (props, { attrs }) => () => {
    const projectedSlot = slot({ ...attrs, ...props });
    if (!includeHostBusinessActions) return projectedSlot;
    const actionOverlay = hostBusinessActionOverlay(props.data);
    return actionOverlay === null ? projectedSlot : [...projectedSlot, actionOverlay];
  },
}));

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
  update: Readonly<{ readonly position?: Readonly<{ x: number; y: number }>; readonly size?: Readonly<{ width: number; height: number }> }>,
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

const findSceneNode = (scene: WorkflowRendererScene, id: string): WorkflowRendererNode | undefined => {
  const scoped = workflowRendererUsesScopedIds(scene.nodes);
  return scene.nodes.find(node => projectWorkflowRendererId(scoped, node.workflowPath, node.id) === id);
};
const findSceneRoute = (scene: WorkflowRendererScene, id: string): WorkflowRendererRoute | undefined => {
  const scoped = workflowRendererUsesScopedIds(scene.routes);
  return scene.routes.find(route => projectWorkflowRendererId(scoped, route.workflowPath, route.id) === id);
};

export const VueWorkflowRenderer = defineComponent({
  name: 'VueWorkflowRenderer',
  inheritAttrs: false,
  props: {
    workflow: { type: Object as PropType<WorkflowDefinition>, required: true },
    scene: { type: Object as PropType<WorkflowRendererScene>, required: true },
    designer: { type: Object as PropType<WorkflowDesignerFacade>, required: true },
    handlers: { type: Object as PropType<WorkflowInteractionHandlers>, required: true },
    content: { type: Object as PropType<VueWorkflowContentRegistry>, default: () => ({}) },
    hostRegistration: {
      type: Object as PropType<ActiveHostRegistrationLease<ContentContext>>,
      default: undefined,
    },
    edgeComponents: {
      type: Object as PropType<VueWorkflowEdgeComponentRegistry>,
      default: () => ({}),
    },
  },
  emits: [
    'get-designer',
    'node-click',
    'node-double-click',
    'node-drag',
    'node-resize',
    'edge-click',
    'design-change',
    'diagnostic',
    'error',
  ],
  setup(props, { emit, expose, slots }) {
    const hostRegistrationVersion = ref(0);
    let hostRegistrationSubscription: HostRegistrationSubscription | undefined;
    watch(
      () => props.hostRegistration,
      registration => {
        hostRegistrationSubscription?.dispose();
        hostRegistrationVersion.value += 1;
        hostRegistrationSubscription = registration?.subscribe(() => {
          hostRegistrationVersion.value += 1;
        });
      },
      { immediate: true },
    );
    const projectionCache: VueProjectionCache<WorkflowStep> = { nodes: new Map(), edges: new Map(), snapshot: createRendererProjectionSnapshot() };
    const pendingNativeDragIds = new Set<string>();
    onBeforeUnmount(() => {
      hostRegistrationSubscription?.dispose();
      projectionCache.nodes.clear(); projectionCache.edges.clear(); projectionCache.ports?.clear();
      projectionCache.snapshot.clear();
      pendingNativeDragIds.clear();
      renderedNodes = priorNodes = [];
      renderedEdges = priorEdges = [];
      flow = undefined;
      pendingNodes = pendingEdges = undefined;
    });
    let flow: VueFlowStore | undefined;
    let pendingNodes: NodeChange[] | undefined;
    let pendingEdges: EdgeChange[] | undefined;
    const applyNativeNodeChanges = (instance: VueFlowStore, changes: NodeChange[]): void => {
      const grouped = new Map<GraphNode, NodeChange[]>();
      for (const change of changes) {
        if (change.type === 'add' || change.type === 'remove') {
          instance.applyNodeChanges(changes);
          return;
        }
        const node = instance.findNode(change.id);
        if (node === undefined) continue;
        if (node.expandParent && node.parentNode !== undefined) {
          instance.applyNodeChanges(changes);
          return;
        }
        let group = grouped.get(node);
        if (group === undefined) {
          group = [];
          grouped.set(node, group);
        }
        group.push(change);
      }
      for (const [node, group] of grouped) applyNodeChanges(group, [node]);
    };
    const onInit = (instance: VueFlowStore): void => {
      flow = instance;
      if (pendingNodes !== undefined) applyNativeNodeChanges(instance, pendingNodes);
      if (pendingEdges !== undefined) instance.applyEdgeChanges(pendingEdges);
      pendingNodes = pendingEdges = undefined;
    };
    const onEdgesChange = (changes: EdgeChange[]): void => {
      if (changes.length === 0) return;
      if (flow !== undefined) flow.applyEdgeChanges(changes);
      else (pendingEdges ??= []).push(...changes);
    };
    let renderedNodes: readonly Node[] = [];
    let renderedEdges: readonly Edge[] = [];
    let priorNodes: readonly Node[] = [];
    let priorEdges: readonly Edge[] = [];
    const syncProjection = (value: VueWorkflowFlowProjection): void => {
      if (flow === undefined) { renderedNodes = priorNodes = value.nodes; renderedEdges = priorEdges = value.edges; return; }
      const sameTopology = value.nodes.length === renderedNodes.length && value.edges.length === renderedEdges.length
        && value.nodes.every((node, index) => node.id === renderedNodes[index]?.id)
        && value.edges.every((edge, index) => edge.id === renderedEdges[index]?.id);
      if (!sameTopology) { pendingNativeDragIds.clear(); renderedNodes = priorNodes = value.nodes; renderedEdges = priorEdges = value.edges; return; }
      value.nodes.forEach((node, index) => {
        // Native drag state can differ even when the controlled scene's geometry
        // is unchanged (for example, a complete bounded-layout fallback).
        if (node === priorNodes[index] && !pendingNativeDragIds.has(node.id)) return;
        const current = flow!.findNode(node.id);
        if (current === undefined) return;
        for (const key of Object.keys(priorNodes[index]!)) if (!(key in node)) delete (current as unknown as Record<string, unknown>)[key];
        flow!.updateNode(node.id, node);
        pendingNativeDragIds.delete(node.id);
      });
      value.edges.forEach((edge, index) => {
        if (edge === priorEdges[index]) return;
        const current = flow!.findEdge(edge.id);
        if (current === undefined) return;
        for (const key of Object.keys(priorEdges[index]!)) if (!(key in edge)) delete (current as unknown as Record<string, unknown>)[key];
        Object.assign(current, edge);
      });
      priorNodes = value.nodes;
      priorEdges = value.edges;
    };
    const projection = computed(() => {
      hostRegistrationVersion.value;
      const hostBusinessActions = props.hostRegistration?.isActive()
        ? props.hostRegistration.getBusinessActions()
        : undefined;
      return projectVueScene({
        workflow: props.workflow,
        scene: props.scene,
        availability: props.designer.getInteractionAvailability(),
        edgeComponents: props.edgeComponents,
        content: props.content,
        hostBusinessActions,
        onHostBusinessActionError: cause => {
          void reportError(cause instanceof Error
            ? cause
            : new Error('Registered business action failed.', { cause }));
        },
        onContentDiagnostic: diagnostic => {
          const context = createWorkflowInteractionContext('diagnostic', {
            workflowPath: diagnostic.workflowPath,
            sourceWorkflow: props.workflow,
            diagnostic,
          });
          void dispatchAndEmit('diagnostic', context, 'diagnostic');
        },
      }, projectionCache);
    });

    async function reportError(error: Error): Promise<void> {
      const context = createWorkflowInteractionContext('error', {
        workflowPath: props.scene.workflowPath,
        sourceWorkflow: props.workflow,
        error,
      });
      try {
        await dispatchInteraction(props.handlers, { kind: 'error', context });
      } catch {
        // Error reporting is terminal: a failing error handler must not recurse.
      }
      emit('error', context);
    }

    const dispatchAndEmit = async (
      kind: WorkflowInteractionKind,
      context: RendererContext,
      event?: RendererInteractionEmit,
    ): Promise<void> => {
      if (event !== undefined) emit(event, context);
      try {
        await dispatchInteraction(props.handlers, { kind, context });
      } catch (cause) {
        await reportError(cause instanceof Error ? cause : new Error(String(cause)));
      }
    };

    const emitDesignChange = async (designState: WorkflowDesign): Promise<void> => {
      const context = createWorkflowInteractionContext('designChange', {
        workflowPath: props.scene.workflowPath,
        sourceWorkflow: props.workflow,
        designState,
      });
      await dispatchAndEmit('designChange', context, 'design-change');
    };

    const applyNodeUpdate = (
      sceneNode: WorkflowRendererNode,
      update: Readonly<{ readonly position?: Readonly<{ x: number; y: number }>; readonly size?: Readonly<{ width: number; height: number }> }>,
    ): WorkflowDesign | undefined => {
      const next = withNodeDesign(props.designer.getCurrentDesign(), sceneNode, update);
      if (next === undefined) return undefined;
      return applyRendererWorkflowDesign(props.designer, next).design;
    };

    const onNodeClick = (payload: NodeMouseEvent): void => {
      const node = findSceneNode(props.scene, payload.node.id);
      if (node === undefined) return;
      const context = createWorkflowInteractionContext('nodeClick', {
        workflowPath: node.workflowPath,
        sourceWorkflow: props.workflow,
        sourceStep: node.sourceStep,
        nativeEvent: payload.event,
      });
      void dispatchAndEmit('nodeClick', context, 'node-click');
    };

    const onNodeDoubleClick = (payload: NodeMouseEvent): void => {
      const node = findSceneNode(props.scene, payload.node.id);
      if (node === undefined) return;
      const context = createWorkflowInteractionContext('nodeDoubleClick', {
        workflowPath: node.workflowPath,
        sourceWorkflow: props.workflow,
        sourceStep: node.sourceStep,
        nativeEvent: payload.event,
      });
      void dispatchAndEmit('nodeDoubleClick', context, 'node-double-click');
    };

    const onEdgeClick = (payload: EdgeMouseEvent): void => {
      const route = findSceneRoute(props.scene, payload.edge.id);
      if (route === undefined) return;
      const context = createWorkflowInteractionContext('edgeClick', {
        workflowPath: route.workflowPath,
        sourceWorkflow: props.workflow,
        sourceRoute: route.sourceRoute,
        nativeEvent: payload.event,
      });
      void dispatchAndEmit('edgeClick', context, 'edge-click');
    };

    const onNodeDragStop = (payload: NodeDragEvent): void => {
      const node = findSceneNode(props.scene, payload.node.id);
      if (node === undefined) return;
      let designState: WorkflowDesign | undefined;
      try {
        if (!props.designer.getInteractionAvailability().nodeDrag.enabled) return;
        designState = applyNodeUpdate(node, {
          position: projectRendererNodeDesignPosition(node, payload.node.position.x, payload.node.position.y),
        });
      } catch (cause) {
        void reportError(cause instanceof Error ? cause : new Error(String(cause)));
        return;
      }
      if (designState === undefined) return;
      pendingNativeDragIds.add(payload.node.id);
      void (async () => {
        await emitDesignChange(designState);
        const context = createWorkflowInteractionContext('nodeDrag', {
          workflowPath: node.workflowPath,
          sourceWorkflow: props.workflow,
          sourceStep: node.sourceStep,
          designState,
          nativeEvent: payload.event,
        });
        await dispatchAndEmit('nodeDrag', context, 'node-drag');
      })();
    };

    const onNodesChange = (changes: NodeChange[]): void => {
      if (changes.length > 0) {
        if (flow !== undefined) applyNativeNodeChanges(flow, changes);
        else (pendingNodes ??= []).push(...changes);
      }
      try {
        if (!props.designer.getInteractionAvailability().nodeResize.enabled) return;
      } catch (cause) {
        void reportError(cause instanceof Error ? cause : new Error(String(cause)));
        return;
      }
      for (const change of changes) {
        if (change.type !== 'dimensions' || change.resizing !== false || change.dimensions === undefined) {
          continue;
        }
        const node = findSceneNode(props.scene, change.id);
        if (node === undefined || (node.shape !== undefined && node.shape.resize === undefined)) continue;
        const requestedSize = change.dimensions;
        if (
          !Number.isFinite(requestedSize.width)
          || !Number.isFinite(requestedSize.height)
          || requestedSize.width <= 0
          || requestedSize.height <= 0
        ) continue;
        let designState: WorkflowDesign | undefined;
        try {
          const size = node.shape === undefined
            ? requestedSize
            : constrainWorkflowRendererShapeSize(node.shape, requestedSize);
          designState = applyNodeUpdate(node, { size });
        } catch (cause) {
          void reportError(cause instanceof Error ? cause : new Error(String(cause)));
          continue;
        }
        if (designState === undefined) continue;
        void (async () => {
          await emitDesignChange(designState);
          const context = createWorkflowInteractionContext('nodeResize', {
            workflowPath: node.workflowPath,
            sourceWorkflow: props.workflow,
            sourceStep: node.sourceStep,
            designState,
          });
          await dispatchAndEmit('nodeResize', context, 'node-resize');
        })();
      }
    };

    const getDesigner = (): WorkflowDesignerFacade => props.designer;
    expose({ getDesigner } satisfies VueWorkflowRendererExpose);

    const deliverSceneDiagnostics = (): void => {
      for (const diagnostic of props.scene.diagnostics) {
        const context = createWorkflowInteractionContext('diagnostic', {
          workflowPath: diagnostic.workflowPath.length > 0
            ? diagnostic.workflowPath : props.scene.workflowPath,
          sourceWorkflow: props.workflow,
          diagnostic,
        });
        void dispatchAndEmit('diagnostic', context, 'diagnostic');
      }
    };

    onMounted(() => {
      emit('get-designer', props.designer);
      const ready = createWorkflowInteractionContext('ready', {
        workflowPath: props.scene.workflowPath,
        sourceWorkflow: props.workflow,
      });
      void dispatchAndEmit('ready', ready);
      deliverSceneDiagnostics();
    });
    watch(() => props.scene, deliverSceneDiagnostics, { flush: 'post' });

    let priorNodeSlot: Slots[string] | undefined;
    let priorEdgeSlot: Slots[string] | undefined;
    let priorNodeTypes: VueWorkflowFlowProjection['nodeTypes'] | undefined;
    let priorEdgeTypes: VueWorkflowFlowProjection['edgeTypes'] | undefined;
    let nodeTypes: Record<string, Component>;
    let edgeTypes: Record<string, Component>;
    return () => {
      const value = projection.value;
      syncProjection(value);
      if (priorNodeTypes !== value.nodeTypes || priorNodeSlot !== slots['node-fallback']) {
        nodeTypes = markRaw({
          ...value.nodeTypes,
          [TEXT_FALLBACK_TYPE]: slotComponent(
            'HexasyncWorkflowNodeFallbackSlot',
            slots['node-fallback'],
            TextFallbackNode,
            true,
          ),
        });
        priorNodeTypes = value.nodeTypes;
        priorNodeSlot = slots['node-fallback'];
      }
      if (priorEdgeTypes !== value.edgeTypes || priorEdgeSlot !== slots['edge-fallback']) {
        edgeTypes = markRaw({
          ...value.edgeTypes,
          [EDGE_FALLBACK_TYPE]: slotComponent('HexasyncWorkflowEdgeFallbackSlot', slots['edge-fallback'], TextFallbackEdge),
        });
        priorEdgeTypes = value.edgeTypes;
        priorEdgeSlot = slots['edge-fallback'];
      }
      let diagnosticErrorStyle: DesignerThemeDiagnosticErrorStyle | undefined;
      const diagnosticMarkers = value.diagnosticMarkers.map(marker => {
        diagnosticErrorStyle ??= projectDesignerThemeDiagnosticError(props.scene.theme);
        return h('svg', {
          key: marker.id,
          role: 'img',
          'aria-label': marker.accessibleName,
          'data-route-id': marker.routeId,
          'data-target-identity': marker.targetIdentity,
          'data-hexasync-diagnostic-marker': marker.kind,
          'data-source-port-id': marker.sourcePortId,
          'data-diagnostic-id': marker.diagnosticId,
          style: {
            position: 'absolute',
            inset: 0,
            width: '100%',
            height: '100%',
            overflow: 'visible',
            pointerEvents: 'none',
          },
        }, [
          h('line', {
            key: 'connector',
            x1: marker.sourcePoint.x,
            y1: marker.sourcePoint.y,
            x2: marker.point.x,
            y2: marker.point.y,
            stroke: diagnosticErrorStyle.stroke,
            'stroke-width': diagnosticErrorStyle.strokeWidth,
            'stroke-dasharray': '4 3',
            'aria-hidden': 'true',
          }),
          h('circle', {
            key: 'terminus',
            cx: marker.point.x,
            cy: marker.point.y,
            r: 6,
            fill: diagnosticErrorStyle.circleFill,
            stroke: diagnosticErrorStyle.stroke,
            'aria-hidden': 'true',
          }),
          h('text', {
            key: 'text',
            x: marker.point.x + 10,
            y: marker.point.y,
            'dominant-baseline': 'middle',
            fill: diagnosticErrorStyle.labelFill,
            'aria-hidden': 'true',
          }, marker.accessibleName),
        ]);
      });
      const children: VNode[] = [h(VueFlow as Component, {
        nodes: renderedNodes,
        edges: renderedEdges,
        onInit,
        applyDefault: false,
        nodeTypes,
        edgeTypes,
        style: value.canvasStyle,
        nodesDraggable: props.designer.getInteractionAvailability().nodeDrag.enabled,
        nodesConnectable: false,
        onNodeClick,
        onNodeDoubleClick,
        onNodeDragStop,
        onNodesChange,
        onEdgesChange,
        onEdgeClick,
      }, diagnosticMarkers.length === 0
        ? undefined
        : { 'zoom-pane': () => diagnosticMarkers })];
      if (props.scene.nodes.length === 0 && slots.empty !== undefined) {
        children.push(...slots.empty());
      }
      if (slots.diagnostics !== undefined) {
        children.push(...slots.diagnostics({ diagnostics: props.scene.diagnostics }));
      }
      return h('div', { class: 'workflow-designer-vue-renderer', style: { width: '100%', height: '100%' } }, children);
    };
  },
});

/* The package's own released version, generated by the Workflow Designer release-cohort generator. */
export { HEXASYNC_WORKFLOW_VUE_PACKAGE_VERSION } from './packageVersion.js';
