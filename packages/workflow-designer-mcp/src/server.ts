import { Buffer } from 'node:buffer';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Server } from '@modelcontextprotocol/sdk/server/index.js';
import {
  CallToolRequestSchema,
  ErrorCode,
  GetPromptRequestSchema,
  ListPromptsRequestSchema,
  ListResourcesRequestSchema,
  ListResourceTemplatesRequestSchema,
  ListToolsRequestSchema,
  McpError,
  ReadResourceRequestSchema,
} from '@modelcontextprotocol/sdk/types.js';
import {
  DESIGNER_COMPILER_PROTOCOL_VERSION,
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  DESIGNER_PROFILE_SCHEMA_VERSION,
  DESIGNER_PROFILE_LIMITS,
  DESIGNER_PROFILE_JSON_SCHEMA,
  exportDesignerProfileYaml,
  prepareDesignerProfileYamlImport,
  type DesignerProfileImportResult,
  type DesignerDiagnostic,
} from '@beehexa/workflow-designer-profile';
import type {
  DesignerCompileSuccess,
  WorkflowDefinition,
  WorkflowRendererNode,
  WorkflowRendererRoute,
} from '@beehexa/workflow-designer-core';
import {
  canonicalDiagnosticCatalog,
  canonicalDiagnosticCatalogVersion,
  canonicalDocumentationIndex,
  canonicalDocumentationLookupNotFoundDiagnostic,
  canonicalGuidelines,
  canonicalProfileExampleNotFoundDiagnostic,
  canonicalProfileExamples,
  canonicalTopicNotFoundDiagnostic,
  canonicalTopicDocuments,
  lookupCanonicalDocumentation,
  renderCanonicalExplanation,
  type DocumentationLookupKind,
} from '@beehexa/workflow-designer-docs';
import {
  WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION,
  WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION,
  workflowDesignerMcpContract,
  workflowDesignerDocumentationEntryUri,
  type BwdTextToolResult,
} from './index.js';
import { WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES } from './promptRecipes.js';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from './knowledgeBase.generated.js';
import { readOwnDataRecord, type UnknownRecord } from './valueGuards.js';
import { deferred } from './deferred.js';
import { createInSessionWorkflowDesignerMcpDoctorReport } from './clientRegistration.js';

const textEncoderBytes = (value: string): number => Buffer.byteLength(value, 'utf8');
const maximumTextBytes = workflowDesignerMcpContract.limits.maxTextArgumentBytes;

const hasUnpairedSurrogate = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const codeUnit = value.charCodeAt(index);
    if (codeUnit >= 0xd800 && codeUnit <= 0xdbff) {
      const trailing = value.charCodeAt(index + 1);
      if (!(trailing >= 0xdc00 && trailing <= 0xdfff)) return true;
      index += 1;
    } else if (codeUnit >= 0xdc00 && codeUnit <= 0xdfff) {
      return true;
    }
  }
  return false;
};

const frozenTextResult = (text: string, isError: boolean): BwdTextToolResult =>
  Object.freeze({
    content: Object.freeze([Object.freeze({ type: 'text' as const, text })]),
    isError,
  });

const successfulText = (text: string): BwdTextToolResult => frozenTextResult(text, false);

const successfulEnvelope = <TKind extends string, TData>(
  kind: TKind,
  data: TData,
): BwdTextToolResult => successfulText(JSON.stringify({
  schemaVersion: 1,
  ok: true,
  kind,
  data,
}));

const domainErrorResult = (
  diagnostics: DesignerDiagnostic | readonly DesignerDiagnostic[],
): BwdTextToolResult => frozenTextResult(JSON.stringify({
  schemaVersion: 1,
  ok: false,
  kind: 'domain-error',
  diagnostics: Array.isArray(diagnostics) ? diagnostics : [diagnostics],
}), true);

const domainTopicNotFoundResult = domainErrorResult(canonicalTopicNotFoundDiagnostic);


const onboardingTopic = canonicalTopicDocuments.find(topic => topic.id === 'onboarding');
if (onboardingTopic === undefined) {
  throw new Error('The canonical documentation collection lacks the onboarding topic.');
}
const withContext = (canonicalText: string, context: string | undefined): string =>
  context === undefined
    ? canonicalText
    : `${canonicalText}\n## Client context\n\n${context}\n`;

const own = Object.prototype.hasOwnProperty;
const canonicalExplanations = new Map<string, string>();

/**
 * The canonical body of one prompt recipe — rendered from the published knowledge, never restated.
 *
 * `bwd_onboarding` keeps its exact Story 3.2 opening text (the canonical onboarding explanation) and
 * gains the starter example beneath it, so no client loses what it already read.
 */
const recipeText = (
  name: string,
  topicIds: readonly string[],
  exampleIds: readonly string[],
): string => {
  const sections: string[] = [];
  for (const topicId of topicIds) {
    // Memoised: rendering is pure over frozen documents, and a recipe is asked for repeatedly.
    let explanation = canonicalExplanations.get(topicId);
    if (explanation === undefined) {
      explanation = renderCanonicalExplanation({ topicId });
      canonicalExplanations.set(topicId, explanation);
    }
    sections.push(explanation);
  }
  for (const exampleId of exampleIds) {
    const example = canonicalProfileExamples.find(candidate => candidate.id === exampleId);
    if (example === undefined) continue;
    const diagnostics = example.relatedDiagnosticCodes.map(code => {
      const entry = canonicalDiagnosticCatalog.find(candidate => candidate.code === code);
      return entry === undefined ? `- ${code}` : `- ${entry.code} (topic: ${entry.topicId})`;
    });
    sections.push([
      `## Example: ${example.id} — ${example.title}`,
      '',
      example.explanation,
      '',
      '### Canonical profile YAML',
      '',
      '```yaml',
      example.canonicalYaml.trimEnd(),
      '```',
      '',
      '### Schema paths',
      '',
      ...example.schemaPaths.map(path => `- ${path}`),
      '',
      '### Related diagnostics',
      '',
      ...(diagnostics.length === 0 ? ['- none'] : diagnostics),
      '',
      '### Related topics',
      '',
      ...[...example.topicIds, ...example.relatedTopicIds].map(topicId => `- ${topicId}`),
      '',
    ].join('\n'));
  }
  return `# ${name}\n\n${sections.join('\n')}`;
};

const releaseCohort = (() => {
  let cohort: { components: Record<string, string>; protocols: Record<string, string>; bomHash: string };
  try {
    cohort = JSON.parse(readFileSync(new URL('../release-cohort.json', import.meta.url), 'utf8'));
  } catch {
    return Object.freeze({ status: 'unavailable' as const, reason: 'cohort-artifact-unavailable' as const });
  }
  if (!cohort || typeof cohort.components !== 'object' || cohort.components === null
    || typeof cohort.protocols !== 'object' || cohort.protocols === null
    || !Object.values(cohort.components).every(value => typeof value === 'string')
    || !Object.values(cohort.protocols).every(value => typeof value === 'string')
    || cohort.bomHash !== `sha256:${createHash('sha256')
      .update(JSON.stringify({ components: cohort.components, protocols: cohort.protocols })).digest('hex')}`) {
    return Object.freeze({ status: 'unavailable' as const, reason: 'cohort-artifact-invalid' as const });
  }
  return Object.freeze({
    status: 'available' as const,
    bomHash: cohort.bomHash,
    components: Object.freeze(cohort.components),
    protocols: Object.freeze(cohort.protocols),
  });
})();

const versionStatusData = Object.freeze({
  server: Object.freeze({
    machineId: workflowDesignerMcpContract.server.machineId,
    displayName: workflowDesignerMcpContract.server.displayName,
    packageVersion: WORKFLOW_DESIGNER_MCP_PACKAGE_VERSION,
  }),
  mcp: Object.freeze({
    protocolVersion: WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION,
  }),
  documentation: Object.freeze({
    canonicalGuidelinesHash: canonicalGuidelines.canonicalHash,
    diagnosticCatalogVersion: canonicalDiagnosticCatalogVersion,
    topicVersions: Object.freeze(canonicalTopicDocuments.map(topic => Object.freeze({
      id: topic.id,
      version: topic.version,
    }))),
  }),
  profile: Object.freeze({
    schemaVersion: DESIGNER_PROFILE_SCHEMA_VERSION,
    compilerProtocolVersion: DESIGNER_COMPILER_PROTOCOL_VERSION,
    diagnosticSchemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  }),
  releaseCohort,
});

const versionStatusJson = JSON.stringify({
  schemaVersion: 1,
  ok: true,
  kind: 'version-status',
  data: versionStatusData,
});

/**
 * ⛔ NAVIGATION INDEX + ONE FRAGMENT PER LOOKUP IDENTITY (NFR31). The former single read inlined all
 * 345 entries (1.4 MiB). Rows here carry only identity and their fragment URI; each fragment carries
 * the complete canonical entries for one `{topicId, kind, key}`.
 */
const documentationEntryGroups = (() => {
  const groups = new Map<string, { uri: string; topicId: string; kind: string; key: string;
    entries: (typeof canonicalDocumentationIndex)[number][] }>();
  for (const entry of canonicalDocumentationIndex) {
    const uri = workflowDesignerDocumentationEntryUri(entry);
    const group = groups.get(uri)
      ?? { uri, topicId: entry.topicId, kind: entry.kind, key: entry.key, entries: [] };
    group.entries.push(entry);
    groups.set(uri, group);
  }
  return [...groups.values()];
})();

const documentationCatalogJson = JSON.stringify({
  schemaVersion: 2,
  canonicalHash: canonicalGuidelines.canonicalHash,
  entryCount: canonicalDocumentationIndex.length,
  identityCount: documentationEntryGroups.length,
  entryUriTemplate: workflowDesignerMcpContract.resourceTemplates[0]!.uriTemplate,
  entries: documentationEntryGroups.map(group => ({
    topicId: group.topicId,
    kind: group.kind,
    key: group.key,
    fieldPaths: group.entries.flatMap(entry => entry.fieldPath === undefined || entry.fieldPath === null
      ? []
      : [entry.fieldPath]),
    uri: group.uri,
  })),
});

const documentationEntryJsonByUri = new Map(documentationEntryGroups.map(group => [
  group.uri,
  JSON.stringify({
    schemaVersion: 1,
    canonicalHash: canonicalGuidelines.canonicalHash,
    topicId: group.topicId,
    kind: group.kind,
    key: group.key,
    entries: group.entries,
  }),
]));

const diagnosticCatalogJson = JSON.stringify({
  schemaVersion: 1,
  diagnosticCatalogVersion: canonicalDiagnosticCatalogVersion,
  diagnostics: canonicalDiagnosticCatalog,
});

const profileExamplesJson = JSON.stringify({
  schemaVersion: 1,
  canonicalHash: canonicalGuidelines.canonicalHash,
  examples: canonicalProfileExamples,
  promptRecipes: WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES,
});


const invalidParams = (message: string): never => {
  throw new McpError(ErrorCode.InvalidParams, message);
};

const argumentRecord = (value: unknown, owner: string): UnknownRecord => {
  let record: UnknownRecord | undefined;
  try {
    record = readOwnDataRecord(value ?? {});
  } catch {
    invalidParams(`${owner} arguments must be an ordinary data object.`);
  }
  if (record === undefined) {
    return invalidParams(`${owner} arguments must be an ordinary data object.`);
  }
  return record;
};

const cancellationCheckpoint = async (signal: AbortSignal): Promise<void> => {
  if (signal.aborted) return;
  const { promise, resolve } = deferred<void>();
  let immediate: NodeJS.Immediate | undefined;
  const cancel = (): void => {
    clearImmediate(immediate);
    resolve();
  };
  signal.addEventListener('abort', cancel, { once: true });
  if (signal.aborted) cancel();
  else immediate = setImmediate(resolve);
  await promise;
  signal.removeEventListener('abort', cancel);
  clearImmediate(immediate);
};

const rejectUnknownKeys = (
  record: UnknownRecord,
  allowed: readonly string[],
  owner: string,
): void => {
  if (Object.keys(record).some(key => !allowed.includes(key))) {
    invalidParams(`${owner} arguments contain an unknown field.`);
  }
};

const optionalBoundedText = (
  record: UnknownRecord,
  key: string,
  owner: string,
  minimumLength = 0,
): string | undefined => {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string') return invalidParams(`${owner}.${key} must be text.`);
  if (value.length < minimumLength) {
    return invalidParams(`${owner}.${key} must not be empty.`);
  }
  if (textEncoderBytes(value) > maximumTextBytes) {
    invalidParams(`${owner}.${key} exceeds ${maximumTextBytes} UTF-8 bytes.`);
  }
  if (hasUnpairedSurrogate(value)) {
    invalidParams(`${owner}.${key} must contain valid Unicode scalar text.`);
  }
  return value;
};

const requiredBoundedText = (
  record: UnknownRecord,
  key: string,
  owner: string,
): string => {
  const value = optionalBoundedText(record, key, owner, 1);
  return value === undefined
    ? invalidParams(`${owner}.${key} is required.`)
    : value;
};
const requiredProfileYaml = (
  record: UnknownRecord,
  owner: string,
): string => {
  const value = record.profileYaml;
  if (typeof value !== 'string' || value.length === 0) {
    return invalidParams(`${owner}.profileYaml must be non-empty text.`);
  }
  if (hasUnpairedSurrogate(value)) {
    return invalidParams(`${owner}.profileYaml must contain valid Unicode scalar text.`);
  }
  return value;
};

const prepareProfileYaml = (
  record: UnknownRecord,
  owner: string,
): DesignerProfileImportResult => {
  rejectUnknownKeys(record, ['profileYaml'], owner);
  return prepareDesignerProfileYamlImport(Buffer.from(requiredProfileYaml(record, owner), 'utf8'));
};
type TraceQuery = Readonly<{
  readonly workflowPath: readonly string[];
}>;

const requiredRecordField = (
  record: UnknownRecord,
  key: string,
  owner: string,
): UnknownRecord => {
  let nested: UnknownRecord | undefined;
  try {
    nested = readOwnDataRecord(record[key]);
  } catch {
    return invalidParams(`${owner}.${key} must be an ordinary data object.`);
  }
  return nested ?? invalidParams(`${owner}.${key} must be an ordinary data object.`);
};

const requiredWorkflowPath = (
  record: UnknownRecord,
  owner: string,
): readonly string[] => {
  const value = record.workflowPath;
  if (!Array.isArray(value) || value.length === 0) {
    return invalidParams(`${owner}.workflowPath must be a non-empty array.`);
  }
  if (value.length > DESIGNER_PROFILE_LIMITS.maxDepth) {
    return invalidParams(
      `${owner}.workflowPath exceeds ${DESIGNER_PROFILE_LIMITS.maxDepth} segments.`,
    );
  }
  const result: string[] = [];
  for (const segment of value) {
    if (typeof segment !== 'string' || segment.length === 0 || hasUnpairedSurrogate(segment)) {
      return invalidParams(`${owner}.workflowPath must contain non-empty Unicode text.`);
    }
    if (textEncoderBytes(segment) > DESIGNER_PROFILE_LIMITS.maxStringLength) {
      return invalidParams(
        `${owner}.workflowPath segment exceeds ${DESIGNER_PROFILE_LIMITS.maxStringLength} UTF-8 bytes.`,
      );
    }
    result.push(segment);
  }
  return Object.freeze(result);
};

const optionalTraceIdentity = (
  record: UnknownRecord,
  key: string,
  owner: string,
): string | undefined => {
  const value = record[key];
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.length === 0) {
    return invalidParams(`${owner}.${key} must be non-empty text.`);
  }
  if (hasUnpairedSurrogate(value)) {
    return invalidParams(`${owner}.${key} must contain valid Unicode scalar text.`);
  }
  if (textEncoderBytes(value) > DESIGNER_PROFILE_LIMITS.maxStringLength) {
    return invalidParams(
      `${owner}.${key} exceeds ${DESIGNER_PROFILE_LIMITS.maxStringLength} UTF-8 bytes.`,
    );
  }
  return value;
};

const requiredTraceIdentity = (
  record: UnknownRecord,
  key: string,
  owner: string,
): string => optionalTraceIdentity(record, key, owner)
  ?? invalidParams(`${owner}.${key} is required.`);

const sameWorkflowPath = (
  left: readonly string[],
  right: readonly string[],
): boolean => left.length === right.length
  && left.every((segment, index) => segment === right[index]);

const traceTopic = (id: 'node-rules' | 'connectivity'): Readonly<{
  readonly id: string;
  readonly version: string;
}> => {
  const topic = canonicalTopicDocuments.find(candidate => candidate.id === id);
  if (topic === undefined) throw new Error(`Missing canonical ${id} topic.`);
  return Object.freeze({ id: topic.id, version: topic.version });
};

const NODE_RULES_TOPIC = traceTopic('node-rules');
const CONNECTIVITY_TOPIC = traceTopic('connectivity');



const rootWorkflowIdentity = (
  workflow: UnknownRecord,
  query: TraceQuery,
): string => {
  for (const key of ['id', 'key'] as const) {
    const value = workflow[key];
    if (typeof value === 'string' && value.trim().length > 0) return value;
  }
  return query.workflowPath[0]!;
};

const prepareTraceCompilation = async (
  args: UnknownRecord,
  owner: string,
  queryKey: 'step' | 'connection',
  query: TraceQuery,
): Promise<BwdTextToolResult | DesignerCompileSuccess> => {
  rejectUnknownKeys(args, ['profileYaml', 'workflow', queryKey], owner);
  const workflow = requiredRecordField(args, 'workflow', owner);
  const profileYaml = requiredProfileYaml(args, owner);
  const prepared = prepareDesignerProfileYamlImport(Buffer.from(profileYaml, 'utf8'));
  if (!prepared.ok) return domainErrorResult(prepared.diagnostics);
  const rootIdentity = rootWorkflowIdentity(workflow, query);
  const compiled = await workflowDesignerMcpContract.canonicalOperations.compile({
    profile: prepared.preview.profile,
    workflow: workflow as unknown as WorkflowDefinition,
    design: {
      schemaVersion: 1,
      workflowPath: [rootIdentity],
      nodes: {},
      edges: {},
    },
    registrations: [{
      hostId: 'workflow-designer-mcp',
      routeId: rootIdentity,
      protocolVersion: 1,
      adapter: {
        id: 'workflow-designer-mcp',
        protocolVersion: 1,
        capabilities: [],
      },
    }],
  });
  return compiled.ok ? compiled : domainErrorResult(compiled.diagnostics);
};

const isToolResult = (
  value: BwdTextToolResult | DesignerCompileSuccess,
): value is BwdTextToolResult => 'content' in value;

const requiredNodeTraceQuery = (
  args: UnknownRecord,
  owner: string,
): Readonly<{ readonly workflowPath: readonly string[]; readonly stepIdentity: string }> => {
  const step = requiredRecordField(args, 'step', owner);
  rejectUnknownKeys(step, ['workflowPath', 'stepIdentity'], `${owner}.step`);
  return Object.freeze({
    workflowPath: requiredWorkflowPath(step, `${owner}.step`),
    stepIdentity: requiredTraceIdentity(step, 'stepIdentity', `${owner}.step`),
  });
};

const requiredConnectivityTraceQuery = (
  args: UnknownRecord,
  owner: string,
): Readonly<{
  readonly workflowPath: readonly string[];
  readonly sourceStepIdentity: string;
  readonly targetStepIdentity: string;
  readonly routeId?: string;
}> => {
  const connection = requiredRecordField(args, 'connection', owner);
  rejectUnknownKeys(
    connection,
    ['workflowPath', 'sourceStepIdentity', 'targetStepIdentity', 'routeId'],
    `${owner}.connection`,
  );
  const routeId = optionalTraceIdentity(connection, 'routeId', `${owner}.connection`);
  return Object.freeze({
    workflowPath: requiredWorkflowPath(connection, `${owner}.connection`),
    sourceStepIdentity: requiredTraceIdentity(
      connection,
      'sourceStepIdentity',
      `${owner}.connection`,
    ),
    targetStepIdentity: requiredTraceIdentity(
      connection,
      'targetStepIdentity',
      `${owner}.connection`,
    ),
    ...(routeId === undefined ? {} : { routeId }),
  });
};



const callTool = async (
  name: string,
  rawArguments: unknown,
  client?: Readonly<{ name: string; version: string }>,
  negotiatedProtocolVersion?: string,
): Promise<BwdTextToolResult> => {
  const args = argumentRecord(rawArguments, name);
  switch (name) {
    case 'bwd_migrate_profile': {
      const prepared = prepareProfileYaml(args, name);
      if (!prepared.ok) return domainErrorResult(prepared.diagnostics);
      const canonicalYaml = Buffer.from(
        exportDesignerProfileYaml(prepared.preview.profile),
      ).toString('utf8');
      return successfulEnvelope('profile-migration', {
        sourceSchemaVersion: prepared.preview.sourceSchemaVersion,
        targetSchemaVersion: prepared.preview.targetSchemaVersion,
        migrated: prepared.preview.sourceSchemaVersion !== prepared.preview.targetSchemaVersion,
        canonicalYaml,
        diagnostics: prepared.diagnostics,
      });
    }
    case 'bwd_validate_profile': {
      const prepared = prepareProfileYaml(args, name);
      if (!prepared.ok) return domainErrorResult(prepared.diagnostics);
      return successfulEnvelope('profile-validation', {
        sourceSchemaVersion: prepared.preview.sourceSchemaVersion,
        targetSchemaVersion: prepared.preview.targetSchemaVersion,
        migrationRequired: prepared.preview.sourceSchemaVersion !== prepared.preview.targetSchemaVersion,
        diagnostics: prepared.diagnostics,
      });
    }
    case 'bwd_trace_node_rule': {
      const query = requiredNodeTraceQuery(args, name);
      const compilation = await prepareTraceCompilation(args, name, 'step', query);
      if (isToolResult(compilation)) return compilation;
      const node = compilation.scene.nodes.find(candidate => (
        sameWorkflowPath(candidate.workflowPath, query.workflowPath)
        && candidate.id === query.stepIdentity
      )) as WorkflowRendererNode | undefined;
      if (node === undefined) {
        const { createDesignerNodeTraceTargetNotFoundDiagnostic } = await import('@beehexa/workflow-designer-core');
        return domainErrorResult(createDesignerNodeTraceTargetNotFoundDiagnostic(
          query.workflowPath,
          query.stepIdentity,
        ));
      }
      return successfulEnvelope('node-rule-trace', {
        query,
        classification: node.classification,
        trace: node.classificationTrace,
        diagnostics: compilation.diagnostics.filter(diagnostic => (
          diagnostic.sourceStepIdentity === query.stepIdentity
          && sameWorkflowPath(diagnostic.workflowPath, query.workflowPath)
        )),
        topic: NODE_RULES_TOPIC,
      });
    }
    case 'bwd_trace_connectivity': {
      const query = requiredConnectivityTraceQuery(args, name);
      const compilation = await prepareTraceCompilation(args, name, 'connection', query);
      if (isToolResult(compilation)) return compilation;
      const routes = compilation.scene.routes.filter(candidate => (
        sameWorkflowPath(candidate.workflowPath, query.workflowPath)
        && candidate.source.id === query.sourceStepIdentity
        && candidate.target.id === query.targetStepIdentity
        && (query.routeId === undefined || candidate.id === query.routeId)
      )) as readonly WorkflowRendererRoute[];
      if (routes.length === 0) {
        const { createDesignerConnectivityTraceTargetNotFoundDiagnostic } = await import('@beehexa/workflow-designer-core');
        return domainErrorResult(createDesignerConnectivityTraceTargetNotFoundDiagnostic(
          query.workflowPath,
          query.sourceStepIdentity,
          query.targetStepIdentity,
          query.routeId,
        ));
      }
      const routeIds = new Set(routes.map(route => route.id));
      return successfulEnvelope('connectivity-trace', {
        query,
        connections: routes.map(route => ({
          routeId: route.id,
          appearance: route.connectionAppearance,
          trace: route.connectionTrace,
          fallback: route.connectionTrace.winner === null
            ? { source: 'theme-default', appearance: route.connectionAppearance }
            : null,
        })),
        diagnostics: compilation.diagnostics.filter(diagnostic => (
          diagnostic.routeId !== undefined
          && routeIds.has(diagnostic.routeId)
          && sameWorkflowPath(diagnostic.workflowPath, query.workflowPath)
        )),
        topic: CONNECTIVITY_TOPIC,
      });
    }
    case 'bwd_explain': {
      rejectUnknownKeys(args, ['topicId', 'fieldPath'], name);
      const topicId = requiredBoundedText(args, 'topicId', name);
      const fieldPath = optionalBoundedText(args, 'fieldPath', name, 1);
      const topic = canonicalTopicDocuments.find(candidate => candidate.id === topicId);
      if (topic === undefined) return domainTopicNotFoundResult;
      if (
        fieldPath !== undefined
        && !topic.fields.some(candidate => candidate.path === fieldPath)
      ) {
        return domainErrorResult(canonicalDocumentationLookupNotFoundDiagnostic);
      }
      return successfulText(renderCanonicalExplanation({
        topicId,
        ...(fieldPath === undefined ? {} : { fieldPath }),
      }));
    }
    case 'bwd_generate_example': {
      rejectUnknownKeys(args, ['exampleId'], name);
      const exampleId = requiredBoundedText(args, 'exampleId', name);
      const example = canonicalProfileExamples.find(candidate => candidate.id === exampleId);
      return example === undefined
        ? domainErrorResult(canonicalProfileExampleNotFoundDiagnostic)
        : successfulText(JSON.stringify({
          schemaVersion: 1,
          ok: true,
          kind: 'profile-example',
          data: example,
          promptRecipes: Object.fromEntries(
            Object.entries(WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES)
              .filter(([, recipe]) => recipe.exampleIds.some(id => id === example.id)),
          ),
        }));
    }
    case 'bwd_lookup': {
      rejectUnknownKeys(args, ['kind', 'query'], name);
      const kind = requiredBoundedText(args, 'kind', name);
      if (
        kind !== 'shape'
        && kind !== 'token'
        && kind !== 'profile-field'
        && kind !== 'capability'
        && kind !== 'diagnostic'
      ) {
        return invalidParams(`${name}.kind is not a supported lookup kind.`);
      }
      const query = requiredBoundedText(args, 'query', name);
      const lookupKind = kind as DocumentationLookupKind;
      const matches = lookupCanonicalDocumentation({ kind: lookupKind, query });
      return matches.length === 0
        ? domainErrorResult(canonicalDocumentationLookupNotFoundDiagnostic)
        : successfulEnvelope('lookup', {
          query: { kind: lookupKind, query },
          matches,
        });
    }
    case 'bwd_guidelines': {
      rejectUnknownKeys(args, ['topicId'], name);
      const topicId = optionalBoundedText(args, 'topicId', name, 1);
      if (topicId === undefined) {
        return successfulEnvelope('guidelines', {
          canonicalHash: canonicalGuidelines.canonicalHash,
          topicDocuments: canonicalTopicDocuments,
          content: canonicalGuidelines.content,
        });
      }
      const topic = canonicalTopicDocuments.find(candidate => candidate.id === topicId);
      return topic === undefined
        ? domainTopicNotFoundResult
        : successfulEnvelope('guidelines-topic', {
          canonicalHash: canonicalGuidelines.canonicalHash,
          topicDocument: topic,
          content: renderCanonicalExplanation({ topicId }),
        });
    }
    case 'bwd_onboarding': {
      rejectUnknownKeys(args, ['context'], name);
      const context = optionalBoundedText(args, 'context', name);
      return successfulEnvelope('onboarding', {
        canonicalHash: canonicalGuidelines.canonicalHash,
        topicDocument: onboardingTopic,
        context: context === undefined
          ? { provided: false, utf8Bytes: 0 }
          : { provided: true, utf8Bytes: textEncoderBytes(context) },
      });
    }
    case 'bwd_doctor': {
      rejectUnknownKeys(args, [], name);
      if (client === undefined) {
        return successfulEnvelope('client-doctor', {
          status: 'could-not-measure',
          clientId: 'unknown',
          clientVersion: 'unknown',
          checks: [],
          diagnostics: [],
        });
      }
      const baseline = await callTool('bwd_version_status', {});
      return successfulEnvelope(
        'client-doctor',
        await createInSessionWorkflowDesignerMcpDoctorReport({
          // ⛔ `clientInfo.name` is a DISPLAY string ("Visual Studio Code", "claude-ai"), never a
          // `WorkflowDesignerMcpClientId`. It is handed over as what it is and resolved there.
          clientName: client.name,
          clientVersion: client.version,
          negotiatedProtocolVersion,
          // The live contract and the live status envelope — so `docs-resources` and
          // `version-cohort` compare this server against itself rather than against a literal.
          declaredResourceUris: workflowDesignerMcpContract.resources.map(resource => resource.uri),
          advertisedPackageVersion: versionStatusData.server.packageVersion,
          baselineCallPassed: baseline.isError === false,
        }),
      );
    }
    case 'bwd_version_status':
      rejectUnknownKeys(args, [], name);
      return successfulEnvelope('version-status', versionStatusData);
    default:
      return invalidParams(`Unknown tool: ${name}.`);
  }
};

/**
 * The generated catalogue's document [0], resolved ONCE at module load with a hard assertion.
 *
 * ⛔ The assertion is the point. `tools/bundle-designer-knowledge.mjs` guarantees `[0]` is
 * `bwd://index`; if a future generator change ever broke that, serving `[0]` blindly would hand clients
 * an arbitrary document under the one URI they are told to trust. Fail at import instead.
 */
const knowledgeIndexDocument = WORKFLOW_DESIGNER_KNOWLEDGE_BASE[0];
if (knowledgeIndexDocument === undefined || knowledgeIndexDocument.uri !== 'bwd://index') {
  throw new Error('Knowledge document [0] is not bwd://index.');
}
const knowledgeDocumentsByUri = new Map(
  WORKFLOW_DESIGNER_KNOWLEDGE_BASE.map(document => [document.uri, document]),
);

export const createWorkflowDesignerMcpServer = (): Server => {
  const server = new Server(
    {
      name: workflowDesignerMcpContract.server.machineId,
      title: workflowDesignerMcpContract.server.displayName,
      version: workflowDesignerMcpContract.server.version,
    },
    { capabilities: workflowDesignerMcpContract.capabilities },
  );

  server.setRequestHandler(ListToolsRequestSchema, () => ({
    tools: workflowDesignerMcpContract.tools.map(tool => ({
      name: tool.name,
      description: tool.description,
      inputSchema: tool.inputSchema,
    })),
  }));

  server.setRequestHandler(ListResourcesRequestSchema, () => ({
    resources: workflowDesignerMcpContract.resources.map(resource => ({ ...resource })),
  }));

  server.setRequestHandler(ListResourceTemplatesRequestSchema, () => ({
    resourceTemplates: workflowDesignerMcpContract.resourceTemplates.map(template => ({ ...template })),
  }));

  server.setRequestHandler(ReadResourceRequestSchema, request => {
    const { uri } = request.params;
    if (uri === 'bwd://catalog/diagnostics') {
      return {
        contents: [{ uri, mimeType: 'application/json', text: diagnosticCatalogJson }],
      };
    }
    if (uri === 'bwd://catalog/documentation') {
      return {
        contents: [{ uri, mimeType: 'application/json', text: documentationCatalogJson }],
      };
    }
    const documentationEntryJson = documentationEntryJsonByUri.get(uri);
    if (documentationEntryJson !== undefined) {
      return { contents: [{ uri, mimeType: 'application/json', text: documentationEntryJson }] };
    }
    if (uri === 'bwd://examples/profiles') {
      return {
        contents: [{ uri, mimeType: 'application/json', text: profileExamplesJson }],
      };
    }
    if (uri === 'bwd://guidelines') {
      return { contents: [{ uri, mimeType: 'text/markdown', text: canonicalGuidelines.content }] };
    }
    if (uri === 'bwd://schema/designer-profile') {
      return {
        contents: [{
          uri,
          mimeType: 'application/schema+json',
          text: JSON.stringify(DESIGNER_PROFILE_JSON_SCHEMA),
        }],
      };
    }
    if (uri === 'bwd://status/version') {
      return { contents: [{ uri, mimeType: 'application/json', text: versionStatusJson }] };
    }
    const knowledgeDocument = knowledgeDocumentsByUri.get(uri);
    if (knowledgeDocument !== undefined) {
      return { contents: [{ uri, mimeType: 'text/markdown', text: knowledgeDocument.text }] };
    }
    return invalidParams(`Unknown resource URI: ${uri}.`);
  });

  server.setRequestHandler(ListPromptsRequestSchema, () => ({
    prompts: workflowDesignerMcpContract.prompts.map(prompt => ({
      name: prompt.name,
      description: prompt.description,
      arguments: prompt.arguments?.map(argument => ({ ...argument })),
    })),
  }));

  /**
   * ⛔ ONE LOOKUP OVER THE CONTRACT, not eight branches. The unknown-key rejection and the single
   * `role:'user'` text message are the Story 3.2 shape and are preserved exactly; what generalised is
   * which prompt is answerable, and the message body is assembled from canonical sources ONLY — the
   * recipe's `canonicalProfileExamples` entries, their `schemaPaths`, their `relatedDiagnosticCodes`
   * resolved through `canonicalDiagnosticCatalog`, and their `relatedTopicIds`. No second knowledge
   * source is introduced here; an unknown name still yields `invalidParams`.
   */
  server.setRequestHandler(GetPromptRequestSchema, request => {
    const name = request.params.name;
    const prompt = workflowDesignerMcpContract.prompts.find(candidate => candidate.name === name);
    const recipe = own.call(WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES, name)
      ? WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES[name]
      : undefined;
    if (prompt === undefined || recipe === undefined) {
      return invalidParams(`Unknown prompt: ${name}.`);
    }
    const allowed = prompt.arguments?.map(argument => argument.name) ?? [];
    const args = argumentRecord(request.params.arguments, name);
    rejectUnknownKeys(args, allowed, name);
    const context = optionalBoundedText(args, 'context', name);
    const requestedExampleId = optionalBoundedText(args, 'exampleId', name, 1);
    const exampleIds = requestedExampleId === undefined
      ? recipe.exampleIds
      : recipe.exampleIds.filter(candidate => candidate === requestedExampleId);
    if (exampleIds.length === 0) {
      return invalidParams(`${name}.exampleId is not part of this recipe.`);
    }
    return {
      description: prompt.description,
      messages: [{
        role: 'user' as const,
        content: {
          type: 'text' as const,
          text: withContext(recipeText(name, recipe.topicIds, exampleIds), context),
        },
      }],
    };
  });

  server.setRequestHandler(CallToolRequestSchema, async (request, extra) => {
    await cancellationCheckpoint(extra.signal);
    if (extra.signal.aborted) {
      throw new McpError(ErrorCode.RequestTimeout, 'Request cancelled.');
    }
    const client = server.getClientVersion();
    /**
     * The negotiated revision, READ FROM THE TRANSPORT that admitted it.
     *
     * `WorkflowDesignerStdioTransport` records the `initialize` `protocolVersion` it accepted. The
     * cast is narrow and defensive on purpose: the SDK's `Transport` interface has no such member,
     * and a host that connects this server over a different transport simply reports
     * `could-not-measure` rather than a `pass` nobody measured.
     */
    const negotiatedProtocolVersion = (
      server.transport as Readonly<{ negotiatedProtocolVersion?: unknown }> | undefined
    )?.negotiatedProtocolVersion;
    return callTool(
      request.params.name,
      request.params.arguments,
      client,
      typeof negotiatedProtocolVersion === 'string' ? negotiatedProtocolVersion : undefined,
    );
  });

  return server;
};
