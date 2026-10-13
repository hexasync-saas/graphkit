import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  DESIGNER_PROFILE_LIMITS,
  exportDesignerProfileYaml,
  prepareDesignerProfileYamlImport,
} from '@beehexa/workflow-designer-profile';
import type { compile, WorkflowDefinition } from '@beehexa/workflow-designer-core';
import {
  canonicalDiagnosticCatalogVersion,
  consumerDocumentationBundle,
  consumerDocumentationIndex,
  consumerDocumentationManifest,
  canonicalDocumentationIndex,
  canonicalGuidelines,
  canonicalProfileExamples,
  canonicalTopicDocuments,
  type CanonicalProfileExample,
  type DocumentationLookupEntry,
  type TopicDocument,
} from '@beehexa/workflow-designer-docs';
import {
  WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS,
  workflowDesignerMcpClientProfiles,
} from './clientRegistration.js';
export {
  classifyWorkflowDesignerMcpLaunch,
  generateWorkflowDesignerMcpRegistration,
  installWorkflowDesignerMcpRegistration,
  resolveWorkflowDesignerMcpLaunchDescriptor,
  runWorkflowDesignerMcpDoctor,
  WORKFLOW_DESIGNER_MCP_BIN_NAME,
  WORKFLOW_DESIGNER_MCP_DOCTOR_MAX_BUFFER_CHARS,
  WORKFLOW_DESIGNER_MCP_INSTALL_COMMANDS,
  WORKFLOW_DESIGNER_MCP_LAUNCH_ENV,
  WORKFLOW_DESIGNER_MCP_LAUNCH_MODES,
  WORKFLOW_DESIGNER_MCP_PACKAGE_NAME,
  workflowDesignerMcpClientProfiles,
  type GenerateWorkflowDesignerMcpRegistrationInput,
  type InstallWorkflowDesignerMcpRegistrationInput,
  type RunWorkflowDesignerMcpDoctorInput,
  type WorkflowDesignerMcpClientEvidence,
  type WorkflowDesignerMcpClientFormat,
  type WorkflowDesignerMcpClientId,
  type WorkflowDesignerMcpClientProfile,
  type WorkflowDesignerMcpDiagnostic,
  type WorkflowDesignerMcpDoctorCheck,
  type WorkflowDesignerMcpDoctorReport,
  type WorkflowDesignerMcpLaunchDescriptor,
  type WorkflowDesignerMcpLaunchMode,
  type WorkflowDesignerMcpRegistrationInstallResult,
  type WorkflowDesignerMcpRegistrationResult,
} from './clientRegistration.js';

import { workflowDesignerMcpPromptContracts } from './promptRecipes.js';
export {
  WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES,
  workflowDesignerMcpPromptContracts,
  type WorkflowDesignerMcpPromptRecipe,
} from './promptRecipes.js';

import { WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION } from './protocolVersion.js';
import { WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION } from './packageVersion.js';

export { WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION } from './protocolVersion.js';
export {
  consumerDocumentationBundle,
  consumerDocumentationIndex,
  consumerDocumentationManifest,
};

/**
 * The released package version, as a WEB-SAFE literal — and the manifest beside it, still read.
 *
 * ⛔ The constant is now generated into `./packageVersion.ts` by the Workflow Designer release-cohort
 * generator, because the extension's BROWSER bundle has to report the MCP component version in
 * `actualReleaseCohort.ts` and cannot import a module that calls `readFileSync` (`check:web-bundle`,
 * `test/webHostPurity.spec.ts`).
 *
 * ⛔ THE MANIFEST READ STAYS, and still throws for a missing or versionless manifest. It is what
 * proves a staged copy of this package carries its own `package.json` beside `dist/` —
 * `scripts/build.mjs` asserts the staged file exists and this module is the thing that would fail
 * without it.
 *
 * ⛔ AND IT DOES NOT COMPARE THE TWO. Staleness between the manifest and the generated literal is a
 * BUILD-TIME failure, caught by `generate-release-cohort.mjs --check` (which `scripts/build.mjs` runs
 * before it emits anything) with an actionable "run yarn cohort:write". A module-scope throw here
 * would instead turn a missed `cohort:write` into an IMPORT that explodes, surfacing in a packaged
 * host as `DESIGNER_MCP_COMMAND_PACKAGE_FAILED` from both MCP commands — the exact failure mode this
 * story exists to remove. Right message, wrong place.
 */
const manifest = JSON.parse(
  readFileSync(new URL('../package.json', import.meta.url), 'utf8'),
) as unknown;
const manifestVersion = manifest !== null
  && typeof manifest === 'object'
  && 'version' in manifest
  ? manifest.version
  : undefined;
if (typeof manifestVersion !== 'string' || manifestVersion.length === 0) {
  throw new Error('The Workflow Designer MCP package manifest has no valid version.');
}
export { WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION } from './packageVersion.js';

export type McpJsonSchema = Readonly<Record<string, unknown>>;

export interface McpToolContract {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: McpJsonSchema;
}

export interface McpResourceContract {
  readonly uri: string;
  readonly name: string;
  readonly description: string;
  readonly mimeType: string;
}

export interface McpResourceTemplateContract {
  readonly uriTemplate: string;
  readonly name: string;
  readonly description: string;
  readonly mimeType: string;
}

export interface McpPromptArgumentContract {
  readonly name: string;
  readonly description: string;
  readonly required?: boolean;
}

export interface McpPromptContract {
  readonly name: string;
  readonly description: string;
  readonly arguments?: readonly McpPromptArgumentContract[];
}

export type BwdTextEnvelope<TKind extends string, TData> = Readonly<{
  readonly schemaVersion: 1;
  readonly ok: true;
  readonly kind: TKind;
  readonly data: TData;
}>;

export type BwdDomainErrorEnvelope<TDiagnostic> = Readonly<{
  readonly schemaVersion: 1;
  readonly ok: false;
  readonly kind: 'domain-error';
  readonly diagnostics: readonly TDiagnostic[];
}>;

export type BwdTextToolResult = Readonly<{
  readonly content: readonly Readonly<{
    readonly type: 'text';
    readonly text: string;
  }>[];
  readonly isError: boolean;
}>;
export type BwdValidateProfileInput = Readonly<{ readonly profileYaml: string }>;
export type BwdMigrateProfileInput = Readonly<{ readonly profileYaml: string }>;
export type BwdTraceNodeRuleInput = Readonly<{
  readonly profileYaml: string;
  readonly workflow: WorkflowDefinition;
  readonly step: Readonly<{
    readonly workflowPath: readonly string[];
    readonly stepIdentity: string;
  }>;
}>;
export type BwdTraceConnectivityInput = Readonly<{
  readonly profileYaml: string;
  readonly workflow: WorkflowDefinition;
  readonly connection: Readonly<{
    readonly workflowPath: readonly string[];
    readonly sourceStepIdentity: string;
    readonly targetStepIdentity: string;
    readonly routeId?: string;
  }>;
}>;


export type WorkflowDesignerMcpContract = Readonly<{
  readonly server: Readonly<{
    readonly machineId: 'beehexa-workflow-designer';
    readonly displayName: 'Beehexa Workflow Designer';
    readonly version: string;
    readonly protocolVersion: typeof WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION;
  }>;
  readonly capabilities: Readonly<{
    readonly tools: Readonly<Record<string, never>>;
    readonly resources: Readonly<Record<string, never>>;
    readonly prompts: Readonly<Record<string, never>>;
  }>;
  readonly tools: readonly McpToolContract[];
  readonly resources: readonly McpResourceContract[];
  readonly resourceTemplates: readonly McpResourceTemplateContract[];
  readonly prompts: readonly McpPromptContract[];
  readonly canonicalDocumentation: Readonly<{
    readonly topicDocuments: readonly TopicDocument[];
    readonly canonicalHash: string;
    readonly diagnosticCatalogVersion: typeof canonicalDiagnosticCatalogVersion;
    readonly lookupEntries: readonly DocumentationLookupEntry[];
    readonly profileExamples: readonly CanonicalProfileExample[];
  }>;
  readonly clientProfiles: typeof workflowDesignerMcpClientProfiles;
  readonly canonicalOperations: Readonly<{
    readonly prepareProfileImport: typeof prepareDesignerProfileYamlImport;
    readonly exportProfileYaml: typeof exportDesignerProfileYaml;
    readonly compile: typeof compile;
  }>;
  readonly limits: Readonly<{
    readonly maxTextArgumentBytes: 1048576;
    readonly maxProfileYamlBytes: typeof DESIGNER_PROFILE_LIMITS.maxYamlBytes;
    readonly maxDiagnostics: 4096;
    readonly closeTransportAboveBytes: 10485760;
    readonly maxClientConfigBytes: typeof WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigBytes;
    readonly maxClientConfigDepth: typeof WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigDepth;
    readonly maxClientConfigItems: typeof WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS.maxClientConfigItems;
  }>;
}>;

const deepFreeze = <T>(value: T): T => {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const nested of Object.values(value)) deepFreeze(nested);
  return Object.freeze(value);
};

const profileYamlSchema = {
  type: 'string',
  minLength: 1,
  description: 'Designer Profile YAML measured as UTF-8 bytes by DesignerLimits/v1.',
} as const;

const traceIdentitySchema = {
  type: 'string',
  minLength: 1,
  maxLength: DESIGNER_PROFILE_LIMITS.maxStringLength,
} as const;

const workflowPathSchema = {
  type: 'array',
  items: traceIdentitySchema,
  minItems: 1,
  maxItems: DESIGNER_PROFILE_LIMITS.maxDepth,
} as const;

const story35Tools: readonly McpToolContract[] = [
  {
    name: 'bwd_doctor',
    description: 'Diagnose the already negotiated Workflow Designer MCP client session.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
];

const story34Tools: readonly McpToolContract[] = [
  {
    name: 'bwd_migrate_profile',
    description: 'Dry-run canonical Designer Profile migration without activation or filesystem mutation.',
    inputSchema: {
      type: 'object',
      properties: { profileYaml: profileYamlSchema },
      required: ['profileYaml'],
      additionalProperties: false,
    },
  },
  {
    name: 'bwd_trace_connectivity',
    description: 'Project compiler-owned connectivity traces for an exact route query.',
    inputSchema: {
      type: 'object',
      properties: {
        profileYaml: profileYamlSchema,
        workflow: { type: 'object' },
        connection: {
          type: 'object',
          properties: {
            workflowPath: workflowPathSchema,
            sourceStepIdentity: traceIdentitySchema,
            targetStepIdentity: traceIdentitySchema,
            routeId: traceIdentitySchema,
          },
          required: ['workflowPath', 'sourceStepIdentity', 'targetStepIdentity'],
          additionalProperties: false,
        },
      },
      required: ['profileYaml', 'workflow', 'connection'],
      additionalProperties: false,
    },
  },
  {
    name: 'bwd_trace_node_rule',
    description: 'Project the compiler-owned node classification trace for an exact step query.',
    inputSchema: {
      type: 'object',
      properties: {
        profileYaml: profileYamlSchema,
        workflow: { type: 'object' },
        step: {
          type: 'object',
          properties: {
            workflowPath: workflowPathSchema,
            stepIdentity: traceIdentitySchema,
          },
          required: ['workflowPath', 'stepIdentity'],
          additionalProperties: false,
        },
      },
      required: ['profileYaml', 'workflow', 'step'],
      additionalProperties: false,
    },
  },
  {
    name: 'bwd_validate_profile',
    description: 'Validate and preview canonical Designer Profile YAML without activation.',
    inputSchema: {
      type: 'object',
      properties: { profileYaml: profileYamlSchema },
      required: ['profileYaml'],
      additionalProperties: false,
    },
  },
];

const story33Tools: readonly McpToolContract[] = [
  {
    name: 'bwd_explain',
    description: 'Explain one canonical Workflow Designer topic or field in deterministic Markdown.',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: { type: 'string', minLength: 1, maxLength: 1048576 },
        fieldPath: { type: 'string', minLength: 1, maxLength: 1048576 },
      },
      required: ['topicId'],
      additionalProperties: false,
    },
  },
  {
    name: 'bwd_generate_example',
    description: 'Return one validator-clean canonical Designer Profile example.',
    inputSchema: {
      type: 'object',
      properties: {
        exampleId: { type: 'string', minLength: 1, maxLength: 1048576 },
      },
      required: ['exampleId'],
      additionalProperties: false,
    },
  },
  {
    name: 'bwd_lookup',
    description: 'Search canonical Workflow Designer shapes, tokens, fields, capabilities, or diagnostics.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['shape', 'token', 'profile-field', 'capability', 'diagnostic'],
        },
        query: { type: 'string', minLength: 1, maxLength: 1048576 },
      },
      required: ['kind', 'query'],
      additionalProperties: false,
    },
  },
];

const baselineTools: readonly McpToolContract[] = [
  {
    name: 'bwd_guidelines',
    description: 'Return all canonical Workflow Designer Guidelines or one canonical topic.',
    inputSchema: {
      type: 'object',
      properties: {
        topicId: {
          type: 'string',
          minLength: 1,
          maxLength: 1048576,
          description: 'Optional canonical TopicDocument identifier.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'bwd_onboarding',
    description: 'Return canonical Workflow Designer onboarding guidance with optional bounded text context.',
    inputSchema: {
      type: 'object',
      properties: {
        context: {
          type: 'string',
          maxLength: 1048576,
          description: 'Optional client context, limited to 1 MiB of UTF-8 text.',
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: 'bwd_version_status',
    description: 'Return deterministic local server, protocol, documentation, profile, and cohort status.',
    inputSchema: {
      type: 'object',
      properties: {},
      additionalProperties: false,
    },
  },
];

const tools: readonly McpToolContract[] = [
  ...story35Tools,
  ...story33Tools,
  ...baselineTools,
  ...story34Tools,
].sort((left, right) => left.name < right.name ? -1 : left.name > right.name ? 1 : 0);

const story33Resources: readonly McpResourceContract[] = [
  {
    uri: 'bwd://catalog/diagnostics',
    name: 'Workflow Designer diagnostic catalog',
    description: 'Canonical diagnostic-to-topic catalog.',
    mimeType: 'application/json',
  },
  {
    uri: 'bwd://catalog/documentation',
    name: 'Workflow Designer documentation catalog',
    description: 'Canonical searchable documentation index.',
    mimeType: 'application/json',
  },
  {
    uri: 'bwd://examples/profiles',
    name: 'Workflow Designer profile examples',
    description: 'Canonical validator-clean Designer Profile examples.',
    mimeType: 'application/json',
  },
];

const baselineResources: readonly McpResourceContract[] = [
  {
    uri: 'bwd://guidelines',
    name: 'Workflow Designer Guidelines',
    description: 'Canonical renderer-neutral Workflow Designer Guidelines.',
    mimeType: 'text/markdown',
  },
  {
    uri: 'bwd://schema/designer-profile',
    name: 'Designer Profile schema',
    description: 'Public JSON Schema for the versioned Designer Profile contract.',
    mimeType: 'application/schema+json',
  },
  {
    uri: 'bwd://status/version',
    name: 'Workflow Designer version status',
    description: 'Deterministic local component, protocol, documentation, profile, and cohort status.',
    mimeType: 'application/json',
  },
];

/**
 * The generated catalogue, advertised as a resource so one well-known URI teaches an agent the whole
 * surface.
 *
 * ⛔ DECLARED here but SERVED from `./server.ts`, which imports `./knowledgeBase.generated.ts`. This
 * module deliberately does NOT import the generated bundle: the generator reads THIS contract (through
 * the built `dist/index.js`) to derive the bundle, so an import here would make the contract depend on
 * its own projection — the same module-cycle argument as the prompts declaration below.
 */
const indexResources: readonly McpResourceContract[] = [
  {
    uri: 'bwd://index',
    name: 'Workflow Designer resource index',
    description:
      'Counted, MIME-typed catalogue of every stable Workflow Designer resource and '
      + 'generated-document identity.',
    mimeType: 'text/markdown',
  },
];

const consumerDocumentationResources: readonly McpResourceContract[] =
  consumerDocumentationManifest.map(entry => ({
    uri: entry.uri,
    name: entry.title,
    description: entry.summary,
    mimeType: 'text/markdown',
  }));


const resources: readonly McpResourceContract[] = [
  ...indexResources,
  ...story33Resources,
  ...baselineResources,
  ...consumerDocumentationResources,
].sort((left, right) => left.uri < right.uri ? -1 : left.uri > right.uri ? 1 : 0);

/**
 * ⛔ ONE ENTRY PER READ, NOT ONE 1.4 MiB AGGREGATE. NFR31 partitions the knowledge surface so no
 * single document approaches the 1 MiB transport SLO boundary. `bwd://catalog/documentation` is
 * therefore a navigation index whose rows link to one fragment per `{topicId, kind, key}` lookup
 * identity; each fragment carries every canonical entry filed under that identity.
 */
export const WORKFLOW_DESIGNER_DOCUMENTATION_ENTRY_URI_TEMPLATE =
  'bwd://catalog/documentation/{topicId}/{kind}/{key}' as const;

export const workflowDesignerDocumentationEntryUri = (
  identity: Readonly<{ topicId: string; kind: string; key: string }>,
): string => `bwd://catalog/documentation/${encodeURIComponent(identity.topicId)}/${
  encodeURIComponent(identity.kind)}/${encodeURIComponent(identity.key)}`;

const resourceTemplates: readonly McpResourceTemplateContract[] = [
  {
    uriTemplate: WORKFLOW_DESIGNER_DOCUMENTATION_ENTRY_URI_TEMPLATE,
    name: 'Workflow Designer documentation catalog entry',
    description:
      'One documentation lookup identity (topic, kind, key) with its canonical entries; '
      + 'every concrete URI is listed in bwd://catalog/documentation. Path segments are percent-encoded.',
    mimeType: 'application/json',
  },
];

/**
 * ⛔ The eight prompts and the recipe→example map are DECLARED in `./promptRecipes.ts` and re-exported
 * here, so `index.ts` stays the one declarative contract while `clientRegistration.ts`'s Doctor can
 * read the same list without importing `index.ts` — which imports `clientRegistration.ts`, and would
 * be a module cycle.
 */
const prompts: readonly McpPromptContract[] = workflowDesignerMcpPromptContracts;

if (DESIGNER_PROFILE_LIMITS.maxDiagnostics !== 4_096) {
  throw new Error('DesignerLimits/v1 maxDiagnostics is incompatible with the MCP contract.');
}

// Protocol and documentation initialization do not require geometry compilation.
// The async operation still uses the sole installed Core compiler when invoked.
const compileWorkflow: typeof compile = async input => {
  const core = await import('@beehexa/workflow-designer-core');
  return core.compile(input);
};

export const workflowDesignerMcpContract: WorkflowDesignerMcpContract = deepFreeze({
  server: {
    machineId: 'beehexa-workflow-designer',
    displayName: 'Beehexa Workflow Designer',
    version: WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION,
    protocolVersion: WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION,
  },
  capabilities: { tools: {}, resources: {}, prompts: {} },
  tools,
  resources,
  resourceTemplates,
  prompts,
  clientProfiles: workflowDesignerMcpClientProfiles,
  canonicalOperations: {
    prepareProfileImport: prepareDesignerProfileYamlImport,
    exportProfileYaml: exportDesignerProfileYaml,
    compile: compileWorkflow,
  },
  canonicalDocumentation: {
    topicDocuments: canonicalTopicDocuments,
    canonicalHash: canonicalGuidelines.canonicalHash,
    diagnosticCatalogVersion: canonicalDiagnosticCatalogVersion,
    lookupEntries: canonicalDocumentationIndex,
    profileExamples: canonicalProfileExamples,
  },
  limits: {
    maxTextArgumentBytes: 1_048_576,
    maxProfileYamlBytes: DESIGNER_PROFILE_LIMITS.maxYamlBytes,
    maxDiagnostics: DESIGNER_PROFILE_LIMITS.maxDiagnostics,
    closeTransportAboveBytes: 10_485_760,
    ...WORKFLOW_DESIGNER_MCP_CLIENT_CONFIG_LIMITS,
  },
});

export const resolveWorkflowDesignerMcpStdioEntrypoint = (): string =>
  fileURLToPath(new URL('../dist/stdio.js', import.meta.url));

export const resolveWorkflowDesignerMcpConfigCliEntrypoint = (): string =>
  fileURLToPath(new URL('../dist/configCli.js', import.meta.url));
