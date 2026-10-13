import { WORKFLOW_DESIGNER_RELEASE_COHORT_DIAGNOSTIC } from './contracts.js';

export const WORKFLOW_DESIGNER_COMPONENT_KEYS = Object.freeze([
  'profile',
  'compiler',
  'core',
  'rendererVue',
  'rendererReact',
  'rendererVanilla',
  'docs',
  'mcp',
  /**
   * The Workflow Designer IntelliSense Pack — `@beehexa/workflow-designer-intellisense`.
   *
   * ⛔ A REAL MANIFEST VERSION SINCE STORY 4.5. This entry carried the declared sentinel
   * `0.0.0-unreleased` while there was no package to read: aliasing it to the extension's own
   * version, or inventing a runtime source, would have made the BOM report a number no shipped
   * artefact bore. The package now exists, so `scripts/generate-release-cohort.mjs` reads its
   * manifest like the other nine and emits its `WORKFLOW_DESIGNER_INTELLISENSE_PACKAGE_VERSION`
   * constant into the package itself; `actualReleaseCohort.ts` reads it back through the LEAF
   * `./packageVersion` export subpath, never the barrel, so a hand-edited constant is a cohort
   * mismatch rather than a silent agreement with the snapshot.
   */
  'intellisense',
  'playground',
  'extension',
  'parityCorpus',
] as const);
export const WORKFLOW_DESIGNER_PROTOCOL_KEYS = Object.freeze([
  'profileSchema',
  'compiler',
  'diagnostics',
  'mcp',
] as const);

export type WorkflowDesignerComponentKey =
  typeof WORKFLOW_DESIGNER_COMPONENT_KEYS[number];
export type WorkflowDesignerProtocolKey =
  typeof WORKFLOW_DESIGNER_PROTOCOL_KEYS[number];

export type WorkflowDesignerReleaseCohort = Readonly<{
  components: Readonly<Record<WorkflowDesignerComponentKey, string>>;
  protocols: Readonly<Record<WorkflowDesignerProtocolKey, string>>;
  bomHash: string;
}>;

export type WorkflowDesignerReleaseCohortMismatchDetails = Readonly<{
  component?: WorkflowDesignerComponentKey | 'bomHash';
  protocol?: WorkflowDesignerProtocolKey;
  expectedVersion: string;
  actualVersion: string;
  expectedBomHash: string;
  actualBomHash: string;
}>;

export type WorkflowDesignerReleaseCohortDiagnostic = Readonly<{
  schemaVersion: 1;
  id: string;
  code: typeof WORKFLOW_DESIGNER_RELEASE_COHORT_DIAGNOSTIC;
  severity: 'error';
  phase: 'compatibility';
  workflowPath: readonly [];
  safeMessage: string;
  safeDetails: WorkflowDesignerReleaseCohortMismatchDetails;
}>;

export type WorkflowDesignerVersionStatus = Readonly<{
  status: 'compatible' | 'incompatible';
  expected: WorkflowDesignerReleaseCohort;
  actual: WorkflowDesignerReleaseCohort;
  diagnostics: readonly WorkflowDesignerReleaseCohortDiagnostic[];
}>;

/**
 * Bounds a value for DISPLAY only.
 *
 * ⛔ This used to be applied before comparison, so two versions differing only past character 128
 * compared equal — the exact-match rule AC-4 states, silently relaxed to a prefix match. Comparison
 * now reads the raw value and only `safeDetails` is bounded.
 */
const boundedVersion = (value: string): string => value.slice(0, 128);

/**
 * A value that is absent, or not a string, is reported as a mismatch rather than thrown over. A
 * supplied cohort missing a key used to reach `.slice` on `undefined` and fail activation with a
 * TypeError, which is the one outcome AC-4 forbids: no stable diagnostic, no fail-closed status.
 */
const rawVersion = (value: unknown): string =>
  typeof value === 'string' ? value : '';

const copyCohort = (
  source: WorkflowDesignerReleaseCohort,
): WorkflowDesignerReleaseCohort => {
  const components = Object.fromEntries(
    WORKFLOW_DESIGNER_COMPONENT_KEYS.map(key => [key, rawVersion(source.components?.[key])]),
  ) as Record<WorkflowDesignerComponentKey, string>;
  const protocols = Object.fromEntries(
    WORKFLOW_DESIGNER_PROTOCOL_KEYS.map(key => [key, rawVersion(source.protocols?.[key])]),
  ) as Record<WorkflowDesignerProtocolKey, string>;
  return Object.freeze({
    components: Object.freeze(components),
    protocols: Object.freeze(protocols),
    bomHash: rawVersion(source.bomHash),
  });
};

const mismatchDiagnostic = (
  key: WorkflowDesignerComponentKey | WorkflowDesignerProtocolKey | 'bomHash',
  kind: 'component' | 'protocol',
  expectedVersion: string,
  actualVersion: string,
  expectedBomHash: string,
  actualBomHash: string,
): WorkflowDesignerReleaseCohortDiagnostic => {
  const safeDetails = Object.freeze({
    ...(kind === 'component' ? { component: key as WorkflowDesignerComponentKey | 'bomHash' } : {
      protocol: key as WorkflowDesignerProtocolKey,
    }),
    expectedVersion: boundedVersion(expectedVersion),
    actualVersion: boundedVersion(actualVersion),
    expectedBomHash: boundedVersion(expectedBomHash),
    actualBomHash: boundedVersion(actualBomHash),
  });
  return Object.freeze({
    schemaVersion: 1 as const,
    id: `designer:compatibility:release-cohort:${kind}:${key}`,
    code: WORKFLOW_DESIGNER_RELEASE_COHORT_DIAGNOSTIC,
    severity: 'error' as const,
    phase: 'compatibility' as const,
    workflowPath: Object.freeze([]) as readonly [],
    safeMessage: 'The bundled Workflow Designer release cohort is incompatible.',
    safeDetails,
  });
};

export const evaluateWorkflowDesignerReleaseCohort = (
  input: Readonly<{
    expected: WorkflowDesignerReleaseCohort;
    actual: WorkflowDesignerReleaseCohort;
  }>,
): WorkflowDesignerVersionStatus => {
  const expected = copyCohort(input.expected);
  const actual = copyCohort(input.actual);
  const diagnostics: WorkflowDesignerReleaseCohortDiagnostic[] = [];

  for (const key of WORKFLOW_DESIGNER_COMPONENT_KEYS) {
    if (expected.components[key] !== actual.components[key]) {
      diagnostics.push(mismatchDiagnostic(
        key,
        'component',
        expected.components[key],
        actual.components[key],
        expected.bomHash,
        actual.bomHash,
      ));
    }
  }
  for (const key of WORKFLOW_DESIGNER_PROTOCOL_KEYS) {
    if (expected.protocols[key] !== actual.protocols[key]) {
      diagnostics.push(mismatchDiagnostic(
        key,
        'protocol',
        expected.protocols[key],
        actual.protocols[key],
        expected.bomHash,
        actual.bomHash,
      ));
    }
  }
  // Reported unconditionally, and last, so the order is stable: components, protocols, then the BOM.
  // ⛔ This was guarded by `diagnostics.length === 0`, which dropped a BOM divergence whenever any
  // component or protocol also differed — the case where it matters most.
  if (expected.bomHash !== actual.bomHash) {
    diagnostics.push(mismatchDiagnostic(
      'bomHash',
      'component',
      expected.bomHash,
      actual.bomHash,
      expected.bomHash,
      actual.bomHash,
    ));
  }

  return Object.freeze({
    status: diagnostics.length === 0 ? 'compatible' as const : 'incompatible' as const,
    expected,
    actual,
    diagnostics: Object.freeze(diagnostics),
  });
};
