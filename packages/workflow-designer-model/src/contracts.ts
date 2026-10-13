export const WORKFLOW_INPUT_SCHEMA_VERSION = 1 as const;

export type JsonPrimitive = string | number | boolean | null;
export type JsonValue = JsonPrimitive | JsonObject | readonly JsonValue[];
export interface JsonObject {
  readonly [field: string]: JsonValue;
}

/** Caller-owned workflow coordinates plus optional opaque JSON metadata. */
export interface WorkflowRef extends JsonObject {
  readonly namespace: string;
  readonly projectScope: string;
  readonly id: string;
}
export type WorkflowRevision = string | number;
export type WorkflowPortDirection = 'input' | 'output';

export interface WorkflowPort<TData = unknown> {
  readonly id: string;
  readonly direction: WorkflowPortDirection;
  readonly kind?: string;
  readonly label?: string;
  readonly data?: TData;
}

export interface WorkflowNode<TData = unknown, TPresentation = unknown> {
  readonly id: string;
  readonly kind?: string;
  readonly title?: string;
  readonly label?: string;
  readonly parentId?: string;
  readonly ports: readonly WorkflowPort[];
  readonly data?: TData;
  readonly presentation?: TPresentation;
}

export interface WorkflowGroup<TData = unknown, TPresentation = unknown> {
  readonly id: string;
  readonly kind?: string;
  readonly title?: string;
  readonly label?: string;
  readonly parentId?: string;
  readonly memberIds: readonly string[];
  readonly ports: readonly WorkflowPort[];
  readonly childWorkflowRef?: WorkflowRef;
  readonly data?: TData;
  readonly presentation?: TPresentation;
}

export interface WorkflowSubflow<TData = unknown, TPresentation = unknown> {
  readonly id: string;
  readonly kind?: string;
  readonly title?: string;
  readonly label?: string;
  readonly parentId?: string;
  readonly childWorkflowRef: WorkflowRef;
  readonly ports: readonly WorkflowPort[];
  readonly data?: TData;
  readonly presentation?: TPresentation;
}

export interface WorkflowNodeEndpoint {
  readonly nodeId: string;
  readonly groupId?: never;
  readonly subflowId?: never;
  readonly portId: string;
}

export interface WorkflowGroupEndpoint {
  readonly groupId: string;
  readonly nodeId?: never;
  readonly subflowId?: never;
  readonly portId: string;
}

export interface WorkflowSubflowEndpoint {
  readonly subflowId: string;
  readonly nodeId?: never;
  readonly groupId?: never;
  readonly portId: string;
}

export type WorkflowEndpoint =
  | WorkflowNodeEndpoint
  | WorkflowGroupEndpoint
  | WorkflowSubflowEndpoint;

export interface WorkflowEdge<TData = unknown, TPresentation = unknown> {
  readonly id: string;
  readonly source: WorkflowEndpoint;
  readonly target: WorkflowEndpoint;
  readonly kind?: string;
  readonly label?: string;
  readonly data?: TData;
  readonly presentation?: TPresentation;
}

export type WorkflowElementKind =
  | 'workflow'
  | 'node'
  | 'edge'
  | 'group'
  | 'subflow'
  | 'port'
  | 'alias';

export type WorkflowIdentityTuple = readonly [
  namespace: string,
  projectScope: string,
  id: string,
];

export interface WorkflowElementAddress {
  readonly workflowRef: WorkflowRef;
  readonly instanceScope: string;
  readonly kind: 'node' | 'edge' | 'group' | 'port' | 'alias' | 'subflow';
  readonly id: string;
}

export type IdentityFieldResolutionFailureCode =
  | 'IDENTITY_FIELDS_INVALID'
  | 'IDENTITY_NOT_FOUND'
  | 'IDENTITY_FIELD_READ_FAILED';

export interface IdentityFieldResolutionSuccess {
  readonly ok: true;
  readonly id: string;
  readonly field: string;
}

export interface IdentityFieldResolutionFailure {
  readonly ok: false;
  readonly code: IdentityFieldResolutionFailureCode;
  readonly fields: readonly string[];
  readonly field?: string;
}

export type IdentityFieldResolutionResult =
  | IdentityFieldResolutionSuccess
  | IdentityFieldResolutionFailure;

export interface WorkflowElementRef {
  readonly kind: WorkflowElementKind;
  readonly id?: string;
  readonly path: string;
}

export type WorkflowInputDiagnosticSeverity = 'info' | 'warning' | 'error';

export interface WorkflowSourceRef {
  readonly sourceId?: string;
  readonly path: string;
}

export interface WorkflowRegistryRef {
  readonly kind: string;
  readonly id: string;
}

export interface WorkflowRequiredRegistryReference extends WorkflowRegistryRef {
  readonly required: true;
  readonly elementRef: WorkflowElementRef;
}

export interface WorkflowNormalizationOptions {
  readonly registrySnapshot?: readonly WorkflowRegistryRef[];
}

/** Caller-supplied diagnostics are retained but never interpreted by normalization. */
export interface WorkflowInputDiagnostic<TDetails = unknown> {
  readonly code: string;
  readonly severity: WorkflowInputDiagnosticSeverity;
  readonly phase?: string;
  readonly message?: string;
  readonly elementRef?: WorkflowElementRef;
  readonly sourceRef?: WorkflowSourceRef;
  readonly recoverable?: boolean;
  readonly causeCode?: string;
  readonly safeMessage?: string;
  readonly safeDetails?: JsonValue;
  readonly details?: TDetails;
}

export interface SafeWorkflowDiagnostic {
  readonly code: string;
  readonly severity: WorkflowInputDiagnosticSeverity;
  readonly phase?: string;
  readonly elementRef?: WorkflowElementRef;
  readonly sourceRef?: WorkflowSourceRef;
  readonly recoverable?: boolean;
  readonly causeCode?: string;
  readonly safeMessage?: string;
  readonly safeDetails?: JsonValue;
}

export interface WorkflowInput<
  TNodeData = unknown,
  TEdgeData = unknown,
  TGroupData = unknown,
  TPresentation = unknown,
  TDiagnosticDetails = unknown,
  TSubflowData = unknown,
> {
  readonly schemaVersion: typeof WORKFLOW_INPUT_SCHEMA_VERSION;
  readonly workflowRef: WorkflowRef;
  readonly revision: WorkflowRevision;
  readonly nodes: readonly WorkflowNode<TNodeData, TPresentation>[];
  readonly edges: readonly WorkflowEdge<TEdgeData, TPresentation>[];
  readonly groups?: readonly WorkflowGroup<TGroupData, TPresentation>[];
  readonly subflows?: readonly WorkflowSubflow<TSubflowData, TPresentation>[];
  readonly aliases?: Readonly<Record<string, string>>;
  readonly diagnostics?: readonly WorkflowInputDiagnostic<TDiagnosticDetails>[];
  readonly requiredRegistryReferences?: readonly WorkflowRequiredRegistryReference[];
  readonly presentation?: TPresentation;
}

export interface NormalizedWorkflow<
  TNodeData = unknown,
  TEdgeData = unknown,
  TGroupData = unknown,
  TPresentation = unknown,
  TDiagnosticDetails = unknown,
  TSubflowData = unknown,
> {
  readonly schemaVersion: typeof WORKFLOW_INPUT_SCHEMA_VERSION;
  readonly workflowRef: WorkflowRef;
  readonly revision: WorkflowRevision;
  readonly nodes: readonly WorkflowNode<TNodeData, TPresentation>[];
  readonly edges: readonly WorkflowEdge<TEdgeData, TPresentation>[];
  readonly groups: readonly WorkflowGroup<TGroupData, TPresentation>[];
  readonly subflows: readonly WorkflowSubflow<TSubflowData, TPresentation>[];
  readonly aliases: Readonly<Record<string, string>>;
  readonly diagnostics: readonly WorkflowInputDiagnostic<TDiagnosticDetails>[];
  readonly requiredRegistryReferences: readonly WorkflowRequiredRegistryReference[];
  readonly presentation?: TPresentation;
}

export type WorkflowNormalizationDiagnosticCode =
  | 'WORKFLOW_INPUT_ROOT_INVALID'
  | 'WORKFLOW_INPUT_SCHEMA_UNSUPPORTED'
  | 'WORKFLOW_REF_INVALID'
  | 'WORKFLOW_REVISION_INVALID'
  | 'WORKFLOW_NODES_INVALID'
  | 'WORKFLOW_EDGES_INVALID'
  | 'WORKFLOW_GROUPS_INVALID'
  | 'WORKFLOW_ALIASES_INVALID'
  | 'WORKFLOW_DIAGNOSTICS_INVALID'
  | 'WORKFLOW_REGISTRY_SNAPSHOT_INVALID'
  | 'WORKFLOW_REGISTRY_REFERENCES_INVALID'
  | 'WORKFLOW_REGISTRY_REFERENCE_MISSING'
  | 'WORKFLOW_COLLECTION_SLOT_MISSING'
  | 'WORKFLOW_NODE_INVALID'
  | 'WORKFLOW_NODE_ID_REQUIRED'
  | 'WORKFLOW_NODE_ID_DUPLICATE'
  | 'WORKFLOW_EDGE_INVALID'
  | 'WORKFLOW_EDGE_ID_REQUIRED'
  | 'WORKFLOW_EDGE_ID_DUPLICATE'
  | 'WORKFLOW_GROUP_INVALID'
  | 'WORKFLOW_GROUP_ID_REQUIRED'
  | 'WORKFLOW_GROUP_ID_DUPLICATE'
  | 'WORKFLOW_SUBFLOWS_INVALID'
  | 'WORKFLOW_SUBFLOW_INVALID'
  | 'WORKFLOW_SUBFLOW_ID_REQUIRED'
  | 'WORKFLOW_SUBFLOW_ID_DUPLICATE'
  | 'WORKFLOW_ELEMENT_ID_COLLISION'
  | 'WORKFLOW_KIND_INVALID'
  | 'WORKFLOW_TEXT_INVALID'
  | 'WORKFLOW_PORTS_INVALID'
  | 'WORKFLOW_PORT_INVALID'
  | 'WORKFLOW_PORT_ID_REQUIRED'
  | 'WORKFLOW_PORT_ID_DUPLICATE'
  | 'WORKFLOW_PORT_DIRECTION_INVALID'
  | 'WORKFLOW_PARENT_ID_INVALID'
  | 'WORKFLOW_PARENT_MISSING'
  | 'WORKFLOW_GROUP_MEMBERS_INVALID'
  | 'WORKFLOW_GROUP_MEMBER_INVALID'
  | 'WORKFLOW_GROUP_MEMBER_MISSING'
  | 'WORKFLOW_CONTAINMENT_MULTIPLE_PARENTS'
  | 'WORKFLOW_CONTAINMENT_CONFLICT'
  | 'WORKFLOW_CONTAINMENT_CYCLE'
  | 'WORKFLOW_EDGE_SOURCE_INVALID'
  | 'WORKFLOW_EDGE_TARGET_INVALID'
  | 'WORKFLOW_EDGE_SOURCE_MISSING'
  | 'WORKFLOW_EDGE_TARGET_MISSING'
  | 'WORKFLOW_EDGE_SOURCE_PORT_MISSING'
  | 'WORKFLOW_EDGE_TARGET_PORT_MISSING'
  | 'WORKFLOW_EDGE_SOURCE_PORT_INVALID'
  | 'WORKFLOW_EDGE_TARGET_PORT_INVALID'
  | 'WORKFLOW_ALIAS_INVALID'
  | 'WORKFLOW_ALIAS_AMBIGUOUS'
  | 'WORKFLOW_ALIAS_TARGET_MISSING';

export interface WorkflowNormalizationDiagnostic {
  readonly code: WorkflowNormalizationDiagnosticCode;
  readonly severity: 'error';
  readonly phase: 'input';
  readonly recoverable: boolean;
  readonly message: string;
  readonly safeMessage: string;
  readonly elementRef: WorkflowElementRef;
  readonly sourceRef?: WorkflowSourceRef;
}

export interface WorkflowNormalizationSuccess<
  TNodeData = unknown,
  TEdgeData = unknown,
  TGroupData = unknown,
  TPresentation = unknown,
  TDiagnosticDetails = unknown,
  TSubflowData = unknown,
> {
  readonly ok: true;
  readonly value: NormalizedWorkflow<
    TNodeData,
    TEdgeData,
    TGroupData,
    TPresentation,
    TDiagnosticDetails,
    TSubflowData
  >;
  readonly diagnostics: readonly [];
}

export interface WorkflowNormalizationFailure {
  readonly ok: false;
  readonly diagnostics: readonly WorkflowNormalizationDiagnostic[];
}

export type WorkflowNormalizationResult<
  TNodeData = unknown,
  TEdgeData = unknown,
  TGroupData = unknown,
  TPresentation = unknown,
  TDiagnosticDetails = unknown,
  TSubflowData = unknown,
> =
  | WorkflowNormalizationSuccess<
      TNodeData,
      TEdgeData,
      TGroupData,
      TPresentation,
      TDiagnosticDetails,
      TSubflowData
    >
  | WorkflowNormalizationFailure;
