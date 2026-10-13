import type {
  EdgeCrossingInstruction,
  EdgeLabelInstruction,
  NodeDesign,
  RoutedEdge,
  WorkflowNavigationNode,
  WorkflowNavigationPreferences,
  WorkflowNavigationSelection,
  WorkflowRoutingRoute,
  WorkflowStep,
} from '@beehexa/workflow-designer-model';
import {
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  DESIGNER_SHAPE_DIMENSION_MAX,
  DESIGNER_SHAPE_DIMENSION_MIN,
  isDesignerShapeDimension,
  DESIGNER_NODE_RULE_PRECEDENCE,
  DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
  type DesignerShapeGeometryKind,
  type ResolvedDesignerTheme,
  type DesignerNodeClassification,
  type DesignerDiagnostic,
  type DesignerNodeRuleProvenance,
  type DesignerConnectivityEdgePath,
  type DesignerConnectivityHandleForm,
  type DesignerConnectivityMarkerForm,
  type DesignerConnectivityMarkerPlacement,
  type DesignerConnectivityRuleProvenance,
  type DesignerConnectivityStroke,
  type DesignerThemePaint,
} from '@beehexa/workflow-designer-profile';

export const CONTENT_RESOLUTION_SCHEMA_VERSION = 1 as const;
export const CONTENT_CONTEXT_SCHEMA_VERSION = 1 as const;
export const CONTENT_REGISTRATION_SCHEMA_VERSION = 1 as const;
export const CONTENT_LIFECYCLE_SCHEMA_VERSION = 1 as const;
export const CONTENT_SLOT_ORDER = Object.freeze([
  'full-content',
  'leading-icon',
  'trailing-icon',
  'eyebrow',
  'title',
  'body',
  'badges',
  'footer',
] as const);
export const CONTENT_RESOLUTION_PRECEDENCE = Object.freeze([
  'inline',
  'custom',
  'shape',
  'global',
] as const);

export type ContentResolutionSource = typeof CONTENT_RESOLUTION_PRECEDENCE[number];
export type ContentCandidateOutcome = 'absent' | 'selected' | 'shadowed';
export type ContentSlot = typeof CONTENT_SLOT_ORDER[number];
export type StructuredContentSlot = Exclude<ContentSlot, 'full-content'>;
export type ContentLifecyclePhase = 'mount' | 'update' | 'unmount';
export type ContentRenderFailureReason =
  | 'registration-missing'
  | 'registration-incompatible'
  | 'render-failed';

export interface ContentLifecycleSignal<TStep extends WorkflowStep = WorkflowStep> {
  readonly schemaVersion: typeof CONTENT_LIFECYCLE_SCHEMA_VERSION;
  readonly phase: ContentLifecyclePhase;
  readonly key: string;
  readonly slot: ContentSlot;
  readonly context: ContentContext<TStep>;
}

export interface ContentResolutionTraceEntry {
  readonly source: ContentResolutionSource;
  readonly key: string | null;
  readonly outcome: ContentCandidateOutcome;
}

export interface ContentResolutionTrace {
  readonly precedence: typeof CONTENT_RESOLUTION_PRECEDENCE;
  readonly candidates: readonly [
    ContentResolutionTraceEntry,
    ContentResolutionTraceEntry,
    ContentResolutionTraceEntry,
    ContentResolutionTraceEntry,
  ];
  readonly selectedSource: ContentResolutionSource | null;
  readonly selectedKey: string | null;
}

export interface WorkflowRendererPoint {
  readonly x: number;
  readonly y: number;
}

export interface WorkflowRendererBounds extends WorkflowRendererPoint {
  readonly width: number;
  readonly height: number;
}

export interface WorkflowRendererPolygonGeometry {
  readonly kind: 'polygon';
  readonly points: readonly WorkflowRendererPoint[];
}

export interface WorkflowRendererEllipseGeometry {
  readonly kind: 'ellipse';
  readonly center: WorkflowRendererPoint;
  readonly radiusX: number;
  readonly radiusY: number;
}

export type WorkflowRendererShapeGeometry =
  | WorkflowRendererPolygonGeometry
  | WorkflowRendererEllipseGeometry;

export interface WorkflowRendererShapeSize {
  readonly width: number;
  readonly height: number;
}

export type WorkflowRendererShapeResizeConstraint = 'equal-axis';

export interface WorkflowRendererShapeResize {
  readonly minWidth?: number;
  readonly minHeight?: number;
  readonly maxWidth?: number;
  readonly maxHeight?: number;
  readonly constraint?: WorkflowRendererShapeResizeConstraint;
}

export interface WorkflowRendererShape {
  readonly id: string;
  readonly kind: DesignerShapeGeometryKind;
  readonly geometry: WorkflowRendererShapeGeometry;
  readonly contentSafeArea: WorkflowRendererBounds;
  readonly size: WorkflowRendererShapeSize;
  readonly resize?: WorkflowRendererShapeResize;
}

const clampShapeDimension = (
  value: number,
  minimum: number | undefined,
  maximum: number | undefined,
): number => Math.min(maximum ?? Number.POSITIVE_INFINITY, Math.max(minimum ?? 0, value));

/** Applies one resolved renderer-neutral resize policy without deriving geometry in an adapter. */
export const constrainWorkflowRendererShapeSize = (
  shape: WorkflowRendererShape,
  requestedSize: WorkflowRendererShapeSize,
): WorkflowRendererShapeSize => {
  const requestedWidth = requestedSize.width;
  const requestedHeight = requestedSize.height;
  if (
    !isDesignerShapeDimension(requestedWidth)
    || !isDesignerShapeDimension(requestedHeight)
  ) {
    throw new TypeError(
      `Requested shape dimensions must be finite numbers from ${DESIGNER_SHAPE_DIMENSION_MIN} to ${DESIGNER_SHAPE_DIMENSION_MAX}.`,
    );
  }
  const resize = shape.resize;
  if (resize === undefined) {
    return Object.freeze({ width: shape.size.width, height: shape.size.height });
  }
  if (resize.constraint === 'equal-axis') {
    const scalar = clampShapeDimension(
      Math.max(requestedWidth, requestedHeight),
      resize.minWidth,
      resize.maxWidth,
    );
    return Object.freeze({ width: scalar, height: scalar });
  }
  return Object.freeze({
    width: clampShapeDimension(requestedWidth, resize.minWidth, resize.maxWidth),
    height: clampShapeDimension(requestedHeight, resize.minHeight, resize.maxHeight),
  });
};

export interface ResolvedConnectionAppearance {
  readonly color: DesignerThemePaint;
  readonly edge: Readonly<{
    readonly path: DesignerConnectivityEdgePath;
    readonly stroke: DesignerConnectivityStroke;
  }>;
  readonly marker: Readonly<{
    readonly form: DesignerConnectivityMarkerForm;
    readonly placement: DesignerConnectivityMarkerPlacement;
  }>;
  readonly sourceHandle: Readonly<{ readonly form: DesignerConnectivityHandleForm }>;
  readonly targetHandle: Readonly<{ readonly form: DesignerConnectivityHandleForm }>;
}

export type DesignerNodeRuleFallbackReason =
  | 'no-match'
  | 'invalid-rule'
  | 'evaluation-failed';

export interface DesignerNodeRuleFallback {
  readonly shapeId: 'default' | 'unknown';
  readonly reason: DesignerNodeRuleFallbackReason;
}

export interface DesignerNodeRuleTrace {
  readonly precedence: typeof DESIGNER_NODE_RULE_PRECEDENCE;
  readonly matches: readonly DesignerNodeRuleProvenance[];
  readonly winner: DesignerNodeRuleProvenance | null;
  readonly fallback: DesignerNodeRuleFallback | null;
}

export interface DesignerConnectionTrace {
  readonly precedence: typeof DESIGNER_CONNECTIVITY_RULE_PRECEDENCE;
  readonly matches: readonly DesignerConnectivityRuleProvenance[];
  readonly winner: DesignerConnectivityRuleProvenance | null;
}

export interface WorkflowRendererPort {
  readonly id: string;
  readonly nodeId: string;
  readonly side: 'top' | 'right' | 'bottom' | 'left';
  /** Fraction along the side axis, from 0 to 1; routed model offsets are converted from pixels. */
  readonly offset: number;
  readonly point: Readonly<{ readonly x: number; readonly y: number }>;
  readonly accessibleName: string;
  readonly connectionAppearance?: ResolvedConnectionAppearance;
}

export type WorkflowRendererNodeClassification = DesignerNodeClassification;
export type WorkflowRendererNodeRuleProvenance = DesignerNodeRuleProvenance;
export interface ContentPresentation {
  readonly bounds: WorkflowRendererBounds;
  readonly contentSafeArea: WorkflowRendererBounds;
  readonly accessibleName: string;
  readonly visualLabel: string;
  readonly style?: Readonly<Record<string, unknown>>;
}

export interface ContentContext<TStep extends WorkflowStep = WorkflowStep> {
  readonly schemaVersion: typeof CONTENT_CONTEXT_SCHEMA_VERSION;
  readonly sourceStep: TStep;
  readonly classification: WorkflowRendererNodeClassification;
  readonly shape: WorkflowRendererShape;
  readonly presentation: ContentPresentation;
  readonly designState?: NodeDesign;
  readonly workflowPath: readonly string[];
  readonly diagnostics: readonly DesignerDiagnostic[];
}

export interface ContentDelivery<TStep extends WorkflowStep = WorkflowStep> {
  readonly schemaVersion: typeof CONTENT_RESOLUTION_SCHEMA_VERSION;
  readonly key: string;
  readonly source: ContentResolutionSource;
  readonly region: 'full-content';
  readonly context: ContentContext<TStep>;
}
const CONTENT_FAILURE_CODES = Object.freeze({
  'registration-missing': 'DESIGNER_CONTENT_REGISTRATION_MISSING',
  'registration-incompatible': 'DESIGNER_CONTENT_REGISTRATION_INCOMPATIBLE',
  'render-failed': 'DESIGNER_CONTENT_RENDER_FAILED',
} as const);

const CONTENT_FAILURE_MESSAGES = Object.freeze({
  'registration-missing': 'The selected workflow content registration is missing.',
  'registration-incompatible': 'The selected workflow content registration is incompatible.',
  'render-failed': 'The selected workflow content implementation failed to render.',
} as const);

export const createContentRenderDiagnostic = <TStep extends WorkflowStep>(
  input: Readonly<{
    readonly nodeId: string;
    readonly delivery: ContentDelivery<TStep>;
    readonly slot: ContentSlot;
    readonly reason: ContentRenderFailureReason;
  }>,
): DesignerDiagnostic => {
  const workflowPath = Object.freeze([...input.delivery.context.workflowPath]);
  const safeDetails = Object.freeze({
    contentKey: input.delivery.key,
    slot: input.slot,
    reason: input.reason,
  });
  return Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: `designer:compatibility:content:${JSON.stringify([
      workflowPath,
      input.nodeId,
      input.delivery.key,
      input.slot,
      input.reason,
    ])}`,
    code: CONTENT_FAILURE_CODES[input.reason],
    severity: 'warning',
    phase: 'compatibility',
    workflowPath,
    sourceStepIdentity: input.nodeId,
    safeMessage: CONTENT_FAILURE_MESSAGES[input.reason],
    safeDetails,
  });
};

export const createDesignerNodeTraceTargetNotFoundDiagnostic = (
  workflowPath: readonly string[],
  stepIdentity: string,
): DesignerDiagnostic => {
  const frozenPath = Object.freeze([...workflowPath]);
  const safeDetails = Object.freeze({ stepIdentity });
  return Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: `designer:workflow:DESIGNER_NODE_TRACE_TARGET_NOT_FOUND:${JSON.stringify([
      frozenPath,
      safeDetails,
    ])}`,
    code: 'DESIGNER_NODE_TRACE_TARGET_NOT_FOUND',
    severity: 'error',
    phase: 'workflow',
    workflowPath: frozenPath,
    safeMessage: 'The exact node-rule trace target was not found in the compiled scene.',
    safeDetails,
  });
};

export const createDesignerConnectivityTraceTargetNotFoundDiagnostic = (
  workflowPath: readonly string[],
  sourceStepIdentity: string,
  targetStepIdentity: string,
  routeId?: string,
): DesignerDiagnostic => {
  const frozenPath = Object.freeze([...workflowPath]);
  const safeDetails = Object.freeze({
    sourceStepIdentity,
    targetStepIdentity,
    ...(routeId === undefined ? {} : { routeId }),
  });
  return Object.freeze({
    schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
    id: `designer:workflow:DESIGNER_CONNECTIVITY_TRACE_TARGET_NOT_FOUND:${JSON.stringify([
      frozenPath,
      safeDetails,
    ])}`,
    code: 'DESIGNER_CONNECTIVITY_TRACE_TARGET_NOT_FOUND',
    severity: 'error',
    phase: 'workflow',
    workflowPath: frozenPath,
    safeMessage: 'The exact connectivity trace target was not found in the compiled scene.',
    safeDetails,
  });
};

export interface ContentResolution<TStep extends WorkflowStep = WorkflowStep> {
  readonly schemaVersion: typeof CONTENT_RESOLUTION_SCHEMA_VERSION;
  readonly trace: ContentResolutionTrace;
  readonly delivery: ContentDelivery<TStep> | null;
}

export interface WorkflowRendererNode<TStep extends WorkflowStep = WorkflowStep>
  extends WorkflowNavigationNode {
  readonly sourceStep: TStep;
  readonly classification: WorkflowRendererNodeClassification;
  readonly classificationTrace: DesignerNodeRuleTrace;
  readonly designState?: NodeDesign;
  /** Canonical workflow-local geometry, when supplied by a hierarchical scene producer. */
  readonly localBounds?: WorkflowRendererBounds;
  readonly content: ContentResolution<TStep>;
  readonly ports: readonly WorkflowRendererPort[];
  readonly shape?: WorkflowRendererShape;
  readonly style?: Readonly<Record<string, unknown>>;
}

/**
 * Resolves the exact node context used by host business actions without making route authority
 * depend on an optional custom-content registration.
 */
export const resolveWorkflowRendererNodeContentContext = <TStep extends WorkflowStep>(
  node: WorkflowRendererNode<TStep>,
  diagnostics: readonly DesignerDiagnostic[],
): ContentContext<TStep> | undefined => {
  if (node.content.delivery !== null) return node.content.delivery.context;
  const width = node.bounds.width;
  const height = node.bounds.height;
  const shape = node.shape ?? Object.freeze({
    id: node.classification.shapeId,
    kind: 'rectangle' as const,
    geometry: Object.freeze({
      kind: 'polygon' as const,
      points: Object.freeze([
        Object.freeze({ x: 0, y: 0 }),
        Object.freeze({ x: width, y: 0 }),
        Object.freeze({ x: width, y: height }),
        Object.freeze({ x: 0, y: height }),
      ]),
    }),
    contentSafeArea: Object.freeze({ x: 0, y: 0, width, height }),
    size: Object.freeze({ width, height }),
  });
  const workflowPath = Object.freeze([...node.workflowPath]);
  const relevantDiagnostics = Object.freeze(diagnostics.filter(diagnostic =>
    diagnostic.routeId === undefined
    && diagnostic.sourceStepIdentity === node.id
    && diagnostic.workflowPath.length === workflowPath.length
    && diagnostic.workflowPath.every((segment, index) => segment === workflowPath[index])));
  return Object.freeze({
    schemaVersion: CONTENT_CONTEXT_SCHEMA_VERSION,
    sourceStep: node.sourceStep,
    classification: node.classification,
    shape,
    presentation: Object.freeze({
      bounds: Object.freeze({ ...node.bounds }),
      contentSafeArea: shape.contentSafeArea,
      accessibleName: node.accessibleName,
      visualLabel: node.visualLabel,
      ...(node.style === undefined ? {} : { style: node.style }),
    }),
    ...(node.designState === undefined ? {} : { designState: node.designState }),
    workflowPath,
    diagnostics: relevantDiagnostics,
  });
};

export interface WorkflowRendererRoute<TStep extends WorkflowStep = WorkflowStep>
  extends RoutedEdge {
  readonly sourceRoute: WorkflowRoutingRoute<TStep>;
  readonly sourcePortId: string;
  readonly targetPortId: string;
  readonly accessibleName: string;
  readonly visualLabel: string;
  readonly componentKey?: string;
  readonly style?: Readonly<Record<string, unknown>>;
  readonly connectionAppearance: ResolvedConnectionAppearance;
  readonly connectionTrace: DesignerConnectionTrace;
  readonly label: EdgeLabelInstruction;
  readonly crossings: readonly EdgeCrossingInstruction[];
}

export interface WorkflowRendererDiagnosticMarker {
  readonly id: string;
  readonly kind: 'missing-target';
  readonly workflowPath: readonly string[];
  readonly routeId: string;
  readonly sourceNodeId: string;
  readonly sourcePortId: string;
  readonly targetIdentity: string;
  readonly sourcePoint: WorkflowRendererPoint;
  readonly point: WorkflowRendererPoint;
  readonly accessibleName: string;
  readonly diagnosticId: string;
}

/** Host-composed, controlled renderer input shared by framework adapters. */
export interface WorkflowRendererScene<TStep extends WorkflowStep = WorkflowStep> {
  readonly theme: ResolvedDesignerTheme;
  readonly workflowPath: readonly string[];
  readonly nodes: readonly WorkflowRendererNode<TStep>[];
  readonly routes: readonly WorkflowRendererRoute<TStep>[];
  readonly diagnosticMarkers: readonly WorkflowRendererDiagnosticMarker[];
  readonly selection: WorkflowNavigationSelection;
  readonly diagnostics: readonly DesignerDiagnostic[];
  readonly preferences: WorkflowNavigationPreferences;
}

export interface WorkflowRendererIdentity {
  readonly kind: string;
  readonly workflowPath: readonly string[];
  readonly id: string;
}

export const isWorkflowRendererIdentity = (
  candidate: WorkflowRendererIdentity,
  kind: 'node' | 'route',
  workflowPath: readonly string[],
  id: string,
): boolean => candidate.kind === kind
  && candidate.id === id
  && candidate.workflowPath.length === workflowPath.length
  && candidate.workflowPath.every((segment, index) => segment === workflowPath[index]);

export const workflowRendererUsesScopedIds = (
  values: readonly Readonly<{ readonly id: string }>[],
): boolean => new Set(values.map(value => value.id)).size !== values.length;

/** Preserves legacy local ids until a scene contains collisions, then scopes every id consistently. */
export const projectWorkflowRendererId = (
  scoped: boolean,
  workflowPath: readonly string[],
  id: string,
): string => scoped ? JSON.stringify([workflowPath, id]) : id;
