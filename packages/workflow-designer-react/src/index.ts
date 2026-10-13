import { qaProjectionObserver } from './qaProjectionObservation.js';
import {
  Component,
  createElement,
  forwardRef,
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useImperativeHandle,
  useRef,
  useReducer,
  useMemo,
  useSyncExternalStore,
  type ComponentType,
  type CSSProperties,
  type ReactNode,
  type RefObject,
} from 'react';
import {
  BaseEdge,
  EdgeText,
  Handle,
  MarkerType,
  NodeResizer,
  ViewportPortal,
  Position,
  ReactFlow,
  useNodeId,
  useStore,
  useStoreApi,
  type Edge,
  type Node,
  type NodeChange,
  type ReactFlowProps,
  type ReactFlowState,
} from '@xyflow/react';
import {
  CONTENT_LIFECYCLE_SCHEMA_VERSION,
  CONTENT_REGISTRATION_SCHEMA_VERSION,
  CONTENT_SLOT_ORDER,
  createContentRenderDiagnostic,
  createWorkflowInteractionContext,
  constrainWorkflowRendererShapeSize,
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
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowDesignerFacade,
  type WorkflowInteractionAvailability,
  type WorkflowInteractionContextMap,
  type WorkflowInteractionDispatchResult,
  type WorkflowInteractionHandlers,
  type WorkflowInteractionKind,
  type WorkflowRendererNode,
  type WorkflowRendererRoute,
  type WorkflowRendererDiagnosticMarker,
  type WorkflowRendererScene,
  type ResolvedConnectionAppearance,
  type ResolvedDesignerTheme,
  type WorkflowRoutingRoute,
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
} from '@beehexa/workflow-designer-model';
import { projectRendererNodeDesignPosition } from '@beehexa/workflow-designer-core/internal/renderer-node-geometry';
import { createRendererProjectionSnapshot, type RendererProjectionSnapshot } from '@beehexa/workflow-designer-core/internal/renderer-projection-snapshot';

const TEXT_FALLBACK_TYPE = '__hexasync_text_fallback__';
const EDGE_FALLBACK_TYPE = '__hexasync_edge_fallback__';

export type WorkflowReactEdgeComponentRegistry = Readonly<Record<string, ComponentType>>;

export interface ReactWorkflowContentProps<TStep extends WorkflowStep = WorkflowStep> {
  readonly slot: ContentSlot;
  readonly context: ContentContext<TStep>;
}

export type ReactWorkflowContentRenderProp<TStep extends WorkflowStep = WorkflowStep> = (
  props: ReactWorkflowContentProps<TStep>
) => ReactNode;

export interface ReactWorkflowContentRegistration<TStep extends WorkflowStep = WorkflowStep> {
  readonly schemaVersion: typeof CONTENT_REGISTRATION_SCHEMA_VERSION;
  readonly adapter: 'react';
  readonly slots: Readonly<
    Partial<Record<ContentSlot, ReactWorkflowContentRenderProp<TStep>>>
  >;
  readonly onLifecycle?: (signal: ContentLifecycleSignal<TStep>) => unknown;
}

export type ReactWorkflowContentRegistry<TStep extends WorkflowStep = WorkflowStep> = Readonly<
  Record<string, ReactWorkflowContentRegistration<TStep>>
>;

export interface ReactWorkflowProjectionInput<TStep extends WorkflowStep = WorkflowStep> {
  readonly workflow: WorkflowDefinition<TStep>;
  readonly scene: WorkflowRendererScene<TStep>;
  readonly availability: WorkflowInteractionAvailability;
  readonly content?: ReactWorkflowContentRegistry<TStep>;
  readonly edgeComponents?: WorkflowReactEdgeComponentRegistry;
  readonly onContentDiagnostic?: (diagnostic: DesignerDiagnostic) => unknown;
  readonly hostBusinessActions?: readonly ActiveHostBusinessAction<ContentContext<TStep>>[];
  readonly onHostBusinessActionError?: (cause: unknown) => void;
}

export interface ReactWorkflowNodeData<TStep extends WorkflowStep = WorkflowStep>
  extends Record<string, unknown> {
  readonly nodeId: string;
  readonly sourceStep: TStep;
  readonly classification: WorkflowRendererNode<TStep>['classification'];
  readonly designState?: NodeDesign;
  readonly shape?: WorkflowRendererNode<TStep>['shape'];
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
  readonly contentRegistration?: ReactWorkflowContentRegistration<TStep>;
  readonly contentSlots?: Readonly<
    Partial<Record<ContentSlot, ReactWorkflowContentRenderProp<TStep>>>
  >;
  readonly contentLifecycle?: (signal: ContentLifecycleSignal<TStep>) => unknown;
  readonly contentDiagnostic?: DesignerDiagnostic;
  readonly onContentDiagnostic?: (diagnostic: DesignerDiagnostic) => unknown;
  readonly hostBusinessActions?: readonly ActiveHostBusinessAction<ContentContext<TStep>>[];
  readonly onHostBusinessActionError?: (cause: unknown) => void;
}

export interface ReactWorkflowEdgeData<TStep extends WorkflowStep = WorkflowStep>
  extends Record<string, unknown> {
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

export interface ReactWorkflowFlowProjection<TStep extends WorkflowStep = WorkflowStep> {
  readonly theme: ResolvedDesignerTheme;
  readonly canvasStyle: Readonly<Record<string, string | number>>;
  readonly nodes: readonly Node<ReactWorkflowNodeData<TStep>>[];
  readonly edges: readonly Edge<ReactWorkflowEdgeData<TStep>>[];
  readonly diagnosticMarkers: readonly WorkflowRendererDiagnosticMarker[];
  readonly nodeTypes: Readonly<Record<string, ComponentType>>;
  readonly edgeTypes: Readonly<Record<string, ComponentType>>;
}

export interface ReactWorkflowRendererProps<TStep extends WorkflowStep = WorkflowStep> {
  readonly workflow: WorkflowDefinition<TStep>;
  readonly scene: WorkflowRendererScene<TStep>;
  readonly designer: WorkflowDesignerFacade;
  readonly handlers: WorkflowInteractionHandlers;
  readonly content?: ReactWorkflowContentRegistry<TStep>;
  readonly hostRegistration?: ActiveHostRegistrationLease<ContentContext<TStep>>;
  readonly edgeComponents?: WorkflowReactEdgeComponentRegistry;
  readonly onReady?: (designer: WorkflowDesignerFacade) => void;
  readonly onNodeClick?: (context: WorkflowInteractionContextMap['nodeClick']) => void;
  readonly onNodeDoubleClick?: (context: WorkflowInteractionContextMap['nodeDoubleClick']) => void;
  readonly onNodeDrag?: (context: WorkflowInteractionContextMap['nodeDrag']) => void;
  readonly onNodeResize?: (context: WorkflowInteractionContextMap['nodeResize']) => void;
  readonly onEdgeClick?: (context: WorkflowInteractionContextMap['edgeClick']) => void;
  readonly onDesignChange?: (context: WorkflowInteractionContextMap['designChange']) => void;
  readonly onDiagnostic?: (context: WorkflowInteractionContextMap['diagnostic']) => void;
  readonly onError?: (context: WorkflowInteractionContextMap['error']) => void;
}

export interface ReactWorkflowRendererRef {
  readonly getDesigner: () => WorkflowDesignerFacade;
}

type RendererContext = WorkflowInteractionContextMap[WorkflowInteractionKind];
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

type ReactContentLookup<TStep extends WorkflowStep> =
  | Readonly<{ readonly kind: 'none' }>
  | Readonly<{
      readonly kind: 'failure';
      readonly reason: 'registration-missing' | 'registration-incompatible';
    }>
  | Readonly<{
      readonly kind: 'ready';
      readonly registration: ReactWorkflowContentRegistration<TStep>;
      readonly slots: Readonly<
        Partial<Record<ContentSlot, ReactWorkflowContentRenderProp<TStep>>>
      >;
      readonly observer?: (signal: ContentLifecycleSignal<TStep>) => unknown;
    }>;

const createReactContentLookup = <TStep extends WorkflowStep>(
  registry: ReactWorkflowContentRegistry<TStep> | undefined,
): ((delivery: ContentDelivery<TStep> | null) => ReactContentLookup<TStep>) => {
  const cache = new Map<string, Exclude<ReactContentLookup<TStep>, { readonly kind: 'none' }>>();
  return delivery => {
    if (delivery === null) return { kind: 'none' };
    const cached = cache.get(delivery.key);
    if (cached !== undefined) return cached;
    let result: Exclude<ReactContentLookup<TStep>, { readonly kind: 'none' }>;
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
          if (adapter.kind !== 'data' || adapter.value !== 'react') {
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
                Record<ContentSlot, ReactWorkflowContentRenderProp<TStep>>
              > = {};
              let failedReflection = false;
              for (const slot of CONTENT_SLOT_ORDER) {
                const entry = ownDescriptorValue(slotsEntry.value, slot);
                if (entry.kind === 'error') {
                  failedReflection = true;
                  break;
                }
                if (entry.kind === 'data' && typeof entry.value === 'function') {
                  slots[slot] = entry.value as ReactWorkflowContentRenderProp<TStep>;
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
                  registration: registration as ReactWorkflowContentRegistration<TStep>,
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
interface ReactContentErrorBoundaryProps {
  readonly children?: ReactNode;
  readonly fallback: ReactNode;
  readonly onFailure: () => void;
  readonly resetIdentity: readonly unknown[];
}

interface ReactContentErrorBoundaryState {
  readonly failed: boolean;
}

class ReactContentErrorBoundary extends Component<
  ReactContentErrorBoundaryProps,
  ReactContentErrorBoundaryState
> {
  state: ReactContentErrorBoundaryState = { failed: false };

  static getDerivedStateFromError(): ReactContentErrorBoundaryState {
    return { failed: true };
  }

  componentDidCatch(): void {
    this.props.onFailure();
  }

  componentDidUpdate(previous: ReactContentErrorBoundaryProps): void {
    if (
      this.state.failed
      && (
        previous.resetIdentity.length !== this.props.resetIdentity.length
        || previous.resetIdentity.some(
          (value, index) => value !== this.props.resetIdentity[index],
        )
      )
    ) {
      this.setState({ failed: false });
    }
  }

  render(): ReactNode {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

const notifyReactLifecycle = (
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

interface ReactContentSlotProps {
  readonly nodeId: string;
  readonly nodeIdentity: string;
  readonly registry: object;
  readonly keyValue: string;
  readonly slot: ContentSlot;
  readonly context: ContentContext;
  readonly implementation: ReactWorkflowContentRenderProp;
  readonly observer?: (signal: ContentLifecycleSignal) => unknown;
  readonly onCommit: () => void;
}

const ReactContentSlot = (props: ReactContentSlotProps): ReactNode => {
  const state = useRef<{
    active: boolean;
    effectToken?: object;
    nodeId: string;
    nodeIdentity: string;
    registry: object;
    keyValue: string;
    slot: ContentSlot;
    context: ContentContext;
    implementation: ReactWorkflowContentRenderProp;
    observer?: (signal: ContentLifecycleSignal) => unknown;
  }>({
    active: false,
    nodeId: props.nodeId,
    nodeIdentity: props.nodeIdentity,
    registry: props.registry,
    keyValue: props.keyValue,
    slot: props.slot,
    context: props.context,
    implementation: props.implementation,
    observer: props.observer,
  });

  useEffect(() => {
    const effectToken = {};
    state.current.effectToken = effectToken;
    queueMicrotask(() => {
      if (state.current.effectToken !== effectToken || state.current.active) return;
      state.current.active = true;
      notifyReactLifecycle(
        state.current.observer,
        'mount',
        state.current.keyValue,
        state.current.slot,
        state.current.context,
      );
      props.onCommit();
    });
    return () => {
      queueMicrotask(() => {
        if (state.current.effectToken !== effectToken) return;
        state.current.effectToken = undefined;
        if (!state.current.active) return;
        notifyReactLifecycle(
          state.current.observer,
          'unmount',
          state.current.keyValue,
          state.current.slot,
          state.current.context,
        );
        state.current.active = false;
      });
    };
  }, []);

  useEffect(() => {
    const current = state.current;
    const replaced = current.nodeId !== props.nodeId
      || current.nodeIdentity !== props.nodeIdentity
      || current.registry !== props.registry
      || current.keyValue !== props.keyValue
      || current.slot !== props.slot
      || current.implementation !== props.implementation
      || current.observer !== props.observer;
    if (current.active && replaced) {
      notifyReactLifecycle(
        current.observer,
        'unmount',
        current.keyValue,
        current.slot,
        current.context,
      );
      notifyReactLifecycle(props.observer, 'mount', props.keyValue, props.slot, props.context);
      props.onCommit();
    } else if (current.active && current.context !== props.context) {
      notifyReactLifecycle(props.observer, 'update', props.keyValue, props.slot, props.context);
      props.onCommit();
    }
    current.nodeId = props.nodeId;
    current.nodeIdentity = props.nodeIdentity;
    current.registry = props.registry;
    current.keyValue = props.keyValue;
    current.slot = props.slot;
    current.context = props.context;
    current.implementation = props.implementation;
    current.observer = props.observer;
  });

  return props.implementation({ slot: props.slot, context: props.context });
};

const structuredFallback = (
  data: ReactWorkflowNodeData,
  slot: ContentSlot,
): ReactNode => slot === 'title'
  ? createElement('span', { 'data-hexasync-text-fallback': '' }, data.fallbackText)
  : null;

const completeFallback = (data: ReactWorkflowNodeData): ReactNode => createElement(
  'span',
  {
    'data-hexasync-text-fallback': '',
    role: 'group',
    'aria-label': data.accessibleName,
    style: data.contentStyles.title,
  },
  data.fallbackText,
);

interface NativeGeometryBatch {
  readonly updates: Parameters<ReactFlowState['updateNodeInternals']>[0];
  frame?: number;
}
const nativeGeometryBatches = new WeakMap<object, NativeGeometryBatch>();

const NativePortAnchors = ({ data, nativeNodeId, root }: Readonly<{
  data: ReactWorkflowNodeData;
  nativeNodeId: string;
  root: RefObject<HTMLSpanElement | null>;
}>) => {
  const store = useStoreApi();
  const flowId = useStore(state => state.rfId);
  const noPanClassName = useStore(state => state.noPanClassName);
  const connecting = useStore(state => state.connection.inProgress || !!state.connectionClickStartHandle);
  const mounted = useRef(false);
  useLayoutEffect(() => {
    // Native node observation admits the initial real DOM; subsequent port changes need
    // one public store refresh. Direct refs preserve quoted, qualified IDs without CSS selectors.
    if (!mounted.current) { mounted.current = true; return; }
    const nodeElement = root.current?.closest<HTMLDivElement>('.react-flow__node');
    if (nodeElement === undefined || nodeElement === null || nodeElement.dataset.id !== nativeNodeId) return;
    let batch = nativeGeometryBatches.get(store.getState);
    if (batch === undefined) {
      batch = { updates: new Map() };
      nativeGeometryBatches.set(store.getState, batch);
    }
    const ownedBatch = batch;
    ownedBatch.updates.set(nativeNodeId, { id: nativeNodeId, nodeElement, force: true });
    if (ownedBatch.frame === undefined) ownedBatch.frame = requestAnimationFrame(() => {
      ownedBatch.frame = undefined;
      store.getState().updateNodeInternals(ownedBatch.updates, { triggerFitView: false });
      ownedBatch.updates.clear();
    });
    return () => {
      if (ownedBatch.updates.get(nativeNodeId)?.nodeElement === nodeElement) ownedBatch.updates.delete(nativeNodeId);
      if (ownedBatch.updates.size === 0 && ownedBatch.frame !== undefined) {
        cancelAnimationFrame(ownedBatch.frame);
        ownedBatch.frame = undefined;
      }
    };
  }, [nativeNodeId, root, store, data.ports, data.portStyles, data.portStyle, connecting]);
  return data.ports.map(port => {
    const type = port.handleType ?? (port.side === 'right' || port.side === 'bottom' ? 'source' : 'target');
    const position = portPosition(port.side);
    const style = portOffsetStyle(port, data.portStyles[port.id] ?? data.portStyle);
    if (connecting) return createElement(Handle, {
      key: port.id, id: port.id, type, position, isConnectable: false,
      style, 'aria-label': port.accessibleName,
    });
    return createElement('div', {
      key: port.id,
      'data-id': `${flowId}-${nativeNodeId}-${port.id}-${type}`,
      'data-handleid': port.id,
      'data-nodeid': nativeNodeId,
      'data-handlepos': position,
      className: `react-flow__handle react-flow__handle-${position} nodrag ${noPanClassName} ${type} connectablestart connectableend`,
      style,
      'aria-label': port.accessibleName,
    });
  });
};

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

const TextFallbackNode = ({ data }: Readonly<{ data: ReactWorkflowNodeData }>) => {
  const nativeNodeId = useNodeId();
  const root = useRef<HTMLSpanElement | null>(null);
  const emittedFailures = useRef(new Map<string, ContentSlot>());
  const projectedFailure = useRef<string | undefined>(undefined);
  const mutableData = data as ReactWorkflowNodeData & {
    contentDiagnostic?: DesignerDiagnostic;
  };
  const emitFailure = (slot: ContentSlot, diagnostic?: DesignerDiagnostic): void => {
    const failure = diagnostic ?? createContentRenderDiagnostic({
      nodeId: data.nodeId,
      delivery: data.contentDelivery!,
      slot,
      reason: 'render-failed',
    });
    mutableData.contentDiagnostic = failure;
    if (emittedFailures.current.has(failure.id)) return;
    emittedFailures.current.set(failure.id, slot);
    try {
      data.onContentDiagnostic?.(failure);
    } catch {
      // Diagnostic observers do not replace the safe content fallback.
    }
  };
  const clearFailure = (slot: ContentSlot): void => {
    for (const [id, failedSlot] of emittedFailures.current) {
      if (failedSlot === slot) emittedFailures.current.delete(id);
    }
    if (mutableData.contentDiagnostic?.safeDetails.slot === slot) {
      mutableData.contentDiagnostic = undefined;
    }
  };

  useEffect(() => {
    const diagnostic = data.contentDiagnostic;
    if (projectedFailure.current !== undefined && projectedFailure.current !== diagnostic?.id) {
      emittedFailures.current.delete(projectedFailure.current);
    }
    projectedFailure.current = diagnostic?.id;
    if (diagnostic === undefined) return;
    const slotValue = diagnostic.safeDetails.slot;
    const slot = typeof slotValue === 'string'
      && (CONTENT_SLOT_ORDER as readonly string[]).includes(slotValue)
      ? slotValue as ContentSlot
      : 'full-content';
    emitFailure(slot, diagnostic);
  }, [data.contentDiagnostic]);

  const controls: ReactNode[] = [
    ...(nativeNodeId === null ? data.ports.map(port => createElement(Handle, {
      key: port.id,
      id: port.id,
      type: port.handleType ?? (port.side === 'right' || port.side === 'bottom' ? 'source' : 'target'),
      position: portPosition(port.side),
      isConnectable: false,
      style: portOffsetStyle(port, data.portStyles[port.id] ?? data.portStyle),
      'aria-label': port.accessibleName,
    })) : [createElement(NativePortAnchors, { key: 'ports', data, nativeNodeId, root })]),
    data.resizable
      ? createElement(NodeResizer, {
          key: 'resize',
          isVisible: true,
          ...(data.shape?.resize?.minWidth === undefined
            ? {} : { minWidth: data.shape.resize.minWidth }),
          ...(data.shape?.resize?.minHeight === undefined
            ? {} : { minHeight: data.shape.resize.minHeight }),
          ...(data.shape?.resize?.maxWidth === undefined
            ? {} : { maxWidth: data.shape.resize.maxWidth }),
          ...(data.shape?.resize?.maxHeight === undefined
            ? {} : { maxHeight: data.shape.resize.maxHeight }),
          keepAspectRatio: data.shape?.resize?.constraint === 'equal-axis',
          handleStyle: data.resizeHandleStyle,
          lineStyle: { borderColor: String(data.resizeHandleStyle.borderColor) },
        })
      : null,
  ];

  const delivery = data.contentDelivery;
  const registration = data.contentRegistration;
  const slots = data.contentSlots;
  const observer = data.contentLifecycle;
  const nodeIdentity = JSON.stringify([delivery?.context.workflowPath, data.nodeId]);
  let interior: ReactNode = completeFallback(data);
  if (registration !== undefined && slots !== undefined) {
    const activeSlots = new Set<ContentSlot>();
    const fullSlot = slots['full-content'];
    if (fullSlot !== undefined) {
      activeSlots.add('full-content');
    } else {
      for (const slot of CONTENT_SLOT_ORDER.slice(1)) {
        if (slots[slot] !== undefined) activeSlots.add(slot);
      }
    }
    for (const [id, failedSlot] of emittedFailures.current) {
      if (!activeSlots.has(failedSlot)) emittedFailures.current.delete(id);
    }
    const currentFailedSlot = mutableData.contentDiagnostic?.safeDetails.slot;
    if (
      currentFailedSlot !== undefined
      && !activeSlots.has(currentFailedSlot as ContentSlot)
    ) {
      mutableData.contentDiagnostic = undefined;
    }
  }
  if (delivery !== undefined && registration !== undefined && slots !== undefined) {
    const full = slots['full-content'];
    if (full !== undefined) {
      interior = createElement(ReactContentErrorBoundary, {
        fallback: completeFallback(data),
        onFailure: () => emitFailure('full-content'),
        resetIdentity: [nodeIdentity, delivery.key, data.contentContext, registration, full],
      }, createElement(ReactContentSlot, {
        nodeId: data.nodeId,
        nodeIdentity,
        registry: registration,
        keyValue: delivery.key,
        slot: 'full-content',
        context: delivery.context,
        implementation: full,
        observer,
        onCommit: () => clearFailure('full-content'),
      }));
    } else {
      interior = CONTENT_SLOT_ORDER.slice(1).map(slot => {
        const implementation = slots[slot];
        const fallback = structuredFallback(data, slot);
        return createElement('span', {
          key: slot,
          'data-hexasync-content-slot': slot,
          style: implementation !== undefined || slot === 'title' ? data.contentStyles[slot] : undefined,
        }, implementation !== undefined
          ? createElement(ReactContentErrorBoundary, {
              fallback,
              onFailure: () => emitFailure(slot),
              resetIdentity: [
                nodeIdentity,
                delivery.key,
                data.contentContext,
                registration,
                implementation,
              ],
            }, createElement(ReactContentSlot, {
              nodeId: data.nodeId,
              nodeIdentity,
              registry: registration,
              keyValue: delivery.key,
              slot,
              context: delivery.context,
              implementation,
              observer,
              onCommit: () => clearFailure(slot),
            }))
          : fallback);
      });
    }
  }

  const safeArea = data.contentContext?.presentation.contentSafeArea;
  return createElement('span', {
    ref: root,
    role: 'group',
    'aria-label': data.accessibleName,
    style: { position: 'relative', display: 'block', width: '100%', height: '100%' },
  }, [
    createElement('span', {
      key: 'content',
      'data-hexasync-node-content': '',
      style: safeArea === undefined ? { overflow: 'hidden' } : {
        position: 'absolute',
        left: safeArea.x,
        top: safeArea.y,
        width: safeArea.width,
        height: safeArea.height,
        overflow: 'hidden',
      },
    }, interior),
    ...(data.hostBusinessActionContext === undefined
      || data.hostBusinessActions === undefined
      || data.hostBusinessActions.length === 0
      ? []
      : [createElement('div', {
          key: 'business-actions',
          role: 'group',
          'aria-label': 'Business actions',
          'data-hexasync-business-actions': '',
          className: 'nodrag nopan',
          draggable: false,
          onPointerDown: event => event.stopPropagation(),
          onDoubleClick: event => event.stopPropagation(),
          onKeyDown: event => event.stopPropagation(),
          style: { position: 'absolute', left: 4, bottom: 4, zIndex: 1, pointerEvents: 'auto' },
        }, data.hostBusinessActions.map(action => createElement('button', {
          key: action.id,
          type: 'button',
          draggable: false,
          onPointerDown: event => event.stopPropagation(),
          onClick: event => {
            event.stopPropagation();
            invokeHostBusinessAction(
              action,
              data.hostBusinessActionContext!,
              data.onHostBusinessActionError,
            );
          },
        }, action.label)))]),
    ...controls,
  ]);
};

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
  data: ReactWorkflowEdgeData,
  placement: 'start' | 'end',
) => {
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
    strokeWidth: data.markerStyle.strokeWidth ?? 2,
    ...(data.markerStyle.opacity === undefined ? {} : { opacity: data.markerStyle.opacity }),
    vectorEffect: 'non-scaling-stroke',
  };
  const shape = marker.form === 'closed-triangle'
    ? createElement('path', { d: 'M -10 -5 L 0 0 L -10 5 Z', fill: color, ...common })
    : marker.form === 'open-chevron'
      ? createElement('path', { d: 'M -10 -5 L 0 0 L -10 5', fill: 'none', ...common })
      : marker.form === 'diamond'
        ? createElement('path', { d: 'M 0 0 L -5 -5 L -10 0 L -5 5 Z', fill: color, ...common })
        : marker.form === 'circle'
          ? createElement('circle', { cx: -5, cy: 0, r: 5, fill: color, ...common })
          : createElement('path', { d: 'M 0 -6 L 0 6', fill: 'none', ...common });
  return createElement('g', {
    key: `marker-${placement}`,
    transform: `translate(${point.x} ${point.y}) rotate(${angle})`,
    'data-connection-marker': placement,
    'data-marker-form': marker.form,
  }, shape);
};

const connectionCrossings = (
  data: ReactWorkflowEdgeData,
): ReactNode[] => {
  const elements: ReactNode[] = [];
  for (const [index, crossing] of data.crossings.entries()) {
    const treatment = crossing.treatment;
    if (treatment.edgeId !== data.sourceRoute.id) continue;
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
      elements.push(
        createElement('path', {
          ...common,
          key: `crossing-${index}-halo`,
          style: { stroke: data.crossingBackgroundColor, strokeWidth: 6, fill: 'none' },
          'data-crossing-halo': '',
        }),
        createElement('path', {
          ...common,
          style: { stroke: color, strokeWidth: 2, fill: 'none' },
          'data-crossing-treatment': treatment.mode,
        }),
      );
      continue;
    }
    const style = treatment.mode === 'gap'
      ? { stroke: data.crossingBackgroundColor, strokeWidth: 8, fill: 'none' }
      : treatment.mode === 'elevation'
        ? { stroke: color, strokeWidth: 3, fill: 'none', filter: 'drop-shadow(0 2px 1px rgba(0,0,0,0.35))' }
        : { stroke: color, strokeWidth: 2, fill: 'none' };
    elements.push(createElement('path', {
      ...common,
      style,
      'data-crossing-treatment': treatment.mode,
    }));
  }
  return elements;
};

interface TextFallbackEdgeProps {
  readonly data?: ReactWorkflowEdgeData;
  readonly sourceX: number;
  readonly sourceY: number;
  readonly targetX: number;
  readonly targetY: number;
  readonly style?: CSSProperties;
  readonly labelStyle?: CSSProperties;
  readonly labelBgStyle?: CSSProperties;
  readonly markerStart?: string;
  readonly markerEnd?: string;
}

const TextFallbackEdge = ({
  data,
  sourceX,
  sourceY,
  targetX,
  targetY,
  style,
  labelStyle,
  labelBgStyle,
}: TextFallbackEdgeProps) => {
  const points = data === undefined
    ? [{ x: sourceX, y: sourceY }, { x: targetX, y: targetY }]
    : liveConnectionPoints(
        data.points,
        data.connectionAppearance.edge.path,
        sourceX,
        sourceY,
        targetX,
        targetY,
      );
  const path = connectionPath(
    points,
    data?.connectionAppearance.edge.path ?? 'straight',
  );
  return createElement('g', {
    role: 'group',
    'aria-label': data?.fallbackText,
    'data-focused': data?.focused || undefined,
    'data-connection-path': data?.connectionAppearance.edge.path,
    'data-connection-stroke': data?.connectionAppearance.edge.stroke,
  }, [
    createElement(BaseEdge, { key: 'path', path, style }),
    ...(data === undefined ? [] : connectionCrossings(data)),
    ...(data === undefined
      ? []
      : [connectionMarker(points, data, 'start'), connectionMarker(points, data, 'end')]),
    createElement(EdgeText, {
      key: 'label',
      x: data?.label.anchor.x ?? (sourceX + targetX) / 2,
      y: data?.label.anchor.y ?? (sourceY + targetY) / 2,
      label: data?.fallbackText,
      labelStyle,
      labelShowBg: true,
      labelBgStyle,
    }),
  ]);
};

const MemoizedTextFallbackNode = memo(TextFallbackNode);
const MemoizedTextFallbackEdge = memo(TextFallbackEdge);

const registeredType = (
  key: string | undefined,
  registry: WorkflowReactEdgeComponentRegistry,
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

interface ReactThemeStyles {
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


interface ReactProjectionCache<TStep extends WorkflowStep> {
  readonly snapshot: RendererProjectionSnapshot;
  themeKey?: string;
  themeStyles?: ReactThemeStyles;
  themeVersion?: number;
  portVersion?: number;
  portKey?: string;
  ports?: Map<string, Readonly<{ type: 'source' | 'target'; style: Readonly<Record<string, string | number>> }>>;
  nodes: Map<string, { key: string; source: TStep; aliases: readonly unknown[]; latest: { classification: WorkflowRendererNode<TStep>['classification']; designState: NodeDesign | undefined; onContentDiagnostic: ReactWorkflowProjectionInput<TStep>['onContentDiagnostic'] }; value: Node<ReactWorkflowNodeData<TStep>> }>;
  edges: Map<string, { key: string; source: TStep; aliases: readonly unknown[]; latest: { sourceRoute: WorkflowRendererRoute<TStep>['sourceRoute'] }; value: Edge<ReactWorkflowEdgeData<TStep>> }>;
  projectedNodes?: readonly Node<ReactWorkflowNodeData<TStep>>[];
  projectedEdges?: readonly Edge<ReactWorkflowEdgeData<TStep>>[];
  nodeTypes?: Record<string, ComponentType>;
  edgeTypes?: Record<string, ComponentType>;
  components?: Array<readonly [string, ComponentType]>;
}

const cloneWithDescriptors = <TValue extends object>(value: TValue): TValue =>
  Object.create(Object.getPrototypeOf(value), Object.getOwnPropertyDescriptors(value));

/** Pure deterministic translation from the shared controlled scene into XYFlow props. */
const projectReactScene = <TStep extends WorkflowStep>(
  input: ReactWorkflowProjectionInput<TStep>,
  cache?: ReactProjectionCache<TStep>,
  stageAliasUpdate?: (publish: () => void) => void,
): ReactWorkflowFlowProjection<TStep> => {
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
  const nodeTypes: Record<string, ComponentType> = cache?.nodeTypes ?? Object.create(null);
  nodeTypes[TEXT_FALLBACK_TYPE] = MemoizedTextFallbackNode as unknown as ComponentType;
  if (cache !== undefined) cache.nodeTypes = nodeTypes;
  const components = Object.entries(edgeComponents);
  const sameComponents = cache?.components !== undefined
    && components.length === cache.components.length
    && components.every(([key, value], index) => key === cache.components![index]![0] && value === cache.components![index]![1]);
  const edgeTypes: Record<string, ComponentType> = sameComponents ? cache!.edgeTypes! : Object.create(null);
  if (!sameComponents) {
    edgeTypes[EDGE_FALLBACK_TYPE] = MemoizedTextFallbackEdge as unknown as ComponentType;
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
  const nextNodes: ReactProjectionCache<TStep>['nodes'] = new Map();
  const nextEdges: ReactProjectionCache<TStep>['edges'] = new Map();


  const lookupContent = createReactContentLookup(input.content);
  const hostBusinessActions = input.hostBusinessActions !== undefined
    && input.hostBusinessActions.length > 0
    ? input.hostBusinessActions
    : undefined;
  const nodes: Node<ReactWorkflowNodeData<TStep>>[] = input.scene.nodes.map(node => {
    const id = projectWorkflowRendererId(scopedNodeIds, node.workflowPath, node.id);
    const selected = selectedNodes.some(candidate => isWorkflowRendererIdentity(candidate, 'node', node.workflowPath, node.id));
    const classification = node.classification;
    const designState = node.designState;
    const shape = node.shape;
    const ports = node.ports;
    const sourceStep = node.sourceStep;
    const position = node.localBounds === undefined ? designState?.position ?? node.bounds : node.bounds;
    // Classification/design remain live getter-cell aliases; only the resolved
    // position contributes to intrinsic node props.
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
    if (nodeKey !== undefined && previous?.key === nodeKey && previous.source === sourceStep && copiedPortsStable
      && cache!.snapshot.canReuse(previous.aliases[0], shape)
      && cache!.snapshot.canReuse(previous.aliases[1], ports)
      && previous.aliases[2] === copiedPortsStable) {
      if (previous.latest.classification !== classification
        || previous.latest.designState !== designState
        || previous.latest.onContentDiagnostic !== input.onContentDiagnostic) {
        stageAliasUpdate?.(() => {
          previous.latest.classification = classification;
          previous.latest.designState = designState;
          previous.latest.onContentDiagnostic = input.onContentDiagnostic;
          previous.value = { ...previous.value, data: cloneWithDescriptors(previous.value.data) };
        });
      }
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
    const latest = nodeKey === undefined ? undefined : { classification, designState, onContentDiagnostic: input.onContentDiagnostic };
    const data: ReactWorkflowNodeData<TStep> = {
      nodeId: node.id,
      sourceStep,
      classification,
      designState,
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
    if (latest !== undefined) {
      // Native callbacks resolve the current scene; these cache-only aliases also keep
      // observable node data current without refreshing equivalent intrinsic props.
      Object.defineProperties(data, {
        classification: { enumerable: true, get: () => latest.classification },
        designState: { enumerable: true, get: () => latest.designState },
        onContentDiagnostic: { enumerable: true, get: () => latest.onContentDiagnostic },
      });
    }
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
    } as Node<ReactWorkflowNodeData<TStep>>;
    if (nodeKey !== undefined && aliases !== undefined && latest !== undefined) nextNodes.set(id, { key: nodeKey, source: sourceStep, aliases, latest, value });
    return value;
  });

  const edges: Edge<ReactWorkflowEdgeData<TStep>>[] = input.scene.routes.map(route => {
    const id = projectWorkflowRendererId(scopedRouteIds, route.workflowPath, route.id);
    const selected = selectedRoutes.some(candidate => isWorkflowRendererIdentity(candidate, 'route', route.workflowPath, route.id));
    // Use the already-admitted scene endpoint, never inspect opaque route source payloads.
    const source = nextNodes.get(projectWorkflowRendererId(scopedNodeIds, route.source.workflowPath, route.source.id))?.source;
    const sourceRoute = route.sourceRoute;
    const { points, localPoints, sourcePort, targetPort, crossings, label, connectionAppearance } = route;
    const edgeKey = source === undefined || themeKey === undefined || registeredType(route.componentKey, edgeComponents, EDGE_FALLBACK_TYPE) !== EDGE_FALLBACK_TYPE
      ? undefined : cache?.snapshot([
      cache?.themeVersion, route.source, route.target, route.sourcePortId, route.targetPortId,
      points, localPoints, sourcePort, targetPort, crossings,
      label, connectionAppearance, route.componentKey, route.visualLabel,
      route.accessibleName, route.style, selected, input.scene.preferences.pointer, scopedNodeIds,
      focus !== undefined && isWorkflowRendererIdentity(focus, 'route', route.workflowPath, route.id),
    ], route);
    const copiedCrossingsStable = edgeKey !== undefined && (cache!.snapshot.isImmutable(crossings) || crossings.length === 0);
    const aliases = edgeKey === undefined ? undefined : [points, localPoints, sourcePort, targetPort, crossings, label, connectionAppearance, copiedCrossingsStable];
    const previous = cache?.edges.get(id);
    if (sameComponents && edgeKey !== undefined && previous?.key === edgeKey && previous.source === source && copiedCrossingsStable
      && aliases?.every((value, index) => cache!.snapshot.canReuse(previous.aliases[index], value))) {
      if (previous.latest.sourceRoute !== sourceRoute) stageAliasUpdate?.(() => {
        previous.latest.sourceRoute = sourceRoute;
        previous.value = { ...previous.value, data: cloneWithDescriptors(previous.value.data!) };
      });
      nextEdges.set(id, previous);
      return previous.value;
    }
    const crossingTreatment = crossings.find(crossing =>
      crossing.treatment.edgeId === route.id)?.treatment.mode;
    const markerStyle = projectDesignerThemeConnectionMarker(input.scene.theme, route);
    const latest = edgeKey === undefined ? undefined : { sourceRoute };
    const data: ReactWorkflowEdgeData<TStep> = {
      sourceRoute,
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
    if (latest !== undefined) {
      Object.defineProperty(data, 'sourceRoute', { enumerable: true, get: () => latest.sourceRoute });
    }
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
    } as Edge<ReactWorkflowEdgeData<TStep>>;
    if (edgeKey !== undefined && source !== undefined && aliases !== undefined && latest !== undefined) nextEdges.set(id, { key: edgeKey, source, aliases, latest, value });
    return value;
  });

  const projection: ReactWorkflowFlowProjection<TStep> = {
    theme: input.scene.theme,
    canvasStyle: themeStyles.canvas,
    nodes: cache?.projectedNodes?.length === nodes.length && nodes.every((node, index) => node === cache.projectedNodes![index])
      ? cache.projectedNodes : nodes,
    edges: cache?.projectedEdges?.length === edges.length && edges.every((edge, index) => edge === cache.projectedEdges![index])
      ? cache.projectedEdges : edges,
    diagnosticMarkers: input.scene.diagnosticMarkers,
    nodeTypes,
    edgeTypes,
  };
  if (cache !== undefined) {
    cache.nodes = nextNodes; cache.edges = nextEdges;
    cache.projectedNodes = projection.nodes; cache.projectedEdges = projection.edges;
  }
  cache?.snapshot.finishFrame();
  if (qaProjectionObserver !== undefined) qaProjectionObserver(performance.now() - qaStarted);
  return projection;
};

export const projectWorkflowSceneToReactFlow = <TStep extends WorkflowStep>(
  input: ReactWorkflowProjectionInput<TStep>,
): ReactWorkflowFlowProjection<TStep> => projectReactScene(input);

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
    readonly position?: Readonly<{ x: number; y: number }>;
    readonly size?: Readonly<{ width: number; height: number }>;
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

const findSceneNode = (scene: WorkflowRendererScene, id: string): WorkflowRendererNode | undefined => {
  const scoped = workflowRendererUsesScopedIds(scene.nodes);
  return scene.nodes.find(node => projectWorkflowRendererId(scoped, node.workflowPath, node.id) === id);
};

const findSceneRoute = (scene: WorkflowRendererScene, id: string): WorkflowRendererRoute | undefined => {
  const scoped = workflowRendererUsesScopedIds(scene.routes);
  return scene.routes.find(route => projectWorkflowRendererId(scoped, route.workflowPath, route.id) === id);
};

const ReactWorkflowRendererInner = <TStep extends WorkflowStep>(
  props: ReactWorkflowRendererProps<TStep>,
  ref: React.ForwardedRef<ReactWorkflowRendererRef>,
) => {
  const subscribeToHostRegistration = useCallback(
    (listener: () => void) => props.hostRegistration?.subscribe(listener).dispose ?? (() => undefined),
    [props.hostRegistration],
  );
  const readHostRegistration = useCallback(
    () => props.hostRegistration?.isActive() ?? false,
    [props.hostRegistration],
  );
  const hostRegistrationActive = useSyncExternalStore(
    subscribeToHostRegistration,
    readHostRegistration,
    readHostRegistration,
  );
  const hostBusinessActions = hostRegistrationActive
    ? props.hostRegistration?.getBusinessActions()
    : undefined;
  const availability = props.designer.getInteractionAvailability();
  const projectionCache = useRef<ReactProjectionCache<TStep> | undefined>(undefined);
  projectionCache.current ??= { nodes: new Map(), edges: new Map(), snapshot: createRendererProjectionSnapshot() };
  const [, refreshCommittedAliases] = useReducer((version: number) => version + 1, 0);
  useEffect(() => () => {
    projectionCache.current?.nodes.clear();
    projectionCache.current?.edges.clear();
    projectionCache.current?.ports?.clear();
    projectionCache.current?.snapshot.clear();
    if (projectionCache.current !== undefined) {
      projectionCache.current.projectedNodes = undefined;
      projectionCache.current.projectedEdges = undefined;
    }
  }, []);
  // Render-local publications are discarded with an abandoned concurrent render.
  // Only the layout effect below may update getter cells already visible to consumers.
  const stagedAliasUpdates: Array<() => void> = [];
  const projection = projectReactScene({
    workflow: props.workflow,
    scene: props.scene,
    availability,
    content: props.content,
    hostBusinessActions,
    onHostBusinessActionError: cause => {
      void reportError(cause instanceof Error
        ? cause
        : new Error('Registered business action failed.', { cause }));
    },
    edgeComponents: props.edgeComponents,
    onContentDiagnostic: diagnostic => {
      const context = createWorkflowInteractionContext('diagnostic', {
        workflowPath: diagnostic.workflowPath,
        sourceWorkflow: props.workflow,
        diagnostic,
      });
      void dispatchAndNotify('diagnostic', context, props.onDiagnostic);
    },
  }, projectionCache.current, publish => stagedAliasUpdates.push(publish));

  useImperativeHandle(ref, () => ({ getDesigner: () => props.designer }), [props.designer]);
  const didNotifyReady = useRef(false);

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
    try {
      props.onError?.(context);
    } catch {
      // The terminal error callback must not create an unhandled recursive failure.
    }
  }

  const dispatchAndNotify = async <TKind extends WorkflowInteractionKind>(
    kind: TKind,
    context: WorkflowInteractionContextMap[TKind],
    callback?: (value: WorkflowInteractionContextMap[TKind]) => void,
  ): Promise<void> => {
    try {
      callback?.(context);
    } catch (cause) {
      await reportError(cause instanceof Error ? cause : new Error(String(cause)));
    }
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
    await dispatchAndNotify('designChange', context, props.onDesignChange);
  };

  const applyNodeUpdate = (
    sceneNode: WorkflowRendererNode,
    update: Readonly<{
      readonly position?: Readonly<{ x: number; y: number }>;
      readonly size?: Readonly<{ width: number; height: number }>;
    }>,
  ): WorkflowDesign | undefined => {
    const next = withNodeDesign(props.designer.getCurrentDesign(), sceneNode, update);
    if (next === undefined) return undefined;
    return applyRendererWorkflowDesign(props.designer, next).design;
  };

  const onNodeClick: NonNullable<ReactFlowProps['onNodeClick']> = (event, projectedNode) => {
    const node = findSceneNode(props.scene, projectedNode.id);
    if (node === undefined) return;
    const context = createWorkflowInteractionContext('nodeClick', {
      workflowPath: node.workflowPath,
      sourceWorkflow: props.workflow,
      sourceStep: node.sourceStep,
      nativeEvent: event,
    });
    void dispatchAndNotify('nodeClick', context, props.onNodeClick);
  };

  const onNodeDoubleClick: NonNullable<ReactFlowProps['onNodeDoubleClick']> = (event, projectedNode) => {
    const node = findSceneNode(props.scene, projectedNode.id);
    if (node === undefined) return;
    const context = createWorkflowInteractionContext('nodeDoubleClick', {
      workflowPath: node.workflowPath,
      sourceWorkflow: props.workflow,
      sourceStep: node.sourceStep,
      nativeEvent: event,
    });
    void dispatchAndNotify('nodeDoubleClick', context, props.onNodeDoubleClick);
  };

  const onEdgeClick: NonNullable<ReactFlowProps['onEdgeClick']> = (event, projectedEdge) => {
    const route = findSceneRoute(props.scene, projectedEdge.id);
    if (route === undefined) return;
    const context = createWorkflowInteractionContext('edgeClick', {
      workflowPath: route.workflowPath,
      sourceWorkflow: props.workflow,
      sourceRoute: route.sourceRoute,
      nativeEvent: event,
    });
    void dispatchAndNotify('edgeClick', context, props.onEdgeClick);
  };

  const onNodeDragStop: NonNullable<ReactFlowProps['onNodeDragStop']> = (event, projectedNode) => {
    const node = findSceneNode(props.scene, projectedNode.id);
    if (node === undefined) return;
    let designState: WorkflowDesign | undefined;
    try {
      if (!props.designer.getInteractionAvailability().nodeDrag.enabled) return;
      designState = applyNodeUpdate(node, {
        position: projectRendererNodeDesignPosition(node, projectedNode.position.x, projectedNode.position.y),
      });
    } catch (cause) {
      void reportError(cause instanceof Error ? cause : new Error(String(cause)));
      return;
    }
    if (designState === undefined) return;
    void (async () => {
      await emitDesignChange(designState);
      const context = createWorkflowInteractionContext('nodeDrag', {
        workflowPath: node.workflowPath,
        sourceWorkflow: props.workflow,
        sourceStep: node.sourceStep,
        designState,
        nativeEvent: event,
      });
      await dispatchAndNotify('nodeDrag', context, props.onNodeDrag);
    })();
  };

  const onNodesChange = (changes: NodeChange[]): void => {
    try {
      if (!props.designer.getInteractionAvailability().nodeResize.enabled) return;
    } catch (cause) {
      void reportError(cause instanceof Error ? cause : new Error(String(cause)));
      return;
    }
    for (const change of changes) {
      if (change.type !== 'dimensions' || change.resizing !== false || change.dimensions === undefined) continue;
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
        await dispatchAndNotify('nodeResize', context, props.onNodeResize);
      })();
    }
  };
  const nativeCallbacks = useRef({ onNodeClick, onNodeDoubleClick, onNodeDragStop, onNodesChange, onEdgeClick });
  useLayoutEffect(() => {
    if (stagedAliasUpdates.length > 0) {
      for (const publish of stagedAliasUpdates) publish();
      refreshCommittedAliases();
    }
    nativeCallbacks.current = { onNodeClick, onNodeDoubleClick, onNodeDragStop, onNodesChange, onEdgeClick };
  });
  // Stable native listeners use committed closures, never a suspended render's scene/designer.
  const stableCallbacks = useMemo(() => ({
    onNodeClick: ((...args) => nativeCallbacks.current.onNodeClick(...args)) as typeof onNodeClick,
    onNodeDoubleClick: ((...args) => nativeCallbacks.current.onNodeDoubleClick(...args)) as typeof onNodeDoubleClick,
    onNodeDragStop: ((...args) => nativeCallbacks.current.onNodeDragStop(...args)) as typeof onNodeDragStop,
    onNodesChange: ((...args) => nativeCallbacks.current.onNodesChange(...args)) as typeof onNodesChange,
    onEdgeClick: ((...args) => nativeCallbacks.current.onEdgeClick(...args)) as typeof onEdgeClick,
  }), []);

  useEffect(() => {
    if (didNotifyReady.current) return;
    didNotifyReady.current = true;
    try {
      props.onReady?.(props.designer);
    } catch (cause) {
      void reportError(cause instanceof Error ? cause : new Error(String(cause)));
    }
    const ready = createWorkflowInteractionContext('ready', {
      workflowPath: props.scene.workflowPath,
      sourceWorkflow: props.workflow,
    });
    void dispatchAndNotify('ready', ready);
  }, []);

  useEffect(() => {
    for (const diagnostic of props.scene.diagnostics) {
      const context = createWorkflowInteractionContext('diagnostic', {
        workflowPath: diagnostic.workflowPath.length > 0
          ? diagnostic.workflowPath : props.scene.workflowPath,
        sourceWorkflow: props.workflow,
        diagnostic,
      });
      void dispatchAndNotify('diagnostic', context, props.onDiagnostic);
    }
  }, [props.scene]);

  let diagnosticErrorStyle: DesignerThemeDiagnosticErrorStyle | undefined;
  const diagnosticMarkers = projection.diagnosticMarkers.map(marker => {
    diagnosticErrorStyle ??= projectDesignerThemeDiagnosticError(props.scene.theme);
    return createElement('svg', {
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
      createElement('line', {
        key: 'connector',
        x1: marker.sourcePoint.x,
        y1: marker.sourcePoint.y,
        x2: marker.point.x,
        y2: marker.point.y,
        stroke: diagnosticErrorStyle.stroke,
        strokeWidth: diagnosticErrorStyle.strokeWidth,
        strokeDasharray: '4 3',
        'aria-hidden': true,
      }),
      createElement('circle', {
        key: 'terminus',
        cx: marker.point.x,
        cy: marker.point.y,
        r: 6,
        fill: diagnosticErrorStyle.circleFill,
        stroke: diagnosticErrorStyle.stroke,
        'aria-hidden': true,
      }),
      createElement('text', {
        key: 'text',
        x: marker.point.x + 10,
        y: marker.point.y,
        dominantBaseline: 'middle',
        fill: diagnosticErrorStyle.labelFill,
        'aria-hidden': true,
      }, marker.accessibleName),
    ]);
  });
  return createElement(ReactFlow as ComponentType<Record<string, unknown>>, {
    nodes: projection.nodes,
    edges: projection.edges,
    nodeTypes: projection.nodeTypes,
    edgeTypes: projection.edgeTypes,
    style: projection.canvasStyle,
    nodesDraggable: availability.nodeDrag.enabled,
    nodesConnectable: false,
    ...stableCallbacks,
  }, diagnosticMarkers.length === 0
    ? undefined
    : createElement(ViewportPortal, null, diagnosticMarkers));
};

export const ReactWorkflowRenderer = forwardRef(ReactWorkflowRendererInner) as <
  TStep extends WorkflowStep = WorkflowStep,
>(props: ReactWorkflowRendererProps<TStep> & React.RefAttributes<ReactWorkflowRendererRef>) => React.ReactElement;

/* The package's own released version, generated by the Workflow Designer release-cohort generator. */
export { HEXASYNC_WORKFLOW_REACT_PACKAGE_VERSION } from './packageVersion.js';
