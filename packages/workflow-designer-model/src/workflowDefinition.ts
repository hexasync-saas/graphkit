import type { WorkflowRoutingDiagnosticCode } from './modelDiagnosticCodes.js';
import type { WorkflowCompileOptions } from './workflowInputError.js';

/** Identifies the routing syntax a host expects a reader to interpret. */
export type RoutingFamily = string;

/**
 * Caller-owned workflow step fields used by generic compilation. Dialect and
 * renderer fields remain structural host extensions rather than generic API.
 */
export interface WorkflowStep {
  readonly id?: string;
  readonly key?: string;
  readonly type?: string;
  readonly displayType?: string;
  readonly provider?: string;
  readonly next?: unknown;
  readonly rootStep?: boolean;
}

/** Caller-owned workflow tree, recursively retaining its original steps. */
export interface WorkflowDefinition<TStep extends WorkflowStep = WorkflowStep> {
  readonly id?: string;
  readonly key?: string;
  readonly name: string;
  readonly routingFamily?: RoutingFamily;
  readonly steps: readonly TStep[];
  /**
   * Adapter-selected entry for dialects whose authored entry marker is not
   * `rootStep: true` (for example Dashboard's `root` compatibility field).
   * The value names one exact local step and never replaces its source object.
   */
  readonly entryStepIdentity?: string;
  readonly subWorkflows?: readonly WorkflowDefinition<TStep>[];
}

/** The source field that supplied a workflow or step's local identity. */
export type IdentityField = 'id' | 'key';

/** Ordered resolved workflow identities from the root to the current workflow. */
export type WorkflowPath = readonly string[];

/** A source step paired with its resolved workflow-local identity. */
export interface ResolvedStep<TStep extends WorkflowStep = WorkflowStep> {
  readonly source: TStep;
  readonly identity: string;
  readonly identityField: IdentityField;
}

/** One exact reader-owned discriminator used to classify a semantic entry step. */
export interface RoutingReaderEntryMatcher {
  readonly field: 'type' | 'displayType';
  readonly value: string;
}

/** Provenance for one mechanism that classified a source step as an entry. */
export type WorkflowEntryMatcher =
  | Readonly<{
      readonly kind: 'rootStep';
      readonly field: 'rootStep';
      readonly value: true;
    }>
  | Readonly<{
      readonly kind: 'reader';
      readonly field: 'type' | 'displayType' | 'provider';
      readonly value: unknown;
      readonly readerId: string;
    }>
  | Readonly<{
      readonly kind: 'provider-registry';
      readonly field: 'provider';
      readonly value: unknown;
      readonly provider: string;
      readonly stepKind: string;
    }>;

/** A distinct source step classified as entry, with every matching mechanism. */
export interface WorkflowEntryCandidate<TStep extends WorkflowStep = WorkflowStep> {
  readonly stepIdentity: string;
  readonly sourceStep: TStep;
  readonly matchers: readonly WorkflowEntryMatcher[];
}

export interface WorkflowProviderMetadata {
  readonly stepKind?: string;
}

export type WorkflowProviderRegistry = Readonly<
  Record<string, WorkflowProviderMetadata>
>;


/** A source-preserving workflow tree with deterministic paths and local step identities. */
export interface ResolvedWorkflow<TStep extends WorkflowStep = WorkflowStep> {
  readonly source: WorkflowDefinition<TStep>;
  readonly identity: string;
  readonly identityField: IdentityField;
  readonly path: WorkflowPath;
  readonly pathKey: string;
  readonly steps: readonly ResolvedStep<TStep>[];
  readonly subWorkflows: readonly ResolvedWorkflow<TStep>[];
  readonly entryStepIdentity?: string;
}

/** A resolved workflow tree whose every scope has exactly one validated entry. */
export interface EntryResolvedWorkflow<TStep extends WorkflowStep = WorkflowStep>
  extends Omit<ResolvedWorkflow<TStep>, 'subWorkflows'> {
  readonly entryStepIdentity: string;
  readonly subWorkflows: readonly EntryResolvedWorkflow<TStep>[];
}


/** One authored condition encountered while flattening a nested `next` route. */
export interface DerivedNextCondition {
  readonly source: Readonly<Record<string, unknown>>;
  readonly expression: unknown;
  readonly outcome: boolean;
  readonly label: 'YES' | 'NO';
  readonly sourcePath: readonly string[];
}

/** Fields shared by every source-preserving `next` route leaf. */
export interface DerivedStandardNextRouteBase<TStep extends WorkflowStep = WorkflowStep> {
  readonly id: string;
  readonly workflowPath: WorkflowPath;
  readonly sourceStep: TStep;
  readonly sourceStepIdentity: string;
  readonly routeFamily: 'next';
  readonly sourcePath: readonly string[];
  readonly conditions: readonly DerivedNextCondition[];
}

export interface DerivedUnconditionalNextRole {
  readonly role: 'next';
  readonly label?: never;
}

export interface DerivedTrueNextRole {
  readonly role: 'true';
  readonly label: 'YES';
}

export interface DerivedFalseNextRole {
  readonly role: 'false';
  readonly label: 'NO';
}

export type DerivedNextRole =
  | DerivedUnconditionalNextRole
  | DerivedTrueNextRole
  | DerivedFalseNextRole;

export interface DerivedStaticNextLeaf {
  readonly targetIdentity: string;
  readonly expression?: never;
}

export interface DerivedExpressionNextLeaf {
  readonly expression: string;
  readonly targetIdentity?: never;
}

export type DerivedNextLeaf = DerivedStaticNextLeaf | DerivedExpressionNextLeaf;

/** A source-preserving leaf derived from a step's ordinary or conditional `next`. */
export type DerivedStandardNextRoute<TStep extends WorkflowStep = WorkflowStep> =
  DerivedStandardNextRouteBase<TStep> & DerivedNextRole & DerivedNextLeaf;

/** One authored condition encountered while flattening a legacy IF step. */
export interface DerivedLegacyWorkerCondition {
  readonly source: Readonly<Record<string, unknown>>;
  readonly expression: unknown;
  readonly outcome: boolean;
  readonly label: 'YES' | 'NO';
  readonly sourcePath: readonly string[];
}

/** Fields shared by every source-preserving legacy control route. */
export interface DerivedLegacyWorkerControlRouteBase<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly id: string;
  readonly workflowPath: WorkflowPath;
  readonly sourceStep: TStep;
  readonly sourceStepIdentity: string;
  readonly sourceField: 'data' | 'input';
  readonly sourcePath: readonly string[];
}

export interface DerivedLegacyWorkerTrueRole {
  readonly role: 'true';
  readonly label: 'YES';
}

export interface DerivedLegacyWorkerFalseRole {
  readonly role: 'false';
  readonly label: 'NO';
}

export type DerivedLegacyWorkerIfRole =
  | DerivedLegacyWorkerTrueRole
  | DerivedLegacyWorkerFalseRole;

/** A statically authored leaf from a legacy IF step. */
export type DerivedLegacyWorkerIfRoute<TStep extends WorkflowStep = WorkflowStep> =
  DerivedLegacyWorkerControlRouteBase<TStep> &
  {
    readonly routeFamily: 'legacy-worker-if';
    readonly conditions: readonly DerivedLegacyWorkerCondition[];
  } &
  DerivedLegacyWorkerIfRole &
  DerivedNextLeaf;

/** A destination-keyed case from a legacy SWITCH step. */
export interface DerivedLegacyWorkerSwitchRoute<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedLegacyWorkerControlRouteBase<TStep> {
  readonly routeFamily: 'legacy-worker-switch';
  readonly role: 'case';
  readonly label: string;
  readonly targetIdentity: string;
  readonly caseSource: Readonly<Record<string, unknown>>;
  readonly rawPredicate: unknown;
  readonly description?: unknown;
  readonly selectionConstraint: 'at-most-one-runtime-match';
}

/** Every statically authored route from an exact legacy IF or SWITCH step. */
export type DerivedLegacyWorkerControlRoute<
  TStep extends WorkflowStep = WorkflowStep,
> = DerivedLegacyWorkerIfRoute<TStep> | DerivedLegacyWorkerSwitchRoute<TStep>;

/** One authored condition retained from a source-family route. */
export interface DerivedDashboardFrontendCondition {
  readonly source: Readonly<Record<string, unknown>>;
  readonly expression: unknown;
  readonly outcome: boolean;
  readonly label: 'YES' | 'NO';
  readonly sourcePath: readonly string[];
}

/** Fields shared by every source-preserving metadata route. */
export interface DerivedDashboardFrontendRouteBase<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly id: string;
  readonly workflowPath: WorkflowPath;
  readonly sourceStep: TStep;
  readonly sourceStepIdentity: string;
  readonly sourcePath: readonly string[];
}

/** A direct or conditional `onCancelled` leaf. */
export type DerivedDashboardFrontendCancelRoute<
  TStep extends WorkflowStep = WorkflowStep,
> = DerivedDashboardFrontendRouteBase<TStep> &
  {
    readonly routeFamily: 'frontend-cancel';
    readonly role: 'cancel';
    readonly label: 'Cancel';
    readonly conditions: readonly DerivedDashboardFrontendCondition[];
  } &
  DerivedNextLeaf;

export interface DerivedDashboardFrontendTrueRole {
  readonly role: 'true';
  readonly label: 'YES';
}

export interface DerivedDashboardFrontendFalseRole {
  readonly role: 'false';
  readonly label: 'NO';
}

export type DerivedDashboardFrontendIfRole =
  | DerivedDashboardFrontendTrueRole
  | DerivedDashboardFrontendFalseRole;

/** A statically authored metadata route from an exact IF step. */
export type DerivedDashboardFrontendIfRoute<
  TStep extends WorkflowStep = WorkflowStep,
> = DerivedDashboardFrontendRouteBase<TStep> &
  {
    readonly routeFamily: 'frontend-if';
    readonly sourceMetadata: Readonly<Record<string, unknown>>;
    readonly conditions: readonly DerivedDashboardFrontendCondition[];
  } &
  DerivedDashboardFrontendIfRole &
  DerivedStaticNextLeaf;

export interface DerivedDashboardFrontendSwitchRouteBase<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedDashboardFrontendRouteBase<TStep> {
  readonly routeFamily: 'frontend-switch';
  readonly sourceMetadata: Readonly<Record<string, unknown>>;
  readonly expression: unknown;
  readonly targetIdentity: string;
}

/** An own, valid metadata case from an exact SWITCH step. */
export interface DerivedDashboardFrontendSwitchCaseRoute<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedDashboardFrontendSwitchRouteBase<TStep> {
  readonly role: 'case';
  readonly label: string;
  readonly sourceCases: Readonly<Record<string, unknown>>;
}

/** The optional metadata default from an exact SWITCH step. */
export interface DerivedDashboardFrontendSwitchDefaultRoute<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedDashboardFrontendSwitchRouteBase<TStep> {
  readonly role: 'default';
  readonly label: 'default';
}

export type DerivedDashboardFrontendSwitchRoute<
  TStep extends WorkflowStep = WorkflowStep,
> =
  | DerivedDashboardFrontendSwitchCaseRoute<TStep>
  | DerivedDashboardFrontendSwitchDefaultRoute<TStep>;

/** Every cancellation or explicit metadata decision route in this source family. */
export type DerivedDashboardFrontendRoute<
  TStep extends WorkflowStep = WorkflowStep,
> =
  | DerivedDashboardFrontendCancelRoute<TStep>
  | DerivedDashboardFrontendIfRoute<TStep>
  | DerivedDashboardFrontendSwitchRoute<TStep>;

/** Fields shared by every source-preserving `hexasync.workflows` route. */
export interface DerivedHexasyncWorkflowsRouteBase<
  TStep extends WorkflowStep = WorkflowStep,
> {
  readonly id: string;
  readonly workflowPath: WorkflowPath;
  readonly sourceStep: TStep;
  readonly sourceStepIdentity: string;
  readonly sourcePath: readonly string[];
  readonly targetIdentity: string;
}

/** An orthogonal failure route authored on any vNext workflow step. */
export interface DerivedHexasyncWorkflowsFailureRoute<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedHexasyncWorkflowsRouteBase<TStep> {
  readonly routeFamily: 'hexasync-failure';
  readonly role: 'failure';
  readonly label: 'Failure';
  readonly expression?: never;
}

/** A direct, static `next` route. */
export interface DerivedHexasyncWorkflowsStaticNextRoute<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedHexasyncWorkflowsRouteBase<TStep> {
  readonly routeFamily: 'hexasync-next';
  readonly role: 'next';
  readonly label?: never;
  readonly expression?: never;
}

/** Fields retained from an inline `{ routeKey, routes }` next value. */
export interface DerivedHexasyncWorkflowsInlineNextRouteBase<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedHexasyncWorkflowsRouteBase<TStep> {
  readonly routeFamily: 'hexasync-next';
  readonly expression: string;
  readonly sourceNext: Readonly<Record<string, unknown>>;
  readonly sourceRoutes: Readonly<Record<string, unknown>>;
}

export interface DerivedHexasyncWorkflowsInlineRoute<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedHexasyncWorkflowsInlineNextRouteBase<TStep> {
  readonly role: 'route';
  readonly label: string;
}

export interface DerivedHexasyncWorkflowsInlineDefaultRoute<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedHexasyncWorkflowsInlineNextRouteBase<TStep> {
  readonly role: 'default';
  readonly label: 'default';
}

export type DerivedHexasyncWorkflowsNextRoute<
  TStep extends WorkflowStep = WorkflowStep,
> =
  | DerivedHexasyncWorkflowsStaticNextRoute<TStep>
  | DerivedHexasyncWorkflowsInlineRoute<TStep>
  | DerivedHexasyncWorkflowsInlineDefaultRoute<TStep>;

export interface DerivedHexasyncWorkflowsTrueRole {
  readonly role: 'true';
  readonly label: 'YES';
}

export interface DerivedHexasyncWorkflowsFalseRole {
  readonly role: 'false';
  readonly label: 'NO';
}

/** A top-level arm from an exact vNext IF provider. */
export type DerivedHexasyncWorkflowsIfRoute<
  TStep extends WorkflowStep = WorkflowStep,
> = DerivedHexasyncWorkflowsRouteBase<TStep> &
  { readonly routeFamily: 'hexasync-if'; readonly expression?: never } &
  (DerivedHexasyncWorkflowsTrueRole | DerivedHexasyncWorkflowsFalseRole);

export interface DerivedHexasyncWorkflowsSwitchRouteBase<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedHexasyncWorkflowsRouteBase<TStep> {
  readonly routeFamily: 'hexasync-switch';
  readonly sourceCases: Readonly<Record<string, unknown>>;
  readonly expression?: never;
}

export interface DerivedHexasyncWorkflowsSwitchCaseRoute<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedHexasyncWorkflowsSwitchRouteBase<TStep> {
  readonly role: 'case';
  readonly label: string;
}

export interface DerivedHexasyncWorkflowsSwitchDefaultRoute<
  TStep extends WorkflowStep = WorkflowStep,
> extends DerivedHexasyncWorkflowsSwitchRouteBase<TStep> {
  readonly role: 'default';
  readonly label: 'default';
}

export type DerivedHexasyncWorkflowsSwitchRoute<
  TStep extends WorkflowStep = WorkflowStep,
> =
  | DerivedHexasyncWorkflowsSwitchCaseRoute<TStep>
  | DerivedHexasyncWorkflowsSwitchDefaultRoute<TStep>;

/** Every statically authored route in the `hexasync.workflows` source family. */
export type DerivedHexasyncWorkflowsRoute<
  TStep extends WorkflowStep = WorkflowStep,
> =
  | DerivedHexasyncWorkflowsFailureRoute<TStep>
  | DerivedHexasyncWorkflowsNextRoute<TStep>
  | DerivedHexasyncWorkflowsIfRoute<TStep>
  | DerivedHexasyncWorkflowsSwitchRoute<TStep>;

/** Fields shared by source-preserving aggregate and extension routes. */
export interface WorkflowRoutingRouteBase<TStep extends WorkflowStep = WorkflowStep> {
  readonly id: string;
  readonly workflowPath: WorkflowPath;
  readonly sourceStep: TStep;
  readonly sourceStepIdentity: string;
  readonly sourcePath: readonly string[];
  readonly routeFamily: string;
  readonly role: string;
  readonly label?: string;
}

/** An extension route must name exactly one static target or inert expression. */
export type RoutingReaderRoute<TStep extends WorkflowStep = WorkflowStep> =
  WorkflowRoutingRouteBase<TStep> & (
    | { readonly targetIdentity: string; readonly expression?: never }
    | { readonly expression: unknown; readonly targetIdentity?: never }
  );

/** Every built-in or extension route returned by aggregate derivation. */
export type WorkflowRoutingRoute<TStep extends WorkflowStep = WorkflowStep> =
  | DerivedStandardNextRoute<TStep>
  | DerivedLegacyWorkerControlRoute<TStep>
  | DerivedDashboardFrontendRoute<TStep>
  | DerivedHexasyncWorkflowsRoute<TStep>
  | RoutingReaderRoute<TStep>;

export type BuiltInRoutingReaderId =
  | 'legacy-worker'
  | 'dashboard-frontend'
  | 'hexasync-workflows';

export type { WorkflowRoutingDiagnosticCode } from './modelDiagnosticCodes.js';

/** A payload-safe structural routing finding. Extension readers may add stable codes. */
export interface WorkflowRoutingDiagnostic {
  readonly id: string;
  readonly code: WorkflowRoutingDiagnosticCode | (string & {});
  readonly workflowPath: WorkflowPath;
  readonly sourceStepIdentity?: string;
  readonly sourcePath?: readonly string[];
  readonly routeId?: string;
  readonly targetIdentity?: string;
  readonly readerId?: string;
  readonly safeMessage?: string;
  readonly safeDetails?: Readonly<Record<string, unknown>>;
}

/** The reader selected for one exact workflow scope. */
export interface WorkflowRoutingReaderSelection {
  readonly workflowPath: WorkflowPath;
  readonly readerId: string;
}

export interface RoutingReaderResult<TStep extends WorkflowStep = WorkflowStep> {
  readonly routes: readonly RoutingReaderRoute<TStep>[];
  readonly diagnostics: readonly WorkflowRoutingDiagnostic[];
}

/** A host extension selected only by an exact workflow-level `routingFamily`. */
export interface RoutingReader<TStep extends WorkflowStep = WorkflowStep> {
  readonly id: string;
  readonly entryMatchers?: readonly RoutingReaderEntryMatcher[];
  readonly read: (workflow: ResolvedWorkflow<TStep>) => RoutingReaderResult<TStep>;
}

export interface WorkflowRoutingOptions<TStep extends WorkflowStep = WorkflowStep>
  extends WorkflowCompileOptions {
  readonly readers?: readonly RoutingReader<TStep>[];
  readonly providerRegistry?: WorkflowProviderRegistry;
  /** Maximum routing diagnostics retained and normalized while collecting. */
  readonly maxDiagnostics?: number;
}

/** Deterministic aggregate routing output for an entire resolved workflow tree. */
export interface WorkflowRoutingResult<TStep extends WorkflowStep = WorkflowStep> {
  readonly routes: readonly WorkflowRoutingRoute<TStep>[];
  readonly diagnostics: readonly WorkflowRoutingDiagnostic[];
  readonly readerSelections: readonly WorkflowRoutingReaderSelection[];
}

export type IdentityDiagnosticCode =
  | 'WORKFLOW_IDENTITY_MISSING'
  | 'WORKFLOW_IDENTITY_DUPLICATE'
  | 'STEP_IDENTITY_MISSING'
  | 'STEP_IDENTITY_DUPLICATE';

/** A deterministic identity failure anchored to the exact caller-owned source object. */
export interface IdentityDiagnostic<TStep extends WorkflowStep = WorkflowStep> {
  readonly code: IdentityDiagnosticCode;
  readonly sourcePath: string;
  readonly workflowPath: WorkflowPath;
  readonly source: WorkflowDefinition<TStep> | TStep;
}

export interface IdentityResolutionSuccess<TStep extends WorkflowStep = WorkflowStep> {
  readonly ok: true;
  readonly value: ResolvedWorkflow<TStep>;
  readonly diagnostics: readonly [];
}

export interface IdentityResolutionFailure<TStep extends WorkflowStep = WorkflowStep> {
  readonly ok: false;
  readonly value?: undefined;
  readonly diagnostics: readonly IdentityDiagnostic<TStep>[];
}

export type IdentityResolutionResult<TStep extends WorkflowStep = WorkflowStep> =
  | IdentityResolutionSuccess<TStep>
  | IdentityResolutionFailure<TStep>;

/** Preserve a workflow's exact inferred type and object identity for authoring. */
export const defineWorkflow = <const TWorkflow extends WorkflowDefinition<WorkflowStep>>(
  workflow: TWorkflow,
): TWorkflow => workflow;
