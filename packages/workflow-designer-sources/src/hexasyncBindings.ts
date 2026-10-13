import type { WorkflowInputDiagnostic } from '@beehexa/workflow-designer-model';

/** Structural boundary implemented by the consumer's source compiler, not a Graphkit dependency. */
export interface VnextStepMetadata {
  readonly providerId: string;
  readonly stepKind: string;
  readonly paramsSchema?: unknown;
  readonly outputSchema?: unknown;
  readonly routeKeys?: readonly string[] | null;
  readonly isSubProcess?: boolean;
  readonly providerType?: 'built-in' | 'plugin' | 'virtual' | 'reusable-workflow' | 'internal-scaffold';
  readonly forSubprocess?: string;
}
export interface VnextRegistryEntry extends VnextStepMetadata {
  readonly registrationKey: string;
  readonly paletteVisible: boolean;
}
export interface SourceDiagnostic {
  readonly code: string;
  readonly severity: WorkflowInputDiagnostic['severity'];
  readonly message: string;
  readonly source: { readonly path: string };
  readonly elementId?: string;
}
export interface VnextRegistrySnapshot {
  readonly revision: string;
  readonly entries: readonly VnextRegistryEntry[];
  readonly capabilities: { readonly semanticSave: boolean };
  readonly diagnostics: readonly SourceDiagnostic[];
}
export interface VnextCanonicalRoute {
  readonly id: string;
  readonly sourceNodeId: string;
  readonly sourcePortId: string;
  readonly kind: string;
  readonly role?: string;
  readonly label?: string;
  readonly sourceFamily: 'static' | 'inline-routes' | 'boolean' | 'cases' | 'onFailure';
  readonly provenance: readonly { readonly path: string }[];
}
export interface VnextWorkflowGraph {
  readonly nodes: readonly {
    readonly id: string;
    readonly sourceIdentity: string;
    readonly kind: string;
    readonly ports: readonly { readonly direction: 'input' | 'output'; readonly kind: string }[];
  }[];
  readonly edges: readonly {
    readonly id: string;
    readonly kind: string;
    readonly source: { readonly nodeId: string };
    readonly target: { readonly nodeId: string };
  }[];
  readonly routes: readonly VnextCanonicalRoute[];
  readonly diagnostics: readonly SourceDiagnostic[];
}
export interface HexasyncIdentityBindings {
  readonly identitySegment: (value: string, kind: 'key') => {
    readonly kind?: string; readonly value?: string; readonly name?: string;
  } | undefined;
}
export interface HexasyncCompilerBindings extends HexasyncIdentityBindings {
  readonly compileVnextWorkflowGraph: (input: {
    readonly workflow: Readonly<Record<string, unknown>>;
    readonly metadata: readonly VnextStepMetadata[];
  }) => VnextWorkflowGraph;
}
