import {
  DESIGNER_CONNECTIVITY_EDGE_PATHS,
  DESIGNER_CONNECTIVITY_HANDLE_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS,
  DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
  DESIGNER_CONNECTIVITY_STROKES,
  DESIGNER_NODE_RULE_MATCH_FIELDS,
  DESIGNER_NODE_RULE_PRECEDENCE,
  DESIGNER_PROFILE_LIMITS,
  DESIGNER_SHAPE_DIMENSION_MAX,
  DESIGNER_SHAPE_DIMENSION_MIN,
  DESIGNER_SHAPE_GEOMETRY_KINDS,
  DESIGNER_THEME_STYLE_REGION_DISPOSITIONS,
} from '@beehexa/workflow-designer-profile';
import type {
  ConsumerDocument,
  ConsumerDocumentKind,
  ConsumerDocumentNonCodingPath,
  ConsumerDocumentationIndexEntry,
  ConsumerDocumentationClass,
  ConsumerDocumentationAsset,
  ConsumerDocumentManifestEntry,
  ConsumerDocumentationClaimClass,
  ConsumerDocumentationClaimDisposition,
  ConsumerDocumentationClaimReview,
  ConsumerDocumentationDocumentReview,
  ConsumerDocumentationExampleReview,
  ConsumerDocumentationReviewDiagnostic,
  ConsumerDocumentationReviewInput,
  ConsumerDocumentationReviewReport,
  ConsumerDocumentationReviewValidation,
  ConsumerTerminologyDiagnostic,
  ConsumerTerminologyValidation,
  ReviewSource,
  TopicDocument,
} from './contracts.js';
import {
  consumerDocumentationAssets,
  validateConsumerDocumentationAssets,
} from './consumerDocumentationAssets.js';
import {
  createDiagnosticReferenceRepresentation,
  DIAGNOSTIC_REFERENCE_DOCUMENT_ID,
  renderDiagnosticReferenceContent,
} from './renderDiagnosticReference.js';
import {
  assertTroubleshootingRepresentation as assertTroubleshootingSemanticRepresentation,
  createTroubleshootingRepresentation,
  renderTroubleshootingContent,
  TROUBLESHOOTING_DOCUMENT_ID,
  type TroubleshootingRepresentation,
} from './renderTroubleshooting.js';
import {
  createAuthoringVocabulary,
  renderAuthoringVocabularyContent,
} from './renderVocabularyReference.js';
import { packageReadmeIndex } from './packageReadmeIndex.generated.js';
import { WORKFLOW_DESIGNER_DOCS_PACKAGE_VERSION } from './packageVersion.js';
import { renderCanonicalTypeResolutionExample } from './canonicalTypeResolution.js';
import { renderIntegrationContract } from './integrationContract.js';

const REVIEWED_REVISION = `@beehexa/workflow-designer-docs@${WORKFLOW_DESIGNER_DOCS_PACKAGE_VERSION}`;
const RETAINED_REVIEWED_REVISION = '@beehexa/workflow-designer-docs@2608.20.17';
const CONTENT_SLOTS = Object.freeze([
  'full-content',
  'leading-icon',
  'trailing-icon',
  'eyebrow',
  'title',
  'body',
  'badges',
  'footer',
]);
const CONTENT_RESOLUTION_PRECEDENCE = Object.freeze(['inline', 'custom', 'shape', 'global']);
export const consumerAuthoringVocabulary = createAuthoringVocabulary({
  contentSlots: CONTENT_SLOTS,
  contentResolutionPrecedence: CONTENT_RESOLUTION_PRECEDENCE,
});

const renderThemeStyleDispositionTable = (): string => [
  '| Region | Disposition | Properties | Vanilla | React | Vue | Reason | Revisit trigger |',
  '| --- | --- | --- | --- | --- | --- | --- | --- |',
  ...DESIGNER_THEME_STYLE_REGION_DISPOSITIONS.map(row => row.disposition === 'projecting'
    ? `| \`${row.region}\` | projecting | ${row.properties === 'all' ? 'all 22 (subject to target semantics)' : row.properties.map(property => `\`${property}\``).join(', ')} | \`${row.targets.vanilla}\` | \`${row.targets.react}\` | \`${row.targets.vue}\` | — | — |`
    : `| \`${row.region}\` | non-projecting | — | — | — | — | ${row.reason} | ${row.revisitTrigger} |`),
].join('\n');
const renderShapeGeometryTable = (): string => [
  '| Geometry kind |',
  '| --- |',
  ...DESIGNER_SHAPE_GEOMETRY_KINDS.map(geometry => `| \`${geometry}\` |`),
].join('\n');
const renderConnectivityVocabularyTable = (): string => {
  const catalogs = [
    ['edge.path', 'DESIGNER_CONNECTIVITY_EDGE_PATHS', DESIGNER_CONNECTIVITY_EDGE_PATHS],
    ['edge.stroke', 'DESIGNER_CONNECTIVITY_STROKES', DESIGNER_CONNECTIVITY_STROKES],
    ['marker.form', 'DESIGNER_CONNECTIVITY_MARKER_FORMS', DESIGNER_CONNECTIVITY_MARKER_FORMS],
    ['marker.placement', 'DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS', DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS],
    ['sourceHandle.form / targetHandle.form', 'DESIGNER_CONNECTIVITY_HANDLE_FORMS', DESIGNER_CONNECTIVITY_HANDLE_FORMS],
  ] as const;
  return [
    '| Appearance field | Public constant | Count | Ordered values |',
    '| --- | --- | ---: | --- |',
    ...catalogs.map(([field, constant, values]) =>
      `| \`${field}\` | \`${constant}\` | ${values.length} | ${values.map(value => `\`${value}\``).join(', ')} |`),
  ].join('\n');
};
const HOST_COMMAND_CODES = Object.freeze([
  Object.freeze({
    code: 'DESIGNER_PROFILE_COMMAND_NO_TARGET',
    explanation: 'Supply a profile or bundle file as this command’s target, or open a profile folder first.',
  }),
  Object.freeze({
    code: 'DESIGNER_PROFILE_COMMAND_NO_SESSION',
    explanation: 'This profile folder opened without saving, so it cannot be changed from the editor.',
  }),
  Object.freeze({
    code: 'DESIGNER_PROFILE_COMMAND_CANCELLED',
    explanation: 'The operation was cancelled, so nothing was written.',
  }),
  Object.freeze({
    code: 'DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE',
    explanation: 'The open profile folder could not be read as canonical profile and sample state.',
  }),
  Object.freeze({
    code: 'DESIGNER_MCP_COMMAND_NO_TARGET',
    explanation: 'Supply the MCP client configuration file as this command’s target.',
  }),
  Object.freeze({
    code: 'DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL',
    explanation: 'MCP client configuration can only be written to a local file on this machine.',
  }),
  Object.freeze({
    code: 'DESIGNER_MCP_COMMAND_NO_WORKSPACE',
    explanation: 'Open a workspace folder before running the Workflow Designer MCP doctor.',
  }),
  Object.freeze({
    code: 'DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE',
    explanation: 'The bundled Workflow Designer MCP package could not be loaded in this extension host.',
  }),
  Object.freeze({
    code: 'DESIGNER_MCP_COMMAND_PACKAGE_FAILED',
    explanation: 'The bundled Workflow Designer MCP package failed while handling this command.',
  }),
  Object.freeze({
    code: 'DESIGNER_MCP_COMMAND_TARGET_UNREADABLE',
    explanation: 'The MCP client configuration file exists but could not be read.',
  }),
]);

const FORBIDDEN_AUTHORITY = /(?:^|[/\\])(?:planning-artifacts|implementation-artifacts)(?:[/\\]|$)|(?:^|[/\\])spec-[^/\\]*\.md(?:$|[#?])|(?:^|[/\\])story-[^/\\]*\.md(?:$|[#?])/i;

const deepFreeze = <T>(value: T): T => {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  return Object.freeze(value);
};

const source = (kind: ReviewSource['kind'], locator: string): ReviewSource => ({
  kind,
  locator,
});
const api = (locator: string): ReviewSource => source('public-api', locator);
const manifest = (locator: string): ReviewSource => source('manifest', locator);
const behavior = (locator: string): ReviewSource => source('implemented-behavior', locator);
const schema = (locator: string): ReviewSource => source('schema', locator);

const publicSource = (locator: string): ReviewSource => source('public-source', locator);
const ALLOWED_REVIEW_SOURCE_KIND: Readonly<Record<ReviewSource['kind'], true>> =
  Object.freeze({
    'public-source': true,
    'public-api': true,
    schema: true,
    manifest: true,
    'implemented-behavior': true,
  });

const ALLOWED_CLAIM_CLASS: Readonly<Record<ConsumerDocumentationClaimClass, true>> =
  Object.freeze({
    package: true,
    api: true,
    'schema-field': true,
    command: true,
    diagnostic: true,
    default: true,
    limitation: true,
  });

const ALLOWED_CLAIM_DISPOSITION: Readonly<
  Record<ConsumerDocumentationClaimDisposition, true>
> = Object.freeze({
  supported: true,
  limitation: true,
  omitted: true,
});

const TROUBLESHOOTING_SUMMARY_CLAIM_IDS: Readonly<Record<string, true>> = Object.freeze({
  'code-topic-symptom-navigation': true,
  'fixed-four-part-shape': true,
  'base-resource-navigation': true,
});


const hashReviewDocument = (
  entry: ConsumerDocumentManifestEntry,
  document: ConsumerDocument,
): string => {
  const value = JSON.stringify({
    id: entry.id,
    kind: entry.kind,
    title: entry.title,
    audience: entry.audience,
    prerequisites: entry.prerequisites,
    summary: entry.summary,
    relatedTopicIds: entry.relatedTopicIds,
    uri: entry.uri,
    sources: entry.technicalReview.sources,
    nonCodingPath: entry.nonCodingPath,
    limitations: entry.limitations,
    mediaType: document.mediaType,
    content: document.content,
    authorityReferences: document.authorityReferences,
  });
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `fnv1a32-js:${hash.toString(16).padStart(8, '0')}`;
};

type AuthoredIndexClass = Extract<ConsumerDocumentationClass, 'example-document' | 'best-practice' | 'use-case'>;

interface AuthoredConsumerDocumentBase {
  readonly id: string;
  readonly kind: ConsumerDocumentKind;
  readonly title: string;
  readonly audience: readonly string[];
  readonly prerequisites: readonly string[];
  readonly summary: string;
  readonly relatedTopicIds: readonly string[];
  readonly sources: readonly ReviewSource[];
  readonly limitations: readonly string[];
  readonly content: string;
  /** Labels the consumer-index row only; manifest kind, review hashes, and public types are unaffected. */
  readonly indexClass?: AuthoredIndexClass;
}

type AuthoredConsumerDocument = AuthoredConsumerDocumentBase & (
  | Readonly<{
    readonly nonCodingPath: Extract<ConsumerDocumentNonCodingPath, { readonly status: 'included' }>;
    readonly nonCodingPathSection: string;
  }>
  | Readonly<{
    readonly nonCodingPath: Extract<ConsumerDocumentNonCodingPath, { readonly status: 'outside' }>;
    readonly nonCodingPathSection?: never;
  }>
);

const authored = (input: AuthoredConsumerDocument): AuthoredConsumerDocument => input;

const withNonCodingPathSection = (
  record: AuthoredConsumerDocument,
): AuthoredConsumerDocument => {
  if (record.nonCodingPath.status === 'outside') return record;
  const content = record.content.replace(
    /^([^\n]+\n\n)/u,
    `$1${record.nonCodingPathSection}\n\n`,
  );
  if (content === record.content) {
    throw new TypeError(`Consumer document ${record.id} cannot receive its non-coding path section.`);
  }
  return { ...record, content };
};

interface CoreGlossaryEntry {
  readonly term: string;
  readonly anchor: string;
  readonly definition: string;
  readonly identifiers: readonly string[];
}

const CORE_GLOSSARY_ENTRIES: readonly CoreGlossaryEntry[] = Object.freeze([
  { term: 'semantic token', anchor: 'semantic-token', definition: 'A named theme value that gives design meaning to a reusable color, size, or typography value.', identifiers: ['DesignerSemanticTokenKey'] },
  { term: 'theme style region', anchor: 'theme-style-region', definition: 'A named visual surface in a theme that accepts a published set of presentation settings.', identifiers: ['DesignerThemeStyleRegion'] },
  { term: 'theme style property', anchor: 'theme-style-property', definition: 'A supported presentation setting that can be declared for a named visual surface.', identifiers: ['DesignerThemeStyleProperty'] },
  { term: 'shape geometry', anchor: 'shape-geometry', definition: 'The portable geometric primitive used to draw a node outline.', identifiers: ['DesignerShapeGeometryKind'] },
  { term: 'sizing mode', anchor: 'sizing-mode', definition: 'The shape-dimension policy that is either fixed or resizable with initial and optional bounding dimensions.', identifiers: ['DesignerShapeSizing'] },
  { term: 'shape id', anchor: 'shape-id', definition: 'The profile-local key that selects one declared node shape.', identifiers: ['DesignerShapeDeclarations'] },
  { term: 'content key', anchor: 'content-key', definition: 'An inert exact registry key that selects host-registered node content.', identifiers: ['DesignerNodeClassification.contentKey'] },
  { term: 'content slot', anchor: 'content-slot', definition: 'A published location in a node where resolved content can render.', identifiers: ['ContentSlot'] },
  { term: 'style key', anchor: 'style-key', definition: 'An open bounded classification string validated and carried for host use; built-in stages do not consume it and it selects no theme style.', identifiers: ['DesignerNodeClassification.styleKey'] },
  { term: 'connectivity key', anchor: 'connectivity-key', definition: 'An open bounded classification string validated and carried for host use; built-in connectivity selection uses endpoint shape ids instead.', identifiers: ['DesignerNodeClassification.connectivityKey'] },
  { term: 'semantic role', anchor: 'semantic-role', definition: 'An open bounded renderer-neutral classification string validated and carried for host use but not consumed by built-in stages.', identifiers: ['DesignerNodeClassification.semanticRole'] },
  { term: 'node-rule matcher', anchor: 'node-rule-matcher', definition: 'The closed set of exact comparisons against snapshot fields used before a matching declaration supplies classification keys.', identifiers: ['DesignerNodeRuleMatcher'] },
  { term: 'declaration index', anchor: 'declaration-index', definition: 'The zero-based source order recorded for a matching rule declaration.', identifiers: ['DesignerNodeRuleProvenance.declarationIndex', 'DesignerConnectivityRuleProvenance.declarationIndex'] },
  { term: 'specificity', anchor: 'specificity', definition: 'The precedence score used to choose between matching node rules.', identifiers: ['DesignerNodeRuleProvenance.specificity'] },
  { term: 'endpoint specificity', anchor: 'endpoint-specificity', definition: 'The connection-rule precedence score contributed by source and target endpoint matches.', identifiers: ['DesignerConnectivityRuleProvenance.endpointSpecificity'] },
  { term: 'rule trace', anchor: 'rule-trace', definition: 'The matching provenance with its precedence order, winning rule, and, for nodes, any fallback.', identifiers: ['DesignerNodeRuleTrace', 'DesignerConnectionTrace'] },
  { term: 'fallback reason', anchor: 'fallback-reason', definition: 'The closed reason code explaining why node classification used a fallback.', identifiers: ['DesignerNodeRuleFallbackReason'] },
  { term: 'RuleInputSnapshot', anchor: 'rule-input-snapshot', definition: 'The immutable captured workflow and node facts evaluated by the rule engine.', identifiers: ['RuleInputSnapshot'] },
  { term: 'ContentContext', anchor: 'content-context', definition: 'The renderer-neutral context delivered with selected content.', identifiers: ['ContentContext'] },
  { term: 'ContentResolution', anchor: 'content-resolution', definition: 'The content-selection trace plus an optional delivery for the selected content.', identifiers: ['ContentResolution'] },
  { term: 'DesignerProfile vs WorkflowDesign vs WorkflowDefinition', anchor: 'designer-profile-vs-workflow-design-vs-workflow-definition', definition: 'The boundary between portable visual policy, host-owned layout state, and host-owned workflow structure.', identifiers: ['DesignerProfile', 'WorkflowDesign', 'WorkflowDefinition'] },
  { term: 'release cohort', anchor: 'release-cohort', definition: 'The exact component-version and protocol set qualified to work together.', identifiers: ['WorkflowDesignerReleaseCohort'] },
  { term: 'BOM hash', anchor: 'bom-hash', definition: 'The deterministic digest of the package bill of materials for a qualified release.', identifiers: ['WorkflowDesignerReleaseCohort.bomHash'] },
  { term: 'parity corpus', anchor: 'parity-corpus', definition: 'A shared set of workflow cases used to compare supported renderer output.', identifiers: ['PlaygroundParityCorpusCase'] },
  { term: 'TopicDocument', anchor: 'topic-document', definition: 'The validated renderer-neutral intermediate record used to publish canonical guidance.', identifiers: ['TopicDocument'] },
]);

const GLOSSARY_BY_TERM: Readonly<Record<string, CoreGlossaryEntry>> = Object.freeze(
  Object.fromEntries(CORE_GLOSSARY_ENTRIES.map(entry => [entry.term, entry])),
);
const GLOSSARY_BY_ANCHOR: Readonly<Record<string, CoreGlossaryEntry>> = Object.freeze(
  Object.fromEntries(CORE_GLOSSARY_ENTRIES.map(entry => [entry.anchor, entry])),
);
const identifierFingerprint = (value: string): string =>
  value.replace(/[^A-Za-z0-9]/g, '').toLocaleLowerCase('en-US');
const IDENTIFIER_BY_FINGERPRINT: Readonly<Record<string, string>> = Object.freeze(
  Object.fromEntries(CORE_GLOSSARY_ENTRIES.flatMap(entry =>
    entry.identifiers.map(identifier => [identifierFingerprint(identifier), identifier]))),
);
const escapeRegularExpression = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const GLOSSARY_TERM_SOURCE = [...CORE_GLOSSARY_ENTRIES]
  .sort((left, right) => right.term.length - left.term.length)
  .map(entry => escapeRegularExpression(entry.term))
  .join('|');
const GLOSSARY_PLAIN_TERM_PATTERN = new RegExp(
  `(?<![A-Za-z0-9_])(${GLOSSARY_TERM_SOURCE})(?![A-Za-z0-9_])`,
  'g',
);
const INLINE_CODE_PATTERN = /(`+)([^`\n]*?)\1/g;

/**
 * ⛔ ONE EXEMPTION RULE for linking and validation. The glossary renders the terms, and the two
 * generated diagnostic documents are one byte contract across release, consumer, knowledge, and MCP,
 * so neither linkification nor the first-use/spelling validator may rewrite or judge them.
 */
const isGlossaryLinkExemptDocument = (
  document: Readonly<{ readonly id: string; readonly kind?: string }>,
): boolean => document.id === 'glossary'
  || document.kind === 'glossary'
  || document.id === DIAGNOSTIC_REFERENCE_DOCUMENT_ID
  || document.id === TROUBLESHOOTING_DOCUMENT_ID;

const linkGlossaryFirstUses = (content: string): string => {
  const linked = new Set<string>();
  const linkPlainText = (text: string): string => text.replace(
    GLOSSARY_PLAIN_TERM_PATTERN,
    (matched: string, term: string): string => {
      const entry = GLOSSARY_BY_TERM[term];
      if (!entry || linked.has(entry.anchor)) return matched;
      linked.add(entry.anchor);
      return `[${entry.term}](bwd://docs/glossary#${entry.anchor} "${entry.definition}")`;
    },
  );
  let fence: Readonly<{ marker: '`' | '~'; length: number }> | undefined;
  return content.split('\n').map(line => {
    const trimmed = line.trim();
    const activeFence = fence;
    if (activeFence) {
      if (trimmed.length >= activeFence.length
        && [...trimmed].every(character => character === activeFence.marker)) {
        fence = undefined;
      }
      return line;
    }
    const fenceStart = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceStart) {
      const delimiter = fenceStart[1]!;
      fence = { marker: delimiter[0] as '`' | '~', length: delimiter.length };
      return line;
    }

    let result = '';
    let cursor = 0;
    for (const match of line.matchAll(INLINE_CODE_PATTERN)) {
      result += linkPlainText(line.slice(cursor, match.index));
      const term = match[2]!;
      const entry = GLOSSARY_BY_TERM[term];
      if (entry && !linked.has(entry.anchor)) {
        linked.add(entry.anchor);
        result += `[${match[0]}](bwd://docs/glossary#${entry.anchor} "${entry.definition}")`;
      } else {
        result += match[0];
      }
      cursor = match.index + match[0].length;
    }
    return result + linkPlainText(line.slice(cursor));
  }).join('\n');
};

const chapterIdsUsing = (
  records: readonly Readonly<{ readonly id: string; readonly content: string }>[],
  anchor: string,
): readonly string[] => {
  const marker = `](bwd://docs/glossary#${anchor} "`;
  return records
    .filter(record => record.id !== 'glossary' && record.content.includes(marker))
    .map(record => record.id);
};

const renderGlossaryContent = (
  records: readonly Readonly<{ readonly id: string; readonly content: string }>[],
): string => {
  const rows = CORE_GLOSSARY_ENTRIES.map(entry => {
    const identifiers = entry.identifiers.map(identifier => `\`${identifier}\``).join('<br>');
    const chapters = chapterIdsUsing(records, entry.anchor)
      .map(chapterId => `[${chapterId}](bwd://docs/${chapterId})`)
      .join('<br>');
    return `| <a id="${entry.anchor}"></a> **${entry.term}** | ${entry.definition} | ${identifiers} | ${chapters} |`;
  });
  return [
    '# Glossary',
    '',
    'These entries are the closed terminology source for the consumer-documentation bundle.',
    '',
    '| Term | Definition | Code identifier(s) | Used in chapters |',
    '| --- | --- | --- | --- |',
    ...rows,
    '',
  ].join('\n');
};

const AUTHORED_DOCUMENTS: readonly AuthoredConsumerDocument[] = [
  authored({
    id: 'overview', kind: 'subject', title: 'What the Workflow Designer is',
    nonCodingPath: { status: 'included', step: 1 },
    nonCodingPathSection: `## Non-coding reading path

- **Audience:** People who want to use the current Workflow Designer without writing code.
- **Prerequisites:** None; this overview starts with the shipped user-visible surface.
- **Outcome:** Workflow Designer is a standalone Graphkit product: use its playground to author workflow designs and profiles, install its MCP server or AI toolkit for your coding agent, or install its dedicated VS Code extension to get the bundled capabilities. A Designer Profile is the YAML settings document controlling workflow appearance.
- **Current limitation:** Workflow Designer authors, displays and validates workflow designs; it does not execute production workflows or provide a hosted workflow service.
- **Next step:** Continue to [Install and distribution](bwd://docs/install-and-distribution).

## Technical reference`,
    audience: ['Application developers and technical evaluators'], prerequisites: [],
    summary: 'A renderer-neutral profile compiler with Vue, React, and standards-DOM presentation adapters.',
    relatedTopicIds: ['onboarding', 'host-integration'],
    sources: [
      api('@beehexa/workflow-designer-model: WorkflowDefinition'),
      api('@beehexa/workflow-designer-model: WorkflowDesign'),
      api('@beehexa/workflow-designer-profile: DesignerProfile'),
      api('@beehexa/workflow-designer-core: compile'),
      api('@beehexa/workflow-designer-vue: VueWorkflowRenderer'),
      api('@beehexa/workflow-designer-react: ReactWorkflowRenderer'),
      api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer'),
    ],
    limitations: ['The packages provide integration building blocks; they do not provide a hosted workflow service.'],
    content: `# What the Workflow Designer is\n\nThe public state contracts are \`WorkflowDefinition\`, \`WorkflowDesign\`, and \`DesignerProfile\`. WorkflowDefinition owns workflow semantics in \`@beehexa/workflow-designer-model\`. WorkflowDesign owns per-workflow presentation in \`@beehexa/workflow-designer-model\`. DesignerProfile owns portable visual policy in \`@beehexa/workflow-designer-profile\`. These three contracts are separately versioned: none of the three embeds or versions another.\n\nThe public \`compile\` function in \`@beehexa/workflow-designer-core\` turns those inputs into a renderer-neutral scene. \`VueWorkflowRenderer\` in \`@beehexa/workflow-designer-vue\`, \`ReactWorkflowRenderer\` in \`@beehexa/workflow-designer-react\`, and \`createVanillaWorkflowRenderer\` in \`@beehexa/workflow-designer-vanilla\` present that scene without changing any state contract.\n\nThe Workflow Designer is not HexaSync. HexaSync is at most a consumer. The HexaSync VS Code extension was decoupled at commit \`a9d96dc\` and is not a current consumer.\n\n## Permanent design boundary\n\n> **not provided — profile inspector**\n> **Reason:** \`DesignerProfile\` is portable visual policy, not an interactive inspection surface.\n> **Alternative:** Validate profile JSON with \`DESIGNER_PROFILE_JSON_SCHEMA\` from \`@beehexa/workflow-designer-profile\`, or use that schema in host-owned authoring tools.\n\n> **not provided — relationship explorer**\n> **Reason:** \`@beehexa/workflow-designer-model\` carries workflow semantics for rendering, not an exploratory relationship index.\n> **Alternative:** Query relationships in the host's domain model and pass the selected workflow to the designer.\n\n> **not provided — provenance browser**\n> **Reason:** The renderer-neutral scene from \`@beehexa/workflow-designer-core\` does not own source-system history or audit records.\n> **Alternative:** Link from the host to its source-control, audit, or lineage system using host-owned identifiers.\n\n> **not provided — business-object editor**\n> **Reason:** The adapters in \`@beehexa/workflow-designer-vue\`, \`@beehexa/workflow-designer-react\`, and \`@beehexa/workflow-designer-vanilla\` present workflow state; they do not edit domain records.\n> **Alternative:** Edit business objects in a host-owned form or domain service, then provide the updated workflow state to the adapter.\n\n> **not provided — condition evaluation**\n> **Reason:** \`@beehexa/workflow-designer-core\` compiles a scene and does not execute workflow conditions.\n> **Alternative:** Evaluate conditions in the host's workflow engine and pass the resulting workflow state to \`compile\`.\n\nThe packages provide integration building blocks; they do not provide a hosted workflow service. These exclusions are architectural boundaries, not deferred release items.\n`,
  }),
  authored({
    id: 'rationale', kind: 'subject', title: 'Why it exists and what problem it solves',
    nonCodingPath: { status: 'outside' },
    audience: ['Platform teams and renderer integrators'], prerequisites: ['What the Workflow Designer is'],
    summary: 'Explains how one portable profile prevents framework adapters from inventing incompatible visual rules.',
    relatedTopicIds: ['onboarding', 'customization'],
    sources: [
      api('@beehexa/workflow-designer-model: WorkflowDefinition'),
      api('@beehexa/workflow-designer-model: WorkflowDesign'),
      api('@beehexa/workflow-designer-profile: DesignerProfile'),
      api('@beehexa/workflow-designer-profile: CompiledDesignerProfile'),
      api('@beehexa/workflow-designer-core: WorkflowRendererScene'),
    ],
    limitations: ['Visual parity still depends on using compatible package versions and supported adapter features.'],
    content: `# Why it exists and what problem it solves\n\nWithout a shared contract, each host tends to encode node shapes, colors, labels, routing, and fallback behavior independently. \`DesignerProfile\` in \`@beehexa/workflow-designer-profile\` centralizes that portable visual policy, while \`WorkflowDefinition\` in \`@beehexa/workflow-designer-model\` retains workflow semantics and \`WorkflowDesign\` in \`@beehexa/workflow-designer-model\` retains per-workflow presentation.\n\nThe separation is deliberate. \`CompiledDesignerProfile\` in \`@beehexa/workflow-designer-profile\` owns validated visual policy, and \`WorkflowRendererScene\` in \`@beehexa/workflow-designer-core\` owns deterministic scene output. Hosts own workflow data and business actions. The three state contracts are separately versioned; none of these contracts embeds or versions another.\n\nThis contract does not guarantee pixel identity across arbitrary browsers, fonts, or package cohorts. Keep compatible package versions together and test the selected adapter in the host environment.\n`,
  }),
  authored({
    id: 'install-and-distribution', kind: 'subject', title: 'Install and distribution',
    nonCodingPath: { status: 'included', step: 2 },
    nonCodingPathSection: `## Non-coding reading path

- **Audience:** People who want to use Workflow Designer without writing application code.
- **Prerequisites:** Obtain a locally built playground package or the dedicated Workflow Designer VSIX. Building them from the Graphkit checkout requires Node and Yarn; running the standalone playground does not require VS Code or the HexaSync Templates extension.
- **Outcome:** Open the standalone playground, or install the dedicated VSIX and use Beehexa Workflow Designer: Open Profile Folder and Beehexa Workflow Designer: Start Playground. The extension includes its own playground, MCP server and AI toolkit assets.
- **Current limitation:** Registry and Marketplace publication are outside the development contract. Use the local package or VSIX routes below; publication is not a prerequisite for functionality.
- **Next step:** Continue to [The playground](bwd://docs/playground).

## Technical reference`,
    audience: ['Community package consumers and application developers'], prerequisites: [],
    summary: 'Choose an independent Graphkit package, MCP, AI toolkit, playground or dedicated extension installation.',
    relatedTopicIds: ['onboarding', 'host-integration'],
    sources: [
      behavior('bwd://docs/install-and-distribution'),
      manifest('@beehexa/workflow-designer-model package manifest'),
      manifest('@beehexa/workflow-designer-profile package manifest'),
      manifest('@beehexa/workflow-designer-core package manifest'),
      manifest('@beehexa/workflow-designer-react package manifest'),
      manifest('@beehexa/workflow-designer-vue package manifest'),
      manifest('@beehexa/workflow-designer-vanilla package manifest'),
      manifest('@beehexa/workflow-designer-playground package manifest'),
      manifest('@beehexa/workflow-designer-docs package manifest'),
      manifest('@beehexa/workflow-designer-intellisense package manifest'),
      manifest('@beehexa/workflow-designer-mcp package manifest'),
      manifest('@beehexa/workflow-designer-ai-toolkit package manifest'),
      manifest('@beehexa/workflow-designer-sources package manifest'),
      manifest('@beehexa/workflow-designer-vscode package manifest'),
      behavior('bwd://docs/vscode-intellisense-mcp'),
      behavior('bwd://guidelines'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
    ],
    limitations: ['First dependency installation can require network access; local artifact verification does not claim registry publication, Marketplace availability or offline dependency installation.'],
    content: `# Install and distribution

## Independent surfaces

Graphkit owns Workflow Designer. The HexaSync Templates extension and repository are not installation prerequisites.

| Need | Install or run | Editor required |
| --- | --- | --- |
| Render a workflow in an application | Model, profile, core and the Vue, React or Vanilla renderer package | No |
| Author workflows and profiles locally | \`@beehexa/workflow-designer-playground\` | No |
| Give an agent tools and canonical resources | \`@beehexa/workflow-designer-mcp\` | No |
| Give an agent skills or install client configuration | \`@beehexa/workflow-designer-ai-toolkit\` | No |
| Use editor commands and all bundled capabilities | Dedicated \`@beehexa/workflow-designer-vscode\` VSIX | VS Code |

## Build from Graphkit

From the Graphkit repository root, use Node \`>=22.13\` for development and the repository-pinned Yarn \`4.18.0\`:

\`\`\`sh
corepack yarn install
corepack yarn build:packages
\`\`\`

Run the standalone playground with \`corepack yarn playground\`, or run the standalone stdio server with \`corepack yarn mcp\`. Neither command requires an extension. MCP stdout carries protocol messages; do not use it as an interactive shell.

## Run packed artifacts outside the checkout

Install locally packed package archives in an application directory, with the required sibling archives supplied in the same installation. There are no workspace links or sibling checkouts in the consumer contract.

For the MCP server, specify the archive as a package and name its executable:

\`\`\`sh
npx --yes --package=/absolute/path/to/workflow-designer-mcp.tgz workflow-designer-mcp
\`\`\`

When locally packed sibling dependencies are not available from a registry, add one \`--package=/absolute/path/to/sibling.tgz\` argument for each required archive before the executable. Do not use bare \`npx /absolute/archive.tgz\`: npm can treat the archive path as an executable.

The same local-package route launches \`workflow-designer-playground\` from its playground archive and \`workflow-designer-ai-toolkit\` from its toolkit archive. Toolkit skills-only setup does not require the MCP server or playground. MCP-only setup does not install skills or playground. Client configuration is an explicit operation that preserves unrelated settings; it is not a side effect of extension activation.

## Dedicated extension

An installed VS Code \`^1.90.0\` and Red Hat YAML extension \`>=1.22.0\` provide the editor and YAML language service. Build the dedicated VSIX locally:

\`\`\`sh
corepack yarn package:local
code --install-extension <generated-vsix> --force
\`\`\`

Use the generated path printed by the packaging command. The VSIX includes the MCP server, playground and AI toolkit assets. Configure external clients explicitly through its commands; avoid duplicate VS Code server registration when the extension already provides the server.

## Framework peers

React requires \`react ^19.0.0\`, \`react-dom ^19.0.0\` and \`@xyflow/react ^12.11.6\`. Vue requires \`vue ^3.5.0\` and \`@vue-flow/core ^1.47.0\`. Vanilla requires standards DOM primitives and no framework peers. Choose only the consumer packages your application needs.

Registry publication, Marketplace listing, deployment, PR merging and external approval are not prerequisites for these local capabilities. First dependency installation may use the network; this is not a promise of offline installation.
`,
  }),
  authored({
    id: 'quickstart', kind: 'subject', title: 'Quickstart — first workflow rendering',
    nonCodingPath: { status: 'outside' },
    audience: ['Developers integrating their first renderer'],
    prerequisites: ['Install locally packed model, profile, core, docs and Vanilla packages with their dependency closure, or build the Graphkit checkout', 'An application browser TypeScript bundler or module host with a standards DOM'],
    summary: 'Copy one TypeScript ESM browser entry that compiles the shipped starter profile and mounts one read-only Vanilla workflow.',
    relatedTopicIds: ['onboarding', 'customization'],
    sources: [
      api('@beehexa/workflow-designer-docs: canonicalProfileExamples'),
      api('@beehexa/workflow-designer-core: compile, defineWorkflowDesign, createWorkflowDesignerFacade, defineWorkflowInteractionHandlers'),
      behavior('bwd://docs/designer-profile-contract'),
      api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer'),
      manifest('@beehexa/workflow-designer-docs package manifest'),
      manifest('@beehexa/workflow-designer-core package manifest'),
      manifest('@beehexa/workflow-designer-vanilla package manifest'),
      publicSource('bwd://docs/install-and-distribution'),
    ],
    limitations: [
      'This example needs installed packages and a browser bundler; local archives do not imply registry publication or an offline first dependency install.',
      'The installed documentation and source-built runtime need no network fetch, but first dependency installation is not offline support.',
      'This read-only first rendering does not teach editing, persistence, custom content, custom renderers, or profile vocabulary.',
    ],
    content: `# Quickstart — first workflow rendering

Save this complete TypeScript ESM entry as \`quickstart.browser.ts\` in your application. Install the locally packed Workflow Designer packages and their required dependencies, then include it in a browser TypeScript bundler or module host with a standards DOM providing \`document\` and \`window\`. Alternatively, build Graphkit with \`corepack yarn install\` and \`corepack yarn build:packages\` and use the workspace packages during development. No extension or HexaSync checkout is required.

Direct imports and peer assumptions:

- \`@beehexa/workflow-designer-docs\` — no peer dependencies.
- \`@beehexa/workflow-designer-core\` — no peer dependencies.
- \`@beehexa/workflow-designer-vanilla\` — no peer dependencies; a standards DOM is required.

\`\`\`ts
import { canonicalProfileExamples } from '@beehexa/workflow-designer-docs';
import {
  compile,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  type WorkflowDefinition,
} from '@beehexa/workflow-designer-core';
import {
  createVanillaWorkflowRenderer,
  type VanillaWorkflowRendererHandle,
} from '@beehexa/workflow-designer-vanilla';

const starter = canonicalProfileExamples.find(example => example.id === 'starter-profile');
if (starter === undefined) {
  throw new Error('The shipped starter-profile example is unavailable.');
}

const workflow: WorkflowDefinition = {
  id: 'quickstart-workflow',
  name: 'Quickstart workflow',
  steps: [{ id: 'first-step', type: 'quickstart', rootStep: true }],
};

const design = defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['quickstart-workflow'],
  nodes: {
    'first-step': {
      workflowPath: ['quickstart-workflow'],
      nodeId: 'first-step',
      position: { x: 48, y: 48 },
      size: { width: 180, height: 88 },
    },
  },
  edges: {},
  viewport: { x: 0, y: 0, width: 640, height: 360, scale: 1 },
});

const compiled = await compile({
  profile: starter.profile,
  workflow,
  design,
  registrations: [],
});

if (!compiled.ok) {
  throw new Error(compiled.diagnostics
    .map(diagnostic => \`\${diagnostic.code}: \${diagnostic.safeMessage}\`)
    .join('\\n'));
}
for (const diagnostic of compiled.diagnostics) {
  console.warn(\`\${diagnostic.code}: \${diagnostic.safeMessage}\`);
}

const { scene } = compiled;
if (scene.nodes.length === 0) {
  throw new Error('Compilation succeeded without a renderable workflow node.');
}

const handlers = defineWorkflowInteractionHandlers({});
const viewport = design.viewport ?? { x: 0, y: 0, width: 640, height: 360, scale: 1 };
const host = document.createElement('div');
host.setAttribute('aria-label', 'Quickstart workflow');
host.style.cssText = 'position:relative;min-height:360px;overflow:auto';

const designer = createWorkflowDesignerFacade({
  initialDesign: design,
  topology: {
    nodes: scene.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })),
    edges: scene.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })),
    workflows: [],
  },
  layoutRequest: {
    scene: {
      workflowPath: scene.workflowPath,
      workflows: [{
        workflowPath: scene.workflowPath,
        entryStepIdentity: scene.nodes[0]!.id,
      }],
      groups: [],
      nodes: scene.nodes.map(node => ({
        id: node.id,
        workflowPath: node.workflowPath,
        size: { width: node.bounds.width, height: node.bounds.height },
      })),
      routes: scene.routes.map(route => ({
        id: route.id,
        workflowPath: route.workflowPath,
        source: route.source,
        target: route.target,
      })),
    },
    options: {
      direction: 'right',
      horizontalGap: 80,
      verticalGap: 40,
      workflowPadding: 24,
      groupPadding: 16,
      maxOperations: 100_000,
    },
  },
  navigationRequest: {
    scene: {
      workflowPath: scene.workflowPath,
      nodes: scene.nodes,
      routes: scene.routes,
    },
    viewport: { ...viewport, overscan: 40 },
    selection: scene.selection,
    diagnostics: [],
    preferences: scene.preferences,
    semanticZoom: { overviewBelow: 0.3, detailAt: 0.75 },
    options: { maxOperations: 100_000, maxOverscan: 128 },
  },
  handlers,
  capabilities: {
    moveNode: false,
    resizeNode: false,
    editWaypoints: false,
    editNodeStyle: false,
    editEdgeStyle: false,
    collapseWorkflow: false,
  },
});

let renderer: VanillaWorkflowRendererHandle | undefined;
let disposed = false;
export const disposeQuickstart = () => {
  if (disposed) return;
  disposed = true;
  window.removeEventListener('pagehide', disposeOnPageHide);
  renderer?.dispose();
  designer.dispose();
  host.remove();
};
const disposeOnPageHide = (event: PageTransitionEvent) => {
  if (!event.persisted) disposeQuickstart();
};

try {
  document.body.append(host);
  renderer = createVanillaWorkflowRenderer({
    container: host,
    scene,
    workflow,
    designer,
    handlers,
  });
  const rendererRoot = host.querySelector<HTMLElement>('[data-hexasync-workflow-renderer]');
  if (rendererRoot === null) {
    throw new Error('The Vanilla renderer did not mount its workflow root.');
  }
  rendererRoot.style.height = \`\${viewport.height}px\`;
  window.addEventListener('pagehide', disposeOnPageHide);
} catch (error) {
  disposeQuickstart();
  throw error;
}
\`\`\`

The \`compile\` call is asynchronous and requires own data properties for \`profile\`, \`workflow\`, \`design\`, and \`registrations\`. In particular, \`design.nodes\` and every node entry must be own data records: a missing, inherited, or accessor-backed value is rejected with \`TypeError\`, and an accessor is not invoked. Prefer object literals or \`defineWorkflowDesign(...)\` as above.

Read \`scene\` only after \`ok\` is true. A failed result formats each stable diagnostic code with its safe message and throws before mounting; successful recoverable diagnostics remain observable through \`console.warn\`. Missing starter data, a successful compile without a node, or a failed mount also throws, after disposing any resource already owned by the entry.

The renderer root receives the documented viewport height so its absolutely positioned canvas is visible. Navigation away disposes owned resources unless the page enters the browser back/forward cache. An in-document host, such as a single-page application, must call the exported idempotent \`disposeQuickstart()\` when it unmounts this entry.

Once dependencies are installed and \`build:packages\` has completed, this chapter, its starter profile, compilation, and Vanilla mount use artifact-local code and require no network fetch. That does not mean the first dependency installation works offline. This first result is intentionally read-only and does not cover editing, persistence, custom content, custom renderers, profile vocabulary, Playground usage, Vue/React adapters, or a standalone browser runner.`,
  }),
  authored({
    id: 'designer-profile-contract', kind: 'subject', title: 'The Designer Profile contract',
    nonCodingPath: { status: 'included', step: 4 },
    nonCodingPathSection: `## Non-coding reading path

- **Audience:** People who want to customize the current workflow appearance with the opened profile folder.
- **Prerequisites:** Keep the profile folder and playground open, install or update the Red Hat YAML extension to version 1.22.0 or newer because it supplies the YAML language service that reads profile rules, then use the VS Code Command Palette, the searchable command menu, to run Beehexa Workflow Designer: Install IntelliSense Pack; YAML IntelliSense is the resulting editor guidance, and its schema guidance means suggestions and checks derived from the permitted profile fields.
- **Outcome:** In \`designer.yaml\`, the main profile file, change \`activeThemeId\`, the setting that selects the active theme, from \`light\` to \`dark\`, which are built-in theme names; save the file, run Beehexa Workflow Designer: Validate Profile from the Command Palette, and after successful validation observe the already-open playground update the rendered workflow to the dark theme.
- **Current limitations:** Standalone rule and theme files do not receive the same schema guidance as the main profile file, and a validation failure leaves the last valid playground rendering in place.
- **Next step:** The non-coding reading path is complete.

## Technical reference`,
    audience: ['Profile authors and tool builders'], prerequisites: ['Basic JSON or YAML authoring'],
    summary: 'Describes the versioned, validated, portable profile and its public schema and YAML boundaries.',
    relatedTopicIds: ['customization', 'storage', 'import-export'],
    sources: [
      api('@beehexa/workflow-designer-profile: DesignerProfile'),
      api('@beehexa/workflow-designer-model: WorkflowDefinition, WorkflowDesign'),
      api('@beehexa/workflow-designer-profile: DesignerShapeGeometryKind, DesignerShapeSizing, DESIGNER_SHAPE_GEOMETRY_KINDS, DESIGNER_SHAPE_DIMENSION_MIN, DESIGNER_SHAPE_DIMENSION_MAX'),
      api('@beehexa/workflow-designer-profile: DESIGNER_CONNECTIVITY_EDGE_PATHS, DESIGNER_CONNECTIVITY_STROKES, DESIGNER_CONNECTIVITY_MARKER_FORMS, DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS, DESIGNER_CONNECTIVITY_HANDLE_FORMS'),
      api('@beehexa/workflow-designer-core: RuleInputSnapshot'),
      api('@beehexa/workflow-designer-core: resolveDesignerShape, constrainWorkflowRendererShapeSize'),
      api('@beehexa/workflow-designer-profile: DESIGNER_NODE_RULE_PRECEDENCE, DESIGNER_CONNECTIVITY_RULE_PRECEDENCE'),
      api('@beehexa/workflow-designer-profile: prepareDesignerProfileYamlImport, activateDesignerProfileImport, exportDesignerProfileYaml'),
      api('@beehexa/workflow-designer-model: WorkflowStep, WorkflowDefinition'),
      api('@beehexa/workflow-designer-model: computeInitialLayout, InitialLayoutDirection, InitialLayoutError, InitialLayoutRequest'),
      api('@beehexa/workflow-designer-profile: DesignerNodeClassification, DESIGNER_NODE_RULE_MATCH_FIELDS'),
      behavior('bwd://docs/designer-profile-contract'),
      behavior('bwd://guidelines'),
      behavior('bwd://docs/designer-profile-contract'),
      behavior('bwd://guidelines'),
      behavior('bwd://docs/global-styling'),
      behavior('bwd://docs/embedding-react'),
      behavior('bwd://docs/embedding-vue'),
      behavior('bwd://topic/host-integration'),
      schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA'),
      api('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_LIMITS'),
      schema('bwd://schema/designer-profile'),
      api('@beehexa/workflow-designer-profile: compileDesignerProfile'),
      behavior('bwd://topic/storage'),
      behavior('bwd://topic/storage'),
      behavior('bwd://topic/storage'),
      behavior('bwd://topic/storage'),
      behavior('bwd://topic/storage'),
      behavior('bwd://topic/storage'),
      behavior('bwd://topic/storage'),
      behavior('bwd://docs/playground'),
      behavior('bwd://topic/storage'),
      behavior('bwd://topic/storage'),
      behavior('bwd://docs/vscode-intellisense-mcp'),
    ],
    limitations: [
      'Schema-closed fields, executable values, aliases, custom YAML tags, and values beyond published limits are rejected; unknown or non-scalar node-rule matcher fields are retained as invalidMatchers warnings.',
      'Standalone files under rules/ and themes/ are opaque workspace members with no domain-aware producer, parser, validator, schema, declared root shape, or IntelliSense association.',
    ],
    content: `# The Designer Profile contract

A Designer Profile is portable data, not executable configuration. Its schema version is exposed as \`DESIGNER_PROFILE_SCHEMA_VERSION\`, and the JSON Schema is exported as \`DESIGNER_PROFILE_JSON_SCHEMA\`. The public \`DesignerProfile\` type describes the same container. Use \`compileDesignerProfile\` to validate and resolve a profile before scene compilation.

## Document container

The root is a schema-closed object. These are all of its members, in canonical schema order:

| Member | Required | Purpose |
| --- | --- | --- |
| \`schemaVersion\` | required | Selects the supported portable profile schema version. |
| \`metadata\` | required | Identifies and describes the profile. |
| \`activeThemeId\` | required | Selects built-in \`light\` or \`dark\`, or a declared custom theme. |
| \`fallbackContentKey\` | optional | Selects host-registered fallback content when supplied. |
| \`themes\` | required | Declares the profile's named themes. |
| \`tokens\` | required | Carries portable profile-level token data. |
| \`shapes\` | required | Declares named node shapes. |
| \`nodeRules\` | required | Declares ordered node classification and appearance rules. |
| \`connectivityRules\` | required | Declares connection appearance rules. |
| \`canvas\` | required | Carries portable canvas configuration. |
| \`sampleWorkflows\` | required | Carries the profile's sample workflow records. |

Only \`fallbackContentKey\` is optional. \`WorkflowDefinition\`, \`WorkflowDesign\`, and \`DesignerProfile\` remain independent public models; none embeds or versions another.

## JSON Schema definitions

\`DESIGNER_PROFILE_JSON_SCHEMA\` and the installed \`designer-profile.schema.json\` IntelliSense asset contain the same nine internal \`$defs\`. These names are schema definitions, not package exports:

| Definition | Describes |
| --- | --- |
| \`metadata\` | Profile identity and descriptive metadata. |
| \`jsonValue\` | A bounded portable JSON value. |
| \`jsonObject\` | A bounded portable JSON object. |
| \`themeDeclaration\` | One named theme declaration. |
| \`shapeDeclaration\` | One named shape declaration. |
| \`nodeMatcher\` | A node-rule matcher. |
| \`nodeResult\` | A node-rule result. |
| \`nodeRule\` | A complete node rule. |
| \`connectivityRule\` | A complete connectivity rule. |

A RuleInputSnapshot is the immutable captured workflow and node facts evaluated by the rule engine; the limits below bound its safe construction.

## Public limits

Validation applies every frozen value in the public \`DESIGNER_PROFILE_LIMITS\` record, including limits enforced by Core rather than expressed directly in JSON Schema:

| Key | Value |
| --- | ---: |
| \`schemaVersion\` | 1 |
| \`maxYamlBytes\` | 2097152 |
| \`maxDepth\` | 32 |
| \`maxItems\` | 50000 |
| \`maxStringLength\` | 16384 |
| \`maxThemes\` | 64 |
| \`maxShapes\` | 256 |
| \`maxNodeRules\` | 2048 |
| \`maxConnectivityRules\` | 2048 |
| \`maxJsonataRules\` | 256 |
| \`maxExpressionBytes\` | 16384 |
| \`maxTotalExpressionBytes\` | 262144 |
| \`maxRuleInputSnapshotBytes\` | 262144 |
| \`maxRuleInputSnapshotDepth\` | 16 |
| \`maxRuleInputSnapshotItems\` | 4096 |
| \`maxClassificationOperations\` | 65536 |
| \`maxClassificationAllocations\` | 65536 |
| \`maxConnectivityOperations\` | 65536 |
| \`maxConnectivityTraceAllocations\` | 32768 |
| \`maxDiagnosticDetailReferences\` | 16384 |
| \`maxSampleWorkflows\` | 50000 |
| \`maxDiagnostics\` | 4096 |

DesignerLimits/v1 is only a conceptual contract label; it is not an importable identifier. Import and inspect \`DESIGNER_PROFILE_LIMITS\` when code needs the public limits record.

## Core model and shape terms

\`DesignerProfile\` owns portable visual policy, \`WorkflowDesign\` owns host-controlled per-workflow layout and presentation, and \`WorkflowDefinition\` owns host-controlled workflow structure and semantics. None embeds or versions another.

## Shapes and sizing

Under each shape id, a shape geometry selects the portable outline primitive and a sizing mode determines its dimensions. The \`shapes\` record maps author-defined, profile-local ids to declarations. The catalog below lists geometry kinds, not predeclared shape ids; there is no implicit fallback to its first entry.

${renderShapeGeometryTable()}

Each declaration is a closed record:

| Declaration member | Required | Meaning |
| --- | --- | --- |
| \`geometry\` | required | Selects one geometry kind from the catalog above. |
| \`sizing\` | required | Selects exactly one sizing variant below. |
| \`contentKey\` | optional | Carries a nonblank valid-Unicode inert registry key, bounded by \`DESIGNER_PROFILE_LIMITS.maxStringLength\`; executable content remains host-registered. |

Both sizing variants are closed records, so an unknown member is rejected.

| Mode | Member | Required | Meaning |
| --- | --- | --- | --- |
| \`fixed\` | \`mode\` | required | Must be \`fixed\`. |
| \`fixed\` | \`width\` | required | Exact width. |
| \`fixed\` | \`height\` | required | Exact height. |
| \`resizable\` | \`mode\` | required | Must be \`resizable\`. |
| \`resizable\` | \`initialWidth\` | required | Width used when the host supplies no design size. |
| \`resizable\` | \`initialHeight\` | required | Height used when the host supplies no design size. |
| \`resizable\` | \`minWidth\` | optional | Inclusive lower width bound. |
| \`resizable\` | \`minHeight\` | optional | Inclusive lower height bound. |
| \`resizable\` | \`maxWidth\` | optional | Inclusive upper width bound. |
| \`resizable\` | \`maxHeight\` | optional | Inclusive upper height bound. |

Every dimension must be a finite number in the inclusive range ${DESIGNER_SHAPE_DIMENSION_MIN} through ${DESIGNER_SHAPE_DIMENSION_MAX}. Fractional values are legal; dimensions are not restricted to integers. These endpoints come from \`DESIGNER_SHAPE_DIMENSION_MIN\` and \`DESIGNER_SHAPE_DIMENSION_MAX\`, not \`DESIGNER_PROFILE_LIMITS\`.

Omitting an optional resizable bound adds no narrower constraint beyond the globally valid ${DESIGNER_SHAPE_DIMENSION_MIN} through ${DESIGNER_SHAPE_DIMENSION_MAX} requested-dimension domain; Core's validated clamp boundary applies only the bounds that are present.

For each resizable axis, a minimum must not exceed its maximum and the initial value must lie inside all declared bounds. \`square\` and \`circle\` require equal fixed width and height or equal resizable initial dimensions; each optional minimum or maximum bound must be supplied as a width/height pair with equal values. Unsupported geometry reports \`DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED\`; contradictory minimum/maximum bounds report \`DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY\`; a missing required member reports \`DESIGNER_PROFILE_MISSING_FIELD\`; an unknown member reports \`DESIGNER_PROFILE_UNKNOWN_FIELD\`; invalid sizing modes or dimensions, out-of-bound initials, unequal square/circle axes, and blank or invalid-Unicode \`contentKey\` values report \`DESIGNER_PROFILE_INVALID_INPUT\`; an overlong \`contentKey\` reports \`DESIGNER_PROFILE_STRING_LIMIT_EXCEEDED\`.

During full scene compilation, an explicit fixed shape always uses its declared width and height: any host \`WorkflowDesign.nodes[*].size\` is ignored. Its resolved shape has no \`resize\` contract, so adapters expose no resize behavior for it. This statement is only about an explicit resolved fixed shape; a shape-less node is not equivalent to one. An explicit resizable shape uses the host design size when present, otherwise its initial dimensions, and then clamps each axis inclusively to its declared bounds. For \`square\` and \`circle\`, resolution and later resizing preserve equal axes by using the larger requested axis before clamping.

## Five-step type-to-appearance resolution

Designer Profile schema version \`1\` deliberately has no fixed node-type or edge-type enum, and none is planned in the profile schema contract. The value \`1\` is the schema version, not a future release boundary. Follow one step through these exactly five ordered stages.

### Step 1 — Capture the workflow model

\`WorkflowStep\` has exactly these optional generic members:

| WorkflowStep member | Required |
| --- | --- |
${DESIGNER_NODE_RULE_MATCH_FIELDS.map(field => `| \`${field}\` | optional |`).join('\n')}

\`WorkflowDefinition.entryStepIdentity\` is separately optional on the workflow container. It is not an eighth simple-matcher field. The generic \`WorkflowStep\` contract has no required \`name\`, routing-family, or dialect field; hosts may retain structural extensions outside the generic contract.

### Step 2 — Match and classify the node

specificity is the count of normalized valid exact predicates. A simple matcher must declare at least one member from or alongside the seven supported fields, but retained unsupported or non-scalar members may leave zero normalized valid predicates. Every normalized valid predicate must match a present snapshot field with JavaScript SameValue semantics (\`Object.is\`): matching is case-sensitive and \`+0\` differs from \`-0\`. Unsupported or non-scalar matcher fields are retained in \`invalidMatchers\` for correction but do not count toward specificity.

The complete node-rule precedence tuple is \`${DESIGNER_NODE_RULE_PRECEDENCE.join(' → ')}\`. JSONata is the alternative branch to \`matcher\` plus \`result\`; it may inspect the broader immutable \`RuleInputSnapshot\`, not merely the seven simple fields, and its specificity is zero.

### Step 3 — Resolve the shape result

The winning classification requires \`shapeId\` and may include \`semanticRole\`, \`contentKey\`, \`styleKey\`, and \`connectivityKey\`. \`shapeId\` must name a declared shape. No match resolves to the \`default\` shape. A retained invalid matcher makes its rule applicable and resolves to \`unknown\` only after every normalized valid predicate on that rule matches; when any valid predicate does not match, the rule is ignored and ordinary winner or no-match fallback resolution continues. A failed applicable JSONata evaluation also resolves to \`unknown\`. A profile with node rules must declare \`default\` and a fixed rectangle \`unknown\` shape.

All five result strings pass through \`boundedCatalogString\`: each must be a non-empty valid-Unicode string at most ${DESIGNER_PROFILE_LIMITS.maxStringLength} characters long. Whitespace-only values are accepted except where \`contentKey\` adds its own nonblank check.

| Result string | Field-specific validation | Built-in status at the documented commit |
| --- | --- | --- |
| \`shapeId\` | The common non-empty valid-Unicode bound plus a referential check against \`shapes\`; whitespace-only is accepted when that exact catalog key exists. | Consumed for geometry, sizing, and connectivity endpoint selection. |
| \`contentKey\` | The common bound plus a nonblank check; no catalog check. | Consumed for content resolution. |
| \`semanticRole\` | The common bound; no catalog check, and whitespace-only is accepted. | Validated and carried for host use; not consumed by built-in stages. |
| \`styleKey\` | The common bound; no catalog check, and whitespace-only is accepted. | Validated and carried for host use; selects no theme style. |
| \`connectivityKey\` | The common bound; no catalog check, and whitespace-only is accepted. | Validated and carried for host use; connectivity rules do not select on it. |

Content resolution preserves the exact precedence \`inline → custom → shape → global\`: inline node content, the classification's \`contentKey\`, the shape declaration's \`contentKey\`, then profile \`fallbackContentKey\`.

### Step 4 — Select the connection by resolved endpoints

A connectivity selector contains only optional \`sourceShapeId\` and \`targetShapeId\`, requires at least one, and treats an omitted endpoint as a wildcard. Each supplied id must reference a declared shape. It cannot select on step fields, \`semanticRole\`, \`connectivityKey\`, labels, or route kinds. First resolve both endpoint shapes; then apply the complete tuple \`${DESIGNER_CONNECTIVITY_RULE_PRECEDENCE.join(' → ')}\`.

### Step 5 — Resolve the complete connection appearance

The winning connectivity rule supplies every appearance member: \`color\`; \`edge.path\` and \`edge.stroke\`; \`marker.form\` and \`marker.placement\`; and \`sourceHandle.form\` and \`targetHandle.form\`. These are the complete ordered closed vocabularies; the counts and values below are derived directly from the five public constants rather than maintained as a second list.

${renderConnectivityVocabularyTable()}

For a matched rule, Core carries the rule's resolved \`color\` unchanged in one atomic route appearance. The built-in React, Vue, and Vanilla adapters apply that color to the edge, to marker fill and stroke where the selected marker geometry has those paint channels, and to both the source and target handles. The marker form still determines which channels literally exist: \`none\` draws no marker geometry, and open geometry does not have every fill/stroke channel. A matched rule overrides the \`connectionMarker\` theme region's \`color\` and \`strokeColor\`, while that theme region can still control marker \`strokeWidth\` and \`opacity\`.

When no rule matches, only the resolved connection \`color\` comes from the active theme's \`connection.stroke\` token. Core supplies the other defaults directly: \`edge\` is \`orthogonal\`/\`solid\`, \`marker\` is \`closed-triangle\`/\`end\`, and both handle forms are \`circle\`. In this no-match path, the active theme's \`connectionMarker\` style can override marker fill and stroke, so not every marker channel necessarily uses the resolved connection color; marker \`strokeWidth\` and \`opacity\` also remain theme-controlled.

## One step, fully resolved

This canonical example is the same structured value published by \`bwd://topic/node-rules\` at \`$.typeResolutionChain\`:

\`\`\`json
${renderCanonicalTypeResolutionExample()}
\`\`\`

## Canvas data and initial layout

\`DesignerProfile.canvas\` is required and accepts a bounded canonical JSON object, not a defined layout-options schema. \`compileDesignerProfile\` validates JSON value types and the published depth, item, and string limits; it rejects accessors and other non-plain or non-JSON values. Compilation reads own data properties without invoking accessors, detaches the result from the input, sorts every captured object's keys lexicographically, and deeply freezes the compiled value. Profile preserves this data but does not interpret its layout semantics. In particular, there is no published Profile canvas direction schema or exported direction-values constant, and a \`canvas.direction\` property does not configure Core.

The sole public initial-layout engine is Model's \`computeInitialLayout\`. Its \`InitialLayoutDirection\` type admits exactly \`right\` and \`down\`; these provide horizontal and vertical baseline layer placement respectively. Saved presentation positions are restored unless the request sets \`relayout\`, so direction does not override retained author placement by default. Any other runtime value produces an \`InitialLayoutError\` carrying \`INVALID_LAYOUT_OPTIONS\`. \`InitialLayoutRequest\` takes explicit options including horizontal and vertical gaps, workflow and group padding, and an operation limit.

Current Core does not pass the compiled profile's \`canvas\` into that API or copy it to \`WorkflowRendererScene\`. Core invokes the same layout engine with \`direction: 'right'\`, \`horizontalGap: 96\`, \`verticalGap: 56\`, \`workflowPadding: 32\`, \`groupPadding: 20\`, and \`maxOperations: 250000\`. The React, Vue, and Vanilla adapters receive the renderer scene, which has no canvas field; they therefore do not receive or read \`DesignerProfile.canvas\`, and changing it does not alter the initial layout in the current implementation.

## Validation, YAML activation, and portable safety

Schema-closed objects reject unknown fields, validation enforces closed vocabularies and the limits above, and executable values are not portable data. Unknown or non-scalar node-rule matcher fields are the exception: they are retained as \`invalidMatchers\` warnings for correction rather than accepted as predicates. YAML export uses \`exportDesignerProfileYaml\`. Import is deliberately two-phase: call \`prepareDesignerProfileYamlImport\`, inspect its successful preview and diagnostics, then pass that exact unchanged preview object with the current profile in this argument order: \`activateDesignerProfileImport(current, preview)\`. Aliases and custom tags are forbidden; this path is not a generic YAML loader.

Do not put callbacks, DOM nodes, framework components, secrets, or machine-local paths in portable profile data. Content keys and other registration keys stay inert strings in the profile; runtime implementations remain in host registrations.

## Profile folder layout

This layout is the on-disk **profile-folder artifact** contract. It does not turn each admitted path into a Designer Profile domain document.

\`\`\`text
profile-folder/
├── designer.yaml
├── samples/
│   └── <safe-id>.yaml
├── rules/
│   └── <recursively-safe-opaque-path>
├── themes/
│   └── <recursively-safe-opaque-path>
└── .hexasync-profile-workspace/
    ├── manifest.json
    ├── commit.json
    └── stages/
        └── stage-<stage-id>.json
\`\`\`

| Path record | Ownership | Workspace folder | Portable bundle |
| --- | --- | --- | --- |
| \`designer.yaml\` | Canonical profile document at the folder root. | Required profile member; the owning loader or session diagnoses a missing or invalid document. | Accepted as the profile member when the selected bundle kind includes a profile. |
| \`samples/<safe-id>.yaml\` | Canonical sample member: one direct child whose safe identifier is non-empty, normalized, bounded, is neither exactly \`.\` nor exactly \`..\`, and contains no separator, control character, or credential-shaped value. Internal dots are valid. | Admitted; the broad workspace also permits recursively safe files below \`samples/\`. | Accepted only as this direct \`.yaml\` form, with the member identity matching the sample identity. Nested paths, unsafe or mismatched identities, and \`.yml\` are rejected. |
| \`rules/<recursively-safe-opaque-path>\` | Opaque user-content path, not a standalone rule document contract. | Admitted recursively and carried as bytes without domain parsing. | Rejected by the exchange-session member policy. |
| \`themes/<recursively-safe-opaque-path>\` | Opaque user-content path, not a standalone theme document contract. | Admitted recursively and carried as bytes without domain parsing. | Rejected by the exchange-session member policy. |
| \`.hexasync-profile-workspace/\` | Implementation-private adapter state; not profile content. | Ignored while user content is enumerated. Do not author, consume, or version this tree as profile data. | Not a bundle member. |
| \`.hexasync-profile-workspace/manifest.json\` | Adapter-owned authoritative-revision manifest. | Private staging state. | Not a bundle member. |
| \`.hexasync-profile-workspace/commit.json\` | Adapter-owned in-progress commit intent. | Private staging state. | Not a bundle member. |
| \`.hexasync-profile-workspace/stages/stage-<stage-id>.json\` | Adapter-owned staged workspace snapshot. | Private staging state. | Not a bundle member. |

The workspace folder contract and portable bundle projection are deliberately different. Folder adapters admit \`designer.yaml\` plus recursively safe members below \`rules/\`, \`samples/\`, and \`themes/\`; they skip the private root when collecting profile content. Generic adapters and atomic publication can preserve or rewrite opaque rule and theme bytes without understanding their domain meaning. That byte-level behavior is not a domain-aware standalone producer.

## Standalone rule and theme boundary

No domain-aware producer, parser, validator, schema, declared root shape, or IntelliSense association exists for standalone files below \`rules/\` or \`themes/\`. In particular, \`rules/*.yaml\` and \`themes/*.yaml\` are not schema-backed documents. Rules and themes represented as the \`nodeRules\`, \`connectivityRules\`, and \`themes\` sections inside \`designer.yaml\` remain part of the schema-backed Designer Profile document.

The complete IntelliSense association table has two schema documents: \`designer-profile.schema.json\` on \`**/designer.yaml\`, and \`sample-workflow.schema.json\` on \`**/samples/*.yaml\` and \`**/samples/*.yml\`. That broader editor glob does not make nested samples or \`.yml\` files canonical workspace or bundle members. The open sample-workflow schema describes a \`sampleWorkflows\` item and does not require an \`id\`, \`workflow\`, or \`design\` root field.

## Bundle exchange and extension host projection

The profile bundle exchange session projects only \`designer.yaml\` and direct \`samples/<safe-id>.yaml\` members. After the host's deterministic JSON envelope codec decodes bytes, the exchange/session policy inspects every parsed member and rejects the operation if any member falls outside that allowlist; it does not ignore or silently drop the member. The raw envelope codec provides deterministic JSON encoding and decoding but does not own this allowed-member policy.

Extension profile import and export project the canonical active host state. Handwritten YAML 1.2 mappings in sample members use the profile owner's bounded \`prepareDesignerYamlDocumentImport\` parser, also used by \`designer.yaml\` before its unchanged migration and profile validation. UTF-8, syntax, aliases, duplicate keys and tree limits are checked before sample projection. The host still emits code-point-key-ordered canonical JSON bytes for samples and canonical YAML for profiles; JSON is a subset of YAML 1.2, so emitted samples remain valid \`.yaml\` documents. A nested/unsafe sample path, filename/embedded-identity mismatch, unparseable document or non-mapping root refuses the entire command before exchange or publication. \`DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE\` includes the exact member path and \`reason\`, including parser diagnostic codes for parse failures; no unprojectable sample is silently discarded or deleted. These mechanics establish neither author identity nor cryptographic or historical authorship provenance.

## Plain browser bundler host requirements

Vite and webpack consumers import \`@beehexa/workflow-designer-playground/profileFolderSession\` and reuse \`createBrowserProfileFolderAdapter\` plus \`createBrowserProfileFolderAtomicSaveSession\`. They require a secure context, native File System Access directory handles, \`showDirectoryPicker\`, Web Crypto SHA-256 and explicit read/readwrite permission. Open and permission-requesting save operations belong in user gestures. Saving requires directory \`getFileHandle\`, \`getDirectoryHandle\` and \`removeEntry\`, and writable file streams. No VS Code API, Node filesystem bridge or parallel folder format is needed. Always retain the complete member set when preparing a save; omitted members authorize deletion.

Absent facilities fail closed: \`DESIGNER_PROFILE_FOLDER_INSECURE_CONTEXT\`, \`DESIGNER_PROFILE_FOLDER_UNSUPPORTED\`, \`DESIGNER_PROFILE_FOLDER_HASH_FAILED\`, or \`DESIGNER_PROFILE_FOLDER_WRITE_UNSUPPORTED\` name the missing capability; denied permission has its own read/write diagnostic. Refusals preserve last-valid state. Clean local tarball installations in both bundlers were exercised with a native disk folder, handwritten sample, opaque binary member, explicit browser consent, durable saved edit and revision, and byte-identical reread. This establishes the embedding contract, not standalone-app Import/Export or Storage UI.

## Finished configuration interchange

The standalone design UI's Import/Export destination produces TWO artifacts, travelling as two files:

| Filename | Independent version field | Contents |
| --- | --- | --- |
| \`designer.yaml\` | \`DesignerProfile.schemaVersion\`, currently 1 (\`DESIGNER_PROFILE_SCHEMA_VERSION\`) | Canonical visual policy: themes, tokens, shape catalogue, node/connectivity rules and inert profile data. |
| \`workflow-design.json\` | \`WorkflowDesign.schemaVersion\`, currently 1 (\`WORKFLOW_DESIGN_SCHEMA_VERSION\`) | Positions/sizes, waypoints/styles, nested workflow presentation, viewport and inert extensions. |

These fields are schema versions, not package/release versions. Their independent version contracts remain
separate. Choose each named Download button, then select both exact filenames together in another app
with the matching consumer-owned workflow. The Profile owner's bounded document parser reads both
(JSON is a YAML 1.2 subset); \`exportDesignerProfileYaml\` emits the profile, and the shared canonical JSON
codec emits the design, preserving finite values including negative zero.

The chosen two-files option avoids automatic multiple-download permission and a new container version.
The rejected containing-bundle option would either mislabel the existing profile/sample format, which
includes workflow fixtures, or introduce an unnecessary parallel container. Existing command-palette
profile-only, samples-only and complete sample-bundle operations retain their original meanings.

These configuration files do not carry framework components, host callbacks, executable content, host
registrations or the consumer's current workflow source. Supply the same WorkflowDefinition identities
and structure in the receiving app, plus its trusted components/callback registrations. Inert profile
\`sampleWorkflows\` records are preserved, not substituted for that workflow. Selection/focus/history
are transient session state. The two schemas do not embed or version WorkflowDefinition.

The paired import prepares through \`createProfileSampleBundleExchangeSession.prepareImport\`,
validates WorkflowDesign, resolves a history replacement preview without mutation, and requires explicit
activation through the existing exchange \`activateImport\` and one-model history replacement.
Cancellation, malformed/missing/extra files, unsupported versions, mismatched workflow paths and stale
previews preserve last-valid state. Activation is one Undo/Redo transition for both artifacts.
Each file is limited to \`DESIGNER_PROFILE_LIMITS.maxYamlBytes\` (2 MiB) before browser read.
Native File/Blob upload/download facilities suffice; no directory picker, VS Code or Node bridge is needed.

`,
  }),
  authored({
    id: 'global-styling', kind: 'subject', title: 'Designing global styles for nodes and arrows',
    nonCodingPath: { status: 'outside' },
    audience: ['Design-system and profile authors'], prerequisites: ['The Designer Profile contract'],
    summary: 'Use semantic theme tokens and named region overlays, with exact inheritance and current renderer reach.',
    relatedTopicIds: ['customization', 'connectivity'],
    sources: [api('@beehexa/workflow-designer-profile: DESIGNER_THEME_STYLE_REGION_DISPOSITIONS'), api('@beehexa/workflow-designer-profile: DESIGNER_THEME_STYLE_REGIONS'), api('@beehexa/workflow-designer-profile: DESIGNER_THEME_STYLE_PROPERTIES'), api('@beehexa/workflow-designer-profile: resolveDesignerTheme'), api('@beehexa/workflow-designer-core: PROJECTED_THEME_STYLE_REGIONS')],
    limitations: ['A valid authored region may produce a diagnostic when the current adapters do not project that property.'],
    content: `# Designing global styles for nodes and arrows

## Two styling mechanisms

Use a semantic token for broad defaults only at \`themes.<themeId>.tokens\`. Use a theme style region and theme style property for sparse overlays only at \`themes.<themeId>.styles.<region>.<property>\`. Top-level \`DesignerProfile.tokens\` is generic retained data and has no current renderer stage. The [generated authoring vocabulary](bwd://docs/authoring-vocabulary-reference) is the authority for all 44 token keys, 21 regions, 22 properties, and their exact value domains.

The five numeric tokens are \`node.radius\`, \`typography.fontSize\`, \`typography.fontWeight\`, \`typography.lineHeight\`, and \`connection.strokeWidth\`. \`focus.ringStyle\` accepts exactly \`none|solid|dashed|dotted|double\`; \`typography.fontFamily\` uses the bounded portable font-family grammar. The eight numeric style properties are \`borderWidth\`, \`fontSize\`, \`lineHeight\`, \`opacity\`, \`shadowBlur\`, \`shadowOffsetX\`, \`shadowOffsetY\`, and \`strokeWidth\`. Eighteen properties map directly where the generic projector is consumed; the four \`shadow*\` inputs compose one \`boxShadow\`. A projecting target does not mean every one of the 22 properties has a visible meaning on that target, and published node tokens are defaults rather than a promise of adapter read sites.

## Inheritance and validation

\`ResolvedDesignerTheme\` is a recursively frozen \`{ id, tokens, styles }\` snapshot. Each custom theme has exactly one \`parentId\`; every chain ends at built-in \`light\` or \`dark\`. Resolution walks root to leaf: token keys replace their ancestor values, while styles merge independently by region and property, so a child property does not erase sibling properties inherited in the same region.

\`\`\`json
{
  "base": {
    "parentId": "dark",
    "tokens": { "node.radius": 8 },
    "styles": { "node": { "borderColor": "#334155", "borderWidth": 1 } }
  },
  "operations": {
    "parentId": "base",
    "tokens": { "node.radius": 12 },
    "styles": { "node": { "borderWidth": 3 }, "nodeTitle": { "color": "#e2e8f0" } }
  }
}
\`\`\`

Resolving \`operations\` keeps all \`dark\` defaults, resolves \`node.radius\` to 12, and resolves \`node\` to \`{ borderColor: "#334155", borderWidth: 3 }\` plus \`nodeTitle.color\`. Validation rejects unsupported active or shadowing theme IDs with \`DESIGNER_PROFILE_THEME_UNSUPPORTED\`, missing parents with \`DESIGNER_PROFILE_THEME_PARENT_MISSING\`, multiple parents with \`DESIGNER_PROFILE_THEME_PARENT_MULTIPLE\`, cycles with \`DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE\`, unknown style properties with \`DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED\`, and unknown regions or token keys with \`DESIGNER_PROFILE_UNKNOWN_FIELD\`. Invalid values use \`DESIGNER_PROFILE_INVALID_INPUT\` unless a published limit-specific code applies. A missing required \`parentId\` is separately \`DESIGNER_PROFILE_MISSING_FIELD\`; malformed/non-record input remains an invalid-input error rather than an inheritance rejection.

## Current region disposition

This table is generated from the public \`DESIGNER_THEME_STYLE_REGION_DISPOSITIONS\` authority:

${renderThemeStyleDispositionTable()}

Authoring any non-projecting region, even as an empty object, emits severity-warning \`DESIGNER_THEME_STYLE_NOT_PROJECTED\` with its declaration path, region, and product-owned reason; the profile remains usable. The same warning names the property when a declaration exceeds a restricted property set. The generic projection is consumed only at the targets above; canvas grid, connection marker, interaction outlines, and diagnostic error use specialist projectors.

Connectivity selectors use their published precedence and Core resolves their appearance before adapters translate it. The node cascade is profile theme, then host-owned \`WorkflowDesign.nodes[*].style\`, then selection/focus interaction styling. The route cascade is profile theme, host-owned \`WorkflowDesign.edges[*].style\`, connectivity appearance, then interaction styling last. Profile classification strings \`styleKey\` and \`semanticRole\`, shape identity, and per-node content-region selection do not create profile-driven per-node override stages; global theme content-region overlays such as \`nodeLeadingIcon\` and \`nodeTitle\` are real projecting stages. See [the one canonical node-anatomy diagram](bwd://docs/styles-and-content-overrides#node-anatomy).`,
  }),
  authored({
    id: 'styles-and-content-overrides', kind: 'subject', title: 'Overriding styles and content',
    nonCodingPath: { status: 'outside' },
    audience: ['Renderer integrators and component authors'], prerequisites: ['The Designer Profile contract', 'One renderer adapter'],
    summary: 'Explains node anatomy, content slots, host instance styles, and safe content precedence.',
    relatedTopicIds: ['inline-content', 'customization', 'host-integration'],
    sources: [
      api('@beehexa/workflow-designer-core: CONTENT_RESOLUTION_PRECEDENCE'),
      api('@beehexa/workflow-designer-core: CONTENT_SLOT_ORDER'),
      api('@beehexa/workflow-designer-core: DESIGNER_THEME_NODE_CONTENT_REGIONS'),
      behavior('bwd://docs/designer-profile-contract'),
      api('@beehexa/workflow-designer-model: WorkflowDesign.nodes[*].style'),
      api('@beehexa/workflow-designer-model: presentationRules'),
      api('@beehexa/workflow-designer-model: presentationEditing'),
      api('@beehexa/workflow-designer-model: bootstrapVisualResourceRegistry'),
      schema('@beehexa/workflow-designer-profile: DesignerProfile'),
      behavior('@beehexa/workflow-designer-react: ReactWorkflowRenderer'),
      behavior('@beehexa/workflow-designer-vue: VueWorkflowRenderer'),
      behavior('@beehexa/workflow-designer-vanilla: VanillaWorkflowRenderer'),
    ],
    limitations: ['Runtime components must be registered in host code and are not portable profile values.'],
    content: `# Overriding styles and content

## Content resolution precedence

Core selects the first defined content key in exactly this resolution order:

1. \`inline\` — the node's host-owned \`WorkflowDesign.nodes[*].contentKey\`
2. \`custom\` — the matching Designer Profile node rule's \`contentKey\`
3. \`shape\` — the resolved shape's \`contentKey\`
4. \`global\` — the profile's \`fallbackContentKey\`

\`ContentResolution.trace\` always contains those four entries. Content delivery requires a resolved shape: if no shape resolves, Core retains the selected four-entry trace but produces no delivery, registry lookup, or registration diagnostic. With a resolved shape, once the first defined key is selected, a missing, adapter-incompatible, or failing exact registration produces a visible text fallback and a structured diagnostic; it never retries a lower-precedence candidate. The selected delivery supplies a renderer-neutral \`ContentContext\`.

## Node anatomy

A content slot is one ordered location for resolved node content. The diagram below is the canonical anatomy reference.

\`\`\`text
┌ shell ─────────────────────────────────────────────┐
│ leading icon  eyebrow  title       trailing icon  │
│               description/content                 │
│ badges                           diagnostic badge  │
│ ports                              resize handles  │
└────────────────────────────────────────────────────┘
\`\`\`

The diagram is conceptual: shape geometry changes the outline, and not every slot is simultaneously populated.

| content slot in draw order | Current theme region | Behavior |
| --- | --- | --- |
| \`full-content\` | none | Replacement-only: replaces the clipped content-safe interior and suppresses all seven structured slots; it is not a published theme region. |
| \`leading-icon\` | \`nodeLeadingIcon\` | Styles the leading icon slot. |
| \`trailing-icon\` | \`nodeTrailingIcon\` | Styles the trailing icon slot. |
| \`eyebrow\` | \`nodeEyebrow\` | Styles the eyebrow slot. |
| \`title\` | \`nodeTitle\` | Styles the title slot and fallback title. |
| \`body\` | \`nodeBody\` | Styles description/content in the body slot. |
| \`badges\` | \`nodeBadge\` | The singular region styles the plural badges slot. |
| \`footer\` | none | Structured slot with a current vocabulary gap; there is no \`nodeFooter\` region. |

The table is draw order, not content-resolution order. When an admitted \`full-content\` implementation exists, only it mounts. It replaces the clipped content-safe interior; the designer-owned shell remains responsible for shape geometry, ports, accessibility, selection and focus, diagnostics, actions, styling, and resize behavior. A failing \`full-content\` implementation uses the whole-content text fallback rather than retrying structured slots. Without \`full-content\`, admitted structured implementations draw in table order; one failing slot is isolated, and the title retains its text fallback.

## What does not exist in the Profile

At the documented package revision, \`DesignerProfile\` has no profile-driven per-node shape/rule theme-region style stage or per-node theme-region style override stage. A rule's \`styleKey\` is validated and carried for host use, but Core and the adapters do not consume it as styling. This does not remove the real rule-selected \`contentKey\` path: it still selects a host registration whose admitted slots compose inside the content-safe interior. The separate legacy \`presentationRules\` resolver and editing APIs remain real Model APIs, but they are not a Designer Profile stage. Host-owned \`WorkflowDesign.nodes[*].style\` is also a real instance-style layer and must not be collapsed into legacy presentation rules.

Theme tokens establish defaults and \`themes.<themeId>.styles.<region>.<property>\` supplies sparse region overlays, including global content-region overlays such as \`nodeLeadingIcon\` and \`nodeTitle\`. The node cascade is profile theme, host-owned \`WorkflowDesign.nodes[*].style\`, then selection/focus interaction styling. The route cascade is profile theme, host-owned \`WorkflowDesign.edges[*].style\`, connectivity appearance resolved by Core using published selector precedence, then interaction styling last.

## Trust boundary

React, Vue, and vanilla content registrations are trusted host-native executable code. They run with host privileges and are not sandboxed plugins. Exact registry keys select that code; because the host opted in, a registration may render markup, import code, perform network access, or otherwise use host capabilities. Runtime failure handling supplies diagnostics and fallbacks, not a security sandbox.

Workflow-authored values remain on the other side of that boundary. Broad content key strings are inert exact registry keys until trusted host code registers them. In designer-owned and default rendering, template-looking text, import-looking text, raw HTML or SVG, and URL-looking values never become templates, executable code, dynamic imports, markup, or network requests; fallback display values are emitted as text. A URL-looking content key is not rejected by Profile or Core merely for looking like a URL: it stays inert and, if unregistered after a shape resolves, follows the selected-key fallback above.

The Model visual-resource registry is a separate opt-in host policy. When a host explicitly routes candidates through \`bootstrapVisualResourceRegistry\`, that resolver denies remote, \`data:\`, \`file:\`, command, module, path, and raw-markup candidates by default and resolves an accessible fallback with a deterministic denial. Core and the default renderers do not automatically route content keys through this registry.

See [global styling](bwd://docs/global-styling) for the complete 21-region disposition table, property mechanics, warning behavior, and inheritance.`,
  }),
  authored({
    id: 'embedding-vue', kind: 'subject', title: 'Embedding in Vue',
    nonCodingPath: { status: 'outside' },
    audience: ['Vue 3 application developers'],
    prerequisites: ['vue ^3.5.0', '@vue-flow/core ^1.47.0', 'Installed Workflow Designer package archives and an application browser TypeScript bundler or module host'],
    summary: 'Compile and mount a controlled VueWorkflowRenderer while keeping scene, design, registrations, and teardown host-owned.',
    relatedTopicIds: ['host-integration', 'inline-content'],
    sources: [
      api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade, defineWorkflowDesign, defineWorkflowInteractionHandlers'),
      api('@beehexa/workflow-designer-vue: VueWorkflowRenderer, VueWorkflowContentRegistry, VueWorkflowRendererExpose'),
      behavior('bwd://docs/designer-profile-contract'),
      behavior('bwd://docs/embedding-vue'),
      manifest('@beehexa/workflow-designer-vue peerDependencies'),
      publicSource('bwd://docs/install-and-distribution'),
      publicSource('bwd://docs/embedding-vue'),
    ],
    limitations: ['External registry/package acquisition for the Workflow Designer packages is unproved and is not claimed here.'],
    content: `# Embedding in Vue

Save the complete TypeScript unit as \`vue-designer.browser.ts\` in your Vue application after installing the locally packed Workflow Designer packages and their dependency closure. Include it in your browser bundler or module host. For package development, build the standalone Graphkit checkout with \`corepack yarn install\` and \`corepack yarn build:packages\`. Registry publication and an extension are not prerequisites.

Direct imports and peer assumptions:

- \`vue\` — exact supported peer range \`^3.5.0\`.
- \`@vue-flow/core\` — exact supported peer range \`^1.47.0\`; both \`dist/style.css\` and \`dist/theme-default.css\` are imported.
- \`@beehexa/workflow-designer-core\` — compilation, Model facade, profile, workflow, design, registration, diagnostic, and interaction contracts. The Vue adapter does not re-export Core.
- \`@beehexa/workflow-designer-vue\` — renderer, content registry, and exposed-ref contracts.

\`\`\`ts
import { createApp, defineComponent, h, markRaw, shallowRef, type ComponentPublicInstance } from 'vue';
import '@vue-flow/core/dist/style.css';
import '@vue-flow/core/dist/theme-default.css';
import {
  CONTENT_REGISTRATION_SCHEMA_VERSION,
  compile,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  type DesignerProfile,
  type DesignerRegistration,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowInteractionContextMap,
  type WorkflowRendererScene,
} from '@beehexa/workflow-designer-core';
import {
  VueWorkflowRenderer,
  type VueWorkflowContentRegistry,
  type VueWorkflowRendererExpose,
} from '@beehexa/workflow-designer-vue';

type ObservableDiagnostic = Readonly<{ code: string; safeMessage?: string }>;

const profile: DesignerProfile = {
  schemaVersion: 1,
  metadata: { id: 'vue-mount', name: 'Vue mount profile' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 220, height: 96 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 220, height: 96 } },
    task: {
      geometry: 'rectangle',
      sizing: {
        mode: 'resizable',
        initialWidth: 220,
        initialHeight: 96,
        minWidth: 160,
        minHeight: 72,
        maxWidth: 480,
        maxHeight: 240,
      },
    },
  },
  nodeRules: [{
    id: 'task',
    enabled: true,
    priority: 10,
    matcher: { type: 'TASK' },
    result: { shapeId: 'task', contentKey: 'task-card', semanticRole: 'action' },
    description: 'Select the task card.',
  }],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
};

const workflow: WorkflowDefinition = {
  id: 'vue-workflow',
  name: 'Vue workflow',
  steps: [{ id: 'task-1', type: 'TASK', rootStep: true }],
};

let design: WorkflowDesign = defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['vue-workflow'],
  nodes: {
    'task-1': {
      workflowPath: ['vue-workflow'],
      nodeId: 'task-1',
      position: { x: 48, y: 48 },
      size: { width: 220, height: 96 },
    },
  },
  edges: {},
  viewport: { x: 0, y: 0, width: 800, height: 480, scale: 1 },
});

const registrations: readonly DesignerRegistration[] = [{
  hostId: 'vue-browser-host',
  routeId: 'vue-workflow',
  protocolVersion: 1,
  adapter: { id: 'vue', protocolVersion: 1, capabilities: [] },
}];

const firstCompilation = await compile({ profile, workflow, design, registrations });
if (!firstCompilation.ok) {
  throw new Error(firstCompilation.diagnostics
    .map(diagnostic => \`\${diagnostic.code}: \${diagnostic.safeMessage}\`)
    .join('\\n'));
}
const scene = shallowRef<WorkflowRendererScene>(firstCompilation.scene);

const TaskCard = markRaw(defineComponent({
  name: 'TaskCard',
  setup: () => () => h('strong', 'Trusted host task content'),
}));
const content: VueWorkflowContentRegistry = {
  'task-card': {
    schemaVersion: CONTENT_REGISTRATION_SCHEMA_VERSION,
    adapter: 'vue',
    slots: { body: TaskCard },
  },
};

const handlers = defineWorkflowInteractionHandlers({
  ready: context => console.info('designer ready', context.workflowPath),
});
const designer = createWorkflowDesignerFacade({
  initialDesign: design,
  topology: {
    nodes: scene.value.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })),
    edges: scene.value.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })),
    workflows: [],
  },
  layoutRequest: () => { throw new Error('This mount does not request automatic layout.'); },
  navigationRequest: () => { throw new Error('This mount does not request navigation.'); },
  handlers,
  capabilities: {
    moveNode: true,
    resizeNode: true,
    editWaypoints: false,
    editNodeStyle: false,
    editEdgeStyle: false,
    collapseWorkflow: false,
  },
});

function reportDiagnostic(diagnostic: ObservableDiagnostic): void {
  console.warn(\`\${diagnostic.code}: \${diagnostic.safeMessage}\`);
}

let newestDesignChange = 0;
async function acceptDesignChange(
  context: WorkflowInteractionContextMap['designChange'],
): Promise<void> {
  const request = ++newestDesignChange;
  const candidate = defineWorkflowDesign(context.designState);
  const recompiled = await compile({ profile, workflow, design: candidate, registrations });
  if (request !== newestDesignChange) return;
  if (!recompiled.ok) {
    for (const diagnostic of recompiled.diagnostics) reportDiagnostic(diagnostic);
    designer.applyDesign(design);
    return;
  }
  design = candidate;
  scene.value = recompiled.scene;
}

type RendererRef = ComponentPublicInstance & VueWorkflowRendererExpose;
const renderer = shallowRef<RendererRef | null>(null);
const Root = defineComponent({
  name: 'WorkflowDesignerHost',
  setup: () => () => h(VueWorkflowRenderer, {
    ref: renderer,
    workflow,
    scene: scene.value,
    designer,
    handlers,
    content,
    onGetDesigner: () => console.info(renderer.value?.getDesigner()),
    onNodeClick: (context: WorkflowInteractionContextMap['nodeClick']) => console.info(context),
    onNodeDoubleClick: (context: WorkflowInteractionContextMap['nodeDoubleClick']) => console.info(context),
    onNodeDrag: (context: WorkflowInteractionContextMap['nodeDrag']) => console.info(context),
    onNodeResize: (context: WorkflowInteractionContextMap['nodeResize']) => console.info(context),
    onEdgeClick: (context: WorkflowInteractionContextMap['edgeClick']) => console.info(context),
    onDesignChange: acceptDesignChange,
    onDiagnostic: (context: WorkflowInteractionContextMap['diagnostic']) => reportDiagnostic(context.diagnostic),
    onError: (context: WorkflowInteractionContextMap['error']) => console.error(context.error),
  }),
});

const host = document.createElement('div');
host.setAttribute('aria-label', 'Vue workflow designer');
host.style.cssText = 'position:relative;width:100%;height:480px;min-height:480px';
document.body.append(host);
const app = createApp(Root);
try {
  app.mount(host);
} catch (cause) {
  try {
    app.unmount();
  } catch {
    // Preserve the original mount failure after completing host-owned cleanup.
  } finally {
    designer.dispose();
    host.remove();
  }
  throw cause;
}

let disposed = false;
export const disposeVueDesigner = (): void => {
  if (disposed) return;
  disposed = true;
  window.removeEventListener('pagehide', disposeOnPageHide);
  app.unmount();
  renderer.value = null;
  designer.dispose();
  host.remove();
};
const disposeOnPageHide = (event: PageTransitionEvent): void => {
  if (!event.persisted) disposeVueDesigner();
};
window.addEventListener('pagehide', disposeOnPageHide);
\`\`\`

The profile and Vue content registry intentionally select the same exact \`task-card\` key. Compiler \`registrations\` describe the host/protocol route and remain separate from trusted executable Vue content registrations. The same interaction-handler registry is passed to the facade and renderer; native Vue listeners observe emits, while \`ready\` exists only in that shared handler registry and is not a Vue emit.

The host owns the controlled scene. A \`design-change\` emit carries the candidate design; the host awaits compilation and replaces the scene only when the newest request succeeds. A failed newest edit reports its compile diagnostics, restores the facade to the last accepted design, and leaves the last successful scene mounted; a stale result cannot overwrite or roll back a newer edit. Successful scene diagnostics flow once through the renderer's \`diagnostic\` listener. The exposed ref is nullable around mount/unmount and calls \`getDesigner()\` only after Vue supplies the component instance. Mount failure releases the partial app, facade, and host. Teardown is idempotent, ignores persisted page transitions, and unmounts Vue before disposing the facade and removing the host.`,
  }),
  authored({
    id: 'embedding-react', kind: 'subject', title: 'Embedding in React',
    nonCodingPath: { status: 'outside' },
    audience: ['React 19 application developers'],
    prerequisites: ['react ^19.0.0', 'react-dom ^19.0.0', '@xyflow/react ^12.11.6', 'Installed Workflow Designer package archives and an application browser TypeScript bundler or module host'],
    summary: 'Compile and mount a controlled ReactWorkflowRenderer while keeping scene, design, registrations, and teardown host-owned.',
    relatedTopicIds: ['host-integration', 'inline-content'],
    sources: [
      api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade, defineWorkflowDesign, defineWorkflowInteractionHandlers'),
      api('@beehexa/workflow-designer-react: ReactWorkflowRenderer, ReactWorkflowContentRegistry, ReactWorkflowRendererRef'),
      behavior('bwd://docs/designer-profile-contract'),
      behavior('bwd://docs/embedding-react'),
      manifest('@beehexa/workflow-designer-react peerDependencies'),
      publicSource('bwd://docs/install-and-distribution'),
      publicSource('bwd://docs/embedding-react'),
    ],
    limitations: ['External registry/package acquisition for the Workflow Designer packages is unproved and is not claimed here.'],
    content: `# Embedding in React

Save the complete TypeScript unit as \`react-designer.browser.ts\` in your React application after installing the locally packed Workflow Designer packages and their dependency closure. Include it in your browser bundler or module host. For package development, build the standalone Graphkit checkout with \`corepack yarn install\` and \`corepack yarn build:packages\`. Registry publication and an extension are not prerequisites.

Direct imports and peer assumptions:

- \`react\` — exact supported peer range \`^19.0.0\`.
- \`react-dom\` — exact supported peer range \`^19.0.0\`.
- \`@xyflow/react\` — exact supported peer range \`^12.11.6\`; \`dist/style.css\` is imported.
- \`@beehexa/workflow-designer-core\` — compilation, Model facade, profile, workflow, design, registration, diagnostic, and interaction contracts. The React adapter does not re-export Core.
- \`@beehexa/workflow-designer-react\` — renderer, content registry, and forwarded-ref contracts.

\`\`\`ts
import { createElement, createRef } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import '@xyflow/react/dist/style.css';
import {
  CONTENT_REGISTRATION_SCHEMA_VERSION,
  compile,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  type DesignerProfile,
  type DesignerRegistration,
  type DesignerCompileResult,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowInteractionContextMap,
  type WorkflowRendererScene,
} from '@beehexa/workflow-designer-core';
import {
  ReactWorkflowRenderer,
  type ReactWorkflowContentRegistry,
  type ReactWorkflowRendererRef,
} from '@beehexa/workflow-designer-react';

type ObservableDiagnostic = Readonly<{ code: string; safeMessage?: string }>;

const profile: DesignerProfile = {
  schemaVersion: 1,
  metadata: { id: 'react-mount', name: 'React mount profile' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 220, height: 96 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 220, height: 96 } },
    task: {
      geometry: 'rectangle',
      sizing: {
        mode: 'resizable',
        initialWidth: 220,
        initialHeight: 96,
        minWidth: 160,
        minHeight: 72,
        maxWidth: 480,
        maxHeight: 240,
      },
    },
  },
  nodeRules: [{
    id: 'task',
    enabled: true,
    priority: 10,
    matcher: { type: 'TASK' },
    result: { shapeId: 'task', contentKey: 'task-card', semanticRole: 'action' },
    description: 'Select the task card.',
  }],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
};

const workflow: WorkflowDefinition = {
  id: 'react-workflow',
  name: 'React workflow',
  steps: [{ id: 'task-1', type: 'TASK', rootStep: true }],
};

let design: WorkflowDesign = defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['react-workflow'],
  nodes: {
    'task-1': {
      workflowPath: ['react-workflow'],
      nodeId: 'task-1',
      position: { x: 48, y: 48 },
      size: { width: 220, height: 96 },
    },
  },
  edges: {},
  viewport: { x: 0, y: 0, width: 800, height: 480, scale: 1 },
});

const registrations: readonly DesignerRegistration[] = [{
  hostId: 'react-browser-host',
  routeId: 'react-workflow',
  protocolVersion: 1,
  adapter: { id: 'react', protocolVersion: 1, capabilities: [] },
}];

const firstCompilation = await compile({ profile, workflow, design, registrations });
if (!firstCompilation.ok) {
  throw new Error(firstCompilation.diagnostics
    .map(diagnostic => \`\${diagnostic.code}: \${diagnostic.safeMessage}\`)
    .join('\\n'));
}
let scene: WorkflowRendererScene = firstCompilation.scene;

const content: ReactWorkflowContentRegistry = {
  'task-card': {
    schemaVersion: CONTENT_REGISTRATION_SCHEMA_VERSION,
    adapter: 'react',
    slots: { body: () => createElement('strong', null, 'Trusted host task content') },
  },
};

const handlers = defineWorkflowInteractionHandlers({
  ready: context => console.info('designer ready interaction', context.workflowPath),
});
const designer = createWorkflowDesignerFacade({
  initialDesign: design,
  topology: {
    nodes: scene.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })),
    edges: scene.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })),
    workflows: [],
  },
  layoutRequest: () => { throw new Error('This mount does not request automatic layout.'); },
  navigationRequest: () => { throw new Error('This mount does not request navigation.'); },
  handlers,
  capabilities: {
    moveNode: true,
    resizeNode: true,
    editWaypoints: false,
    editNodeStyle: false,
    editEdgeStyle: false,
    collapseWorkflow: false,
  },
});

function reportDiagnostic(diagnostic: ObservableDiagnostic): void {
  console.warn(\`\${diagnostic.code}: \${diagnostic.safeMessage}\`);
}

let newestDesignChange = 0;
let disposed = false;
async function acceptDesignChange(
  context: WorkflowInteractionContextMap['designChange'],
): Promise<void> {
  const request = ++newestDesignChange;
  const candidate = defineWorkflowDesign(context.designState);
  let recompiled: DesignerCompileResult;
  try {
    recompiled = await compile({ profile, workflow, design: candidate, registrations });
  } catch (cause) {
    if (disposed || request !== newestDesignChange) return;
    designer.applyDesign(design);
    console.error('Workflow recompilation failed', cause);
    return;
  }
  if (disposed || request !== newestDesignChange) return;
  if (!recompiled.ok) {
    for (const diagnostic of recompiled.diagnostics) reportDiagnostic(diagnostic);
    designer.applyDesign(design);
    return;
  }
  design = candidate;
  scene = recompiled.scene;
  renderDesigner();
}

const renderer = createRef<ReactWorkflowRendererRef>();
const host = document.createElement('div');
host.setAttribute('aria-label', 'React workflow designer');
host.style.cssText = 'position:relative;width:100%;height:480px;min-height:480px';
document.body.append(host);
let root: Root | null = null;

function renderDesigner(): void {
  if (disposed || root === null) return;
  root.render(createElement(ReactWorkflowRenderer, {
    ref: renderer,
    workflow,
    scene,
    designer,
    handlers,
    content,
    onReady: readyDesigner => {
      if (readyDesigner !== designer || renderer.current?.getDesigner() !== designer) {
        throw new Error('React renderer exposed an unexpected designer facade.');
      }
    },
    onNodeClick: (context: WorkflowInteractionContextMap['nodeClick']) => console.info(context),
    onNodeDoubleClick: (context: WorkflowInteractionContextMap['nodeDoubleClick']) => console.info(context),
    onNodeDrag: (context: WorkflowInteractionContextMap['nodeDrag']) => console.info(context),
    onNodeResize: (context: WorkflowInteractionContextMap['nodeResize']) => console.info(context),
    onEdgeClick: (context: WorkflowInteractionContextMap['edgeClick']) => console.info(context),
    onDesignChange: acceptDesignChange,
    onDiagnostic: (context: WorkflowInteractionContextMap['diagnostic']) => reportDiagnostic(context.diagnostic),
    onError: (context: WorkflowInteractionContextMap['error']) => console.error(context.error),
  }));
}

export const disposeReactDesigner = (): void => {
  if (disposed) return;
  disposed = true;
  newestDesignChange += 1;
  window.removeEventListener('pagehide', disposeOnPageHide);
  if (root !== null) root.unmount();
  root = null;
  renderer.current = null;
  designer.dispose();
  host.remove();
};
const disposeOnPageHide = (event: PageTransitionEvent): void => {
  if (!event.persisted) disposeReactDesigner();
};

try {
  root = createRoot(host, {
    onUncaughtError: cause => {
      console.error('React render failed', cause);
      queueMicrotask(disposeReactDesigner);
    },
  });
  renderDesigner();
} catch (cause) {
  disposeReactDesigner();
  throw cause;
}
window.addEventListener('pagehide', disposeOnPageHide);
\`\`\`

The profile and React content registry intentionally select the same exact \`task-card\` key. Compiler \`registrations\` describe the host/protocol route and remain separate from trusted executable React content registrations. The same interaction-handler registry is passed to the facade and renderer; native React callbacks observe adapter events, while the handler registry's \`ready\` interaction is separate from the one-shot \`onReady\` prop and does not duplicate its business effect.

The host owns the controlled scene. A terminal \`onDesignChange\` callback carries the candidate design; the host awaits compilation and rerenders only when the newest request succeeds. A failed newest edit reports its compile diagnostics, restores the facade to the last accepted design, and leaves the last successful scene mounted. If compilation throws, the current live request restores that same accepted design, reports the original cause, and absorbs the callback promise rejection; stale or post-disposal continuations cannot report, overwrite, roll back, or render. Successful scene diagnostics flow once through \`onDiagnostic\`. The forwarded ref is nullable and calls \`getDesigner()\` only from post-commit \`onReady\`. Synchronous root/render failures use the same guarded disposer, while React 19 asynchronous render or commit failures are reported through \`onUncaughtError\` and schedule that disposer. Teardown invalidates pending generations, is idempotent, ignores persisted page transitions, and unmounts React before disposing the facade and removing the host.`,
  }),
  authored({
    id: 'embedding-vanilla', kind: 'subject', title: 'Embedding with vanilla DOM',
    nonCodingPath: { status: 'outside' },
    audience: ['Browser and webview developers without Vue or React'],
    prerequisites: ['Standards DOM primitives', 'Installed Workflow Designer package archives and an application browser TypeScript bundler or module host'],
    summary: 'Compile and mount a controlled standards-DOM renderer while keeping scene, design, registrations, and teardown host-owned.',
    relatedTopicIds: ['host-integration', 'inline-content'],
    sources: [
      api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade, defineWorkflowDesign, defineWorkflowInteractionHandlers'),
      api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer, VanillaWorkflowRendererRegistry, VanillaWorkflowContentRegistry, VanillaWorkflowRendererHandle'),
      api('@beehexa/workflow-designer-vue: VueWorkflowRenderer, VueWorkflowContentRegistry, VueWorkflowRendererExpose'),
      api('@beehexa/workflow-designer-react: ReactWorkflowRenderer, ReactWorkflowContentRegistry, ReactWorkflowRendererRef'),
      api('@beehexa/workflow-designer-model: createHostRegistrationRegistry, HostRegistration, HOST_REGISTRATION_PROTOCOL_VERSION'),
      behavior('bwd://topic/host-integration'),
      behavior('bwd://docs/designer-profile-contract'),
      behavior('bwd://topic/host-integration'),
      manifest('@beehexa/workflow-designer-vanilla dependencies'),
      publicSource('bwd://docs/install-and-distribution'),
      publicSource('bwd://topic/host-integration'),
    ],
    limitations: ['External registry/package acquisition for the Workflow Designer packages is unproved and is not claimed here.'],
    content: `# Embedding with vanilla DOM

Save the complete TypeScript unit as \`vanilla-designer.browser.ts\` in your application after installing the locally packed Workflow Designer packages and their dependency closure. Include it in your browser bundler or module host. For package development, build the standalone Graphkit checkout with \`corepack yarn install\` and \`corepack yarn build:packages\`. No Vue, React, extension or HexaSync checkout is required.

Direct imports and runtime assumptions:

- \`@beehexa/workflow-designer-vanilla\` declares no peer dependencies. It requires standards DOM primitives at runtime and is not a headless renderer.
- \`@beehexa/workflow-designer-core\` supplies compilation, facade, profile, workflow, design, registration, diagnostic, and interaction contracts. The vanilla adapter does not re-export Core.
- \`@beehexa/workflow-designer-vanilla\` supplies the factory, callback, content-registry, and handle contracts.

\`\`\`ts
import {
  CONTENT_REGISTRATION_SCHEMA_VERSION,
  compile,
  createWorkflowDesignerFacade,
  defineWorkflowDesign,
  defineWorkflowInteractionHandlers,
  type DesignerProfile,
  type DesignerRegistration,
  type WorkflowDefinition,
  type WorkflowDesign,
  type WorkflowInteractionContextMap,
  type WorkflowRendererScene,
} from '@beehexa/workflow-designer-core';
import {
  createVanillaWorkflowRenderer,
  type VanillaWorkflowContentRegistry,
  type VanillaWorkflowRendererCallbacks,
  type VanillaWorkflowRendererHandle,
} from '@beehexa/workflow-designer-vanilla';

type ObservableDiagnostic = Readonly<{ code: string; safeMessage?: string }>;

const profile: DesignerProfile = {
  schemaVersion: 1,
  metadata: { id: 'vanilla-mount', name: 'Vanilla mount profile' },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 220, height: 96 } },
    unknown: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 220, height: 96 } },
    task: {
      geometry: 'rectangle',
      sizing: {
        mode: 'resizable',
        initialWidth: 220,
        initialHeight: 96,
        minWidth: 160,
        minHeight: 72,
        maxWidth: 480,
        maxHeight: 240,
      },
    },
  },
  nodeRules: [{
    id: 'task',
    enabled: true,
    priority: 10,
    matcher: { type: 'TASK' },
    result: { shapeId: 'task', contentKey: 'task-card', semanticRole: 'action' },
    description: 'Select the task card.',
  }],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
};

const workflow: WorkflowDefinition = {
  id: 'vanilla-workflow',
  name: 'Vanilla workflow',
  steps: [{ id: 'task-1', type: 'TASK', rootStep: true }],
};

let design: WorkflowDesign = defineWorkflowDesign({
  schemaVersion: 1,
  workflowPath: ['vanilla-workflow'],
  nodes: {
    'task-1': {
      workflowPath: ['vanilla-workflow'],
      nodeId: 'task-1',
      position: { x: 48, y: 48 },
      size: { width: 220, height: 96 },
    },
  },
  edges: {},
  viewport: { x: 0, y: 0, width: 800, height: 480, scale: 1 },
});

const registrations: readonly DesignerRegistration[] = [{
  hostId: 'vanilla-browser-host',
  routeId: 'vanilla-workflow',
  protocolVersion: 1,
  adapter: { id: 'vanilla', protocolVersion: 1, capabilities: [] },
}];

const firstCompilation = await compile({ profile, workflow, design, registrations });
if (!firstCompilation.ok) {
  throw new Error(firstCompilation.diagnostics
    .map(diagnostic => \`\${diagnostic.code}: \${diagnostic.safeMessage}\`)
    .join('\\n'));
}
let scene: WorkflowRendererScene = firstCompilation.scene;

const content: VanillaWorkflowContentRegistry = {
  'task-card': {
    schemaVersion: CONTENT_REGISTRATION_SCHEMA_VERSION,
    adapter: 'vanilla',
    slots: {
      body: ({ document: ownerDocument }) => {
        const strong = ownerDocument.createElement('strong');
        strong.textContent = 'Trusted host task content';
        return strong;
      },
    },
  },
};

const handlers = defineWorkflowInteractionHandlers({
  ready: context => console.info('designer ready', context.workflowPath),
});
const designer = createWorkflowDesignerFacade({
  initialDesign: design,
  topology: {
    nodes: scene.nodes.map(node => ({ workflowPath: node.workflowPath, nodeId: node.id })),
    edges: scene.routes.map(route => ({ workflowPath: route.workflowPath, edgeId: route.id })),
    workflows: [],
  },
  layoutRequest: () => { throw new Error('This mount does not request automatic layout.'); },
  navigationRequest: () => { throw new Error('This mount does not request navigation.'); },
  handlers,
  capabilities: {
    moveNode: true,
    resizeNode: true,
    editWaypoints: false,
    editNodeStyle: false,
    editEdgeStyle: false,
    collapseWorkflow: false,
  },
});

function reportDiagnostic(diagnostic: ObservableDiagnostic): void {
  console.warn(\`\${diagnostic.code}: \${diagnostic.safeMessage}\`);
}

let renderer: VanillaWorkflowRendererHandle | undefined;
let disposed = false;
let newestDesignChange = 0;
async function acceptDesignChange(
  context: WorkflowInteractionContextMap['designChange'],
): Promise<void> {
  const request = ++newestDesignChange;
  const candidate = defineWorkflowDesign(context.designState);
  let recompiled;
  try {
    recompiled = await compile({ profile, workflow, design: candidate, registrations });
  } catch (cause) {
    if (disposed || request !== newestDesignChange) return;
    designer.applyDesign(design);
    console.error('Vanilla recompilation failed', cause);
    return;
  }
  if (disposed || request !== newestDesignChange) return;
  if (!recompiled.ok) {
    for (const diagnostic of recompiled.diagnostics) reportDiagnostic(diagnostic);
    designer.applyDesign(design);
    return;
  }
  const activeRenderer = renderer;
  if (activeRenderer === undefined) {
    designer.applyDesign(design);
    return;
  }
  try {
    activeRenderer.update({
      scene: recompiled.scene,
      workflow,
      designer,
      handlers,
      callbacks,
      content,
    });
  } catch (cause) {
    designer.applyDesign(design);
    console.error('Vanilla update failed', cause);
    return;
  }
  if (disposed || request !== newestDesignChange) return;
  design = candidate;
  scene = recompiled.scene;
}

const callbacks: VanillaWorkflowRendererCallbacks = {
  ready: context => console.info('adapter ready', context.workflowPath),
  nodeClick: context => console.info('node click', context),
  nodeDoubleClick: context => console.info('node double click', context),
  nodeDrag: context => console.info('node drag', context),
  nodeResize: context => console.info('node resize', context),
  edgeClick: context => console.info('edge click', context),
  designChange: context => { void acceptDesignChange(context); },
  diagnostic: context => reportDiagnostic(context.diagnostic),
  error: context => console.error(context.error),
};

const host = document.createElement('div');
host.setAttribute('aria-label', 'Vanilla workflow designer');
host.style.cssText = 'position:relative;width:100%;height:480px;min-height:480px';
document.body.append(host);
try {
  renderer = createVanillaWorkflowRenderer({
    container: host,
    scene,
    workflow,
    designer,
    handlers,
    callbacks,
    content,
  });
  console.info('facade identity', renderer.getDesigner() === designer);
} catch (cause) {
  try {
    renderer?.dispose();
  } finally {
    designer.dispose();
    host.remove();
  }
  throw cause;
}

export const disposeVanillaDesigner = (): void => {
  if (disposed) return;
  disposed = true;
  newestDesignChange += 1;
  window.removeEventListener('pagehide', disposeOnPageHide);
  renderer?.dispose();
  renderer = undefined;
  designer.dispose();
  host.remove();
};
const disposeOnPageHide = (event: PageTransitionEvent): void => {
  if (!event.persisted) disposeVanillaDesigner();
};
window.addEventListener('pagehide', disposeOnPageHide);
\`\`\`

The profile and vanilla content registry intentionally select the same exact \`task-card\` key. Compiler \`registrations\` describe the host/protocol route and remain separate from trusted executable DOM content registrations. A content renderer returns an owned DOM \`Node\` (as above) or an owned disposable. The shared handler registry performs no design persistence work: callbacks and the matching bubbling \`hexasync:workflow:*\` CustomEvents are notification surfaces, and only the \`designChange\` callback above owns the controlled recompile effect.

Construction emits \`ready\` synchronously, before the factory returns, so that callback must not dereference \`renderer\`. The returned handle's \`getDesigner()\` is checked only after assignment. A terminal design candidate is accepted only after the newest compilation and synchronous full controlled update succeed; the host rechecks current ownership after update because notification dispatch may synchronously reenter host code. Compilation or update failure restores the facade and retains the last successful renderer, design, and scene; stale and post-disposal completions do nothing. Constructor failure releases any partial renderer before the facade and host. Teardown invalidates pending work, removes the listener, disposes renderer before facade, removes the host, is idempotent, and preserves a persisted bfcache page.

## Framework capability translation

Conformance is behavioral, not identical syntax. In every adapter, the host owns persistence through \`WorkflowDesignerFacade.getCurrentDesign()\` and \`applyDesign()\`; there is no adapter store prop or option.

| Capability | Vue | React | Vanilla |
|---|---|---|---|
| Input | Props on \`VueWorkflowRenderer\`; replace controlled props through Vue reactivity | Props on \`ReactWorkflowRenderer\`; rerender controlled props through the React root | Factory options, then \`VanillaWorkflowRendererHandle.update()\` with controlled options |
| Node action | Native renderer emits such as \`node-click\`, plus shared interaction handlers | Callback props such as \`onNodeClick\`, plus shared interaction handlers | Callback keys such as \`nodeClick\`, bubbling \`hexasync:workflow:node-click\` CustomEvents, plus shared interaction handlers |
| Custom node | \`VueWorkflowContentRegistry\` supplies trusted Vue components for named slots inside the standard designer shell | \`ReactWorkflowContentRegistry\` supplies trusted render props for named slots inside the standard designer shell | \`VanillaWorkflowRendererRegistry\` can replace a whole node, while \`VanillaWorkflowContentRegistry\` supplies trusted DOM content inside the standard designer shell |
| Facade | Exposed \`VueWorkflowRendererExpose.getDesigner()\` after mount | Forwarded \`ReactWorkflowRendererRef.getDesigner()\` after commit | Returned \`VanillaWorkflowRendererHandle.getDesigner()\` after factory return |
| Design persistence | Host calls \`WorkflowDesignerFacade.getCurrentDesign()\` and \`applyDesign()\` | Host calls \`WorkflowDesignerFacade.getCurrentDesign()\` and \`applyDesign()\` | Host calls \`WorkflowDesignerFacade.getCurrentDesign()\` and \`applyDesign()\` |

${renderIntegrationContract()}
`,
  }),
  authored({
    id: 'playground', kind: 'subject', title: 'The playground',
    nonCodingPath: { status: 'included', step: 3 },
    nonCodingPathSection: `## Non-coding reading path

- **Audience:** People who want to author a workflow or profile in the local playground.
- **Prerequisites:** Run the standalone playground package, or use the dedicated extension in a Node-capable desktop or remote VS Code host.
- **Outcome:** The standalone application opens its authoring workspace without an editor. In the extension, Start Playground opens the bundled browser view; Open Workflow Authoring enters the bundled design studios. Open Profile Folder selects folder-preview data, Open Playground reopens the view and Stop Playground stops its child process.
- **Current limitation:** The extension's folder-preview bridge and the standalone authoring application are distinct entrypoints; their UI capabilities are described separately below.
- **Next step:** Continue to [The Designer Profile contract](bwd://docs/designer-profile-contract).

## Technical reference`,
    audience: ['Community playground users and application developers'], prerequisites: ['Node for the standalone server, VS Code only for extension commands, or a browser host for embedded components'],
    summary: 'Runs a standalone authoring application independently of the extension, alongside the extension folder-preview bridge and embeddable library.',
    relatedTopicIds: ['playground', 'host-integration', 'storage'],
    sources: [
      manifest('@beehexa/workflow-designer-vscode package manifest'),
      api('@beehexa/workflow-designer-vscode: WORKFLOW_DESIGNER_COMMANDS'),
      api('@beehexa/workflow-designer-vscode: playground bridge contracts and policy'),
      behavior('bwd://docs/playground'),
      behavior('bwd://docs/playground'),
      behavior('bwd://docs/playground'),
      behavior('bwd://docs/playground'),
      behavior('bwd://docs/playground'),
      publicSource('bwd://docs/playground'),
      publicSource('bwd://docs/playground'),
      api('@beehexa/workflow-designer-playground: createPlaygroundSession, createPlaygroundParitySession, comparePlaygroundParityCorpus, mountPlaygroundWorkspace'),
    ],
    limitations: ['The extension folder-preview bridge remains Vanilla-only; standalone authoring and embeddable renderer modes are separate package surfaces.'],
    content: `# The playground

\`@beehexa/workflow-designer-playground\` owns an independently runnable authoring application and embeddable workspace components. \`@beehexa/workflow-designer-vscode\` owns its editor folder-preview bridge and process lifecycle.

## Standalone authoring application

After the Graphkit package build, run \`corepack yarn playground\` from Graphkit. Outside the checkout, install the locally packed playground and its required dependencies, then run \`workflow-designer-playground\`. Open the loopback address printed by the command; no extension, MCP server, AI toolkit or HexaSync repository is required.

The standalone workspace exposes workflow composition, themes/tokens/style regions, shapes, classification and connectivity rule editors, shared history and import/export through the authoring application. Stop the server with Ctrl-C when finished.

The own extension includes the same authoring application. Run **Start Playground**, then select **Open Workflow Authoring** in the existing folder-preview view. Its \`application.html\`, JavaScript and CSS are local VSIX assets protected by the bridge session; no second extension or runtime package download is needed. This authoring entry does not remove the folder preview's explicit reload, stale-write and conflict handling.

## Start, open, and stop the extension app

Every fact in this section describes \`@beehexa/workflow-designer-vscode\`.

| Command | ID | Availability | Observable behavior |
|---|---|---|---|
| Beehexa Workflow Designer: Start Playground | \`beehexa.workflowDesigner.startPlayground\` | \`beehexa.workflowDesigner.canRunProcesses && !beehexa.workflowDesigner.playgroundRunning\` | \`@beehexa/workflow-designer-vscode\` starts the detached bridge, waits for readiness, and then opens a newly minted bootstrap URI. |
| Beehexa Workflow Designer: Open Playground | \`beehexa.workflowDesigner.openPlayground\` | \`beehexa.workflowDesigner.canRunProcesses && beehexa.workflowDesigner.playgroundRunning\` | \`@beehexa/workflow-designer-vscode\` opens a newly minted bootstrap URI for the ready child; it does not start a stopped bridge. |
| Beehexa Workflow Designer: Stop Playground | \`beehexa.workflowDesigner.stopPlayground\` | \`beehexa.workflowDesigner.canRunProcesses && beehexa.workflowDesigner.playgroundRunning\` | \`@beehexa/workflow-designer-vscode\` disposes the workspace link and applies the detached process-tree shutdown ladder; success reports the observed reaped PID. |

| Lifecycle fact | \`@beehexa/workflow-designer-vscode\` behavior |
|---|---|
| Endpoint and readiness | \`@beehexa/workflow-designer-vscode\` binds the bridge to \`127.0.0.1\` at OS-assigned port \`0\`, and readiness must be observed before a browser is opened. |
| Opaque forwarding | \`@beehexa/workflow-designer-vscode\` passes the complete loopback bootstrap URI to \`vscode.env.asExternalUri\`, sends the returned URI unchanged on the child trust channel, and then opens that same opaque URI unchanged. The parent write acknowledgment does not acknowledge that the child has applied the trust message. |
| Bootstrap | Each Start or Open in \`@beehexa/workflow-designer-vscode\` mints a fresh 256-bit token with a 120-second lifetime in the URI fragment and invalidates earlier token and session state. The browser removes the fragment before a same-origin POST; the bridge spends the token once and exchanges it for the session cookie. Reused and superseded tokens are rejected. |
| Startup deadline | \`@beehexa/workflow-designer-vscode\` uses a fixed 8,000 ms initial-startup deadline, invokes the process-tree shutdown ladder before reporting the stable timeout diagnostic, and does not claim a reap when that attempt returns no observed PID. This initial deadline is distinct from the post-start restart policy. A browser extension host reports the process capability as unavailable. |
| Shutdown | \`@beehexa/workflow-designer-vscode\` signals the detached process group and waits through 2,000 ms drain, 2,000 ms terminate, and 1,000 ms force-kill stages. Explicit Stop and deactivation succeed only after exit is observed; an empty reap after attempted termination is a failure, and deactivation awaits bounded shutdown. |

## The shipped app boundary

The shipped app belongs to \`@beehexa/workflow-designer-vscode\` and is emitted as \`assets/playground/app.js\`. Its Workflow Designer runtime imports come only from \`@beehexa/workflow-designer-core\` and \`@beehexa/workflow-designer-vanilla\`. It creates one Vanilla renderer handle and updates that same handle after later valid workspace snapshots.

The \`@beehexa/workflow-designer-vscode\` app-specific emitted-closure gate bans the React, React DOM, Vue, Vue Flow, XYFlow, Babel parser, and D3 package families. The app does not import the \`@beehexa/workflow-designer-playground\` barrel or framework adapters.

The \`@beehexa/workflow-designer-vscode\` app has no renderer selector, no parity or side-by-side view, no Vue or React configuration verifier, and no eleven-destination workspace. Its sample list chooses a workspace sample, not a renderer.

## Embeddable library capabilities

The following capabilities are reachable from the \`.\` root export of \`@beehexa/workflow-designer-playground\`. They are not surfaces of the shipped extension app.

> **Library capability, not an app feature — synchronized renderer modes**
>
> **Owning artifact:** \`@beehexa/workflow-designer-playground\` owns \`PlaygroundRendererMode\` and \`createPlaygroundSession\`, with exactly \`vue\`, \`react\`, and \`vanilla\` modes, one active mount at a time, and shared state across mode transitions.
>
> **Host reachability:** A host reaches this \`@beehexa/workflow-designer-playground\` capability from the package's \`.\` export through \`createPlaygroundSession\`, \`createVuePlaygroundRendererAdapter\`, \`createReactPlaygroundRendererAdapter\`, and \`createVanillaPlaygroundRendererAdapter\`.
>
> **Release status:** This capability is present in this release in \`@beehexa/workflow-designer-playground\`.

> **Library capability, not an app feature — parity session and corpus**
>
> **Owning artifact:** \`@beehexa/workflow-designer-playground\` owns \`createPlaygroundParitySession\` and \`comparePlaygroundParityCorpus\`; a parity session mounts two or three panes over one shared snapshot and reports corpus mismatches.
>
> **Host reachability:** A host reaches this \`@beehexa/workflow-designer-playground\` capability from the package's \`.\` export through \`createPlaygroundParitySession\`, \`comparePlaygroundParityCorpus\`, \`createVuePlaygroundParityRendererAdapter\`, \`createReactPlaygroundParityRendererAdapter\`, and \`createVanillaPlaygroundParityRendererAdapter\`.
>
> **Release status:** This capability is present in this release in \`@beehexa/workflow-designer-playground\`.

${[
  ['workbench', 'Workbench'],
  ['workflow-composer', 'Workflow Composer'],
  ['theme-studio', 'Theme Studio'],
  ['shape-studio', 'Shape Studio'],
  ['node-rule-studio', 'Node Rule Studio'],
  ['connectivity-studio', 'Connectivity Studio'],
  ['content-preview', 'Content Preview'],
  ['import-export', 'Import/Export'],
  ['storage', 'Storage'],
  ['diagnostics', 'Diagnostics'],
  ['guidelines', 'Guidelines'],
].map(([id, label]) => `> **Library capability, not an app feature — ${label} destination**
>
> **Owning artifact:** \`@beehexa/workflow-designer-playground\` owns the \`${id}\` \`PlaygroundWorkspaceDestinationId\` entry in \`PLAYGROUND_WORKSPACE_DESTINATIONS\`; the destination identity does not promise a complete editor.
>
> **Host reachability:** A host reaches this \`@beehexa/workflow-designer-playground\` destination from the package's \`.\` export through \`mountPlaygroundWorkspace(...).navigate('${id}')\`.
>
> **Release status:** This capability is present in this release in \`@beehexa/workflow-designer-playground\`.`).join('\n\n')}
`,
  }),
  authored({
    id: 'package-selection-reference', kind: 'subject', title: 'Package selection and per-package reference',
    nonCodingPath: { status: 'outside' },
    audience: ['Application architects and package consumers'], prerequisites: ['Know the host framework and required tooling'],
    summary: 'Maps every Workflow Designer package to one role and the exact public facts needed to choose a single starting surface.',
    relatedTopicIds: ['onboarding', 'host-integration'],
    sources: [
      manifest('@beehexa/workflow-designer-* package manifest'),
      manifest('@beehexa/hexasync-workflow-* package manifest'),
      manifest('@beehexa/workflow-designer-vscode package manifest'),
      publicSource('bwd://status/version'),
      publicSource('LICENSE-WORKFLOW-DESIGNER'),
    ],
    limitations: ['Local package and VSIX installation are supported development routes; registry publication and Marketplace availability are not claimed.'],
    content: `# Package selection and per-package reference

Graphkit owns all Workflow Designer packages. Choose the consumer surface you need; an extension is optional.

| Package | Role | Consumer requirement |
| --- | --- | --- |
| \`@beehexa/workflow-designer-model\` | Workflow and presentation state contracts | No domain engine |
| \`@beehexa/workflow-designer-profile\` | Portable profiles, schema and validation | Model |
| \`@beehexa/workflow-designer-core\` | Renderer-neutral compilation | Model and profile |
| \`@beehexa/workflow-designer-vue\` | Vue renderer | Vue \`^3.5.0\`, Vue Flow \`^1.47.0\` |
| \`@beehexa/workflow-designer-react\` | React renderer | React/React DOM \`^19.0.0\`, XYFlow \`^12.11.6\` |
| \`@beehexa/workflow-designer-vanilla\` | Standards-DOM renderer | DOM, no framework peers |
| \`@beehexa/workflow-designer-sources\` | Optional source projection | Caller supplies domain bindings to the opt-in adapter |
| \`@beehexa/workflow-designer-docs\` | Canonical guidance and examples | No editor |
| \`@beehexa/workflow-designer-intellisense\` | Profile schema/editor assets | YAML language service only for editor integration |
| \`@beehexa/workflow-designer-mcp\` | Standalone stdio tools and resources | Node runtime declared by its manifest |
| \`@beehexa/workflow-designer-playground\` | Standalone authoring app and embeddable workspace | Node for the local app server; DOM/framework peers for embedded surfaces |
| \`@beehexa/workflow-designer-ai-toolkit\` | Skills, plugin manifests and client installer | No extension; skills-only mode needs no MCP |
| \`@beehexa/workflow-designer-vscode\` | Dedicated extension bundling MCP, toolkit and playground | VS Code and its declared YAML prerequisite |

Install locally packed archives with their required dependency closure. The MCP, toolkit and playground binaries each run without the extension. The sources adapter receives explicit compiler/catalog bindings from its consumer; ordinary packages do not depend on HexaSync packages or another checkout.

Read each installed package's manifest for its actual version, declared exports, direct dependencies, peers and \`workflowDesignerApiStability\` classifications. Those installed values, not a historical source-table snapshot, describe the artifact you are using. Public package names remain unchanged by the Graphkit repository cutover.

## Version contract

Package versions use \`yymm.dd.count\`: year/month, day and positive release counter, with canonical numeric segments. Use the actual packed manifest version for a dependency range. A caret range stays within the same numeric major/calendar month; for example \`^2608.7.4\` admits \`2608.20.17\` but excludes \`2609.1.1\`.

Calendar versions are not semantic API-version promises. Month rollover does not authorize an API break, and same-month range eligibility does not guarantee API compatibility. Keep a lockfile and read migration notes before upgrading.

Protocol/profile-schema versions are separate compatibility contracts. \`bwd_version_status\` and \`bwd://status/version\` expose local component and protocol information. A cohort identifier describes a built set, not a package version or proof of registry publication.

## API stability and deprecation

Only documented public package entries are supported integration contracts. Their manifest stability classifications mean:

- **stable:** documented APIs/types follow the notice and migration policy below.
- **experimental:** opt-in; no compatibility or minimum deprecation-notice guarantee.
- **deprecated:** retained until its published removal date; use its stated replacement.
- **internal:** no external compatibility commitment, even when Node resolves the entry.

For a stable API, allow at least **180 calendar days** from first shipped notice before removal or an incompatible documented-contract change. Artifact-local README/API-reference and CHANGELOG notices identify the package, entry/symbol, affected version, replacement, migration steps and earliest removal date. Deprecated TypeScript APIs carry \`@deprecated\` in their declarations. This policy alone declares no API deprecated.

Do not silently redefine an unchanged protocol/schema, remove an API before the announced date, overwrite an existing artifact, withdraw previously granted license rights or weaken security boundaries. Urgent security fixes may disable unsafe behavior immediately with a security notice and mitigation; that exception does not authorize unrelated removals.

## License and support boundary

Extracted packages retain their existing commercial license files; pre-existing MIT grants and third-party license/notices/source obligations remain intact. Repository placement does not relicense software. Read the installed artifact's license and any written agreement.

For public-API guidance, reproducible defects, migration and license questions, use **https://www.beehexa.com/** or the support channel in your agreement. Include package/protocol versions, host/client version, platform and a redacted reproduction. Do not send credentials or private workflow data unnecessarily.

Response times, SLA, maintenance, warranties and custom work exist only when a written agreement grants them. Workflow/business-engine execution, consumer business writeback, customer infrastructure administration, internal/deep imports, universal browser/platform certification and registry/Marketplace availability are not implied support commitments.

Configuration-format support and a successful local tool call do not certify every client version/platform. The independent toolkit can configure known client formats without requiring historical measured-version admission. The package CLI may report a narrower compatibility policy; treat that diagnostic separately from server protocol or model-provider authentication.

Read [Install and distribution](bwd://docs/install-and-distribution) for local package routes and [VS Code, IntelliSense, and MCP](bwd://docs/vscode-intellisense-mcp) for explicit client/editor setup.
`,
  }),
  authored({
    id: 'vscode-intellisense-mcp', kind: 'subject', title: 'The VS Code extension, IntelliSense, and MCP',
    nonCodingPath: { status: 'outside' },
    audience: ['VS Code users and AI-tool integrators'], prerequisites: ['VS Code for extension features or an MCP-capable client for the server'],
    summary: 'Compares extension-host capabilities, command gates, YAML language support, and local MCP routes.',
    relatedTopicIds: ['host-integration', 'onboarding'],
    sources: [
      behavior('bwd://docs/install-and-distribution'),
      manifest('@beehexa/workflow-designer-vscode package manifest'),
      manifest('@beehexa/workflow-designer-mcp package manifest'),
      behavior('bwd://docs/playground'),
      behavior('bwd://docs/playground'),
      behavior('bwd://docs/playground'),
      behavior('bwd://docs/playground'),
      behavior('bwd://topic/storage'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/playground'),
      behavior('bwd://docs/playground'),
      behavior('bwd://docs/playground'),
      behavior('bwd://docs/vscode-intellisense-mcp'),
      behavior('bwd://docs/vscode-intellisense-mcp'),
      behavior('bwd://docs/vscode-intellisense-mcp'),
      behavior('bwd://docs/vscode-intellisense-mcp'),
      behavior('bwd://docs/vscode-intellisense-mcp'),
      schema('bwd://schema/designer-profile'),
      schema('bwd://schema/designer-profile'),
      behavior('bwd://docs/playground'),
      behavior('workflow-designer-mcp resources/list and resources/read'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
    ],
    limitations: [
      'Registry publication and Marketplace listing are outside the development scope; local MCP, toolkit, playground and VSIX installation routes are independent.',
      'A web UI connected to a remote Node workspace host belongs in the remote column, not the browser-host column. Remote SSH, Codespaces, Coder, vscode.dev providers, Windows, macOS, and non-Chromium browsers are unmeasured. The checked-in observations cover Linux x64 local desktop, Linux x64 remote `serve-web`, and a stable Chromium browser extension host only. Browser conflict-overwrite success, successful real-host profile import/export, a healthy real-host Doctor installation, and native-provider real-host operation are also unmeasured.',
    ],
    content: `# The VS Code extension, IntelliSense, and MCP

The \`beehexa-corp.workflow-designer-vscode@2608.20.17\` extension targets VS Code \`^1.90.0\` and runs as a \`workspace\` extension. Capability follows the workspace extension-host runtime, not the UI location: process commands require an observed Node runtime, while filesystem commands require observed \`workspace.fs\`.

## Host capability matrix

Each cell separates implemented runtime behavior from checked-in host observation. Host-observed gate availability does not prove every command's successful outcome. Provider writability, workspace trust, YAML version, release cohort compatibility, bound ports, and the native-MCP API floor can further limit an implemented group.

| Capability group | Local desktop workspace host | Remote Node workspace host | Browser extension host |
| --- | --- | --- | --- |
| Process-gated commands | Implemented; Node gate availability is host-observed on Linux x64, while a healthy real-host Doctor installation is unmeasured | Implemented; Node gate availability is host-observed for Linux x64 \`serve-web\`; Playground uses host-local loopback and \`asExternalUri\`, while a healthy real-host Doctor installation is unmeasured | Unavailable because no Node runtime is observed |
| Workspace-filesystem-gated commands | Implemented; \`workspace.fs\` gate availability is host-observed, while successful real-host profile import/export is unmeasured | Implemented; \`workspace.fs\` gate availability is host-observed for Linux x64 \`serve-web\`, while successful real-host profile import/export is unmeasured | Implemented; \`workspace.fs\` gate availability is host-observed in stable Chromium, while provider writability, successful profile import/export, and conflict overwrite are unmeasured |
| Ungated commands | Implemented; Guidelines and Show Status remain available | Implemented; Guidelines and Show Status remain available | Implemented; Guidelines and Show Status remain available |
| Native MCP provider | Unmeasured in a real host; Node registration requires VS Code \`>=1.101\`; definitions require an eligible \`file:\` workspace folder | Unmeasured in a real host; Node registration requires VS Code \`>=1.101\`; definitions require an eligible \`file:\` workspace folder | Unavailable because the provider is Node-only |
| Separate stdio MCP server | Implemented for a local MCP client as a Node \`>=20.9\` process where the absolute checkout path exists; real client support remains version-specific | Implemented only when the configured MCP client executes on the remote host where that absolute checkout path exists; this is distinct from local-client configuration | Unavailable inside the browser extension host because it cannot launch Node processes |

A web UI connected to a remote Node workspace host belongs in the remote column, not the browser-host column. Remote SSH, Codespaces, Coder, vscode.dev providers, Windows, macOS, and non-Chromium browsers are unmeasured. The checked-in observations cover Linux x64 local desktop, Linux x64 remote \`serve-web\`, and a stable Chromium browser extension host only. Browser conflict-overwrite success, successful real-host profile import/export, a healthy real-host Doctor installation, and native-provider real-host operation are also unmeasured.

## Extension command reference

Use these complete command IDs for Command Palette discovery and keybindings. Order follows the source extension manifest.

| Command ID | Title |
| --- | --- |
| \`beehexa.workflowDesigner.startPlayground\` | Beehexa Workflow Designer: Start Playground |
| \`beehexa.workflowDesigner.stopPlayground\` | Beehexa Workflow Designer: Stop Playground |
| \`beehexa.workflowDesigner.openPlayground\` | Beehexa Workflow Designer: Open Playground |
| \`beehexa.workflowDesigner.validateProfile\` | Beehexa Workflow Designer: Validate Profile |
| \`beehexa.workflowDesigner.importProfile\` | Beehexa Workflow Designer: Import Profile |
| \`beehexa.workflowDesigner.exportProfile\` | Beehexa Workflow Designer: Export Profile |
| \`beehexa.workflowDesigner.reloadProfile\` | Beehexa Workflow Designer: Reload Profile |
| \`beehexa.workflowDesigner.openProfileFolder\` | Beehexa Workflow Designer: Open Profile Folder |
| \`beehexa.workflowDesigner.installIntellisensePack\` | Beehexa Workflow Designer: Install IntelliSense Pack |
| \`beehexa.workflowDesigner.registerMcp\` | Beehexa Workflow Designer: Install MCP Knowledge Base |
| \`beehexa.workflowDesigner.runMcpDoctor\` | Beehexa Workflow Designer: Run MCP Doctor |
| \`beehexa.workflowDesigner.openGuidelines\` | Beehexa Workflow Designer: Open Guidelines |
| \`beehexa.workflowDesigner.showStatus\` | Beehexa Workflow Designer: Show Status |

## Extension settings

| Boundary | State |
| --- | --- |
| Source \`contributes.configuration\` | Absent |
| Extension-owned settings to tune | None |
| Command-managed editor/YAML settings | Supported |

Commands such as **Install IntelliSense Pack** may write or manage editor and YAML settings; the absent extension-owned configuration contribution does not deny those command-managed settings or settings supplied by VS Code itself.

## MCP provider contribution

| Provider ID | Label |
| --- | --- |
| \`beehexa.workflowDesignerMcp\` | Beehexa Workflow Designer MCP Server |

| Runtime | Registration timing | Registration outcome | Definition timing | Definition eligibility |
| --- | --- | --- | --- | --- |
| Node extension host | Eager at startup | Exactly one provider only when the post-1.90 MCP API is available and registration succeeds | Lazy after VS Code requests definitions | One definition per eligible \`file:\` workspace; none for no workspace or virtual-only roots |
| Browser extension host | Not applicable | No Node-only provider registered | Not applicable | No native definitions |

| Contribution boundary | State |
| --- | --- |
| Manifest contribution | One extension-owned provider record |
| Provider availability | Conditional |
| Browser provider registration | Absent |
| Provider-specific activation event | Absent |
| Registration and definition availability | Distinct |

## Activation events

| Activation event | Purpose |
| --- | --- |
| \`onStartupFinished\` | Eager Node-host provider registration |
| \`onCommand:beehexa.workflowDesigner.startPlayground\` | Expose command entrypoint: \`beehexa.workflowDesigner.startPlayground\` |
| \`onCommand:beehexa.workflowDesigner.stopPlayground\` | Expose command entrypoint: \`beehexa.workflowDesigner.stopPlayground\` |
| \`onCommand:beehexa.workflowDesigner.openPlayground\` | Expose command entrypoint: \`beehexa.workflowDesigner.openPlayground\` |
| \`onCommand:beehexa.workflowDesigner.validateProfile\` | Expose command entrypoint: \`beehexa.workflowDesigner.validateProfile\` |
| \`onCommand:beehexa.workflowDesigner.importProfile\` | Expose command entrypoint: \`beehexa.workflowDesigner.importProfile\` |
| \`onCommand:beehexa.workflowDesigner.exportProfile\` | Expose command entrypoint: \`beehexa.workflowDesigner.exportProfile\` |
| \`onCommand:beehexa.workflowDesigner.reloadProfile\` | Expose command entrypoint: \`beehexa.workflowDesigner.reloadProfile\` |
| \`onCommand:beehexa.workflowDesigner.openProfileFolder\` | Expose command entrypoint: \`beehexa.workflowDesigner.openProfileFolder\` |
| \`onCommand:beehexa.workflowDesigner.installIntellisensePack\` | Expose command entrypoint: \`beehexa.workflowDesigner.installIntellisensePack\` |
| \`onCommand:beehexa.workflowDesigner.registerMcp\` | Expose command entrypoint: \`beehexa.workflowDesigner.registerMcp\` |
| \`onCommand:beehexa.workflowDesigner.runMcpDoctor\` | Expose command entrypoint: \`beehexa.workflowDesigner.runMcpDoctor\` |
| \`onCommand:beehexa.workflowDesigner.openGuidelines\` | Expose command entrypoint: \`beehexa.workflowDesigner.openGuidelines\` |
| \`onCommand:beehexa.workflowDesigner.showStatus\` | Expose command entrypoint: \`beehexa.workflowDesigner.showStatus\` |

## Command groups

Every command is registered, but palette visibility and invocation outcomes follow these gates.

- **Process-gated commands** (\`beehexa.workflowDesigner.canRunProcesses\`): **Beehexa Workflow Designer: Start Playground**; **Beehexa Workflow Designer: Stop Playground**; **Beehexa Workflow Designer: Open Playground**; **Beehexa Workflow Designer: Install MCP Knowledge Base**; **Beehexa Workflow Designer: Run MCP Doctor**.
- **Workspace-filesystem-gated commands** (\`beehexa.workflowDesigner.canUseWorkspaceFs\`): **Beehexa Workflow Designer: Validate Profile**; **Beehexa Workflow Designer: Import Profile**; **Beehexa Workflow Designer: Export Profile**; **Beehexa Workflow Designer: Reload Profile**; **Beehexa Workflow Designer: Open Profile Folder**; **Beehexa Workflow Designer: Install IntelliSense Pack**.
- **Ungated commands**: **Beehexa Workflow Designer: Open Guidelines**; **Beehexa Workflow Designer: Show Status**.

An incompatible embedded release cohort fails every capability key closed with \`DESIGNER_RELEASE_COHORT_INCOMPATIBLE\`; only Show Status remains actionable. Show Status reports compatibility, component/protocol/BOM versions, diagnostics, and folder facts. It does not render this capability matrix.

## Profile folders and IntelliSense

URI scheme does not determine writability. A profile folder can be local, remote, or virtual and still depends on its filesystem provider and workspace trust. Read-only or untrusted folders can be opened and validated. The programmatic export-without-target path can also produce YAML in memory; the Export Profile palette command requires a selected writable destination. Import, reload, and other session-mutating operations report the established no-session or unavailable result until a writable trusted session exists. Virtual-filesystem writability and successful browser conflict overwrite are provider-specific and unmeasured.

## IntelliSense schema associations

The selected folder receives exactly two Draft 2020-12 schema files. These are two schema documents, not one document per covered family.

| Schema file | Selected-folder-relative installed path | YAML association globs | Draft | Schema ID | Describes |
| --- | --- | --- | --- | --- | --- |
| \`designer-profile.schema.json\` | \`.beehexa/workflow-designer/intellisense/designer-profile.schema.json\` | \`**/designer.yaml\` | \`https://json-schema.org/draft/2020-12/schema\` | \`bwd://schema/designer-profile\` | The whole \`DesignerProfile/v1\` document, including its embedded theme, layout, node-rule, connectivity, and content sections |
| \`sample-workflow.schema.json\` | \`.beehexa/workflow-designer/intellisense/sample-workflow.schema.json\` | \`**/samples/*.yaml\`, \`**/samples/*.yml\` | \`https://json-schema.org/draft/2020-12/schema\` | \`bwd://schema/sample-workflow\` | One open JSON-object sample workflow, projected from a \`sampleWorkflows\` item |

## IntelliSense settings ownership

The command writes \`yaml.schemas\` and \`files.associations\` at the workspace layer. Physical installation and workspace-setting resolution differ in a multi-root workspace:

| Settings fact | Single-root workspace | Multi-root workspace |
| --- | --- | --- |
| Physical schema directory in selected folder | \`.beehexa/workflow-designer/intellisense\` | \`.beehexa/workflow-designer/intellisense\` |
| \`yaml.schemas\` key prefix | \`.beehexa/workflow-designer/intellisense\` | \`<selected-folder-name>/.beehexa/workflow-designer/intellisense\` |
| Owned schema-key scope | Exact prefix or descendants only | Exact selected-folder-prefixed path or descendants only |
| Stale-key removal and convergence | Scoped to the unprefixed owned path | Scoped to the selected folder's prefixed owned path |
| Association-glob scope | Unscoped; workspace-wide | Unscoped; workspace-wide |
| Unrelated \`yaml.schemas\` values | Retained unchanged | Retained unchanged, including other folder prefixes |
| \`files.associations\` merge | Retain unrelated entries; set current globs to \`yaml\` | Retain unrelated entries; set current globs to \`yaml\` |

The unscoped globs are exactly \`**/designer.yaml\`, \`**/samples/*.yaml\`, and \`**/samples/*.yml\`. A rerun removes stale keys only within the applicable owned prefix, writes the current two mappings, retains every unrelated key and value, and converges. Similarly named siblings such as \`intellisense-local\` are unrelated.

## Eight-family schema coverage

The table is the complete family contract, with the exact **2/5/1** aggregate: **2 own document / 5 profile section / 1 absent**. A profile section inherits the \`designer.yaml\` association; it is not another schema document.

| Family | Coverage | Exact schema route or reason |
| --- | --- | --- |
| Designer Profile | \`own-document\` | \`designer-profile.schema.json on **/designer.yaml — the whole DesignerProfile/v1 contract.\` |
| theme | \`profile-section\` | \`designer.yaml#/properties/themes, whose values are $defs.themeDeclaration. themes/*.yaml is an admitted path shape with no producer, parser or declared root shape.\` |
| layout | \`profile-section\` | \`designer.yaml#/properties/canvas ($defs.jsonObject) — the portable canvas layout. There is no layout document and no layout directory; "layout" is otherwise only a diagnostic phase name.\` |
| node rule | \`profile-section\` | \`designer.yaml#/properties/nodeRules, items $defs.nodeRule (the two-branch oneOf). rules/*.yaml is an admitted path shape with no producer, parser or declared root shape.\` |
| connectivity | \`profile-section\` | \`designer.yaml#/properties/connectivityRules, items $defs.connectivityRule.\` |
| content | \`profile-section\` | \`designer.yaml#/$defs/shapeDeclaration/properties/contentKey, plus the contentKey result field of a node rule. A content key is a field, never a file.\` |
| template | \`absent-from-contract\` | \`No property, $def, directory, producer or consumer anywhere in the DesignerProfile contract. Nothing exists to describe; a schema here would describe an invented file.\` |
| sample workflow | \`own-document\` | \`sample-workflow.schema.json on **/samples/*.{yaml,yml} — the sampleWorkflows item shape.\` |

## Per-family editor capabilities

Every non-\`none\` cell is conditional on a usable \`redhat.vscode-yaml >=1.22.0\` and a matching installed association. \`schema-descriptions-only\` means hover text exists only where the schema supplies a description. VS Code owns Ctrl+Space as its manual completion trigger; the usable Red Hat YAML service supplies Workflow Designer schema-backed completion in response.

| Family | Matching location | Completion | Hover | Workflow Designer schema diagnostics | Ctrl+Space |
| --- | --- | --- | --- | --- | --- |
| Designer Profile | \`association:**/designer.yaml\` | \`declared-fields\` | \`schema-descriptions-only\` | \`schema-backed\` | \`vs-code-trigger+yaml-service\` |
| theme | \`profile-section:designer.yaml#/properties/themes\` | \`declared-fields\` | \`schema-descriptions-only\` | \`schema-backed\` | \`vs-code-trigger+yaml-service\` |
| layout | \`profile-section:designer.yaml#/properties/canvas\` | \`open-object:few-or-no-named-fields\` | \`schema-descriptions-only\` | \`schema-backed-open-object\` | \`vs-code-trigger+yaml-service:few-or-no-named-fields\` |
| node rule | \`profile-section:designer.yaml#/properties/nodeRules\` | \`declared-fields\` | \`schema-descriptions-only\` | \`schema-backed\` | \`vs-code-trigger+yaml-service\` |
| connectivity | \`profile-section:designer.yaml#/properties/connectivityRules\` | \`declared-fields\` | \`schema-descriptions-only\` | \`schema-backed\` | \`vs-code-trigger+yaml-service\` |
| content | \`profile-section:designer.yaml#/$defs/shapeDeclaration/properties/contentKey\` | \`declared-field-only\` | \`schema-descriptions-only\` | \`schema-backed\` | \`vs-code-trigger+yaml-service\` |
| template | \`absent\` | \`none\` | \`none\` | \`none\` | \`none\` |
| sample workflow | \`association:**/samples/*.yaml,**/samples/*.yml\` | \`open-object:few-or-no-named-fields\` | \`schema-descriptions-only\` | \`schema-backed-open-object\` | \`vs-code-trigger+yaml-service:few-or-no-named-fields\` |

The open \`canvas\` and sample-workflow JSON-object schemas accept arbitrary JSON-shaped keys. They do not invent named root properties or make \`id\`, \`workflow\`, or \`design\` required.

## Why standalone theme and rule files get none

| Family | Standalone location | Association | Standalone schema | Parser | Validator | Declared root shape | Embedded profile coverage | Workflow Designer schema intelligence | Generic YAML syntax feedback |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| theme | \`themes/*.yaml\` | \`none\` | \`none\` | \`none\` | \`none\` | \`none\` | \`designer.yaml#/properties/themes\` | \`none\` | \`possible\` |
| node rule | \`rules/*.yaml\` | \`none\` | \`none\` | \`none\` | \`none\` | \`none\` | \`designer.yaml#/properties/nodeRules\` | \`none\` | \`possible\` |

The standalone files deliberately receive no Workflow Designer completion, hover, or schema diagnostics. The Red Hat extension may still report generic YAML syntax feedback; generic syntax feedback is not Workflow Designer schema intelligence.

## Installed versus active

| Red Hat YAML state | Workspace \`yaml.schemas\` write in the real host | Installation outcome | Workflow Designer IntelliSense | Stable diagnostic |
| --- | --- | --- | --- | --- |
| \`missing\` | \`rejected:unregistered-configuration\` | \`not-completed\` | \`inactive\` | \`DESIGNER_INTELLISENSE_WRITE_FAILED\` |
| \`present:<1.22.0\` | \`accepted\` | \`installed\` | \`inactive\` | \`DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE\` |
| \`present:>=1.22.0\` | \`accepted\` | \`installed\` | \`active\` | \`none\` |

When Red Hat YAML is missing, the real host rejects \`yaml.schemas\` because it is not a registered configuration. Although schema file copies precede that rejected setting write, the command reports a failed, not completed, installation and does not promise completed settings. A present but too-old service can leave files and settings installed, but cannot resolve the Draft 2020-12 schema capability safely, so the pack remains inactive. The extension still activates and unrelated commands remain available in either case.

## IntelliSense semantic facts

| Fact | Value |
| --- | --- |
| \`schema-document-count\` | \`2\` |
| \`coverage-aggregate\` | \`2/5/1\` |
| \`template-support\` | \`absent\` |
| \`sample-required-root-fields\` | \`none\` |
| \`completion-richness\` | \`schema-shape-limited\` |
| \`manual-trigger-owner\` | \`vscode\` |
| \`schema-completion-provider\` | \`redhat.vscode-yaml>=1.22.0\` |
| \`unrelated-yaml.schemas\` | \`retained\` |
| \`standalone-generic-yaml-syntax\` | \`possible\` |
| \`standalone-workflow-designer-schema-intelligence\` | \`absent\` |

## Independent client setup

The stdio MCP server does not require VS Code. The AI toolkit offers explicit, independent client configuration and useful skills. A plugin bundles skills and MCP configuration; skills-only installation remains useful without an MCP process.

Build the Graphkit packages, then run the toolkit binary from the installed package. Preview any configuration change first:

\`\`\`sh
workflow-designer-ai-toolkit install --client claude --scope project --skills-only --dry-run
workflow-designer-ai-toolkit install --client claude --scope project --skills-only
workflow-designer-ai-toolkit install --client codex --scope project --mcp-only --mcp-package=/absolute/path/to/workflow-designer-mcp.tgz --dry-run
workflow-designer-ai-toolkit install --client codex --scope project --mcp-only --mcp-package=/absolute/path/to/workflow-designer-mcp.tgz
\`\`\`

Use a self-contained MCP archive, or supply its local dependency closure when launching package archives directly. The explicit local launch is \`npx --yes --package=<absolute MCP archive> workflow-designer-mcp\`, not a bare archive path.

The toolkit supports Claude, Codex, Cursor, Antigravity, pi, OpenClaw and VS Code configuration formats. Configuring a format does not certify every client version. Claude and Codex authenticate to their model providers independently; a client authentication failure does not show that the MCP server failed.

| Client | Project target | MCP entry key |
| --- | --- | --- |
| Claude Code | \`.mcp.json\` | \`mcpServers\` |
| Codex | \`.codex/config.toml\` | \`mcp_servers\` |
| Cursor | \`.cursor/mcp.json\` | \`mcpServers\` |
| VS Code without the dedicated extension | \`.vscode/mcp.json\` | \`servers\` |

Toolkit writes preserve unrelated client settings, support dry-run, and do not install the playground. Re-running the same installation is idempotent. External agents are not configured silently when an extension activates.

## Extension MCP provider

The dedicated extension attempts native-provider registration in a Node extension host when the VS Code MCP API is available. It supplies definitions for eligible file-backed workspace folders. A browser-only host cannot launch the Node process. Missing provider availability does not disable profile commands, Guidelines or the standalone MCP server.

Do not add a second VS Code MCP registration when the dedicated extension already offers the server. The toolkit's extension-aware route avoids that duplication.

## Package configuration CLI and diagnostics

The MCP package also exposes its configuration CLI and Doctor. Their compatibility diagnostics describe the configured client/launch; historical measured-version records are not prerequisites for the independent toolkit route. An unknown client version is not a server authentication or protocol failure.

The following safe-write and Doctor reference describes that package CLI. It does not require installing the extension or repeat owner/reviewer approval before using locally packed artifacts.

## Safe configuration write

The installer uses an optimistic SHA-256 precondition and an atomic replacement. Never guess the precondition or retry a rejected write with a new value before inspecting the file.

| Existing target | \`--expected-sha256\` | Observable result | Action |
| --- | --- | --- | --- |
| Absent | absent | Install creates the target | Use \`absent\` only after confirming \`<repository-root>/.mcp.json\` does not exist. |
| Present and unchanged | Current file SHA-256 | Install merges the server and retains unrelated entries | Run \`sha256sum <repository-root>/.mcp.json\`, inspect the file, and pass the displayed 64-character lowercase digest. An existing object under \`beehexa-workflow-designer\`, including a foreign object-valued registration, is replaced by the exact generated entry; unrelated keys and servers are retained. |
| Present but changed | Stale SHA-256 | Install rejects the write and changes nothing | On \`DESIGNER_MCP_CLIENT_CONFIG_STALE\`, reopen the file, review the concurrent change, calculate its new digest, and deliberately retry only if the replacement is still wanted. |

| Rejection | Diagnostic | Repair or relocation |
| --- | --- | --- |
| Malformed JSON or an unsafe decoded configuration shape | \`DESIGNER_MCP_CLIENT_CONFIG_INVALID\` | Repair the JSON and inspect every retained entry, or move it aside and create a reviewed regular \`.mcp.json\`; then calculate the current hash. |
| Target or any path component is a symlink, or the target is not a regular file | \`DESIGNER_MCP_CLIENT_CONFIG_INVALID\` | Relocate to a canonical, symlink-free absolute parent and regular file; do not replace the symlink or special file in place. |
| Existing or merged configuration exceeds the public byte/depth/key/string limits | \`DESIGNER_MCP_CLIENT_CONFIG_INVALID\` | Remove reviewed obsolete data or choose a separate supported target; never truncate the file. |
| Non-absolute, non-canonical, colliding, or otherwise unsafe target | \`DESIGNER_MCP_CLIENT_CONFIG_INVALID\` | Resolve the canonical repository root and use its absolute regular \`.mcp.json\` target. |
| Atomic staging, rename, or publication fails | \`DESIGNER_MCP_CLIENT_CONFIG_WRITE_FAILED\` | Check parent-directory write permission, free space, and filesystem support for atomic rename; repair or relocate, then rerun with a freshly reviewed precondition. |

## Doctor

The \`doctor\` CLI first opens and decodes the saved target to recover the configured launch. If that preflight fails, it exits with \`status: rejected\` and \`DESIGNER_MCP_CLIENT_CONFIG_INVALID\`; no Doctor report and no thirteen-row check list exists. Repair or relocate the target using the table above, then rerun Doctor.

Once preflight succeeds, \`healthy\` means all thirteen ordered checks pass. \`unhealthy\` means at least one check is \`fail\`. \`could-not-measure\` means the result is unknown or not verified; it is never success. \`client-compatibility\` and \`config-registration\` always return \`pass\` or \`fail\`; only later checks can be unknown.

| Check | \`pass\` means | \`fail\` diagnostic and meaning | \`could-not-measure\` means | Action |
| --- | --- | --- | --- | --- |
| client-compatibility | The package CLI admits the configured client and launch under its own compatibility policy. | \`DESIGNER_MCP_CLIENT_VERSION_UNTESTED\`: the package CLI lacks an admitted compatibility record; this is not a server failure. | Not emitted by this check. | Inspect the client/launch diagnostic, or use the independent toolkit setup route; do not downgrade a working client to reproduce a historical version. |
| config-registration | The saved \`beehexa-workflow-designer\` entry exactly matches the generated package-owned registration. | \`DESIGNER_MCP_CLIENT_CONFIG_INVALID\`: the intended saved entry is missing, mismatched, unreadable, or not trusted. | Not emitted: this check always returns \`pass\` or \`fail\` after CLI preflight. | Compare the inspected saved entry with the documented shape and reinstall through the guarded CLI. |
| executable-resolution | The configured runtime exists and is executable. | \`DESIGNER_MCP_DOCTOR_EXECUTABLE_NOT_FOUND\`: the configured runtime cannot be resolved. | Config registration did not yield a launch descriptor. | Rebuild with the current runtime and reinstall so command and absolute script path are current. |
| version-cohort | The launched server package version matches the registration. | \`DESIGNER_MCP_DOCTOR_VERSION_MISMATCH\`: server and registration package versions differ. | The server could not be launched and queried. | Run the full topological build, reinstall the registration, and rerun Doctor. |
| protocol-negotiation | The child server accepts the negotiated MCP protocol. | \`DESIGNER_MCP_DOCTOR_PROTOCOL_NEGOTIATION_FAILED\`: initialization did not negotiate the required protocol. | No reachable initialized server was available. | Confirm the exact client cohort and rebuilt server, then rerun Doctor. |
| docs-resources | All six required URIs—\`bwd://catalog/diagnostics\`, \`bwd://catalog/documentation\`, \`bwd://examples/profiles\`, \`bwd://guidelines\`, \`bwd://schema/designer-profile\`, and \`bwd://status/version\`—are advertised; exactly \`bwd://catalog/documentation\` and \`bwd://guidelines\` are also read and non-empty. | \`DESIGNER_MCP_DOCTOR_DOCS_RESOURCES_INCOMPLETE\`: a required URI is not advertised or one of the two read probes is empty/unreadable. | The content probe never reached an initialized server. | Inspect \`resources/list\` plus those two \`resources/read\` responses, rebuild the generated knowledge bundle, and rerun Doctor. |
| prompt-recipes | Every canonical prompt recipe is advertised and answers. | \`DESIGNER_MCP_DOCTOR_PROMPT_RECIPES_INCOMPLETE\`: a required recipe is absent or does not answer. | The prompt probe could not run. | Rebuild the MCP package and inspect the prompt catalogue before retrying. |
| example-catalog | Every canonical profile example and its metadata is published. | \`DESIGNER_MCP_DOCTOR_EXAMPLE_CATALOG_INCOMPLETE\`: an example or metadata is missing. | The example probe could not run. | Rebuild from the current checkout and inspect the example catalogue. |
| profile-validation | The canonical starter profile re-imports without diagnostics. | \`DESIGNER_MCP_DOCTOR_PROFILE_VALIDATION_FAILED\`: starter-profile validation failed. | The validation probe could not run. | Inspect the returned validation diagnostics and rebuild consistent package versions. |
| trace-baseline | The canonical connectivity example returns a non-empty baseline trace. | \`DESIGNER_MCP_DOCTOR_TRACE_BASELINE_FAILED\`: the baseline trace was absent or invalid. | The trace tool could not be called. | Inspect the connectivity example and trace response, then rebuild and retry. |
| workspace-access | The effective working directory is a readable, searchable directory. | \`DESIGNER_MCP_DOCTOR_WORKSPACE_INACCESSIBLE\`: the configured workspace cannot be accessed. | No trusted launch supplied an effective workspace. | Pass the canonical absolute repository root to \`--workspace\` and fix its permissions. |
| baseline-tool-call | In-session Doctor and version-status envelopes are valid and version-aligned. | \`DESIGNER_MCP_DOCTOR_BASELINE_CALL_FAILED\`: one baseline tool response is missing, malformed, failed, or inconsistent. | The server did not initialize, so baseline tools were not called. | Inspect server stderr and the two tool envelopes, rebuild, and rerun Doctor. |
| clean-shutdown | After stdin closes, the server exits cleanly. | \`DESIGNER_MCP_DOCTOR_UNCLEAN_SHUTDOWN\`: the measured child did not exit cleanly. | The probe never reached the point where it could close stdin. | Resolve the earlier launch/protocol failure first; otherwise inspect shutdown stderr. |

## Read the knowledge index

After changing configuration, restart the affected agent session so it loads the new MCP server entry. Start it from the consumer project that owns the configuration, not from a required source checkout.

Request the knowledge index through the configured client's MCP connection:

\`\`\`json
{
  "method": "resources/read",
  "params": {
    "uri": "bwd://index"
  }
}
\`\`\`

Inspect the protocol response: it comes from server \`beehexa-workflow-designer\`, identifies \`bwd://index\`, has \`text/markdown\` media type, and contains non-empty Markdown headed “Workflow Designer MCP — complete resource index.” If the client surface cannot issue or expose that protocol read, the read remains unverified; use an MCP protocol client against this saved registration rather than claiming Claude Code UI success. An unreadable or empty response is also unverified. Recover by rebuilding, rerunning Doctor, and issuing \`resources/read\` for \`bwd://index\` again before trusting the client.
`,
  }),
  authored({
    id: 'mcp-contract-surface', kind: 'subject', title: 'Current MCP contract surface',
    nonCodingPath: { status: 'outside' },
    audience: ['MCP client integrators and Workflow Designer maintainers'],
    prerequisites: ['An MCP-capable client or a source checkout for inspecting the package'],
    summary: 'Enumerates the reviewed current server identity, resources, tools, prompts, examples, protocol revisions, packaged executables, and client compatibility with exact evidence admission.',
    relatedTopicIds: ['host-integration', 'onboarding'],
    sources: [
      publicSource('repository revision ef2dc4c6'),
      publicSource('repository revision 9afb2610c6677f15e56999ccf42fd9981aa14527'),
      publicSource('repository revision 8f8118cb70c7d14183ebc30eb45675eafb8c3e93'),
      manifest('@beehexa/workflow-designer-mcp package manifest'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      api('@beehexa/workflow-designer-docs: canonicalProfileExamples, consumerDocumentationManifest'),
    ],
    limitations: [
      'This current-surface inventory does not claim registry availability, publication, or component-set equivalence. Its Doctor interpretation documents the reviewed implementation at baseline `9afb2610c6677f15e56999ccf42fd9981aa14527`; its client matrix documents only the profile classes and exact evidence rows reviewed at baseline `8f8118cb70c7d14183ebc30eb45675eafb8c3e93`. Those dated evidence baselines remain historical provenance; the current measured/manual admission and in-session interpretation above apply without adding evidence rows or claiming a new client qualification.',
    ],
    content: `# Current MCP contract surface

This chapter records the current contract reviewed at baseline \`ef2dc4c6\`. It inventories identifiers and packaged entrypoints; it does not change server behavior.

## Server and package identity

| Identity | Value |
| --- | --- |
| \`machine-name\` | \`beehexa-workflow-designer\` |
| \`display-name\` | \`Beehexa Workflow Designer\` |
| \`package\` | \`@beehexa/workflow-designer-mcp@2608.20.17\` |

## Resources

With the current documentation manifest, the server advertises 28 resources. The seven FR75 base resources are a closed group distinct from the 21 consumer-document resources derived from that manifest; this chapter's own URI is one of those 21 documents, not an eighth base resource.

### FR75 base resources

| URI | MIME type |
| --- | --- |
| \`bwd://catalog/diagnostics\` | \`application/json\` |
| \`bwd://catalog/documentation\` | \`application/json\` |
| \`bwd://examples/profiles\` | \`application/json\` |
| \`bwd://guidelines\` | \`text/markdown\` |
| \`bwd://index\` | \`text/markdown\` |
| \`bwd://schema/designer-profile\` | \`application/schema+json\` |
| \`bwd://status/version\` | \`application/json\` |

### Consumer-document resources

| URI | MIME type |
| --- | --- |
| \`bwd://docs/authoring-vocabulary-reference\` | \`text/markdown\` |
| \`bwd://docs/best-practices\` | \`text/markdown\` |
| \`bwd://docs/designer-profile-contract\` | \`text/markdown\` |
| \`bwd://docs/diagnostics-reference\` | \`text/markdown\` |
| \`bwd://docs/embedding-react\` | \`text/markdown\` |
| \`bwd://docs/embedding-vanilla\` | \`text/markdown\` |
| \`bwd://docs/embedding-vue\` | \`text/markdown\` |
| \`bwd://docs/examples\` | \`text/markdown\` |
| \`bwd://docs/global-styling\` | \`text/markdown\` |
| \`bwd://docs/glossary\` | \`text/markdown\` |
| \`bwd://docs/install-and-distribution\` | \`text/markdown\` |
| \`bwd://docs/mcp-contract-surface\` | \`text/markdown\` |
| \`bwd://docs/overview\` | \`text/markdown\` |
| \`bwd://docs/package-selection-reference\` | \`text/markdown\` |
| \`bwd://docs/playground\` | \`text/markdown\` |
| \`bwd://docs/quickstart\` | \`text/markdown\` |
| \`bwd://docs/rationale\` | \`text/markdown\` |
| \`bwd://docs/styles-and-content-overrides\` | \`text/markdown\` |
| \`bwd://docs/troubleshooting\` | \`text/markdown\` |
| \`bwd://docs/use-cases\` | \`text/markdown\` |
| \`bwd://docs/vscode-intellisense-mcp\` | \`text/markdown\` |

### Resource templates

\`bwd://catalog/documentation\` is a navigation index, not the lookup bodies. Each row names one \`{topicId, kind, key}\` lookup identity and the URI of its fragment; \`resources/templates/list\` advertises the one template below, and \`resources/read\` returns each fragment as one JSON part.

| URI template | MIME type |
| --- | --- |
| \`bwd://catalog/documentation/{topicId}/{kind}/{key}\` | \`application/json\` |

## Tools

| Name |
| --- |
| \`bwd_doctor\` |
| \`bwd_explain\` |
| \`bwd_generate_example\` |
| \`bwd_guidelines\` |
| \`bwd_lookup\` |
| \`bwd_migrate_profile\` |
| \`bwd_onboarding\` |
| \`bwd_trace_connectivity\` |
| \`bwd_trace_node_rule\` |
| \`bwd_validate_profile\` |
| \`bwd_version_status\` |

## Prompts

| Name |
| --- |
| \`bwd_onboarding\` |
| \`bwd_recipe_connectivity\` |
| \`bwd_recipe_content_template\` |
| \`bwd_recipe_diagnostic_fix\` |
| \`bwd_recipe_layout\` |
| \`bwd_recipe_node_template\` |
| \`bwd_recipe_semantic_tokens\` |
| \`bwd_recipe_theme\` |

## Validated examples

| ID |
| --- |
| \`connectivity\` |
| \`inline-content\` |
| \`node-rules\` |
| \`starter-profile\` |
| \`tokens-and-shape\` |
| \`theme\` |
| \`layout\` |
| \`semantic-tokens\` |
| \`node-template\` |
| \`diagnostic-fix\` |

## Protocol negotiation

\`2025-06-18\` is the preferred revision and the fallback for a schema-valid unrecognized revision string; it is not the only supported revision. A request for any recognized revision in the closed set is echoed rather than rewritten or rejected. A malformed initialize request does not negotiate: it is rejected with \`-32602 InvalidParams\`.

| Revision | Preferred | Fallback | Recognized | On request |
| --- | --- | --- | --- | --- |
| \`2025-06-18\` | yes | yes | yes | echo |
| \`2025-03-26\` | no | no | yes | echo |
| \`2024-11-05\` | no | no | yes | echo |

### Request policy

| Request kind | Outcome | Returned revision or error |
| --- | --- | --- |
| recognized revision string | echo | requested revision |
| schema-valid unrecognized revision string | fallback | \`2025-06-18\` |
| malformed initialize request | reject | \`-32602 InvalidParams\` |

## Packaged executables

The package declares three command aliases that resolve to two packaged entry files.

| Alias | Package target |
| --- | --- |
| \`beehexa-workflow-designer-mcp\` | \`./dist/stdio.js\` |
| \`beehexa-workflow-designer-mcp-config\` | \`./dist/configCli.js\` |
| \`workflow-designer-mcp\` | \`./dist/stdio.js\` |

## Doctor report interpretation

The configuration CLI runs the out-of-session Doctor against a saved, trusted registration. It resolves and launches one child, initializes it, probes the live contract and workspace, and closes that same child. The \`bwd_doctor\` tool instead reports only evidence available inside an already-running server: it does not read client configuration, compile a trace through another child, or observe its own shutdown.

External reports produced after configuration preflight and initialized in-session reports with client metadata always return all thirteen checks in the source order below. A preflight rejection returns no Doctor report, and a tool call without initialized client metadata returns an error rather than a check list. In a report, a measured failure is \`fail\`; a prerequisite-blocked or unavailable observation is \`could-not-measure\`, never a pass. Any \`fail\` makes the report \`unhealthy\`; otherwise any \`could-not-measure\` makes it \`could-not-measure\`; only thirteen passes make it \`healthy\`.

### I/O matrix

| Scenario | Shape | Aggregation | Unknown policy | Next action |
| --- | --- | --- | --- | --- |
| \`out-of-session-healthy\` | \`all-checks-in-source-order\` | \`all-pass-is-healthy\` | \`none\` | \`none\` |
| \`out-of-session-prerequisite-failure\` | \`all-checks-in-source-order\` | \`any-fail-is-unhealthy\` | \`blocked-is-could-not-measure-never-pass\` | \`repair-earliest-failed-prerequisite-and-rerun\` |
| \`in-session\` | \`all-checks-in-source-order\` | \`fail-before-unknown-before-healthy\` | \`unavailable-observation-is-could-not-measure-never-pass\` | \`inspect-reason-repair-and-rerun\` |
| \`semantic-parity-gate\` | \`gate-rejects-drift\` | \`review-required\` | \`never-infer-pass\` | \`deliberate-source-review\` |

For an out-of-session prerequisite failure, the produced report retains every outcome it actually measured and every later check ID. Repair the earliest failed prerequisite and rerun; do not infer a result for a probe that could not run. A timeout, interrupted request, malformed response, or transport failure after initialization can leave all five aggregate content outcomes unmeasured; restore and inspect the live probe before diagnosing resource, prompt, example, profile, or trace declarations. The semantic-parity gate—not Doctor dispatch—rejects a changed check, order, status meaning, diagnostic, or mode-specific measurement until deliberate source review; regenerating the chapter alone does not approve drift.

### Ordered checks

The observation columns classify whether each mode can perform the check. Stable marker columns let automated semantic review detect swapped meanings without pinning this explanatory prose. The remaining columns explain the exact successful measurement, diagnostic emitted for a measured failure, why the result may be unknown, and safe repair. Externally, the first two checks are always measured; later checks may be blocked or interrupted.

| Check | External observation | In-session observation | Pass meaning | Pass marker | Failure diagnostic | Unknown reason | Unknown marker | Next action | Action marker |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| \`client-compatibility\` | \`measured\` | \`may-be-unavailable\` | External: the generated registration is admitted for guarded automatic operation. In session: the display name resolves to a supported profile with exact version and platform evidence. | \`compatible-registration-or-evidenced-client\` | \`DESIGNER_MCP_CLIENT_VERSION_UNTESTED\` | In session, unknown display names and unmeasured client/version/platform pairs are could-not-measure, not incompatible. A recognized explicitly unsupported profile still fails. Negotiated protocol compatibility is reported separately and does not certify client support. | \`client-evidence-unavailable\` | Use an evidenced client name, exact version, and platform; regenerate the registration, then rerun. | \`use-evidenced-client-and-rerun\` |
| \`config-registration\` | \`measured\` | \`not-observable-in-this-mode\` | The saved entry exactly matches the trusted intended registration. | \`trusted-saved-entry-matches\` | \`DESIGNER_MCP_CLIENT_CONFIG_INVALID\` | The active server does not read the client's configuration file. | \`active-session-cannot-read-client-config\` | Repair or reinstall the trusted saved registration, then rerun the configuration CLI. | \`repair-registration-and-rerun-cli\` |
| \`executable-resolution\` | \`may-be-unavailable\` | \`measured\` | External: the configured runtime command in \`launch.command\` resolves as executable, either by absolute path or PATH lookup. In session: the running process command \`process.execPath\` resolves. | \`runtime-command-resolves\` | \`DESIGNER_MCP_DOCTOR_EXECUTABLE_NOT_FOUND\` | A missing or mismatched saved registration leaves no trusted \`launch.command\` to resolve externally. | \`trusted-launch-command-unavailable\` | First repair registration if no trusted launch exists; otherwise correct \`launch.command\` or PATH externally, or restore the executable named by \`process.execPath\` in session, then rerun. | \`repair-runtime-command-and-rerun\` |
| \`version-cohort\` | \`may-be-unavailable\` | \`may-be-unavailable\` | External: the child-reported server version equals the registration version. In session: generated, installed-manifest, and advertised package versions agree. | \`observed-version-sources-agree\` | \`DESIGNER_MCP_DOCTOR_VERSION_MISMATCH\` | The child may be unreachable externally; in session the installed package manifest may be unreadable. | \`child-or-manifest-observation-unavailable\` | Restore a readable matching package cohort and registration, then rerun. | \`restore-matching-version-cohort-and-rerun\` |
| \`protocol-negotiation\` | \`may-be-unavailable\` | \`may-be-unavailable\` | External: child initialization negotiates successfully. In session: when the transport records it, the observed negotiated revision belongs to the closed supported revision set; the preferred revision is not the only compatible one. This does not certify the host/client configuration. | \`required-negotiated-revision-observed\` | \`DESIGNER_MCP_DOCTOR_PROTOCOL_NEGOTIATION_FAILED\` | The child may be unreachable externally; an in-session transport may not expose its negotiated revision. | \`negotiated-revision-observation-unavailable\` | Use a compatible protocol route and reconnect through the shipped stdio transport, or another transport that records negotiation, then rerun. | \`restore-negotiation-observation-and-rerun\` |
| \`docs-resources\` | \`may-be-unavailable\` | \`measured\` | External: all six required URIs are advertised, and both the documentation catalogue and Guidelines read once with non-empty content. In session: all six required URIs exist in the declared server set. | \`canonical-document-resources-complete\` | \`DESIGNER_MCP_DOCTOR_DOCS_RESOURCES_INCOMPLETE\` | A blocked launch or initialization, or a later timeout, request, response, or transport interruption, can leave the aggregate external outcome unmeasured. | \`content-probe-interrupted-or-blocked\` | Restore and inspect the live probe first; only after a measured failure, repair canonical resource declarations or readable content, then rerun. | \`restore-probe-then-repair-resource-declarations\` |
| \`prompt-recipes\` | \`may-be-unavailable\` | \`measured\` | External: every canonical prompt is listed and returns one non-empty user text message. In session: canonical prompt declarations are nontrivial and duplicate-free. | \`canonical-prompt-recipes-complete\` | \`DESIGNER_MCP_DOCTOR_PROMPT_RECIPES_INCOMPLETE\` | A blocked launch or initialization, or a later timeout, request, response, or transport interruption, can leave the aggregate external outcome unmeasured. | \`content-probe-interrupted-or-blocked\` | Restore and inspect the live probe first; only after a measured failure, repair canonical prompt declarations or responses, then rerun. | \`restore-probe-then-repair-prompt-declarations\` |
| \`example-catalog\` | \`may-be-unavailable\` | \`measured\` | External: every canonical example and required metadata field is published. In session: local canonical examples and metadata are complete. | \`canonical-example-metadata-complete\` | \`DESIGNER_MCP_DOCTOR_EXAMPLE_CATALOG_INCOMPLETE\` | A blocked launch or initialization, or a later timeout, request, response, or transport interruption, can leave the aggregate external outcome unmeasured. | \`content-probe-interrupted-or-blocked\` | Restore and inspect the live probe first; only after a measured failure, repair canonical examples and metadata, then rerun. | \`restore-probe-then-repair-example-catalog\` |
| \`profile-validation\` | \`may-be-unavailable\` | \`measured\` | External: \`starter-profile\` returns a valid zero-diagnostic validation envelope. In session: canonical starter YAML re-imports with zero diagnostics. | \`starter-profile-validates-cleanly\` | \`DESIGNER_MCP_DOCTOR_PROFILE_VALIDATION_FAILED\` | A blocked launch or initialization, or a later timeout, request, response, or transport interruption, can leave the aggregate external outcome unmeasured. | \`content-probe-interrupted-or-blocked\` | Restore and inspect the live probe first; only after a measured failure, repair the starter profile or validation behavior, then rerun. | \`restore-probe-then-repair-profile-validation\` |
| \`trace-baseline\` | \`may-be-unavailable\` | \`not-observable-in-this-mode\` | The external connectivity example and two-step workflow return a non-empty connection trace. | \`canonical-connectivity-trace-produced\` | \`DESIGNER_MCP_DOCTOR_TRACE_BASELINE_FAILED\` | The in-session Doctor does not compile a workflow; externally, blocked initialization or a later timeout, request, response, or transport interruption can leave the aggregate outcome unmeasured. | \`content-probe-blocked-or-in-session-compile-unavailable\` | Restore and inspect the external live probe first; only after a measured failure, repair trace behavior and rerun the configuration CLI. | \`restore-probe-or-repair-trace-and-rerun-cli\` |
| \`workspace-access\` | \`may-be-unavailable\` | \`measured\` | External: the effective launch or workspace directory is readable, searchable, and a directory. In session: the current working directory has those properties. | \`effective-working-directory-accessible\` | \`DESIGNER_MCP_DOCTOR_WORKSPACE_INACCESSIBLE\` | A missing or mismatched saved registration leaves no launch and therefore no effective directory to measure. | \`registration-blocks-directory-observation\` | For an unknown result, repair \`config-registration\` first. For a measured failure, select an existing readable and searchable directory or correct its permissions, then rerun. | \`repair-registration-before-directory-or-permissions\` |
| \`baseline-tool-call\` | \`may-be-unavailable\` | \`measured\` | External: the in-session Doctor has the required shape and statuses and version status matches the package. In session: the baseline status handler succeeds. | \`baseline-status-contract-succeeds\` | \`DESIGNER_MCP_DOCTOR_BASELINE_CALL_FAILED\` | An unavailable or uninitialized child prevents the external tool calls. | \`initialized-child-unavailable\` | Restore initialization, then repair the Doctor and version-status envelopes or baseline status handler and rerun. | \`restore-initialization-and-baseline-contract\` |
| \`clean-shutdown\` | \`may-be-unavailable\` | \`not-observable-in-this-mode\` | After stdin closes, the same externally probed child exits with status zero. | \`same-probed-child-exits-zero\` | \`DESIGNER_MCP_DOCTOR_UNCLEAN_SHUTDOWN\` | A child that never reaches stdin close is unmeasured; the active in-session Doctor cannot observe its own future shutdown. | \`shutdown-not-reached-or-in-session-unobservable\` | Restore the blocked probe or repair a measured nonzero child exit, then rerun the configuration CLI. | \`restore-probe-or-repair-child-exit-and-rerun-cli\` |


## Client compatibility matrix

The matrix below was reviewed against the complete client-profile and imported-evidence authorities at baseline \`8f8118cb70c7d14183ebc30eb45675eafb8c3e93\`. The current admission policy distinguishes a profile's class from an exact version/platform measurement; those evidence rows retain their original provenance:

- \`supported\` means the profile has imported evidence for at least one exact \`clientVersion\` + \`platform\` pair. A recognized package-owned launch is required; a listed pair is required only for a supported result and automatic installation; neither implies a version range or another platform.
- \`manual\` means the reviewed format and a configuration shape observed on the reviewed Linux host can produce guidance or configuration text without admitted exact-version evidence. A recognized package-owned launch is still required; installation is refused.
- \`unsupported\` means there is neither admitted exact evidence nor an observed usable configuration on the reviewed Linux host. Its declared format and symbolic locations remain visible, but generation and installation are refused. This Linux-host absence makes no claim about another platform.

Evidence IDs are checked-in opaque identities; their derivation is not a portable path. \`unmeasured\`, \`none\`, and \`not applicable\` are explicit states, not evidence. Declared locations describe profile-supported alternatives. The separate observation column says which symbolic shape was reviewed on Linux without exposing a machine path.

| Display name | Client ID | Class | Format | Declared configuration locations | Reviewed Linux observation | Evidence | Generation | Installation | Limitation |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| VS Code with GitHub Copilot | \`vscode-copilot\` | \`supported\` | \`json-servers\` | \`<user-data>/User/mcp.json; .vscode/mcp.json; explicit-user-target\` | \`.vscode/mcp.json config observed\` | \`1.137.0@linux#730ce7b86354ac24de4089979c97c2bf486ea2eb19faa2094dcc68d3f9b4083f; 1.138.0@linux#85e11fad74ee7f497a5a0d2e685c86e5d057afe246fe6d7537129570250e89cb; 1.139.0@linux#e43ae5ed0fe0c93430c96c61b95d76467e8bc4155fccac90dfc4b19b18b2951a; 1.139.1@linux#ebc5ec6ad5e3f86cf4384175294c57525b7864af1956f3eb6129f0664620c8ad; 1.140.0@linux#ebcfc32496d26dd6935be091f949ed04051265b66b3ed0bd062b9e008fdd0624\` | \`package-owned-launch + measured-supported / unmeasured-manual\` | \`generated-supported-cohort + guarded-caller-target\` | \`exact-pair-required-not-sufficient; package-owned-launch-required; installable-cohort-required; guarded-target-and-precondition-required; caller-selects-client-location; client-discovery-unproven; no-version-range; no-cross-platform-inference; DESIGNER_MCP_CLIENT_VERSION_UNTESTED\` |
| Cursor | \`cursor\` | \`manual\` | \`json-mcp-servers\` | \`.cursor/mcp.json; explicit-user-target\` | \`.cursor/mcp.json config observed; exact version unmeasured\` | \`unmeasured\` | \`package-owned-launch + manual-guidance\` | \`refused\` | \`unmeasured; manual-guidance; non-installable; DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED; DESIGNER_MCP_CLIENT_CONFIG_INVALID\` |
| Claude Code | \`claude-code\` | \`supported\` | \`json-mcp-servers\` | \`explicit-project-target; explicit-user-target\` | \`project target config observed\` | \`2.1.289@linux#7186a97758c64ae1cc09809d36324b3611912210aece5e743bf4c6ed1cd1b0f2\` | \`package-owned-launch + measured-supported / unmeasured-manual\` | \`generated-supported-cohort + guarded-caller-target\` | \`exact-pair-required-not-sufficient; package-owned-launch-required; installable-cohort-required; guarded-target-and-precondition-required; caller-selects-client-location; client-discovery-unproven; no-version-range; no-cross-platform-inference; DESIGNER_MCP_CLIENT_VERSION_UNTESTED\` |
| Claude Desktop | \`claude-desktop\` | \`unsupported\` | \`json-mcp-servers\` | \`explicit-platform-target\` | \`none on reviewed Linux host\` | \`none\` | \`none\` | \`refused\` | \`none; non-installable; linux-host-absence-only; no-cross-platform-inference; DESIGNER_MCP_CLIENT_UNSUPPORTED\` |
| Codex CLI | \`codex\` | \`supported\` | \`toml-mcp-servers\` | \`explicit-project-config.toml; explicit-user-config.toml\` | \`user config target observed\` | \`0.160.0@linux#a647305151a79a3179c1daaf22034ae8ad643759e25b5b221164cfbfa1274c0a\` | \`package-owned-launch + measured-supported / unmeasured-manual\` | \`generated-supported-cohort + guarded-caller-target\` | \`exact-pair-required-not-sufficient; package-owned-launch-required; installable-cohort-required; guarded-target-and-precondition-required; caller-selects-client-location; client-discovery-unproven; no-version-range; no-cross-platform-inference; DESIGNER_MCP_CLIENT_VERSION_UNTESTED\` |
| Windsurf | \`windsurf\` | \`manual\` | \`json-mcp-servers\` | \`explicit-current-target; explicit-retained-legacy-target\` | \`current target config observed; exact version unmeasured\` | \`unmeasured\` | \`package-owned-launch + manual-guidance\` | \`refused\` | \`unmeasured; manual-guidance; non-installable; DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED; DESIGNER_MCP_CLIENT_CONFIG_INVALID\` |
| Google Antigravity | \`antigravity\` | \`unsupported\` | \`json-mcp-servers\` | \`explicit-project-target; explicit-global-target\` | \`none on reviewed Linux host\` | \`none\` | \`none\` | \`refused\` | \`none; non-installable; linux-host-absence-only; no-cross-platform-inference; DESIGNER_MCP_CLIENT_UNSUPPORTED\` |
| QwenCode | \`qwencode\` | \`manual\` | \`json-mcp-servers\` | \`explicit-user-settings-target; explicit-project-target\` | \`user settings target config observed; exact version unmeasured\` | \`unmeasured\` | \`package-owned-launch + manual-guidance\` | \`refused\` | \`unmeasured; manual-guidance; non-installable; DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED; DESIGNER_MCP_CLIENT_CONFIG_INVALID\` |
| Gemini-compatible client | \`gemini-compatible\` | \`unsupported\` | \`json-mcp-servers\` | \`explicit-user-settings-target\` | \`none on reviewed Linux host\` | \`none\` | \`none\` | \`refused\` | \`none; non-installable; linux-host-absence-only; no-cross-platform-inference; DESIGNER_MCP_CLIENT_UNSUPPORTED\` |
| Generic stdio client | \`generic-stdio\` | \`manual\` | \`stdio-descriptor\` | \`none\` | \`not applicable; descriptor only\` | \`unmeasured\` | \`package-owned-launch + manual-guidance\` | \`refused\` | \`unmeasured; manual-guidance; non-installable; descriptor-only; no-client-config-path; DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED; DESIGNER_MCP_CLIENT_CONFIG_INVALID\` |

For a supported profile, an unlisted version or a non-Linux platform is unmeasured and generation returns manual/unverified configuration with \`DESIGNER_MCP_CLIENT_VERSION_UNTESTED\`. Manual generation emits \`DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED\`, while attempting to install that manual result is rejected with \`DESIGNER_MCP_CLIENT_CONFIG_INVALID\`; an unsupported profile instead emits \`DESIGNER_MCP_CLIENT_UNSUPPORTED\` and no configuration text.

For supported installation, the exact pair is necessary but not sufficient: the generated registration must retain its current package/protocol cohort, recognized package-owned launch, installable format, and configuration text. The caller—not \`scope\`—selects an absolute matching client location and supplies the guarded expected-hash precondition; the installer also enforces canonical, symlink-free target handling and preserves unrelated values. A successful guarded write proves only the selected file update, not that the client discovered or loaded it. Generic stdio is the manual exception: it supplies a launch descriptor, not a client-specific configuration path.

## Boundaries

This current-surface inventory does not claim registry availability, publication, or component-set equivalence. Its Doctor interpretation documents the reviewed implementation at baseline \`9afb2610c6677f15e56999ccf42fd9981aa14527\`; its client matrix documents only the profile classes and exact evidence rows reviewed at baseline \`8f8118cb70c7d14183ebc30eb45675eafb8c3e93\`. Those dated evidence baselines remain historical provenance; the current measured/manual admission and in-session interpretation above apply without adding evidence rows or claiming a new client qualification.
`,
  }),
  authored({
    id: 'best-practices', kind: 'subject', title: 'Workflow Designer best practices',
    indexClass: 'best-practice',
    nonCodingPath: { status: 'outside' },
    audience: ['Workflow Designer integrators, profile authors, and MCP client users'],
    prerequisites: ['What the Workflow Designer is'],
    summary: 'Lists reviewed practices for contracts, profile validation and migration, theming, content, embedding lifecycle, diagnosis, MCP discovery, and client routes, each linked to its defining document.',
    relatedTopicIds: ['onboarding', 'customization', 'host-integration', 'node-rules', 'connectivity', 'inline-content'],
    sources: [
      api('@beehexa/workflow-designer-model: WorkflowDefinition, WorkflowDesign'),
      api('@beehexa/workflow-designer-profile: DesignerProfile'),
      schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA'),
      api('@beehexa/workflow-designer-docs: canonicalProfileExamples'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      manifest('@beehexa/workflow-designer-vscode package manifest'),
      behavior('bwd://docs/global-styling'),
      behavior('bwd://docs/designer-profile-contract'),
      behavior('bwd://guidelines'),
      api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade'),
      api('@beehexa/workflow-designer-vue: VueWorkflowRenderer'),
      api('@beehexa/workflow-designer-react: ReactWorkflowRenderer'),
      api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer'),
      api('@beehexa/workflow-designer-model: WorkflowDesignerFacade'),
      api('@beehexa/workflow-designer-profile: DESIGNER_DIAGNOSTIC_CATALOG, DESIGNER_DIAGNOSTIC_CATALOG_VERSION'),
      api('@beehexa/workflow-designer-docs: compileTopicDocuments, canonicalTopicDocuments'),
    ],
    limitations: [
      'These practices summarize current reviewed behavior and link the documents that define it; they add no runtime behavior, validation rule, install route, or support promise.',
    ],
    content: `# Workflow Designer best practices

Each practice names the public identifiers it applies to and links the document that defines them. Read the linked definition for the complete contract; this page adds no behavior of its own.

## Practices

| Practice | Applies to | Defined in | Why |
| --- | --- | --- | --- |
| Keep workflow semantics, per-workflow presentation, and visual policy in separate contracts | \`WorkflowDefinition\` and \`WorkflowDesign\` in \`@beehexa/workflow-designer-model\`; \`DesignerProfile\` in \`@beehexa/workflow-designer-profile\` | [What the Workflow Designer is](bwd://docs/overview); [Why it exists and what problem it solves](bwd://docs/rationale) | The three state contracts are separately versioned, and none of them embeds or versions another. |
| Start from the starter profile and validate before activating | \`starter-profile\`; \`bwd_validate_profile\`; \`bwd://schema/designer-profile\`; \`beehexa.workflowDesigner.validateProfile\` (Beehexa Workflow Designer: Validate Profile) | [The Designer Profile contract](bwd://docs/designer-profile-contract); [\`starter-profile\`](bwd://example/starter-profile); [\`bwd_validate_profile\`](bwd://tool/bwd_validate_profile); [The VS Code extension, IntelliSense, and MCP](bwd://docs/vscode-intellisense-mcp) | \`bwd_validate_profile\` validates and previews canonical Designer Profile YAML without activation, and \`starter-profile\` validates with zero diagnostics. |
| Preview a profile migration before applying it | \`bwd_migrate_profile\` | [\`bwd_migrate_profile\`](bwd://tool/bwd_migrate_profile); [Current MCP contract surface](bwd://docs/mcp-contract-surface) | \`bwd_migrate_profile\` dry-runs canonical Designer Profile migration without activation or filesystem mutation. |
| Express shared appearance with theme tokens and region style overlays instead of ad-hoc styles | \`themes.<themeId>.tokens\`; \`themes.<themeId>.styles.<region>.<property>\`; \`parentId\` | [Designing global styles for nodes and arrows](bwd://docs/global-styling); examples [\`theme\`](bwd://example/theme) and [\`semantic-tokens\`](bwd://example/semantic-tokens) | Each custom theme has exactly one \`parentId\`, every chain ends at built-in \`light\` or \`dark\`, and validation rejects missing parents, multiple parents, cycles, and unknown style properties with stable codes. |
| Select node content through portable keys and trusted host registrations | \`contentKey\`; \`fallbackContentKey\` | [Overriding styles and content](bwd://docs/styles-and-content-overrides); example [\`inline-content\`](bwd://example/inline-content) | Core selects the first defined key in \`inline\`, \`custom\`, \`shape\`, \`global\` order; workflow-authored key strings stay inert until trusted host code registers them, and those registrations are not sandboxed plugins. |
| Await compilation, keep persistence host-owned, and dispose idempotently | \`compile\`; \`createWorkflowDesignerFacade\`; \`WorkflowDesignerFacade.getCurrentDesign()\`; \`applyDesign()\` | [Embedding in Vue](bwd://docs/embedding-vue); [Embedding in React](bwd://docs/embedding-react); [Embedding with vanilla DOM](bwd://docs/embedding-vanilla); [Quickstart — first workflow rendering](bwd://docs/quickstart) | Each complete entry awaits \`compile\` before mounting and exports a disposer that is safe to call more than once; the host owns persistence through \`WorkflowDesignerFacade.getCurrentDesign()\` and \`applyDesign()\`, with no adapter store prop or option. |
| Diagnose by stable diagnostic code and compiler trace before changing a profile | \`bwd_explain\`; \`bwd_lookup\`; \`bwd_trace_node_rule\`; \`bwd_trace_connectivity\` | [Diagnostics reference](bwd://docs/diagnostics-reference); [Troubleshooting](bwd://docs/troubleshooting); [\`bwd_trace_node_rule\`](bwd://tool/bwd_trace_node_rule); [\`bwd_trace_connectivity\`](bwd://tool/bwd_trace_connectivity) | Every catalogue code appears exactly once under its owning Guidelines topic and links to its troubleshooting entry; the trace tools project the compiler-owned classification and connectivity traces for an exact step or route. |
| Discover the knowledge base through the index and read exact URIs only | \`bwd://index\`; \`resources/read\` | [\`bwd://index\`](bwd://index); [Current MCP contract surface](bwd://docs/mcp-contract-surface) | \`bwd://index\` catalogues every stable resource and generated-document URI with its MIME type; read each exact URI it lists with \`resources/read\`. |
| Configure MCP clients with measured or manual guidance | \`vscode-copilot\`; \`claude-code\`; \`codex\`; \`beehexa.workflowDesigner.registerMcp\`; \`beehexa.workflowDesigner.runMcpDoctor\`; [\`bwd_doctor\`](bwd://tool/bwd_doctor) | [The VS Code extension, IntelliSense, and MCP](bwd://docs/vscode-intellisense-mcp); [Current MCP contract surface](bwd://docs/mcp-contract-surface) | Evidence is keyed by exact client version and platform; for a supported profile, an unlisted version or a non-Linux platform is unmeasured, and generation returns manual/unverified configuration with \`DESIGNER_MCP_CLIENT_VERSION_UNTESTED\`. The configuration CLI runs the out-of-session Doctor against a saved registration, while \`bwd_doctor\` reports only evidence available inside an already-running server. |

## Boundaries

These practices summarize current reviewed behavior and link the documents that define it; they add no runtime behavior, validation rule, install route, or support promise.
`,
  }),
  authored({
    id: 'examples', kind: 'subject', title: 'Workflow Designer examples',
    indexClass: 'example-document',
    nonCodingPath: { status: 'outside' },
    audience: ['Workflow Designer integrators, profile authors, and MCP client users'],
    prerequisites: ['What the Workflow Designer is'],
    summary: 'Catalogues the ten validated profile examples with their topics and prompt recipes, links the complete mount examples, and shows one example retrieval call.',
    relatedTopicIds: ['onboarding', 'customization', 'node-rules', 'connectivity', 'inline-content'],
    sources: [
      api('@beehexa/workflow-designer-docs: canonicalProfileExamples'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade'),
      api('@beehexa/workflow-designer-vue: VueWorkflowRenderer'),
      api('@beehexa/workflow-designer-react: ReactWorkflowRenderer'),
      api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer'),
      behavior('bwd://docs/mcp-contract-surface'),
    ],
    limitations: [
      'The validated examples are Designer Profile data, not runnable sample applications; the complete mount examples run only from the source checkout described in [Install and distribution](bwd://docs/install-and-distribution).',
    ],
    content: `# Workflow Designer examples

This page catalogues the validated profile examples and the complete mount examples and shows one retrieval call. It links each example to the document that defines it rather than copying its source.

## Validated profile examples

Each row is one entry of \`canonicalProfileExamples\`, in source order. Read the linked example document for the full validated record. The prompt recipes column lists every MCP prompt whose recipe uses that example.

| ID | Title | Document | Topics | Prompt recipes |
| --- | --- | --- | --- | --- |
| \`connectivity\` | Endpoint-aware connectivity | [\`bwd://example/connectivity\`](bwd://example/connectivity) | [\`onboarding\`](bwd://topic/onboarding), [\`connectivity\`](bwd://topic/connectivity) | [\`bwd_recipe_connectivity\`](bwd://prompt/bwd_recipe_connectivity) |
| \`inline-content\` | Portable inline-content keys | [\`bwd://example/inline-content\`](bwd://example/inline-content) | [\`onboarding\`](bwd://topic/onboarding), [\`inline-content\`](bwd://topic/inline-content) | [\`bwd_recipe_content_template\`](bwd://prompt/bwd_recipe_content_template) |
| \`node-rules\` | Deterministic node rules | [\`bwd://example/node-rules\`](bwd://example/node-rules) | [\`onboarding\`](bwd://topic/onboarding), [\`node-rules\`](bwd://topic/node-rules) | [\`bwd_recipe_node_template\`](bwd://prompt/bwd_recipe_node_template) |
| \`starter-profile\` | Safe starter profile | [\`bwd://example/starter-profile\`](bwd://example/starter-profile) | [\`onboarding\`](bwd://topic/onboarding) | [\`bwd_onboarding\`](bwd://prompt/bwd_onboarding) |
| \`tokens-and-shape\` | Theme tokens and shape | [\`bwd://example/tokens-and-shape\`](bwd://example/tokens-and-shape) | [\`onboarding\`](bwd://topic/onboarding), [\`customization\`](bwd://topic/customization) | [\`bwd_recipe_semantic_tokens\`](bwd://prompt/bwd_recipe_semantic_tokens) |
| \`theme\` | Safe theme inheritance | [\`bwd://example/theme\`](bwd://example/theme) | [\`onboarding\`](bwd://topic/onboarding), [\`customization\`](bwd://topic/customization) | [\`bwd_recipe_theme\`](bwd://prompt/bwd_recipe_theme) |
| \`layout\` | Portable canvas layout | [\`bwd://example/layout\`](bwd://example/layout) | [\`onboarding\`](bwd://topic/onboarding), [\`customization\`](bwd://topic/customization) | [\`bwd_recipe_layout\`](bwd://prompt/bwd_recipe_layout) |
| \`semantic-tokens\` | Published semantic tokens | [\`bwd://example/semantic-tokens\`](bwd://example/semantic-tokens) | [\`onboarding\`](bwd://topic/onboarding), [\`customization\`](bwd://topic/customization) | [\`bwd_recipe_semantic_tokens\`](bwd://prompt/bwd_recipe_semantic_tokens) |
| \`node-template\` | Reusable node template | [\`bwd://example/node-template\`](bwd://example/node-template) | [\`onboarding\`](bwd://topic/onboarding), [\`node-rules\`](bwd://topic/node-rules) | [\`bwd_recipe_node_template\`](bwd://prompt/bwd_recipe_node_template) |
| \`diagnostic-fix\` | Corrected connectivity precedence | [\`bwd://example/diagnostic-fix\`](bwd://example/diagnostic-fix) | [\`onboarding\`](bwd://topic/onboarding), [\`connectivity\`](bwd://topic/connectivity) | [\`bwd_recipe_diagnostic_fix\`](bwd://prompt/bwd_recipe_diagnostic_fix) |

## Complete mount examples

Each linked chapter contains one complete browser entry; this page links them rather than copying their code.

| Example | Document |
| --- | --- |
| First read-only rendering of \`starter-profile\` with \`createVanillaWorkflowRenderer\` | [Quickstart — first workflow rendering](bwd://docs/quickstart) |
| Vue mount with \`VueWorkflowRenderer\` | [Embedding in Vue](bwd://docs/embedding-vue) |
| React mount with \`ReactWorkflowRenderer\` | [Embedding in React](bwd://docs/embedding-react) |
| Vanilla DOM mount with \`createVanillaWorkflowRenderer\` | [Embedding with vanilla DOM](bwd://docs/embedding-vanilla) |

## Retrieval snippet

An MCP client retrieves one validated example by sending these \`tools/call\` params. The \`bwd_generate_example\` tool and the \`starter-profile\` example are listed in [Current MCP contract surface](bwd://docs/mcp-contract-surface).

\`\`\`json
{
  "name": "bwd_generate_example",
  "arguments": {
    "exampleId": "starter-profile"
  }
}
\`\`\`

The tool result is one text content part holding a JSON envelope whose \`data\` field is the example record. [\`bwd://example/starter-profile\`](bwd://example/starter-profile) serves the same example as a Markdown document through \`resources/read\`.

## Profile example aggregate

[\`bwd://examples/profiles\`](bwd://examples/profiles) returns every validated example as one JSON resource. The same records are exported from \`@beehexa/workflow-designer-docs\` as \`canonicalProfileExamples\`.

## Boundaries

The validated examples are Designer Profile data, not runnable sample applications; the complete mount examples run only from the source checkout described in [Install and distribution](bwd://docs/install-and-distribution).
`,
  }),
  authored({
    id: 'use-cases', kind: 'subject', title: 'Workflow Designer use cases',
    indexClass: 'use-case',
    nonCodingPath: { status: 'outside' },
    audience: ['People evaluating what the current Workflow Designer can do'],
    prerequisites: ['What the Workflow Designer is'],
    summary: 'Maps eight current use cases to their reviewed starting route, packages, APIs, commands, related examples, and current limitation.',
    relatedTopicIds: ['onboarding', 'host-integration', 'customization', 'playground', 'node-rules', 'connectivity', 'inline-content'],
    sources: [
      behavior('bwd://docs/install-and-distribution'),
      api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade'),
      api('@beehexa/workflow-designer-vue: VueWorkflowRenderer'),
      api('@beehexa/workflow-designer-react: ReactWorkflowRenderer'),
      api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer'),
      api('@beehexa/workflow-designer-profile: DesignerProfile'),
      schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA'),
      behavior('bwd://docs/global-styling'),
      behavior('bwd://docs/designer-profile-contract'),
      behavior('bwd://guidelines'),
      manifest('@beehexa/workflow-designer-vscode package manifest'),
      behavior('bwd://docs/vscode-intellisense-mcp'),
      api('@beehexa/workflow-designer-playground: createPlaygroundSession, mountPlaygroundWorkspace'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      behavior('bwd://docs/mcp-contract-surface'),
      api('@beehexa/workflow-designer-profile: DESIGNER_DIAGNOSTIC_CATALOG, DESIGNER_DIAGNOSTIC_CATALOG_VERSION'),
      api('@beehexa/workflow-designer-docs: compileTopicDocuments, canonicalTopicDocuments'),
      api('@beehexa/workflow-designer-docs: canonicalProfileExamples'),
    ],
    limitations: [
      'Each use case starts from a reviewed current route; registry and Marketplace installation are unavailable, and measured MCP routes and manual/unverified guidance are distinguished.',
    ],
    content: `# Workflow Designer use cases

Each use case starts from a reviewed current route, names the packages, APIs, commands, or MCP surfaces it uses, links related validated examples, and states the limitation that applies today.

## Use cases

| Use case | Goal | Start here | Uses | Related examples | Current limitation |
| --- | --- | --- | --- | --- | --- |
| Embed a workflow diagram in a web app | Render a compiled workflow scene in a Vue, React, or vanilla DOM host | [Install and distribution](bwd://docs/install-and-distribution); [Embedding in Vue](bwd://docs/embedding-vue); [Embedding in React](bwd://docs/embedding-react); [Embedding with vanilla DOM](bwd://docs/embedding-vanilla) | \`compile\` and \`createWorkflowDesignerFacade\` from \`@beehexa/workflow-designer-core\`; \`VueWorkflowRenderer\`; \`ReactWorkflowRenderer\`; \`createVanillaWorkflowRenderer\` | [\`starter-profile\`](bwd://example/starter-profile); [\`inline-content\`](bwd://example/inline-content) | Applications developed inside the source checkout can use the source-built workspaces after the immutable install and complete workspace build; registry acquisition of the packages is unproved. |
| Share one visual policy across workflows | Apply the same themes, tokens, and shapes to every workflow a host renders | [Designing global styles for nodes and arrows](bwd://docs/global-styling); [The Designer Profile contract](bwd://docs/designer-profile-contract) | \`DesignerProfile\`; \`DESIGNER_PROFILE_JSON_SCHEMA\`; \`themes.<themeId>.tokens\`; \`themes.<themeId>.styles.<region>.<property>\` | [\`theme\`](bwd://example/theme); [\`semantic-tokens\`](bwd://example/semantic-tokens); [\`tokens-and-shape\`](bwd://example/tokens-and-shape) | The \`minimap\`, \`controls\`, \`diagnosticWarning\`, and \`diagnosticConflict\` regions are non-projecting and emit \`DESIGNER_THEME_STYLE_NOT_PROJECTED\` when authored, and top-level \`DesignerProfile.tokens\` has no current renderer stage. |
| Style nodes by rule and template | Classify each node with ordered rules and draw it with a declared shape and content | [The Designer Profile contract](bwd://docs/designer-profile-contract); [Overriding styles and content](bwd://docs/styles-and-content-overrides) | \`nodeRules\`; \`shapes\`; \`shapeId\`; \`contentKey\` | [\`node-rules\`](bwd://example/node-rules); [\`node-template\`](bwd://example/node-template); [\`inline-content\`](bwd://example/inline-content) | A rule's \`styleKey\` is validated and carried for host use, but Core and the adapters do not consume it as styling; no profile-driven per-node theme-region style stage exists. |
| Make connections readable | Choose path, stroke, marker, and handle appearance for each connection by its endpoints | [The Designer Profile contract](bwd://docs/designer-profile-contract); [Designing global styles for nodes and arrows](bwd://docs/global-styling) | \`connectivityRules\`; \`sourceShapeId\`; \`targetShapeId\`; [\`bwd_trace_connectivity\`](bwd://tool/bwd_trace_connectivity) | [\`connectivity\`](bwd://example/connectivity); [\`diagnostic-fix\`](bwd://example/diagnostic-fix) | \`connectivityKey\` is validated and carried for host use, but connectivity rules do not select on it; a selector matches only \`sourceShapeId\` and \`targetShapeId\`. |
| Author and validate profiles in VS Code | Edit \`designer.yaml\` with schema-backed completion and validate it before previewing | [Install and distribution](bwd://docs/install-and-distribution); [The VS Code extension, IntelliSense, and MCP](bwd://docs/vscode-intellisense-mcp); [The Designer Profile contract](bwd://docs/designer-profile-contract) | \`beehexa.workflowDesigner.installIntellisensePack\`; \`beehexa.workflowDesigner.validateProfile\`; \`bwd://schema/designer-profile\` | [\`starter-profile\`](bwd://example/starter-profile) | Standalone rule and theme files do not receive the same schema guidance as the main profile file, and the extension is installed only from the VSIX built from the source checkout. |
| Preview a profile in the playground | View the opened profile folder's sample workflows in a browser view | [The playground](bwd://docs/playground); [The VS Code extension, IntelliSense, and MCP](bwd://docs/vscode-intellisense-mcp) | \`beehexa.workflowDesigner.openProfileFolder\`; \`beehexa.workflowDesigner.startPlayground\`; \`beehexa.workflowDesigner.openPlayground\`; \`beehexa.workflowDesigner.stopPlayground\`; \`beehexa.workflowDesigner.canRunProcesses\` | [\`starter-profile\`](bwd://example/starter-profile) | The shipped app uses one Vanilla renderer and requires an opened folder with a valid profile and at least one valid sample; the playground commands are gated by \`beehexa.workflowDesigner.canRunProcesses\`, so a browser extension host cannot run them; renderer modes, parity sessions, and workspace destinations are \`@beehexa/workflow-designer-playground\` library capabilities, not app features. |
| Let an AI client answer from the MCP knowledge base | Ground answers in the counted index, canonical topics, validated examples, and prompt recipes | [The VS Code extension, IntelliSense, and MCP](bwd://docs/vscode-intellisense-mcp) | [\`bwd://index\`](bwd://index); \`resources/read\`; [\`bwd_onboarding\`](bwd://prompt/bwd_onboarding); [\`bwd_generate_example\`](bwd://tool/bwd_generate_example); \`beehexa.workflowDesigner.registerMcp\`; \`beehexa.workflowDesigner.runMcpDoctor\`; [\`bwd_doctor\`](bwd://tool/bwd_doctor); the tools and prompts are listed in [Current MCP contract surface](bwd://docs/mcp-contract-surface) | [\`starter-profile\`](bwd://example/starter-profile) | The start chapter's Client limitations before you install section distinguishes measured routes from manual/unverified guidance; for a supported client, an unlisted version or platform is unmeasured, and generation returns manual/unverified configuration with \`DESIGNER_MCP_CLIENT_VERSION_UNTESTED\`. |
| Diagnose and fix a profile error | Map a diagnostic code to its cause and the change that resolves it | [Troubleshooting](bwd://docs/troubleshooting) | [\`bwd_validate_profile\`](bwd://tool/bwd_validate_profile); [\`bwd_explain\`](bwd://tool/bwd_explain); [\`bwd_lookup\`](bwd://tool/bwd_lookup); [\`bwd_recipe_diagnostic_fix\`](bwd://prompt/bwd_recipe_diagnostic_fix) | [\`diagnostic-fix\`](bwd://example/diagnostic-fix) | \`bwd_validate_profile\` takes profile YAML as text and validates it without activation; none of the listed tools or prompts edits the profile file, so the change is made in \`designer.yaml\` and validated again. |

## Boundaries

Each use case starts from a reviewed current route; registry and Marketplace installation are unavailable, and measured MCP routes and manual/unverified guidance are distinguished.
`,
  }),
  authored({
    id: 'glossary', kind: 'glossary', title: 'Glossary',
    nonCodingPath: { status: 'outside' },
    audience: ['All Workflow Designer consumers'], prerequisites: [],
    summary: 'Defines the core terms used consistently across profiles, compilation, renderers, tooling, and diagnostics.',
    relatedTopicIds: ['onboarding', 'customization', 'host-integration'],
    sources: [
      api('@beehexa/workflow-designer-profile public types'),
      api('@beehexa/workflow-designer-core public types'),
      api('@beehexa/workflow-designer-model: WorkflowDesign, WorkflowDefinition'),
      api('@beehexa/workflow-designer-vscode: WorkflowDesignerReleaseCohort'),
      api('@beehexa/workflow-designer-playground: PlaygroundParityCorpusCase'),
      api('@beehexa/workflow-designer-docs: TopicDocument'),
    ],
    limitations: ['Terms describe current public contracts and do not assign guarantees beyond installed type declarations.'],
    content: '# Glossary\n',
  }),
] as const;

export const createConsumerDiagnosticReferenceRepresentation = (
  topicDocuments: readonly TopicDocument[],
) => createDiagnosticReferenceRepresentation({
  hostCommandCodes: HOST_COMMAND_CODES,
  topicDocuments,
});

export const createConsumerTroubleshootingRepresentation = (
  topicDocuments: readonly TopicDocument[],
): TroubleshootingRepresentation => createTroubleshootingRepresentation(
  createConsumerDiagnosticReferenceRepresentation(topicDocuments),
  topicDocuments,
);

export const assertTroubleshootingRepresentation = (
  value: TroubleshootingRepresentation,
  topicDocuments: readonly TopicDocument[],
): void => assertTroubleshootingSemanticRepresentation(
  value,
  createConsumerDiagnosticReferenceRepresentation(topicDocuments),
  topicDocuments,
);

const troubleshootingDocument = (
  topicDocuments: readonly TopicDocument[],
  representation: TroubleshootingRepresentation,
): AuthoredConsumerDocument => {
  const sources = new Map<string, ReviewSource>();
  for (const authority of representation.entries.flatMap(entry => entry.authorities)) {
    sources.set(`${authority.kind}\0${authority.locator}`, authority);
  }
  sources.set(
    'implemented-behavior\0bwd://catalog/diagnostics',
    behavior('bwd://catalog/diagnostics'),
  );
  sources.set(
    'implemented-behavior\0bwd://docs/diagnostics-reference',
    behavior('bwd://docs/diagnostics-reference'),
  );
  sources.set(
    'public-api\0@beehexa/workflow-designer-docs: createConsumerTroubleshootingRepresentation, assertTroubleshootingRepresentation, renderTroubleshootingContent',
    api('@beehexa/workflow-designer-docs: createConsumerTroubleshootingRepresentation, assertTroubleshootingRepresentation, renderTroubleshootingContent'),
  );
  sources.set(
    'implemented-behavior\0bwd://docs/troubleshooting',
    behavior('bwd://docs/troubleshooting'),
  );
  return authored({
    id: TROUBLESHOOTING_DOCUMENT_ID,
    nonCodingPath: { status: 'outside' },
    kind: 'subject',
    title: 'Troubleshooting',
    audience: ['All Workflow Designer consumers'],
    prerequisites: ['A diagnostic code, Guidelines topic, or visible failure symptom'],
    summary: 'Resolve catalogue diagnostics and named non-code failures through one code, topic, and symptom representation.',
    relatedTopicIds: topicDocuments.map(document => document.id),
    sources: [...sources.values()],
    limitations: ['Diagnostics avoid machine-local details; host logs may be needed to locate an environmental failure.'],
    content: renderTroubleshootingContent(representation),
  });
};

const generatedDocuments = (topicDocuments: readonly TopicDocument[]): readonly AuthoredConsumerDocument[] => [
  authored({
    id: 'authoring-vocabulary-reference', kind: 'generated-reference', title: 'Authoring vocabulary reference',
    nonCodingPath: { status: 'outside' },
    audience: ['Profile authors and tool builders'], prerequisites: ['The Designer Profile contract'],
    summary: 'Generated closed lists for tokens, style regions and properties, rule fields, content slots, and precedence.',
    relatedTopicIds: ['customization', 'node-rules', 'inline-content'],
    sources: [
      api('@beehexa/workflow-designer-profile vocabulary constants'),
      api('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_AUTHORING_VOCABULARY'),
      api('@beehexa/workflow-designer-core content constants'),
      api('@beehexa/workflow-designer-react: ReactWorkflowContentRegistration'),
      api('@beehexa/workflow-designer-vue: VueWorkflowContentRegistration'),
      api('@beehexa/workflow-designer-vanilla: VanillaWorkflowContentRegistration'),
      api('@beehexa/workflow-designer-docs: assertAuthoringVocabularyProjection'),
      schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA'),
      schema('bwd://schema/designer-profile'),
    ],
    limitations: ['Generation proves consistency with the current constants; it does not prove that every valid style is projected by every adapter.'],
    content: renderAuthoringVocabularyContent(consumerAuthoringVocabulary),
  }),
  authored({
    id: 'diagnostics-reference', kind: 'generated-reference', title: 'Diagnostics reference',
    nonCodingPath: { status: 'outside' },
    audience: ['Consumers resolving validation, compilation, rendering, storage, or host failures'],
    prerequisites: ['A diagnostic code'],
    summary: 'Generated versioned catalogue grouped by all canonical topics, with plain-language meanings and stable direct code links.',
    relatedTopicIds: topicDocuments.map(document => document.id),
    sources: [
      api('@beehexa/workflow-designer-profile: DESIGNER_DIAGNOSTIC_CATALOG, DESIGNER_DIAGNOSTIC_CATALOG_VERSION'),
      api('@beehexa/workflow-designer-docs: DESIGNER_DIAGNOSTIC_PLAIN_LANGUAGE'),
      api('@beehexa/workflow-designer-docs: compileTopicDocuments, canonicalTopicDocuments'),
      api('@beehexa/workflow-designer-docs: createDiagnosticReferenceRepresentation, renderDiagnosticReferenceContent'),
      api('@beehexa/workflow-designer-docs: troubleshootingCodeDirectLink'),
      api('@beehexa/workflow-designer-docs: assertDiagnosticCatalogEvolution'),
      behavior('bwd://catalog/diagnostics'),
      behavior('bwd://docs/diagnostics-reference'),
      behavior('bwd://docs/troubleshooting'),
      publicSource('bwd://docs/diagnostics-reference'),
    ],
    limitations: ['Safe explanations omit machine-local data and may require host-local logs for environmental detail.'],
    content: renderDiagnosticReferenceContent(
      createConsumerDiagnosticReferenceRepresentation(topicDocuments),
    ),
  }),
];

const retainedClaim = (
  id: string,
  line: number,
  claimClass: ConsumerDocumentationClaimClass,
  statement: string,
  authorities: readonly ReviewSource[],
): ConsumerDocumentationClaimReview => ({
  id,
  line,
  claimClass,
  statement,
  disposition: 'supported',
  authorities,
});

const retainedLimitation = (
  line: number,
  limitation: string,
  authorities: readonly ReviewSource[],
  id = 'published-limitation',
): ConsumerDocumentationClaimReview => ({
  id,
  line,
  claimClass: 'limitation',
  statement: limitation,
  disposition: 'limitation',
  authorities,
  limitation,
});

const RETAINED_DOCUMENT_IDS = Object.freeze([
  'overview',
  'rationale',
  'install-and-distribution',
  'quickstart',
  'designer-profile-contract',
  'global-styling',
  'styles-and-content-overrides',
  'embedding-vue',
  'embedding-react',
  'embedding-vanilla',
  'playground',
  'package-selection-reference',
  'vscode-intellisense-mcp',
  'mcp-contract-surface',
  'best-practices',
  'examples',
  'use-cases',
  'troubleshooting',
  'glossary',
  'authoring-vocabulary-reference',
  'diagnostics-reference',
] as const);

type RetainedDocumentId = typeof RETAINED_DOCUMENT_IDS[number];

export const assertConsumerDocumentationNonCodingPath = (
  entries: readonly ConsumerDocumentManifestEntry[],
): void => {
  const seenIds = new Set<string>();
  const included: Array<{ readonly id: string; readonly step: number }> = [];

  for (const [index, entry] of entries.entries()) {
    if (!RETAINED_DOCUMENT_IDS.some(expectedId => expectedId === entry.id)) {
      throw new TypeError(`Unknown non-coding path document ${entry.id}.`);
    }
    if (seenIds.has(entry.id)) {
      throw new TypeError(`Duplicate non-coding path document ${entry.id}.`);
    }
    seenIds.add(entry.id);
    if (entry.id !== RETAINED_DOCUMENT_IDS[index]) {
      throw new TypeError(`Non-coding path document ${entry.id} is out of manifest order.`);
    }

    const membership: unknown = 'nonCodingPath' in entry
      ? entry.nonCodingPath
      : undefined;
    if (typeof membership !== 'object' || membership === null) {
      throw new TypeError(`Consumer document ${entry.id} has no non-coding path classification.`);
    }
    const status = 'status' in membership ? membership.status : undefined;
    const step = 'step' in membership ? membership.step : undefined;
    if (status === 'outside') {
      if (Object.hasOwn(membership, 'step')) {
        throw new TypeError(`Outside non-coding path document ${entry.id} cannot have a step.`);
      }
      continue;
    }
    if (status !== 'included'
      || typeof step !== 'number'
      || !Number.isInteger(step)
      || step < 1) {
      throw new TypeError(`Consumer document ${entry.id} has an invalid non-coding path classification.`);
    }
    if (included.some(member => member.step === step)) {
      throw new TypeError(
        `Consumer document ${entry.id} duplicates non-coding path step ${step}.`,
      );
    }
    included.push({ id: entry.id, step });
  }

  for (const expectedId of RETAINED_DOCUMENT_IDS) {
    if (!seenIds.has(expectedId)) {
      throw new TypeError(`Non-coding path classification is missing document ${expectedId}.`);
    }
  }

  included.sort((left, right) => left.step - right.step);
  if (included.length !== 4) {
    throw new TypeError(
      `Consumer document ${included[4]?.id ?? included[0]?.id ?? RETAINED_DOCUMENT_IDS[0]} makes the non-coding path contain ${included.length} steps instead of 4.`,
    );
  }
  for (const [index, member] of included.entries()) {
    if (member.step !== index + 1) {
      throw new TypeError(
        `Consumer document ${member.id} makes the non-coding path steps duplicate or non-contiguous.`,
      );
    }
  }
};


const RETAINED_REVIEW_BY_DOCUMENT_ID: Readonly<
  Partial<Record<RetainedDocumentId, ConsumerDocumentationDocumentReview>>
> = deepFreeze({
  overview: {
    documentId: 'overview',
    reviewedRevision: RETAINED_REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:5823cccc',
    claims: [
      retainedClaim('workflow-definition-semantics', 13, 'api', 'WorkflowDefinition owns workflow semantics in `@beehexa/workflow-designer-model`.', [api('@beehexa/workflow-designer-model: WorkflowDefinition')]),
      retainedClaim('workflow-design-presentation', 13, 'api', 'WorkflowDesign owns per-workflow presentation in `@beehexa/workflow-designer-model`.', [api('@beehexa/workflow-designer-model: WorkflowDesign')]),
      retainedClaim('designer-profile-policy', 13, 'api', 'DesignerProfile owns portable visual policy in `@beehexa/workflow-designer-profile`.', [api('@beehexa/workflow-designer-profile: DesignerProfile')]),
      retainedClaim('renderer-neutral-scene', 15, 'api', 'The public `compile` function in `@beehexa/workflow-designer-core` turns those inputs into a renderer-neutral scene.', [api('@beehexa/workflow-designer-core: compile')]),
      retainedClaim('presentation-adapters', 15, 'api', '`VueWorkflowRenderer` in `@beehexa/workflow-designer-vue`, `ReactWorkflowRenderer` in `@beehexa/workflow-designer-react`, and `createVanillaWorkflowRenderer` in `@beehexa/workflow-designer-vanilla` present that scene without changing any state contract.', [api('@beehexa/workflow-designer-vue: VueWorkflowRenderer'), api('@beehexa/workflow-designer-react: ReactWorkflowRenderer'), api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer')]),
      retainedLimitation(45, 'The packages provide integration building blocks; they do not provide a hosted workflow service.', [api('@beehexa/workflow-designer-core: compile'), api('@beehexa/workflow-designer-profile: DesignerProfile')]),
    ],
    examples: [],
  },
  rationale: {
    documentId: 'rationale',
    reviewedRevision: RETAINED_REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:85acbf8a',
    claims: [
      retainedClaim('shared-profile-policy', 3, 'api', 'centralizes that portable visual policy', [api('@beehexa/workflow-designer-profile: DesignerProfile')]),
      retainedClaim('workflow-definition-separation', 3, 'api', '`WorkflowDefinition` in `@beehexa/workflow-designer-model` retains workflow semantics', [api('@beehexa/workflow-designer-model: WorkflowDefinition')]),
      retainedClaim('workflow-design-separation', 3, 'api', '`WorkflowDesign` in `@beehexa/workflow-designer-model` retains per-workflow presentation.', [api('@beehexa/workflow-designer-model: WorkflowDesign')]),
      retainedClaim('compiled-profile-separation', 5, 'api', '`CompiledDesignerProfile` in `@beehexa/workflow-designer-profile` owns validated visual policy', [api('@beehexa/workflow-designer-profile: CompiledDesignerProfile')]),
      retainedClaim('shared-renderer-scene', 5, 'api', '`WorkflowRendererScene` in `@beehexa/workflow-designer-core` owns deterministic scene output.', [api('@beehexa/workflow-designer-core: WorkflowRendererScene')]),
      retainedLimitation(7, 'Visual parity still depends on using compatible package versions and supported adapter features.', [api('@beehexa/workflow-designer-core: WorkflowRendererScene'), api('@beehexa/workflow-designer-profile: CompiledDesignerProfile')]),
    ],
    examples: [],
  },
  'install-and-distribution': {
    documentId: 'install-and-distribution',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:0810f40b',
    claims: [
      retainedClaim('checkout-prerequisites', 15, 'package', 'Run this complete sequence from `<repository-root>` with Node `>=22.13`, Corepack available, an installed VS Code `^1.90.0` whose `code` CLI is on `PATH`, and `redhat.vscode-yaml >=1.22.0` already installed in that VS Code host.', [behavior('bwd://docs/install-and-distribution'), manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/vscode-intellisense-mcp')]),
      retainedClaim('extension-identity', 15, 'package', 'The dedicated extension is `beehexa-corp.workflow-designer-vscode@2608.20.17`, runs as a `workspace` extension, and requires that YAML support.', [manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/vscode-intellisense-mcp')]),
      retainedClaim('immutable-install', 18, 'command', 'corepack yarn install --immutable', [behavior('bwd://docs/install-and-distribution')]),
      retainedClaim('workspace-build', 19, 'command', 'corepack yarn build:packages', [behavior('bwd://docs/install-and-distribution')]),
      retainedClaim('vsix-package', 20, 'command', 'corepack yarn workspace @beehexa/workflow-designer-vscode package:vsix', [manifest('@beehexa/workflow-designer-vscode package manifest')]),
      retainedClaim('vsix-install', 21, 'command', 'code --install-extension <generated-vsix> --force', [manifest('@beehexa/workflow-designer-vscode package manifest')]),
      retainedClaim('pinned-yarn', 24, 'command', 'The repository\'s `packageManager` field pins Yarn `4.18.0`, and Corepack selects it for every build command.', [behavior('bwd://docs/install-and-distribution')]),
      retainedClaim('mcp-corrected-route', 26, 'command', 'do not configure a stale bare Node descriptor aimed at an arbitrary stdio script', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('complete-designer-namespace', 30, 'package', 'Registry resolution is unavailable and unproved for `@beehexa/workflow-designer-model`, `@beehexa/workflow-designer-profile`, `@beehexa/workflow-designer-core`, `@beehexa/workflow-designer-react`, `@beehexa/workflow-designer-vue`, `@beehexa/workflow-designer-vanilla`, `@beehexa/workflow-designer-playground`, `@beehexa/workflow-designer-docs`, `@beehexa/workflow-designer-intellisense`, `@beehexa/workflow-designer-mcp`, and `@beehexa/workflow-designer-sources`.', [manifest('@beehexa/workflow-designer-model package manifest'), manifest('@beehexa/workflow-designer-profile package manifest'), manifest('@beehexa/workflow-designer-core package manifest'), manifest('@beehexa/workflow-designer-react package manifest'), manifest('@beehexa/workflow-designer-vue package manifest'), manifest('@beehexa/workflow-designer-vanilla package manifest'), manifest('@beehexa/workflow-designer-playground package manifest'), manifest('@beehexa/workflow-designer-docs package manifest'), manifest('@beehexa/workflow-designer-intellisense package manifest'), manifest('@beehexa/workflow-designer-mcp package manifest'), manifest('@beehexa/workflow-designer-sources package manifest')]),
      retainedClaim('private-vscode-route', 32, 'package', '`@beehexa/workflow-designer-vscode` is private and is not a registry package.', [manifest('@beehexa/workflow-designer-vscode package manifest')]),
      retainedClaim('renderer-peers', 34, 'package', 'React requires `react ^19.0.0`, `react-dom ^19.0.0`, and `@xyflow/react ^12.11.6`. Vue requires `vue ^3.5.0` and `@vue-flow/core ^1.47.0`. Vanilla has no peer dependencies', [manifest('@beehexa/workflow-designer-react package manifest'), manifest('@beehexa/workflow-designer-vue package manifest'), manifest('@beehexa/workflow-designer-vanilla package manifest')]),
      retainedClaim('separate-hexasync-family', 36, 'package', '`@beehexa/hexasync-workflow-*`: that is a separate already-published product family, not a Workflow Designer install target.', [behavior('bwd://guidelines')]),
      retainedLimitation(38, 'Designer registry and Marketplace resolution is not proved at this reviewed commit; publication configuration is not availability evidence.', [behavior('bwd://docs/install-and-distribution'), manifest('@beehexa/workflow-designer-vscode package manifest')]),
    ],
    examples: [{ id: 'source-checkout-routes', line: 18, identifiers: [
      { name: 'corepack yarn install --immutable', line: 18, declaredBy: 'public-document', locator: 'bwd://docs/install-and-distribution' },
      { name: 'corepack yarn build:packages', line: 19, declaredBy: 'public-document', locator: 'bwd://docs/install-and-distribution' },
      { name: 'package:vsix', line: 20, declaredBy: 'public-document', locator: 'bwd://docs/install-and-distribution' },
      { name: '--force', line: 21, declaredBy: 'public-document', locator: 'bwd://docs/install-and-distribution' },
    ] }],
  },
  quickstart: {
    documentId: 'quickstart',
    reviewedRevision: RETAINED_REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:c675f947',
    claims: [
      retainedClaim('starter-profile-selection', 25, 'api', 'The complete browser entry selects the shipped `starter-profile` from `canonicalProfileExamples`.', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples')]),
      retainedClaim('awaited-compile-input', 51, 'api', 'The entry awaits `compile` with own profile, workflow, design, and registrations data.', [api('@beehexa/workflow-designer-core: compile, defineWorkflowDesign, createWorkflowDesignerFacade, defineWorkflowInteractionHandlers'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('vanilla-mount', 154, 'api', 'The entry mounts Vanilla into a standards-DOM host and verifies the renderer root before treating the mount as successful.', [api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer')]),
      retainedClaim('deterministic-disposal', 140, 'api', 'The exported idempotent disposer removes the lifecycle listener, renderer, facade, and host.', [api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer')]),
      retainedClaim('compile-diagnostics', 58, 'diagnostic', 'Compilation failures and recoverable diagnostics remain observable before the scene is read.', [api('@beehexa/workflow-designer-core: compile, defineWorkflowDesign, createWorkflowDesignerFacade, defineWorkflowInteractionHandlers'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('compile-trust-boundary', 173, 'diagnostic', 'Invalid design nodes own-data boundaries reject with TypeError without invoking accessors.', [api('@beehexa/workflow-designer-core: compile, defineWorkflowDesign, createWorkflowDesignerFacade, defineWorkflowInteractionHandlers'), behavior('bwd://docs/designer-profile-contract')]),
      retainedLimitation(3, 'The package family is not available through a reviewed registry route; this example runs from the source-checkout workspace after dependencies are installed and packages are built.', [publicSource('bwd://docs/install-and-distribution'), manifest('@beehexa/workflow-designer-docs package manifest'), manifest('@beehexa/workflow-designer-core package manifest'), manifest('@beehexa/workflow-designer-vanilla package manifest')], 'source-checkout-only'),
      retainedLimitation(179, 'The installed documentation and source-built runtime need no network fetch, but first dependency installation is not offline support.', [publicSource('bwd://docs/install-and-distribution'), manifest('@beehexa/workflow-designer-docs package manifest'), manifest('@beehexa/workflow-designer-core package manifest'), manifest('@beehexa/workflow-designer-vanilla package manifest')], 'offline-after-install'),
      retainedLimitation(179, 'This read-only first rendering does not teach editing, persistence, custom content, custom renderers, or profile vocabulary.', [api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer')], 'read-only-scope'),
    ],
    examples: [{
      id: 'complete-vanilla-browser-entry',
      line: 11,
      identifiers: [
        { name: 'canonicalProfileExamples', line: 12, declaredBy: 'example', locator: '@beehexa/workflow-designer-docs: canonicalProfileExamples' },
        { name: 'compile', line: 14, declaredBy: 'example', locator: '@beehexa/workflow-designer-core: compile' },
        { name: 'createWorkflowDesignerFacade', line: 15, declaredBy: 'example', locator: '@beehexa/workflow-designer-core: createWorkflowDesignerFacade' },
        { name: 'createVanillaWorkflowRenderer', line: 21, declaredBy: 'example', locator: '@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer' },
      ],
    }],
  },
  'designer-profile-contract': {
    documentId: 'designer-profile-contract',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:037d8893',
    claims: [
      retainedClaim('schema-and-compiler', 13, 'schema-field', 'The package exports DesignerProfile, the profile schema version, JSON Schema, and compileDesignerProfile validation boundary.', [api('@beehexa/workflow-designer-profile: DesignerProfile'), schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA'), api('@beehexa/workflow-designer-profile: compileDesignerProfile')]),
      retainedClaim('profile-container', 17, 'schema-field', 'The canonical profile container has eleven members; ten are required and only fallbackContentKey is optional.', [api('@beehexa/workflow-designer-profile: DesignerProfile'), schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA'), schema('bwd://schema/designer-profile')]),
      retainedClaim('schema-definitions', 37, 'schema-field', 'The public and installed IntelliSense schemas contain the same nine internal definitions.', [schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA'), schema('bwd://schema/designer-profile')]),
      retainedClaim('profile-limits', 53, 'schema-field', 'Every frozen DESIGNER_PROFILE_LIMITS entry is published under its exact public key and value.', [api('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_LIMITS')]),
      retainedClaim('model-and-shape-ownership', 86, 'api', 'DesignerProfile, WorkflowDesign, and WorkflowDefinition retain distinct ownership.', [api('@beehexa/workflow-designer-profile: DesignerProfile'), api('@beehexa/workflow-designer-model: WorkflowDefinition, WorkflowDesign')]),
      retainedClaim('shape-catalog-and-declaration', 90, 'schema-field', 'The ordered ten-kind geometry catalog and closed shape declaration match the public contract and both schemas.', [api('@beehexa/workflow-designer-profile: DesignerShapeGeometryKind, DesignerShapeSizing, DESIGNER_SHAPE_GEOMETRY_KINDS, DESIGNER_SHAPE_DIMENSION_MIN, DESIGNER_SHAPE_DIMENSION_MAX'), schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA'), schema('bwd://schema/designer-profile')]),
      retainedClaim('shape-sizing-constraints', 132, 'diagnostic', 'Shape dimensions, relational constraints, equal-axis rules, and diagnostic distinctions match Profile validation.', [api('@beehexa/workflow-designer-profile: DesignerShapeGeometryKind, DesignerShapeSizing, DESIGNER_SHAPE_GEOMETRY_KINDS, DESIGNER_SHAPE_DIMENSION_MIN, DESIGNER_SHAPE_DIMENSION_MAX'), api('@beehexa/workflow-designer-profile: compileDesignerProfile')]),
      retainedClaim('shape-runtime-resolution', 134, 'default', 'Explicit fixed and resizable shapes follow documented Core size precedence, clamping, equal-axis, and resize-contract behavior.', [api('@beehexa/workflow-designer-core: resolveDesignerShape, constrainWorkflowRendererShapeSize')]),
      retainedClaim('node-rule-matcher', 158, 'schema-field', 'A simple matcher may normalize to zero valid predicates; valid predicates use SameValue matching and retained invalid predicates do not add specificity.', [api('@beehexa/workflow-designer-core: RuleInputSnapshot'), api('@beehexa/workflow-designer-profile: compileDesignerProfile'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('node-rule-result-and-fallback', 164, 'default', 'The result has one required and four optional strings, with default, applicable-invalid-rule, and failed-evaluation fallback behavior stated separately.', [schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA'), api('@beehexa/workflow-designer-profile: compileDesignerProfile'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('node-rule-precedence', 160, 'default', 'Node-rule winners use the complete published four-term precedence tuple and JSONata specificity zero.', [api('@beehexa/workflow-designer-profile: DESIGNER_NODE_RULE_PRECEDENCE, DESIGNER_CONNECTIVITY_RULE_PRECEDENCE'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('connectivity-precedence', 180, 'default', 'Connectivity rules select only resolved endpoints and use the complete published four-term precedence tuple.', [api('@beehexa/workflow-designer-profile: DESIGNER_NODE_RULE_PRECEDENCE, DESIGNER_CONNECTIVITY_RULE_PRECEDENCE'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('five-step-type-resolution', 136, 'default', 'Exactly five ordered stages connect the optional WorkflowStep contract through matching, classification, endpoint selection, and complete resolved appearance.', [api('@beehexa/workflow-designer-model: WorkflowStep, WorkflowDefinition'), api('@beehexa/workflow-designer-profile: DesignerNodeClassification, DESIGNER_NODE_RULE_MATCH_FIELDS'), api('@beehexa/workflow-designer-profile: DESIGNER_NODE_RULE_PRECEDENCE, DESIGNER_CONNECTIVITY_RULE_PRECEDENCE'), behavior('bwd://docs/designer-profile-contract'), behavior('bwd://guidelines')]),
      retainedClaim('open-classification-strings', 166, 'schema-field', 'Five open bounded classification strings share the non-empty valid-Unicode boundary, while field-specific whitespace and referential checks remain distinct.', [api('@beehexa/workflow-designer-profile: DesignerNodeClassification, DESIGNER_NODE_RULE_MATCH_FIELDS'), api('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_LIMITS'), behavior('bwd://docs/designer-profile-contract'), behavior('bwd://guidelines')]),
      retainedClaim('connectivity-appearance-vocabulary', 184, 'schema-field', 'Five public constants provide the exact ordered connectivity appearance vocabularies with counts 5, 4, 6, 3, and 5.', [api('@beehexa/workflow-designer-profile: DESIGNER_CONNECTIVITY_EDGE_PATHS, DESIGNER_CONNECTIVITY_STROKES, DESIGNER_CONNECTIVITY_MARKER_FORMS, DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS, DESIGNER_CONNECTIVITY_HANDLE_FORMS')]),
      retainedClaim('matched-connectivity-color', 194, 'default', 'Core carries one matched color and the built-in adapters apply it to edge, applicable marker channels, and both handles while marker width and opacity remain theme-controlled.', [behavior('bwd://docs/designer-profile-contract'), behavior('bwd://docs/global-styling'), behavior('bwd://guidelines'), behavior('bwd://docs/embedding-react'), behavior('bwd://docs/embedding-vue'), behavior('bwd://topic/host-integration')]),
      retainedClaim('canvas-profile-boundary', 270, 'schema-field', 'Canvas is required bounded canonical JSON that Profile key-sorts, detaches, freezes, and retains without interpreting layout semantics.', [api('@beehexa/workflow-designer-profile: DesignerProfile'), api('@beehexa/workflow-designer-profile: compileDesignerProfile'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('model-initial-layout-contract', 272, 'api', 'Model exposes explicit InitialLayoutRequest options, right/down baseline placement with saved-position restoration, and INVALID_LAYOUT_OPTIONS through InitialLayoutError.', [api('@beehexa/workflow-designer-model: computeInitialLayout, InitialLayoutDirection, InitialLayoutError, InitialLayoutRequest'), behavior('bwd://guidelines')]),
      retainedClaim('core-canvas-layout-boundary', 274, 'default', 'Current Core omits canvas, invokes right-directed layout with fixed options, and supplies scenes without canvas to all three built-in adapters.', [behavior('bwd://docs/designer-profile-contract'), behavior('bwd://guidelines'), behavior('bwd://docs/embedding-react'), behavior('bwd://docs/embedding-vue'), behavior('bwd://topic/host-integration')]),
      retainedClaim('yaml-import-identity', 278, 'api', 'YAML import preserves the prepared preview identity and activates it with activateDesignerProfileImport(current, preview).', [api('@beehexa/workflow-designer-profile: prepareDesignerProfileYamlImport, activateDesignerProfileImport, exportDesignerProfileYaml')]),
      retainedClaim('portable-safety-boundary', 280, 'api', 'Portable profiles exclude callbacks, DOM nodes, framework components, secrets, and machine-local paths; runtime implementations remain in host registrations.', [api('@beehexa/workflow-designer-profile: compileDesignerProfile')]),
      retainedClaim('profile-folder-layout', 282, 'default', 'The artifact layout separates canonical profile/sample members, recursively admitted opaque roots, and the implementation-private staging tree.', [behavior('bwd://topic/storage'), behavior('bwd://topic/storage'), behavior('bwd://topic/storage')]),
      retainedClaim('bundle-member-policy', 323, 'diagnostic', 'The exchange session accepts only the root profile and direct canonical sample members and rejects every other parsed member rather than dropping it.', [behavior('bwd://topic/storage'), behavior('bwd://topic/storage')]),
      retainedClaim('host-sample-projection', 325, 'diagnostic', 'Extension import and export refuse an unprojectable canonical sample with diagnostics rather than silently omitting it, and host JSON bytes remain valid YAML 1.2.', [behavior('bwd://docs/playground'), behavior('bwd://topic/storage'), behavior('bwd://topic/storage')]),
      retainedLimitation(278, 'Schema-closed fields, executable values, aliases, custom YAML tags, and values beyond published limits are rejected; unknown or non-scalar node-rule matcher fields are retained as invalidMatchers warnings.', [schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA'), api('@beehexa/workflow-designer-profile: compileDesignerProfile')]),
      retainedLimitation(315, 'Standalone files under rules/ and themes/ are opaque workspace members with no domain-aware producer, parser, validator, schema, declared root shape, or IntelliSense association.', [behavior('bwd://topic/storage'), behavior('bwd://docs/vscode-intellisense-mcp')], 'opaque-standalone-members'),
    ],
    examples: [],
  },
  'global-styling': {
    documentId: 'global-styling',
    reviewedRevision: RETAINED_REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:ed362ae9',
    claims: [
      retainedClaim('published-style-vocabulary', 5, 'schema-field', 'Theme tokens and region/property overlays use separate published paths and closed vocabularies.', [api('@beehexa/workflow-designer-profile: DESIGNER_THEME_STYLE_REGIONS'), api('@beehexa/workflow-designer-profile: DESIGNER_THEME_STYLE_PROPERTIES')]),
      retainedClaim('theme-inheritance', 11, 'default', 'Resolved themes are frozen root-to-leaf token and per-region/per-property merges.', [api('@beehexa/workflow-designer-profile: resolveDesignerTheme')]),
      retainedClaim('connectivity-style-resolution', 60, 'default', 'Connectivity selectors use published precedence before adapters translate resolved appearance.', [api('@beehexa/workflow-designer-profile: DESIGNER_THEME_STYLE_PROPERTIES'), api('@beehexa/workflow-designer-core: PROJECTED_THEME_STYLE_REGIONS')]),
      retainedLimitation(58, 'A valid authored region may produce a diagnostic when the current adapters do not project that property.', [api('@beehexa/workflow-designer-profile: DESIGNER_THEME_STYLE_REGIONS'), api('@beehexa/workflow-designer-profile: DESIGNER_THEME_STYLE_PROPERTIES')]),
    ],
    examples: [],
  },
  'styles-and-content-overrides': {
    documentId: 'styles-and-content-overrides',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:17129a12',
    claims: [
      retainedClaim('content-precedence', 5, 'default', 'Core selects the first defined content key in exact inline, custom, shape, and global precedence; delivery requires a resolved shape and selected keys do not retry lower candidates.', [api('@beehexa/workflow-designer-core: CONTENT_RESOLUTION_PRECEDENCE'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('content-slot-order', 29, 'schema-field', 'The published content slots are draw order; admitted full-content suppresses the seven structured slots while preserving the designer shell.', [api('@beehexa/workflow-designer-core: CONTENT_SLOT_ORDER'), behavior('@beehexa/workflow-designer-react: ReactWorkflowRenderer'), behavior('@beehexa/workflow-designer-vue: VueWorkflowRenderer'), behavior('@beehexa/workflow-designer-vanilla: VanillaWorkflowRenderer')]),
      retainedClaim('profile-style-boundary', 44, 'api', 'DesignerProfile has no per-node theme-region style override stage; rule-selected content, legacy presentation rules, and WorkflowDesign instance style remain distinct real APIs.', [schema('@beehexa/workflow-designer-profile: DesignerProfile'), api('@beehexa/workflow-designer-model: presentationRules'), api('@beehexa/workflow-designer-model: presentationEditing'), api('@beehexa/workflow-designer-model: WorkflowDesign.nodes[*].style'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('registration-trust-boundary', 50, 'diagnostic', 'Host content registrations are trusted unsandboxed executable code while designer-owned fallback display values remain text.', [behavior('@beehexa/workflow-designer-react: ReactWorkflowRenderer'), behavior('@beehexa/workflow-designer-vue: VueWorkflowRenderer'), behavior('@beehexa/workflow-designer-vanilla: VanillaWorkflowRenderer')]),
      retainedClaim('visual-resource-opt-in', 54, 'diagnostic', 'Hosts receive deny-by-default visual-candidate resolution only when they opt into the separate Model registry.', [api('@beehexa/workflow-designer-model: bootstrapVisualResourceRegistry')]),
      retainedLimitation(50, 'Runtime components must be registered in host code and are not portable profile values.', [api('@beehexa/workflow-designer-core: CONTENT_RESOLUTION_PRECEDENCE'), api('@beehexa/workflow-designer-core: CONTENT_SLOT_ORDER'), behavior('@beehexa/workflow-designer-react: ReactWorkflowRenderer'), behavior('@beehexa/workflow-designer-vue: VueWorkflowRenderer'), behavior('@beehexa/workflow-designer-vanilla: VanillaWorkflowRenderer')]),
    ],
    examples: [],
  },
  'embedding-vue': {
    documentId: 'embedding-vue',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:62edae93',
    claims: [
      retainedClaim('vue-source-route', 3, 'package', 'Use Node `>=22.13`, run `corepack yarn install --immutable` and `corepack yarn build:packages` at the repository root', [publicSource('bwd://docs/install-and-distribution'), publicSource('bwd://docs/embedding-vue')]),
      retainedClaim('vue-peer-contract', 7, 'package', '`vue` — exact supported peer range `^3.5.0`.', [manifest('@beehexa/workflow-designer-vue peerDependencies')]),
      retainedClaim('vue-awaited-compilation', 100, 'api', 'const firstCompilation = await compile({ profile, workflow, design, registrations });', [api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade, defineWorkflowDesign, defineWorkflowInteractionHandlers'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('vue-content-contract', 112, 'api', 'const content: VueWorkflowContentRegistry = {', [api('@beehexa/workflow-designer-vue: VueWorkflowRenderer, VueWorkflowContentRegistry, VueWorkflowRendererExpose'), behavior('bwd://docs/embedding-vue')]),
      retainedClaim('vue-renderer-contract', 168, 'api', 'setup: () => () => h(VueWorkflowRenderer, {', [api('@beehexa/workflow-designer-vue: VueWorkflowRenderer, VueWorkflowContentRegistry, VueWorkflowRendererExpose'), behavior('bwd://docs/embedding-vue')]),
      retainedClaim('vue-controlled-recompile', 153, 'api', 'const recompiled = await compile({ profile, workflow, design: candidate, registrations });', [api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade, defineWorkflowDesign, defineWorkflowInteractionHandlers'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('vue-deterministic-cleanup', 207, 'api', 'export const disposeVueDesigner = (): void => {', [api('@beehexa/workflow-designer-vue: VueWorkflowRenderer, VueWorkflowContentRegistry, VueWorkflowRendererExpose')]),
      retainedLimitation(3, 'External registry/package acquisition for the Workflow Designer packages is unproved and is not claimed here.', [publicSource('bwd://docs/install-and-distribution'), manifest('@beehexa/workflow-designer-vue peerDependencies')], 'source-checkout-only'),
    ],
    examples: [{
      id: 'complete-vue-browser-entry',
      line: 12,
      identifiers: [
        { name: 'compile', line: 18, declaredBy: 'example', locator: '@beehexa/workflow-designer-core: compile' },
        { name: 'createWorkflowDesignerFacade', line: 19, declaredBy: 'example', locator: '@beehexa/workflow-designer-core: createWorkflowDesignerFacade' },
        { name: 'VueWorkflowRenderer', line: 30, declaredBy: 'example', locator: '@beehexa/workflow-designer-vue: VueWorkflowRenderer' },
        { name: 'VueWorkflowContentRegistry', line: 31, declaredBy: 'example', locator: '@beehexa/workflow-designer-vue: VueWorkflowContentRegistry' },
      ],
    }],
  },
  'embedding-react': {
    documentId: 'embedding-react',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:3ff8fcb5',
    claims: [
      retainedClaim('react-source-route', 3, 'package', 'Use Node `>=22.13`, run `corepack yarn install --immutable` and `corepack yarn build:packages` at the repository root', [publicSource('bwd://docs/install-and-distribution'), publicSource('bwd://docs/embedding-react')]),
      retainedClaim('react-peer-contract', 7, 'package', '`react` — exact supported peer range `^19.0.0`.', [manifest('@beehexa/workflow-designer-react peerDependencies')]),
      retainedClaim('react-awaited-compilation', 102, 'api', 'const firstCompilation = await compile({ profile, workflow, design, registrations });', [api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade, defineWorkflowDesign, defineWorkflowInteractionHandlers'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('react-content-contract', 110, 'api', 'const content: ReactWorkflowContentRegistry = {', [api('@beehexa/workflow-designer-react: ReactWorkflowRenderer, ReactWorkflowContentRegistry, ReactWorkflowRendererRef'), behavior('bwd://docs/embedding-react')]),
      retainedClaim('react-renderer-contract', 181, 'api', 'root.render(createElement(ReactWorkflowRenderer, {', [api('@beehexa/workflow-designer-react: ReactWorkflowRenderer, ReactWorkflowContentRegistry, ReactWorkflowRendererRef'), behavior('bwd://docs/embedding-react')]),
      retainedClaim('react-controlled-recompile', 154, 'api', 'recompiled = await compile({ profile, workflow, design: candidate, registrations });', [api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade, defineWorkflowDesign, defineWorkflowInteractionHandlers'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('react-deterministic-cleanup', 204, 'api', 'export const disposeReactDesigner = (): void => {', [api('@beehexa/workflow-designer-react: ReactWorkflowRenderer, ReactWorkflowContentRegistry, ReactWorkflowRendererRef')]),
      retainedLimitation(3, 'External registry/package acquisition for the Workflow Designer packages is unproved and is not claimed here.', [publicSource('bwd://docs/install-and-distribution'), manifest('@beehexa/workflow-designer-react peerDependencies')], 'source-checkout-only'),
    ],
    examples: [{
      id: 'complete-react-browser-entry',
      line: 13,
      identifiers: [
        { name: 'compile', line: 19, declaredBy: 'example', locator: '@beehexa/workflow-designer-core: compile' },
        { name: 'createWorkflowDesignerFacade', line: 20, declaredBy: 'example', locator: '@beehexa/workflow-designer-core: createWorkflowDesignerFacade' },
        { name: 'ReactWorkflowRenderer', line: 32, declaredBy: 'example', locator: '@beehexa/workflow-designer-react: ReactWorkflowRenderer' },
        { name: 'ReactWorkflowContentRegistry', line: 33, declaredBy: 'example', locator: '@beehexa/workflow-designer-react: ReactWorkflowContentRegistry' },
      ],
    }],
  },
  'embedding-vanilla': {
    documentId: 'embedding-vanilla',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:a574071f',
    claims: [
      retainedClaim('vanilla-source-route', 3, 'package', 'The complete vanilla unit uses the supported checkout-local source route and states its standards-DOM runtime contract.', [publicSource('bwd://docs/install-and-distribution'), manifest('@beehexa/workflow-designer-vanilla dependencies')]),
      retainedClaim('vanilla-awaited-compilation', 97, 'api', 'Initial and controlled compilation await complete profile, workflow, design, and registration inputs.', [api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade, defineWorkflowDesign, defineWorkflowInteractionHandlers'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('vanilla-content-and-callbacks', 105, 'api', 'The exact profile content key selects trusted standards-DOM content and all interaction callback kinds remain observable.', [api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer, VanillaWorkflowRendererRegistry, VanillaWorkflowContentRegistry, VanillaWorkflowRendererHandle')]),
      retainedClaim('vanilla-controlled-update', 175, 'api', 'The newest successful candidate is accepted only after the full synchronous controlled update succeeds.', [api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer, VanillaWorkflowRendererRegistry, VanillaWorkflowContentRegistry, VanillaWorkflowRendererHandle'), behavior('bwd://topic/host-integration')]),
      retainedClaim('vanilla-lifecycle', 230, 'api', 'Facade access follows factory return and idempotent teardown invalidates work before disposing renderer, facade, and host.', [api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer, VanillaWorkflowRendererRegistry, VanillaWorkflowContentRegistry, VanillaWorkflowRendererHandle')]),
      retainedClaim('framework-translation', 250, 'api', 'The five-row translation maps current Vue, React, and vanilla mechanisms while persistence remains host-owned through the facade.', [api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade, defineWorkflowDesign, defineWorkflowInteractionHandlers'), api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer, VanillaWorkflowRendererRegistry, VanillaWorkflowContentRegistry, VanillaWorkflowRendererHandle'), api('@beehexa/workflow-designer-vue: VueWorkflowRenderer, VueWorkflowContentRegistry, VueWorkflowRendererExpose'), api('@beehexa/workflow-designer-react: ReactWorkflowRenderer, ReactWorkflowContentRegistry, ReactWorkflowRendererRef')]),
      retainedClaim('public-registration-lifecycle', 262, 'api', 'The neutral registry snapshots consumer host/route declarations, activates through exact protocol-1 acknowledgement, rejects duplicates and revokes disposed ownership; lookup exposes metadata only.', [api('@beehexa/workflow-designer-model: createHostRegistrationRegistry, HostRegistration, HOST_REGISTRATION_PROTOCOL_VERSION'), behavior('bwd://topic/host-integration')]),
      retainedClaim('capability-gated-consumer-writeback', 361, 'api', 'Step editing requires a declared capability and active lease; only the consumer adapter owns semantic writeback. Playground design authoring is not semantic writeback and release is independent of consumer adoption.', [behavior('bwd://topic/host-integration'), behavior('bwd://topic/host-integration')]),
      retainedClaim('all-registration-diagnostics', 365, 'diagnostic', 'All six registry refusal codes retain deterministic triggers and recovery, and cached revoked invocations throw without calling consumer code.', [behavior('bwd://topic/host-integration')]),
      retainedLimitation(3, 'External registry/package acquisition for the Workflow Designer packages is unproved and is not claimed here.', [publicSource('bwd://docs/install-and-distribution'), manifest('@beehexa/workflow-designer-vanilla dependencies')], 'source-checkout-only'),
    ],
    examples: [{
      id: 'complete-vanilla-browser-entry',
      line: 12,
      identifiers: [
        { name: 'compile', line: 14, declaredBy: 'example', locator: '@beehexa/workflow-designer-core: compile' },
        { name: 'createWorkflowDesignerFacade', line: 15, declaredBy: 'example', locator: '@beehexa/workflow-designer-core: createWorkflowDesignerFacade' },
        { name: 'createVanillaWorkflowRenderer', line: 26, declaredBy: 'example', locator: '@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer' },
        { name: 'VanillaWorkflowRendererHandle', line: 29, declaredBy: 'example', locator: '@beehexa/workflow-designer-vanilla: VanillaWorkflowRendererHandle' },
      ],
    }, {
      id: 'generic-consumer-registration',
      line: 291,
      identifiers: [
        { name: 'HOST_REGISTRATION_PROTOCOL_VERSION', line: 292, declaredBy: 'example', locator: '@beehexa/workflow-designer-model: HOST_REGISTRATION_PROTOCOL_VERSION' },
        { name: 'createHostRegistrationRegistry', line: 293, declaredBy: 'example', locator: '@beehexa/workflow-designer-model: createHostRegistrationRegistry' },
        { name: 'HostRegistrationRegistry', line: 294, declaredBy: 'example', locator: '@beehexa/workflow-designer-model: HostRegistrationRegistry' },
        { name: 'registerConsumer', line: 299, declaredBy: 'example', locator: 'generic registration example function' },
      ],
    }],
  },
  playground: {
    documentId: 'playground',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:64b758d3',
    claims: [
      retainedClaim('extension-playground-lifecycle', 21, 'command', 'The Start, Open, and Stop commands expose the current extension-owned bridge lifecycle.', [manifest('@beehexa/workflow-designer-vscode package manifest'), api('@beehexa/workflow-designer-vscode: WORKFLOW_DESIGNER_COMMANDS'), api('@beehexa/workflow-designer-vscode: playground bridge contracts and policy'), behavior('bwd://docs/playground'), behavior('bwd://docs/playground'), behavior('bwd://docs/playground'), behavior('bwd://docs/playground')]),
      retainedClaim('shipped-app-boundary', 35, 'package', 'The shipped app is emitted separately, imports Workflow Designer runtime code only from Core and Vanilla, and is protected by its own emitted-closure gate.', [behavior('bwd://docs/playground'), publicSource('bwd://docs/playground'), publicSource('bwd://docs/playground')]),
      retainedClaim('playground-library-capabilities', 45, 'api', 'Modes, parity, and workspace destinations belong to the playground library root export.', [api('@beehexa/workflow-designer-playground: createPlaygroundSession, createPlaygroundParitySession, comparePlaygroundParityCorpus, mountPlaygroundWorkspace')]),
      retainedLimitation(39, 'The shipped extension app is a single Vanilla renderer and does not expose the separate mode, parity, or workspace capabilities of the embeddable playground library.', [behavior('bwd://docs/playground'), publicSource('bwd://docs/playground'), publicSource('bwd://docs/playground'), api('@beehexa/workflow-designer-playground: createPlaygroundSession, createPlaygroundParitySession, comparePlaygroundParityCorpus, mountPlaygroundWorkspace')]),
    ],
    examples: [],
  },
  'package-selection-reference': {
    documentId: 'package-selection-reference',
    reviewedRevision: RETAINED_REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:b778ad03',
    claims: [
      retainedClaim('package-starting-roles', 3, 'package', 'Choose one consumer entrypoint for the host: Core for framework-neutral/headless compilation, Vue for Vue, React for React, vanilla for plain DOM, MCP for an MCP client, or the VS Code extension for VS Code.', [manifest('@beehexa/workflow-designer-* package manifest')]),
      retainedClaim('package-graph', 5, 'package', 'The dependency direction is `model -> profile -> core -> adapters -> playground/docs/mcp/intellisense -> extension`.', [manifest('@beehexa/workflow-designer-* package manifest')]),
      retainedClaim('package-neutrality-definition', 7, 'package', '“Qualified neutral” means the package requires no product-specific package dependency or contract.', [manifest('@beehexa/workflow-designer-* package manifest')]),
      retainedClaim('package-table-fields', 10, 'package', '| Package | Version | Exports | Direct Workflow Designer dependencies | Peers | Graph position / direct edges | Role | Domain neutrality |', [manifest('@beehexa/workflow-designer-* package manifest')]),
      retainedClaim('package-cohort', 31, 'package', 'The cohort BOM is `sha256:bb78ff3b1e8e8bfa1186630583ab7088fa02814f120f9188cc674dfba0212d3f`.', [manifest('@beehexa/workflow-designer-vscode package manifest'), publicSource('bwd://status/version')]),
      retainedClaim('package-product-boundary', 33, 'package', 'These are a different, separately published product:', [publicSource('LICENSE-WORKFLOW-DESIGNER'), manifest('@beehexa/hexasync-workflow-* package manifest')]),
      retainedLimitation(36, 'Only source-checkout installation is documented; registry and Marketplace resolution are not claimed.', [manifest('@beehexa/workflow-designer-* package manifest')]),
    ],
    examples: [],
  },
  'vscode-intellisense-mcp': {
    documentId: 'vscode-intellisense-mcp',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:1535e0d7',
    claims: [
      retainedClaim('extension-host-gates', 3, 'command', 'Capability follows the workspace extension-host runtime, not the UI location: process commands require an observed Node runtime, while filesystem commands require observed `workspace.fs`.', [manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/playground')]),
      retainedClaim('host-capability-matrix', 11, 'command', 'Node gate availability is host-observed on Linux x64', [behavior('bwd://docs/playground'), behavior('bwd://docs/playground')]),
      retainedClaim('extension-command-reference', 25, 'command', '| `beehexa.workflowDesigner.startPlayground` | Beehexa Workflow Designer: Start Playground |', [manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/playground')]),
      retainedClaim('extension-settings-boundary', 43, 'package', '| Source `contributes.configuration` | Absent |', [manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/vscode-intellisense-mcp')]),
      retainedClaim('native-mcp-contribution', 53, 'command', '| `beehexa.workflowDesignerMcp` | Beehexa Workflow Designer MCP Server |', [manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('native-mcp-node-runtime', 57, 'command', 'Exactly one provider only when the post-1.90 MCP API is available and registration succeeds', [behavior('bwd://docs/playground'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('native-mcp-browser-runtime', 58, 'command', 'No Node-only provider registered', [behavior('bwd://docs/playground'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('activation-events', 72, 'command', '| `onStartupFinished` | Eager Node-host provider registration |', [manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/playground'), behavior('bwd://docs/playground')]),
      retainedClaim('command-groups', 91, 'command', '**Process-gated commands** (`beehexa.workflowDesigner.canRunProcesses`)', [behavior('bwd://docs/playground')]),
      retainedClaim('cohort-and-status', 95, 'command', 'fails every capability key closed with `DESIGNER_RELEASE_COHORT_INCOMPATIBLE`; only Show Status remains actionable.', [behavior('bwd://docs/playground'), behavior('bwd://docs/playground')]),
      retainedClaim('profile-read-only-behavior', 99, 'command', 'Read-only or untrusted folders can be opened and validated.', [behavior('bwd://topic/storage'), behavior('bwd://docs/playground')]),
      retainedClaim('intellisense-schema-associations', 107, 'schema-field', '| `designer-profile.schema.json` | `.beehexa/workflow-designer/intellisense/designer-profile.schema.json` | `**/designer.yaml` | `https://json-schema.org/draft/2020-12/schema` | `bwd://schema/designer-profile` |', [behavior('bwd://docs/vscode-intellisense-mcp'), schema('bwd://schema/designer-profile')]),
      retainedClaim('intellisense-settings-ownership', 117, 'default', '| `yaml.schemas` key prefix | `.beehexa/workflow-designer/intellisense` | `<selected-folder-name>/.beehexa/workflow-designer/intellisense` |', [behavior('bwd://docs/vscode-intellisense-mcp'), behavior('bwd://docs/vscode-intellisense-mcp')]),
      retainedClaim('intellisense-family-coverage', 128, 'schema-field', '**2 own document / 5 profile section / 1 absent**', [behavior('bwd://docs/vscode-intellisense-mcp'), schema('bwd://schema/designer-profile'), schema('bwd://schema/designer-profile')]),
      retainedClaim('intellisense-capability-gate', 143, 'package', 'VS Code owns Ctrl+Space as its manual completion trigger; the usable Red Hat YAML service supplies Workflow Designer schema-backed completion in response.', [behavior('bwd://docs/vscode-intellisense-mcp'), behavior('bwd://docs/vscode-intellisense-mcp')]),
      retainedClaim('intellisense-open-shapes', 156, 'schema-field', 'The open `canvas` and sample-workflow JSON-object schemas accept arbitrary JSON-shaped keys.', [schema('bwd://schema/designer-profile'), schema('bwd://schema/designer-profile')]),
      retainedClaim('intellisense-standalone-exclusions', 162, 'schema-field', '| theme | `themes/*.yaml` | `none` | `none` | `none` | `none` | `none` | `designer.yaml#/properties/themes` | `none` | `possible` |', [behavior('bwd://docs/vscode-intellisense-mcp'), behavior('bwd://docs/vscode-intellisense-mcp')]),
      retainedClaim('yaml-missing-service-write-failure', 171, 'diagnostic', '| `missing` | `rejected:unregistered-configuration` | `not-completed` | `inactive` | `DESIGNER_INTELLISENSE_WRITE_FAILED` |', [behavior('bwd://docs/vscode-intellisense-mcp'), behavior('bwd://docs/vscode-intellisense-mcp')]),
      retainedClaim('yaml-too-old-service-inactive', 172, 'diagnostic', '| `present:<1.22.0` | `accepted` | `installed` | `inactive` | `DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE` |', [behavior('bwd://docs/vscode-intellisense-mcp'), behavior('bwd://docs/vscode-intellisense-mcp')]),
      retainedClaim('mcp-client-variations', 205, 'package', '| VS Code with GitHub Copilot | `vscode-copilot` | `1.137.0` | `linux` | `measured` | `status: supported` with evidence `730ce7b86354ac24de4089979c97c2bf486ea2eb19faa2094dcc68d3f9b4083f`', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('mcp-unmeasured-pair-refusal', 216, 'diagnostic', '| Codex CLI | `codex` | Any other version | `linux` | `unmeasured` | `status: manual` with `DESIGNER_MCP_CLIENT_VERSION_UNTESTED`', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('mcp-in-editor-provider-floor', 218, 'command', 'No native provider API, so no server is offered natively', [manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('mcp-manifest-support-mismatches', 237, 'package', 'The extension manifest declares `engines.vscode: ^1.90.0`, but VS Code evidence covers only these exact Linux versions', [manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('mcp-source-built-route', 250, 'package', 'This is the one reviewed external-client route: Linux, Claude Code `2.1.289`, and the checked-in source build.', [manifest('@beehexa/workflow-designer-mcp package manifest'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('mcp-source-build-command', 254, 'command', 'corepack yarn build:packages', [behavior('bwd://docs/install-and-distribution'), manifest('@beehexa/workflow-designer-mcp package manifest')]),
      retainedClaim('mcp-install-command', 255, 'command', 'corepack yarn workspace @beehexa/workflow-designer-mcp node ./dist/configCli.js install --client claude-code --client-version 2.1.289 --scope workspace --launch-mode extension-owned --config <repository-root>/.mcp.json --expected-sha256 absent', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('mcp-owned-environment', 286, 'command', '"ELECTRON_RUN_AS_NODE": "1"', [behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('mcp-safe-write', 301, 'diagnostic', '`DESIGNER_MCP_CLIENT_CONFIG_STALE`', [behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('mcp-doctor-status', 315, 'diagnostic', '`healthy` means all thirteen ordered checks pass.', [behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('mcp-index-read', 348, 'command', 'Inspect the protocol response: it comes from server `beehexa-workflow-designer`, identifies `bwd://index`, has `text/markdown` media type, and contains non-empty Markdown', [behavior('workflow-designer-mcp resources/list and resources/read'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedLimitation(17, 'A web UI connected to a remote Node workspace host belongs in the remote column, not the browser-host column. Remote SSH, Codespaces, Coder, vscode.dev providers, Windows, macOS, and non-Chromium browsers are unmeasured. The checked-in observations cover Linux x64 local desktop, Linux x64 remote `serve-web`, and a stable Chromium browser extension host only. Browser conflict-overwrite success, successful real-host profile import/export, a healthy real-host Doctor installation, and native-provider real-host operation are also unmeasured.', [behavior('bwd://docs/playground')], 'unmeasured-hosts'),
      retainedLimitation(231, 'Registry and Marketplace routes are unavailable because reviewed resolution evidence does not exist.', [manifest('@beehexa/workflow-designer-vscode package manifest'), manifest('@beehexa/workflow-designer-mcp package manifest')], 'unavailable-install-routes'),
    ],
    examples: [{
      id: 'source-built-client-route',
      line: 253,
      identifiers: [
        { name: 'corepack yarn install --immutable', line: 253, declaredBy: 'public-document', locator: 'bwd://docs/vscode-intellisense-mcp' },
        { name: 'configCli.js', line: 255, declaredBy: 'public-document', locator: 'bwd://docs/vscode-intellisense-mcp' },
        { name: '<package-owned-stdio-entrypoint>', line: 283, declaredBy: 'public-document', locator: 'bwd://docs/vscode-intellisense-mcp' },
      ],
    }],
  },
  'mcp-contract-surface': {
    documentId: 'mcp-contract-surface',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:3072a3d5',
    claims: [
      retainedClaim('reviewed-baseline', 3, 'package', 'baseline `ef2dc4c6`', [publicSource('repository revision ef2dc4c6')]),
      retainedClaim('server-package-identity', 9, 'package', '| `machine-name` | `beehexa-workflow-designer` |', [manifest('@beehexa/workflow-designer-mcp package manifest'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('resource-groups', 15, 'api', 'With the current documentation manifest, the server advertises 28 resources. The seven FR75 base resources are a closed group distinct from the 21 consumer-document resources derived from that manifest', [behavior('bwd://docs/mcp-contract-surface'), api('@beehexa/workflow-designer-docs: canonicalProfileExamples, consumerDocumentationManifest')]),
      retainedClaim('tool-surface', 67, 'api', '| `bwd_doctor` |', [behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('prompt-surface', 83, 'api', '| `bwd_onboarding` |', [behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('example-surface', 96, 'api', '| `connectivity` |', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples, consumerDocumentationManifest')]),
      retainedClaim('protocol-negotiation', 109, 'api', '`2025-06-18` is the preferred revision and the fallback for a schema-valid unrecognized revision string; it is not the only supported revision.', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('protocol-fallback-policy', 122, 'api', '| schema-valid unrecognized revision string | fallback | `2025-06-18` |', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('malformed-initialize-policy', 123, 'api', '| malformed initialize request | reject | `-32602 InvalidParams` |', [behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('packaged-executables', 127, 'package', 'The package declares three command aliases that resolve to two packaged entry files.', [manifest('@beehexa/workflow-designer-mcp package manifest'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('documentation-entry-template', 61, 'api', '| `bwd://catalog/documentation/{topicId}/{kind}/{key}` | `application/json` |', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('doctor-reviewed-baseline', 201, 'package', 'baseline `9afb2610c6677f15e56999ccf42fd9981aa14527`', [publicSource('repository revision 9afb2610c6677f15e56999ccf42fd9981aa14527')]),
      retainedClaim('doctor-aggregation', 139, 'api', 'Any `fail` makes the report `unhealthy`; otherwise any `could-not-measure` makes it `could-not-measure`; only thirteen passes make it `healthy`.', [behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('doctor-scenarios', 143, 'api', '| Scenario | Shape | Aggregation | Unknown policy | Next action |', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('doctor-check-order-and-meanings', 156, 'api', '| Check | External observation | In-session observation | Pass meaning | Pass marker | Failure diagnostic | Unknown reason | Unknown marker | Next action | Action marker |', [behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('client-matrix-baseline', 175, 'package', 'baseline `8f8118cb70c7d14183ebc30eb45675eafb8c3e93`', [publicSource('repository revision 8f8118cb70c7d14183ebc30eb45675eafb8c3e93')]),
      retainedClaim('client-support-classes', 177, 'api', '`supported` means the profile has imported evidence for at least one exact `clientVersion` + `platform` pair.', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('client-matrix-rows', 183, 'api', '| Display name | Client ID | Class | Format | Declared configuration locations | Reviewed Linux observation | Evidence | Generation | Installation | Limitation |', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('client-registration-boundary', 196, 'api', 'an unlisted version or a non-Linux platform is unmeasured and generation returns manual/unverified configuration with `DESIGNER_MCP_CLIENT_VERSION_UNTESTED`.', [behavior('bwd://docs/mcp-contract-surface')]),
      retainedLimitation(201, 'This current-surface inventory does not claim registry availability, publication, or component-set equivalence. Its Doctor interpretation documents the reviewed implementation at baseline `9afb2610c6677f15e56999ccf42fd9981aa14527`; its client matrix documents only the profile classes and exact evidence rows reviewed at baseline `8f8118cb70c7d14183ebc30eb45675eafb8c3e93`. Those dated evidence baselines remain historical provenance; the current measured/manual admission and in-session interpretation above apply without adding evidence rows or claiming a new client qualification.', [manifest('@beehexa/workflow-designer-mcp package manifest'), behavior('bwd://docs/mcp-contract-surface')]),
    ],
    examples: [],
  },
  'best-practices': {
    documentId: 'best-practices',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:0e89dc51',
    claims: [
      retainedClaim('separate-state-contracts', 9, 'api', '`WorkflowDefinition` and `WorkflowDesign` in `@beehexa/workflow-designer-model`; `DesignerProfile` in `@beehexa/workflow-designer-profile`', [api('@beehexa/workflow-designer-model: WorkflowDefinition, WorkflowDesign'), api('@beehexa/workflow-designer-profile: DesignerProfile')]),
      retainedClaim('separately-versioned-contracts', 9, 'api', 'The three state contracts are separately versioned, and none of them embeds or versions another.', [api('@beehexa/workflow-designer-model: WorkflowDefinition, WorkflowDesign'), api('@beehexa/workflow-designer-profile: DesignerProfile')]),
      retainedClaim('validate-before-activating', 10, 'api', '`bwd_validate_profile` validates and previews canonical Designer Profile YAML without activation, and `starter-profile` validates with zero diagnostics.', [behavior('bwd://docs/mcp-contract-surface'), api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA')]),
      retainedClaim('validate-profile-command', 10, 'command', '`beehexa.workflowDesigner.validateProfile` (Beehexa Workflow Designer: Validate Profile)', [manifest('@beehexa/workflow-designer-vscode package manifest')]),
      retainedClaim('dry-run-migration', 11, 'api', '`bwd_migrate_profile` dry-runs canonical Designer Profile migration without activation or filesystem mutation.', [behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('theme-inheritance', 12, 'schema-field', 'Each custom theme has exactly one `parentId`, every chain ends at built-in `light` or `dark`, and validation rejects missing parents, multiple parents, cycles, and unknown style properties with stable codes.', [api('@beehexa/workflow-designer-profile: DesignerProfile'), behavior('bwd://docs/global-styling')]),
      retainedClaim('portable-content-keys', 13, 'api', 'Core selects the first defined key in `inline`, `custom`, `shape`, `global` order; workflow-authored key strings stay inert until trusted host code registers them, and those registrations are not sandboxed plugins.', [behavior('bwd://guidelines')]),
      retainedClaim('awaited-host-owned-lifecycle', 14, 'api', 'the host owns persistence through `WorkflowDesignerFacade.getCurrentDesign()` and `applyDesign()`, with no adapter store prop or option.', [api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade'), api('@beehexa/workflow-designer-model: WorkflowDesignerFacade')]),
      retainedClaim('awaited-compile-idempotent-disposal', 14, 'api', 'Each complete entry awaits `compile` before mounting and exports a disposer that is safe to call more than once', [api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade'), api('@beehexa/workflow-designer-vue: VueWorkflowRenderer'), api('@beehexa/workflow-designer-react: ReactWorkflowRenderer'), api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer')]),
      retainedClaim('stable-code-diagnosis', 15, 'diagnostic', 'Every catalogue code appears exactly once under its owning Guidelines topic and links to its troubleshooting entry', [api('@beehexa/workflow-designer-profile: DESIGNER_DIAGNOSTIC_CATALOG, DESIGNER_DIAGNOSTIC_CATALOG_VERSION'), api('@beehexa/workflow-designer-docs: compileTopicDocuments, canonicalTopicDocuments')]),
      retainedClaim('trace-tools', 15, 'api', 'the trace tools project the compiler-owned classification and connectivity traces for an exact step or route.', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('exact-uri-reads', 16, 'api', '`bwd://index` catalogues every stable resource and generated-document URI with its MIME type; read each exact URI it lists with `resources/read`.', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('mcp-client-commands', 17, 'command', '`beehexa.workflowDesigner.registerMcp`; `beehexa.workflowDesigner.runMcpDoctor`', [manifest('@beehexa/workflow-designer-vscode package manifest')]),
      retainedClaim('measured-client-routes', 17, 'api', 'for a supported profile, an unlisted version or a non-Linux platform is unmeasured, and generation returns manual/unverified configuration with `DESIGNER_MCP_CLIENT_VERSION_UNTESTED`.', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('doctor-modes', 17, 'api', 'The configuration CLI runs the out-of-session Doctor against a saved registration, while `bwd_doctor` reports only evidence available inside an already-running server.', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedLimitation(21, 'These practices summarize current reviewed behavior and link the documents that define it; they add no runtime behavior, validation rule, install route, or support promise.', [behavior('bwd://docs/mcp-contract-surface'), api('@beehexa/workflow-designer-profile: DesignerProfile')]),
    ],
    examples: [],
  },
  examples: {
    documentId: 'examples',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:33739762',
    claims: [
      retainedClaim('example-connectivity', 11, 'api', '| `connectivity` | Endpoint-aware connectivity |', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('example-inline-content', 12, 'api', '| `inline-content` | Portable inline-content keys |', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('example-node-rules', 13, 'api', '| `node-rules` | Deterministic node rules |', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('example-starter-profile', 14, 'api', '| `starter-profile` | Safe starter profile |', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('example-tokens-and-shape', 15, 'api', '| `tokens-and-shape` | Theme tokens and shape |', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('example-theme', 16, 'api', '| `theme` | Safe theme inheritance |', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('example-layout', 17, 'api', '| `layout` | Portable canvas layout |', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('example-semantic-tokens', 18, 'api', '| `semantic-tokens` | Published semantic tokens |', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('example-node-template', 19, 'api', '| `node-template` | Reusable node template |', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('example-diagnostic-fix', 20, 'api', '| `diagnostic-fix` | Corrected connectivity precedence |', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('mount-quickstart', 28, 'api', 'First read-only rendering of `starter-profile` with `createVanillaWorkflowRenderer`', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer')]),
      retainedClaim('mount-vue', 29, 'api', 'Vue mount with `VueWorkflowRenderer`', [api('@beehexa/workflow-designer-vue: VueWorkflowRenderer'), api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade')]),
      retainedClaim('mount-react', 30, 'api', 'React mount with `ReactWorkflowRenderer`', [api('@beehexa/workflow-designer-react: ReactWorkflowRenderer'), api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade')]),
      retainedClaim('mount-vanilla', 31, 'api', 'Vanilla DOM mount with `createVanillaWorkflowRenderer`', [api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer'), api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade')]),
      retainedClaim('retrieval-call', 35, 'api', 'An MCP client retrieves one validated example by sending these `tools/call` params.', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('retrieval-result', 46, 'api', 'The tool result is one text content part holding a JSON envelope whose `data` field is the example record.', [behavior('bwd://docs/mcp-contract-surface'), api('@beehexa/workflow-designer-docs: canonicalProfileExamples')]),
      retainedClaim('example-document-read', 46, 'api', 'serves the same example as a Markdown document through `resources/read`.', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('profile-aggregate', 50, 'api', 'The same records are exported from `@beehexa/workflow-designer-docs` as `canonicalProfileExamples`.', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedLimitation(54, 'The validated examples are Designer Profile data, not runnable sample applications; the complete mount examples run only from the source checkout described in [Install and distribution](bwd://docs/install-and-distribution).', [api('@beehexa/workflow-designer-docs: canonicalProfileExamples'), api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade')]),
    ],
    examples: [{
      id: 'retrieval-snippet',
      line: 37,
      identifiers: [
        { name: 'name', line: 39, declaredBy: 'example', locator: 'MCP tools/call request params: name' },
        { name: 'bwd_generate_example', line: 39, declaredBy: 'public-document', locator: 'bwd://docs/mcp-contract-surface' },
        { name: 'arguments', line: 40, declaredBy: 'example', locator: 'MCP tools/call request params: arguments' },
        { name: 'exampleId', line: 41, declaredBy: 'example', locator: 'bwd_generate_example input schema: exampleId' },
        { name: 'starter-profile', line: 41, declaredBy: 'public-document', locator: 'bwd://docs/mcp-contract-surface' },
      ],
    }],
  },
  'use-cases': {
    documentId: 'use-cases',
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:b7c592d2',
    claims: [
      retainedClaim('embed-web-app', 9, 'package', 'Applications developed inside the source checkout can use the source-built workspaces after the immutable install and complete workspace build; registry acquisition of the packages is unproved.', [behavior('bwd://docs/install-and-distribution'), api('@beehexa/workflow-designer-core: compile, createWorkflowDesignerFacade'), api('@beehexa/workflow-designer-vue: VueWorkflowRenderer'), api('@beehexa/workflow-designer-react: ReactWorkflowRenderer'), api('@beehexa/workflow-designer-vanilla: createVanillaWorkflowRenderer')]),
      retainedClaim('shared-visual-policy', 10, 'schema-field', 'regions are non-projecting and emit `DESIGNER_THEME_STYLE_NOT_PROJECTED` when authored, and top-level `DesignerProfile.tokens` has no current renderer stage.', [api('@beehexa/workflow-designer-profile: DesignerProfile'), behavior('bwd://docs/global-styling')]),
      retainedClaim('rule-and-template-styling', 11, 'api', 'A rule\'s `styleKey` is validated and carried for host use, but Core and the adapters do not consume it as styling', [behavior('bwd://docs/designer-profile-contract'), behavior('bwd://guidelines')]),
      retainedClaim('readable-connections', 12, 'api', '`connectivityKey` is validated and carried for host use, but connectivity rules do not select on it', [behavior('bwd://docs/designer-profile-contract')]),
      retainedClaim('vscode-authoring', 13, 'command', '`beehexa.workflowDesigner.installIntellisensePack`; `beehexa.workflowDesigner.validateProfile`; `bwd://schema/designer-profile`', [manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/vscode-intellisense-mcp'), schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA')]),
      retainedClaim('vscode-authoring-limitation', 13, 'package', 'Standalone rule and theme files do not receive the same schema guidance as the main profile file, and the extension is installed only from the VSIX built from the source checkout.', [behavior('bwd://docs/vscode-intellisense-mcp'), manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/install-and-distribution')]),
      retainedClaim('playground-preview', 14, 'command', 'The shipped app uses one Vanilla renderer and requires an opened folder with a valid profile and at least one valid sample', [manifest('@beehexa/workflow-designer-vscode package manifest'), api('@beehexa/workflow-designer-playground: createPlaygroundSession, mountPlaygroundWorkspace')]),
      retainedClaim('playground-process-gate', 14, 'command', 'the playground commands are gated by `beehexa.workflowDesigner.canRunProcesses`, so a browser extension host cannot run them', [manifest('@beehexa/workflow-designer-vscode package manifest')]),
      retainedClaim('playground-library-boundary', 14, 'api', 'renderer modes, parity sessions, and workspace destinations are `@beehexa/workflow-designer-playground` library capabilities, not app features.', [api('@beehexa/workflow-designer-playground: createPlaygroundSession, mountPlaygroundWorkspace'), manifest('@beehexa/workflow-designer-vscode package manifest')]),
      retainedClaim('mcp-client-commands', 15, 'command', '`beehexa.workflowDesigner.registerMcp`; `beehexa.workflowDesigner.runMcpDoctor`', [manifest('@beehexa/workflow-designer-vscode package manifest')]),
      retainedClaim('mcp-knowledge-base', 15, 'api', 'for a supported client, an unlisted version or platform is unmeasured, and generation returns manual/unverified configuration with `DESIGNER_MCP_CLIENT_VERSION_UNTESTED`.', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedClaim('diagnose-profile-error', 16, 'diagnostic', '`bwd_validate_profile` takes profile YAML as text and validates it without activation; none of the listed tools or prompts edits the profile file, so the change is made in `designer.yaml` and validated again.', [behavior('bwd://docs/mcp-contract-surface'), behavior('bwd://docs/mcp-contract-surface')]),
      retainedLimitation(20, 'Each use case starts from a reviewed current route; registry and Marketplace installation are unavailable, and measured MCP routes and manual/unverified guidance are distinguished.', [behavior('bwd://docs/install-and-distribution'), manifest('@beehexa/workflow-designer-vscode package manifest'), behavior('bwd://docs/mcp-contract-surface')]),
    ],
    examples: [],
  },
  glossary: {
    documentId: 'glossary',
    reviewedRevision: RETAINED_REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:847e370c',
    claims: [
      retainedClaim('profile-terms', 5, 'api', 'Profile vocabulary terms and identifiers match the installed profile public types.', [api('@beehexa/workflow-designer-profile public types')]),
      retainedClaim('core-terms', 5, 'api', 'Content, rule-input, and renderer terms and identifiers match the installed core public types.', [api('@beehexa/workflow-designer-core public types')]),
      retainedClaim('model-terms', 5, 'api', 'WorkflowDesign and WorkflowDefinition definitions match the installed model public types.', [api('@beehexa/workflow-designer-model: WorkflowDesign, WorkflowDefinition')]),
      retainedClaim('release-terms', 5, 'api', 'Release-cohort and BOM-hash definitions match the public release contract.', [api('@beehexa/workflow-designer-vscode: WorkflowDesignerReleaseCohort')]),
      retainedClaim('playground-terms', 5, 'api', 'Parity-corpus definitions match the public playground contract.', [api('@beehexa/workflow-designer-playground: PlaygroundParityCorpusCase')]),
      retainedClaim('documentation-terms', 5, 'api', 'TopicDocument definitions match the public documentation contract.', [api('@beehexa/workflow-designer-docs: TopicDocument')]),
      retainedLimitation(3, 'Terms describe current public contracts and do not assign guarantees beyond installed type declarations.', [api('@beehexa/workflow-designer-profile public types'), api('@beehexa/workflow-designer-core public types'), api('@beehexa/workflow-designer-model: WorkflowDesign, WorkflowDefinition'), api('@beehexa/workflow-designer-vscode: WorkflowDesignerReleaseCohort'), api('@beehexa/workflow-designer-playground: PlaygroundParityCorpusCase'), api('@beehexa/workflow-designer-docs: TopicDocument')]),
    ],
    examples: [],
  },
  'authoring-vocabulary-reference': {
    documentId: 'authoring-vocabulary-reference',
    reviewedRevision: RETAINED_REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:a014c49f',
    claims: [
      retainedClaim('profile-vocabulary', 1, 'schema-field', 'Every generated profile-vocabulary row reflects the current public key, value type, and plain-language semantic metadata.', [api('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_AUTHORING_VOCABULARY')]),
      retainedClaim('content-vocabulary', 1, 'default', 'Every generated content-slot row reflects the current Core slot order, cross-adapter registration value forms, and resolution precedence.', [api('@beehexa/workflow-designer-core content constants'), api('@beehexa/workflow-designer-react: ReactWorkflowContentRegistration'), api('@beehexa/workflow-designer-vue: VueWorkflowContentRegistration'), api('@beehexa/workflow-designer-vanilla: VanillaWorkflowContentRegistration')]),
      retainedClaim('semantic-parity-gate', 1, 'schema-field', 'Guidelines and canonical and installed IntelliSense schema metadata are compared to the same immutable semantic vocabulary before release bytes are accepted.', [api('@beehexa/workflow-designer-docs: assertAuthoringVocabularyProjection'), schema('@beehexa/workflow-designer-profile: DESIGNER_PROFILE_JSON_SCHEMA'), schema('bwd://schema/designer-profile')]),
      retainedLimitation(1, 'Generation proves consistency with the current constants; it does not prove that every valid style is projected by every adapter.', [api('@beehexa/workflow-designer-profile vocabulary constants'), api('@beehexa/workflow-designer-core content constants')]),
    ],
    examples: [],
  },
  troubleshooting: {
    documentId: TROUBLESHOOTING_DOCUMENT_ID,
    reviewedRevision: REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:add9d859',
    claims: [],
    examples: [],
  },
  'diagnostics-reference': {
    documentId: 'diagnostics-reference',
    reviewedRevision: RETAINED_REVIEWED_REVISION,
    reviewedDocumentHash: 'fnv1a32-js:b9c37d0a',
    claims: [
      retainedClaim('catalogue-version-and-identity', 9, 'diagnostic', 'The ordered code/topic identity below is the shipped model diagnostic catalogue.', [api('@beehexa/workflow-designer-profile: DESIGNER_DIAGNOSTIC_CATALOG, DESIGNER_DIAGNOSTIC_CATALOG_VERSION')]),
      retainedClaim('plain-language-meanings', 10, 'diagnostic', 'Each plain-language meaning comes from the shipped diagnostic glossary.', [api('@beehexa/workflow-designer-docs: DESIGNER_DIAGNOSTIC_PLAIN_LANGUAGE')]),
      retainedClaim('topic-membership', 13, 'diagnostic', 'Every catalogue code appears exactly once under its owning Guidelines topic.', [api('@beehexa/workflow-designer-docs: compileTopicDocuments, canonicalTopicDocuments')]),
      retainedClaim('stable-direct-links', 18, 'diagnostic', 'Direct links use fragments inside the stable base document URI.', [api('@beehexa/workflow-designer-docs: createDiagnosticReferenceRepresentation, renderDiagnosticReferenceContent'), behavior('bwd://docs/diagnostics-reference')]),
      retainedClaim('troubleshooting-entry-links', 38, 'diagnostic', 'Every catalogue row links to its matching fixed-shape troubleshooting entry.', [api('@beehexa/workflow-designer-docs: troubleshootingCodeDirectLink'), behavior('bwd://docs/troubleshooting')]),
      retainedClaim('catalogue-resource-parity', 11, 'diagnostic', 'The same version and ordered code/topic identity is available semantically from the MCP diagnostic catalogue resource.', [behavior('bwd://catalog/diagnostics')]),
      retainedClaim('append-only-history', 12, 'diagnostic', 'Catalogue history is append-only: identity changes require a new version and prior versions remain unchanged.', [api('@beehexa/workflow-designer-docs: assertDiagnosticCatalogEvolution'), publicSource('bwd://docs/diagnostics-reference')]),
      retainedLimitation(14, 'Safe explanations omit machine-local data and may require host-local logs for environmental detail.', [api('@beehexa/workflow-designer-profile: DESIGNER_DIAGNOSTIC_CATALOG, DESIGNER_DIAGNOSTIC_CATALOG_VERSION'), api('@beehexa/workflow-designer-docs: compileTopicDocuments, canonicalTopicDocuments')]),
    ],
    examples: [],
  },
});

/** Product identity is a cohort, never one component's package version. */
export const assertConsumerProductVersionStatements = (
  documents: readonly Readonly<{ id: string; content: string }>[],
): void => {
  const identity = String.raw`\b(?:workflow\s+designer(?:['’]s)?(?![-\w])|(?:the\s+)?product(?:['’]s)?)\b`;
  const version = String.raw`\bv?\d+\.\d+\.\d+(?:-[\w.-]+)?\b`;
  const claim = new RegExp(
    `${identity}(?:\\s*\\b(?:product|release|released|ships|runs|uses|is|has|at|as|a|the|current|single|version|not|no|never)\\b|\\s*[:=(),]){0,8}\\s*${version}`
    + `|${version}\\s+(?:is\\s+)?(?:the\\s+)?(?:product\\s+)?version\\s+of\\s+(?:the\\s+)?${identity}`,
    'giu',
  );
  for (const document of documents) {
    for (const sentence of document.content.split(/(?<=[.!?])\s+|\n/u)) {
      // Package identifiers are a resolution statement, not the product identity.
      const prose = sentence.replace(/@beehexa\/[\w-]+(?:@[^\s`|]+)?/gu, '')
        .replace(/[`*_]/gu, '');
      for (const match of prose.matchAll(claim)) {
        if (/\b(?:not|never|no)\b/iu.test(match[0])
          || /\b(?:do not|never)\s+(?:call|name|report|identify)\s*$/iu.test(prose.slice(0, match.index))) continue;
        throw new TypeError(`Consumer document ${document.id} names a single product version: ${sentence.trim()}`);
      }
    }
  }
};


const assertConsumerDocumentation = (
  entries: readonly ConsumerDocumentManifestEntry[],
  documents: readonly ConsumerDocument[],
  topicDocuments: readonly TopicDocument[],
): void => {
  assertConsumerProductVersionStatements(documents);
  const topicIds = new Set(topicDocuments.map(topic => topic.id));
  const manifestIds = new Set<string>();
  const manifestUriById = new Map<string, string>();
  const manifestUris = new Set<string>();
  const documentIds = new Set<string>();
  const documentUris = new Set<string>();
  for (const entry of entries) {
    if (manifestIds.has(entry.id) || manifestUris.has(entry.uri)) {
      throw new TypeError(`Duplicate consumer-document manifest identity: ${entry.id}.`);
    }
    manifestIds.add(entry.id);
    manifestUriById.set(entry.id, entry.uri);
    manifestUris.add(entry.uri);
    if (entry.title.trim().length === 0
      || entry.audience.length === 0
      || entry.audience.some(value => value.trim().length === 0)
      || entry.summary.trim().length === 0
      || entry.limitations.some(value => value.trim().length === 0)
      || entry.technicalReview.reviewedRevision.trim().length === 0
      || entry.technicalReview.sources.length === 0) {
      throw new TypeError(`Consumer document ${entry.id} has incomplete manifest metadata.`);
    }
    if (entry.relatedTopicIds.length === 0
      || entry.relatedTopicIds.some(topicId => !topicIds.has(topicId))) {
      throw new TypeError(`Consumer document ${entry.id} has an unknown or empty related-topic list.`);
    }
    for (const reference of entry.technicalReview.sources) {
      if (reference.locator.trim().length === 0 || FORBIDDEN_AUTHORITY.test(reference.locator)) {
        throw new TypeError(`Consumer document ${entry.id} cites forbidden authority ${reference.locator}.`);
      }
    }
  }
  for (const document of documents) {
    if (documentIds.has(document.id) || documentUris.has(document.uri)) {
      throw new TypeError(`Duplicate consumer-document bundle identity: ${document.id}.`);
    }
    documentIds.add(document.id);
    documentUris.add(document.uri);
    if (document.content.trim().length === 0 || document.authorityReferences.length === 0) {
      throw new TypeError(`Consumer document ${document.id} has incomplete bundle metadata.`);
    }
    for (const reference of document.authorityReferences) {
      if (reference.locator.trim().length === 0 || FORBIDDEN_AUTHORITY.test(reference.locator)) {
        throw new TypeError(`Consumer document ${document.id} cites forbidden authority ${reference.locator}.`);
      }
    }
  }
  const documentUriById = new Map(documents.map(document => [document.id, document.uri]));
  if (manifestIds.size !== documentIds.size
    || [...manifestUriById].some(([id, uri]) => documentUriById.get(id) !== uri)
    || [...documentIds].some(id => !manifestIds.has(id))) {
    throw new TypeError('Consumer-document manifest and bundle must have exact two-way parity.');
  }
};

const troubleshootingReview = (
  representation: TroubleshootingRepresentation,
  manifestEntry: ConsumerDocumentManifestEntry,
  document: ConsumerDocument,
): ConsumerDocumentationDocumentReview => {
  const lines = document.content.split('\n');
  const claims = representation.entries.flatMap(entry => {
    const anchorLine = lines.indexOf(`<a id="${entry.anchor}"></a>`);
    const causeLine = `**Cause:** ${entry.cause}`;
    const guidanceLine = `**What to change:** ${entry.whatToChange}`;
    if (anchorLine < 0
      || lines[anchorLine + 5] !== causeLine
      || lines[anchorLine + 7] !== guidanceLine) {
      throw new TypeError(`Troubleshooting review cannot locate the rendered guidance for ${entry.id}.`);
    }
    return [
      retainedClaim(
        `cause-${entry.id}`,
        anchorLine + 6,
        'diagnostic',
        entry.cause,
        entry.authorities,
      ),
      retainedClaim(
        `guidance-${entry.id}`,
        anchorLine + 8,
        'diagnostic',
        entry.whatToChange,
        entry.authorities,
      ),
    ];
  });
  const firstClaim = claims[0];
  if (!firstClaim) throw new TypeError('Troubleshooting review requires at least one entry.');
  claims.push(retainedClaim(
    'code-topic-symptom-navigation',
    firstClaim.line,
    'diagnostic',
    'Code, topic, and symptom indexes target the exact anchors owned by the validated troubleshooting representation.',
    [
      api('@beehexa/workflow-designer-docs: createConsumerTroubleshootingRepresentation, assertTroubleshootingRepresentation, renderTroubleshootingContent'),
      behavior('bwd://docs/troubleshooting'),
    ],
  ));
  claims.push(retainedClaim(
    'fixed-four-part-shape',
    firstClaim.line,
    'diagnostic',
    'Every entry renders symptom, cause, what to change, and related Guidelines topic in that order.',
    [api('@beehexa/workflow-designer-docs: createConsumerTroubleshootingRepresentation, assertTroubleshootingRepresentation, renderTroubleshootingContent')],
  ));
  claims.push(retainedClaim(
    'base-resource-navigation',
    firstClaim.line,
    'diagnostic',
    'Troubleshooting fragments navigate within one readable base MCP resource rather than becoming resources.',
    [behavior('bwd://docs/troubleshooting')],
  ));
  claims.push(retainedLimitation(
    firstClaim.line,
    manifestEntry.limitations[0]!,
    firstClaim.authorities,
    'published-limitation',
  ));
  const retained = RETAINED_REVIEW_BY_DOCUMENT_ID[TROUBLESHOOTING_DOCUMENT_ID];
  if (!retained) throw new TypeError('Troubleshooting requires independently retained review evidence.');
  return {
    documentId: TROUBLESHOOTING_DOCUMENT_ID,
    reviewedRevision: retained.reviewedRevision,
    reviewedDocumentHash: retained.reviewedDocumentHash,
    claims,
    examples: [],
  };
};


const BASE_MCP_DOCUMENT_URI = /^bwd:\/\/[^/?#]+(?:\/[^/?#]+)*$/;
const PACKAGE_ARTIFACT = /^@beehexa\/workflow-designer-[a-z-]+$/;
const FORBIDDEN_CONSUMER_NAVIGATION_LOCATOR =
  /(?:planning-artifacts|implementation-artifacts|technicalReview|authorityReferences|(?:^|[/\\])evidence[/\\]|(?:^|[/\\])spec-[^/\\]*\.md|(?:^|[/\\])story-[^/\\]*\.md|(?:^|[/\\])packages[/\\]|(?:^|[/\\])home[/\\]|(?:^|[/\\])config[/\\]|^[A-Za-z]:[\\/]|^file:\/\/)/i;

const createConsumerDocumentationIndex = (
  manifestEntries: readonly ConsumerDocumentManifestEntry[],
  indexClassById: ReadonlyMap<string, AuthoredIndexClass>,
): readonly ConsumerDocumentationIndexEntry[] => {
  const manifestRows: ConsumerDocumentationIndexEntry[] = manifestEntries.map(entry => ({
    id: entry.id,
    documentClass: indexClassById.get(entry.id)
      ?? (entry.kind === 'generated-reference' ? 'generated-reference' : 'chapter'),
    title: entry.title,
    owningArtifact: null,
    locatorKind: 'mcp-uri',
    locator: entry.uri,
  }));
  const packageRows: ConsumerDocumentationIndexEntry[] = packageReadmeIndex.map(entry => ({
    id: entry.id,
    documentClass: 'package-readme',
    title: entry.title,
    owningArtifact: entry.artifact,
    locatorKind: 'artifact-relative',
    locator: entry.locator,
  }));
  return deepFreeze([
    ...manifestRows,
    ...packageRows,
    {
      id: 'profile-examples',
      documentClass: 'example-document',
      title: 'Workflow Designer profile examples',
      owningArtifact: null,
      locatorKind: 'mcp-uri',
      locator: 'bwd://examples/profiles',
    },
  ]);
};

export const assertConsumerDocumentationIndexMatches = (
  value: readonly ConsumerDocumentationIndexEntry[],
  expected: readonly ConsumerDocumentationIndexEntry[],
): void => {
  if (!Array.isArray(value)) {
    throw new TypeError('Consumer documentation index must be an array.');
  }
  const expectedById = new Map(expected.map(entry => [entry.id, entry]));
  const seenIds = new Set<string>();
  const seenNavigationIdentities = new Set<string>();
  for (const [index, entry] of value.entries()) {
    if (entry === null || typeof entry !== 'object') {
      throw new TypeError(`Consumer documentation index row ${index} is not an object.`);
    }
    const identity = typeof entry.id === 'string' && entry.id.length > 0
      ? entry.id
      : `row ${index}`;
    if (typeof entry.id !== 'string' || entry.id.trim().length === 0) {
      throw new TypeError(`Consumer documentation index ${identity} has no stable id.`);
    }
    if (typeof entry.title !== 'string' || entry.title.trim().length === 0) {
      throw new TypeError(`Consumer documentation index entry ${identity} has no title.`);
    }
    if (typeof entry.locator !== 'string' || entry.locator.trim().length === 0) {
      throw new TypeError(
        `Consumer documentation index entry ${identity} has invalid locator ${String(entry.locator)}.`,
      );
    }
    if (entry.owningArtifact !== null && typeof entry.owningArtifact !== 'string') {
      throw new TypeError(`Consumer documentation index entry ${identity} has an invalid artifact.`);
    }
    if (seenIds.has(entry.id)) {
      throw new TypeError(`Duplicate consumer documentation index id ${identity}.`);
    }
    seenIds.add(entry.id);
    const navigationIdentity = `${entry.owningArtifact ?? ''}\u0000${entry.locator}`;
    if (seenNavigationIdentities.has(navigationIdentity)) {
      throw new TypeError(
        `Duplicate consumer documentation locator ${entry.locator} in ${identity} `
          + `for ${entry.owningArtifact ?? 'MCP navigation'}.`,
      );
    }
    seenNavigationIdentities.add(navigationIdentity);
    if (entry.locator.includes('#') || FORBIDDEN_CONSUMER_NAVIGATION_LOCATOR.test(entry.locator)) {
      throw new TypeError(
        `Consumer documentation index entry ${identity} has forbidden locator ${entry.locator}.`,
      );
    }
    if (entry.documentClass === 'package-readme') {
      if (entry.locatorKind !== 'artifact-relative'
        || entry.locator !== 'README.md'
        || entry.owningArtifact === null
        || !PACKAGE_ARTIFACT.test(entry.owningArtifact)) {
        throw new TypeError(
          `Consumer documentation package entry ${identity} has invalid locator ${entry.locator}.`,
        );
      }
    } else if (entry.documentClass === 'chapter'
      || entry.documentClass === 'generated-reference'
      || entry.documentClass === 'example-document'
      || entry.documentClass === 'best-practice'
      || entry.documentClass === 'use-case') {
      if (entry.locatorKind !== 'mcp-uri'
        || entry.owningArtifact !== null
        || !BASE_MCP_DOCUMENT_URI.test(entry.locator)) {
        throw new TypeError(
          `Consumer documentation MCP entry ${identity} has invalid locator ${entry.locator}.`,
        );
      }
    } else {
      throw new TypeError(
        `Consumer documentation index entry ${identity} has invalid class `
          + `${entry.documentClass} for locator ${entry.locator}.`,
      );
    }
    if (!expectedById.has(entry.id)) {
      throw new TypeError(
        `Unexpected consumer documentation index entry ${identity} at locator ${entry.locator}.`,
      );
    }
    const expectedEntry = expectedById.get(entry.id)!;
    if (entry.documentClass !== expectedEntry.documentClass
      || entry.title !== expectedEntry.title
      || entry.owningArtifact !== expectedEntry.owningArtifact
      || entry.locatorKind !== expectedEntry.locatorKind
      || entry.locator !== expectedEntry.locator) {
      throw new TypeError(
        `Consumer documentation index entry ${identity} at locator ${entry.locator} `
          + 'does not match its authority.',
      );
    }
  }
  for (const expectedEntry of expected) {
    if (!seenIds.has(expectedEntry.id)) {
      throw new TypeError(`Consumer documentation index is missing ${expectedEntry.id}.`);
    }
  }
  if (value.length !== expected.length) {
    throw new TypeError(
      `Consumer documentation index has ${value.length} rows; expected ${expected.length}.`,
    );
  }
  for (let index = 0; index < expected.length; index += 1) {
    if (value[index]?.id !== expected[index]?.id) {
      throw new TypeError(
        `Consumer documentation index entry ${value[index]?.id ?? expected[index]!.id} is out of order.`,
      );
    }
  }
};

export const createConsumerDocumentation = (
  topicDocuments: readonly TopicDocument[],
): Readonly<{
  readonly manifest: readonly ConsumerDocumentManifestEntry[];
  readonly bundle: readonly ConsumerDocument[];
  readonly assets: readonly ConsumerDocumentationAsset[];
  readonly reviewReport: ConsumerDocumentationReviewReport;
  readonly index: readonly ConsumerDocumentationIndexEntry[];
}> => {
  const troubleshootingRepresentation = createConsumerTroubleshootingRepresentation(topicDocuments);
  const troubleshooting = troubleshootingDocument(topicDocuments, troubleshootingRepresentation);
  const authoredDocuments = AUTHORED_DOCUMENTS.flatMap(record =>
    record.kind === 'glossary' ? [troubleshooting, record] : [record]);
  const unlinkedRecords = [...authoredDocuments, ...generatedDocuments(topicDocuments)]
    .map(withNonCodingPathSection);
  // This generated document is one byte contract across release, consumer, knowledge, and MCP.
  const linkedRecords = unlinkedRecords.map(record => (
    isGlossaryLinkExemptDocument(record)
      ? record
      : { ...record, content: linkGlossaryFirstUses(record.content) }
  ));
  const glossaryContent = renderGlossaryContent(linkedRecords);
  const records = linkedRecords.map(record => (
    record.kind === 'glossary' ? { ...record, content: glossaryContent } : record
  ));
  const manifestEntries = records.map(record => ({
    id: record.id,
    kind: record.kind,
    title: record.title,
    audience: record.audience,
    prerequisites: record.prerequisites,
    summary: record.summary,
    relatedTopicIds: record.relatedTopicIds,
    uri: `bwd://docs/${record.id}`,
    nonCodingPath: record.nonCodingPath,
    technicalReview: {
      status: 'reviewed' as const,
      reviewedRevision: REVIEWED_REVISION,
      sources: record.sources,
    },
    limitations: record.limitations,
  }));
  const bundleDocuments = records.map(record => ({
    id: record.id,
    uri: `bwd://docs/${record.id}`,
    mediaType: 'text/markdown' as const,
    content: record.content,
    authorityReferences: record.sources,
  }));
  assertConsumerDocumentationNonCodingPath(manifestEntries);
  assertConsumerDocumentation(manifestEntries, bundleDocuments, topicDocuments);
  const assetValidation = validateConsumerDocumentationAssets({
    documents: bundleDocuments,
    assets: consumerDocumentationAssets,
  });
  if (!assetValidation.ok) {
    throw new TypeError(
      `Consumer documentation offline assets are invalid: ${JSON.stringify(
        assetValidation.diagnostics,
      )}`,
    );
  }
  const troubleshootingManifest = manifestEntries.find(
    entry => entry.id === TROUBLESHOOTING_DOCUMENT_ID,
  )!;
  const troubleshootingBundle = bundleDocuments.find(
    document => document.id === TROUBLESHOOTING_DOCUMENT_ID,
  )!;
  const currentTroubleshootingReview = troubleshootingReview(
    troubleshootingRepresentation,
    troubleshootingManifest,
    troubleshootingBundle,
  );
  const currentDiagnosticReferenceReview =
    RETAINED_REVIEW_BY_DOCUMENT_ID[DIAGNOSTIC_REFERENCE_DOCUMENT_ID]!;
  const reviewReport: ConsumerDocumentationReviewReport = {
    reviewedRevision: REVIEWED_REVISION,
    documents: RETAINED_DOCUMENT_IDS.map(documentId => {
      if (documentId === TROUBLESHOOTING_DOCUMENT_ID) return currentTroubleshootingReview;
      if (documentId === DIAGNOSTIC_REFERENCE_DOCUMENT_ID) {
        return currentDiagnosticReferenceReview;
      }
      return RETAINED_REVIEW_BY_DOCUMENT_ID[documentId]!;
    }),
  };
  const index = createConsumerDocumentationIndex(
    manifestEntries,
    new Map(records.flatMap(record =>
      record.indexClass === undefined ? [] : [[record.id, record.indexClass] as const])),
  );
  assertConsumerDocumentationIndexMatches(index, index);
  return deepFreeze({
    manifest: manifestEntries,
    bundle: bundleDocuments,
    assets: consumerDocumentationAssets,
    reviewReport,
    index,
  });
};

const sameAuthorities = (
  actual: readonly ReviewSource[],
  expected: readonly ReviewSource[],
): boolean => actual.length === expected.length && actual.every((authority, index) => {
  const retained = expected[index];
  return retained?.kind === authority.kind && retained.locator === authority.locator;
});

const diagnosticLine = (line: number | undefined, fallback = 1): number =>
  Number.isInteger(line) && (line ?? 0) >= 1 ? line! : fallback;

export const validateConsumerDocumentationReview = (
  input: ConsumerDocumentationReviewInput,
): ConsumerDocumentationReviewValidation => {
  const diagnostics: ConsumerDocumentationReviewDiagnostic[] = [];
  const manifestById = new Map<string, ConsumerDocumentManifestEntry>();
  const bundleById = new Map<string, ConsumerDocument>();
  const reviewById = new Map<string, ConsumerDocumentationDocumentReview>();
  const publicDocumentUris = new Set<string>();

  for (const entry of input.manifest) {
    if (manifestById.has(entry.id)) {
      diagnostics.push({ code: 'DOCS_CLAIM_REVIEW_INVALID', documentId: entry.id, line: 1 });
    } else {
      manifestById.set(entry.id, entry);
    }
  }
  for (const document of input.bundle) {
    if (bundleById.has(document.id)) {
      diagnostics.push({ code: 'DOCS_CLAIM_REVIEW_INVALID', documentId: document.id, line: 1 });
    } else {
      bundleById.set(document.id, document);
      publicDocumentUris.add(document.uri);
    }
  }
  for (const review of input.report.documents) {
    if (reviewById.has(review.documentId)) {
      diagnostics.push({
        code: 'DOCS_CLAIM_REVIEW_INVALID',
        documentId: review.documentId,
        line: 1,
      });
    } else {
      reviewById.set(review.documentId, review);
    }
  }

  if (input.manifest.length !== RETAINED_DOCUMENT_IDS.length
    || input.bundle.length !== RETAINED_DOCUMENT_IDS.length
    || input.report.documents.length !== RETAINED_DOCUMENT_IDS.length) {
    diagnostics.push({
      code: 'DOCS_CLAIM_REVIEW_INVALID',
      documentId: RETAINED_DOCUMENT_IDS[0],
      line: 1,
    });
  }

  for (const documentId of RETAINED_DOCUMENT_IDS) {
    const isTroubleshooting = documentId === TROUBLESHOOTING_DOCUMENT_ID;
    const retained = RETAINED_REVIEW_BY_DOCUMENT_ID[documentId];
    if (retained === undefined) {
      diagnostics.push({ code: 'DOCS_CLAIM_REVIEW_MISSING', documentId, line: 1 });
      continue;
    }
    const entry = manifestById.get(documentId);
    const document = bundleById.get(documentId);
    const review = reviewById.get(documentId);
    if (!entry || !document || document.uri !== entry.uri || !review) {
      diagnostics.push({ code: 'DOCS_CLAIM_REVIEW_MISSING', documentId, line: 1 });
      continue;
    }

    if (entry.technicalReview.status !== 'reviewed') {
      diagnostics.push({ code: 'DOCS_CLAIM_REVIEW_INVALID', documentId, line: 1 });
    }
    const currentDocumentHash = hashReviewDocument(entry, document);
    const expectedDocumentHash = retained.reviewedDocumentHash;
    const expectedReviewedRevision = retained.reviewedRevision;
    if (input.report.reviewedRevision.trim().length === 0
      || input.report.reviewedRevision !== REVIEWED_REVISION
      || entry.technicalReview.reviewedRevision !== REVIEWED_REVISION
      || review.reviewedRevision !== expectedReviewedRevision
      || review.reviewedRevision !== input.report.reviewedRevision
      || review.reviewedRevision !== entry.technicalReview.reviewedRevision
      || review.reviewedDocumentHash !== expectedDocumentHash
      || currentDocumentHash !== expectedDocumentHash) {
      diagnostics.push({ code: 'DOCS_CLAIM_REVIEW_STALE', documentId, line: 1 });
    }

    const currentAuthorities = new Set(
      [...entry.technicalReview.sources, ...document.authorityReferences]
        .map(authority => `${authority.kind}\0${authority.locator}`),
    );
    const actualClaimById = new Map<string, ConsumerDocumentationClaimReview>();
    for (const claim of review.claims) {
      if (actualClaimById.has(claim.id)) {
        diagnostics.push({
          code: 'DOCS_CLAIM_REVIEW_INVALID',
          documentId,
          line: diagnosticLine(claim.line),
          claimId: claim.id,
        });
      } else {
        actualClaimById.set(claim.id, claim);
      }
    }
    if (isTroubleshooting) {
      const lines = document.content.split('\n');
      const renderedEntryCount = lines.filter(line =>
        /^<a id="troubleshooting-(?!topic-)[^"]+"><\/a>$/u.test(line)).length;
      const expectedClaimCount = (renderedEntryCount * 2) + 4;
      const limitationClaims = review.claims.filter(claim =>
        claim.id === 'published-limitation'
        && claim.disposition === 'limitation'
        && claim.limitation === entry.limitations[0]);
      if (review.claims.length !== expectedClaimCount
        || limitationClaims.length !== 1
        || review.examples.length !== 0) {
        diagnostics.push({ code: 'DOCS_CLAIM_REVIEW_INVALID', documentId, line: 1 });
      }
      for (const claim of review.claims) {
        const claimLine = diagnosticLine(claim.line);
        const line = lines[claimLine - 1];
        const precedingAnchor = lines.slice(0, claimLine).findLast(candidate =>
          /<a id="[^"]+"><\/a>/u.test(candidate));
        const isCause = claim.id.startsWith('cause-');
        const isGuidance = claim.id.startsWith('guidance-');
        const isActionable = isCause || isGuidance;
        const entryId = isCause
          ? claim.id.slice('cause-'.length)
          : claim.id.slice('guidance-'.length);
        const expectedEntryAnchor = entryId.startsWith('catalogue-')
          ? `troubleshooting-${entryId.slice('catalogue-'.length)}`
          : `troubleshooting-${entryId}`;
        const fieldPrefix = isCause ? '**Cause:** ' : '**What to change:** ';
        const ownsExactRenderedStatement = !isActionable
          || (precedingAnchor === `<a id="${expectedEntryAnchor}"></a>`
            && line === `${fieldPrefix}${claim.statement}`);
        const isPublishedLimitation = claim.id === 'published-limitation';
        if (typeof line !== 'string' || line.trim().length === 0
          || precedingAnchor === undefined
          || claim.statement.trim().length === 0
          || !ownsExactRenderedStatement
          || (!isPublishedLimitation
            && !isActionable
            && !Object.hasOwn(TROUBLESHOOTING_SUMMARY_CLAIM_IDS, claim.id))
          || (!isPublishedLimitation
            && (claim.claimClass !== 'diagnostic' || claim.disposition !== 'supported'))) {
          diagnostics.push({
            code: 'DOCS_CLAIM_REVIEW_INVALID',
            documentId,
            line: claimLine,
            claimId: claim.id,
          });
        }
        if (claim.authorities.length === 0
          || claim.authorities.some(authority => {
            const kind = authority.kind as ReviewSource['kind'];
            return !Object.hasOwn(ALLOWED_REVIEW_SOURCE_KIND, kind)
              || authority.locator.trim().length === 0
              || FORBIDDEN_AUTHORITY.test(authority.locator)
              || !currentAuthorities.has(`${kind}\0${authority.locator}`);
          })) {
          diagnostics.push({
            code: 'DOCS_CLAIM_AUTHORITY_INVALID',
            documentId,
            line: claimLine,
            claimId: claim.id,
          });
        }
      }
      continue;
    }
    if (!retained) {
      diagnostics.push({ code: 'DOCS_CLAIM_REVIEW_MISSING', documentId, line: 1 });
      continue;
    }
    const retainedClaimById = new Map(retained.claims.map(claim => [claim.id, claim]));
    for (const expected of retained.claims) {
      const claim = actualClaimById.get(expected.id);
      if (!claim) {
        diagnostics.push({
          code: 'DOCS_CLAIM_REVIEW_INVALID',
          documentId,
          line: expected.line,
          claimId: expected.id,
        });
        continue;
      }
      const claimClass = claim.claimClass as ConsumerDocumentationClaimClass;
      const disposition = claim.disposition as ConsumerDocumentationClaimDisposition;
      if (claim.line !== expected.line
        || claim.statement !== expected.statement
        || claimClass !== expected.claimClass
        || disposition !== expected.disposition
        || claim.limitation !== expected.limitation
        || !Object.hasOwn(ALLOWED_CLAIM_CLASS, claimClass)
        || !Object.hasOwn(ALLOWED_CLAIM_DISPOSITION, disposition)
        || (claimClass === 'limitation' && disposition !== 'limitation')) {
        diagnostics.push({
          code: 'DOCS_CLAIM_REVIEW_INVALID',
          documentId,
          line: expected.line,
          claimId: expected.id,
        });
      }
      if (!sameAuthorities(claim.authorities, expected.authorities)
        || claim.authorities.length === 0
        || claim.authorities.some(authority => {
          const kind = authority.kind as ReviewSource['kind'];
          return !Object.hasOwn(ALLOWED_REVIEW_SOURCE_KIND, kind)
            || authority.locator.trim().length === 0
            || FORBIDDEN_AUTHORITY.test(authority.locator)
            || !currentAuthorities.has(`${kind}\0${authority.locator}`);
        })) {
        diagnostics.push({
          code: 'DOCS_CLAIM_AUTHORITY_INVALID',
          documentId,
          line: expected.line,
          claimId: expected.id,
        });
      }
    }
    for (const claim of review.claims) {
      if (!retainedClaimById.has(claim.id)) {
        diagnostics.push({
          code: 'DOCS_CLAIM_REVIEW_INVALID',
          documentId,
          line: diagnosticLine(claim.line),
          claimId: claim.id,
        });
      }
    }

    for (const limitation of entry.limitations) {
      const matching = review.claims.filter(claim =>
        claim.disposition === 'limitation' && claim.limitation === limitation);
      if (matching.length !== 1) {
        const expected = retained.claims.find(claim => claim.limitation === limitation);
        diagnostics.push({
          code: 'DOCS_LIMITATION_REVIEW_UNPUBLISHED',
          documentId,
          line: expected?.line ?? 1,
          claimId: expected?.id,
        });
      }
    }
    for (const claim of review.claims) {
      if (claim.disposition === 'limitation'
        && (typeof claim.limitation !== 'string'
          || !entry.limitations.includes(claim.limitation))) {
        diagnostics.push({
          code: 'DOCS_LIMITATION_REVIEW_UNPUBLISHED',
          documentId,
          line: diagnosticLine(claim.line),
          claimId: claim.id,
        });
      }
    }

    const retainedExampleById = new Map(retained.examples.map(example => [example.id, example]));
    const actualExampleById = new Map<string, ConsumerDocumentationExampleReview>();
    for (const example of review.examples) {
      if (actualExampleById.has(example.id)) {
        diagnostics.push({
          code: 'DOCS_CLAIM_REVIEW_INVALID',
          documentId,
          line: diagnosticLine(example.line),
        });
      } else {
        actualExampleById.set(example.id, example);
      }
    }
    for (const expectedExample of retained.examples) {
      const example = actualExampleById.get(expectedExample.id);
      if (!example || example.line !== expectedExample.line) {
        diagnostics.push({
          code: 'DOCS_CLAIM_REVIEW_INVALID',
          documentId,
          line: expectedExample.line,
        });
        continue;
      }
      const expectedIdentifierByName = new Map(
        expectedExample.identifiers.map(identifier => [identifier.name, identifier]),
      );
      const actualIdentifierNames = new Set<string>();
      for (const identifier of example.identifiers) {
        const expectedIdentifier = expectedIdentifierByName.get(identifier.name);
        const duplicate = actualIdentifierNames.has(identifier.name);
        actualIdentifierNames.add(identifier.name);
        const publicDocumentLinkIsCurrent = expectedIdentifier?.declaredBy !== 'public-document'
          || (typeof expectedIdentifier.locator === 'string'
            && publicDocumentUris.has(expectedIdentifier.locator));
        if (duplicate
          || !expectedIdentifier
          || identifier.line !== expectedIdentifier.line
          || identifier.declaredBy !== expectedIdentifier.declaredBy
          || identifier.locator !== expectedIdentifier.locator
          || !publicDocumentLinkIsCurrent) {
          diagnostics.push({
            code: 'DOCS_EXAMPLE_IDENTIFIER_UNDECLARED',
            documentId,
            line: expectedIdentifier?.line ?? diagnosticLine(identifier.line, example.line),
            exampleId: example.id,
            identifier: identifier.name,
          });
        }
      }
      for (const expectedIdentifier of expectedExample.identifiers) {
        if (!actualIdentifierNames.has(expectedIdentifier.name)) {
          diagnostics.push({
            code: 'DOCS_EXAMPLE_IDENTIFIER_UNDECLARED',
            documentId,
            line: expectedIdentifier.line,
            exampleId: expectedExample.id,
            identifier: expectedIdentifier.name,
          });
        }
      }
    }
    for (const example of review.examples) {
      if (!retainedExampleById.has(example.id)) {
        diagnostics.push({
          code: 'DOCS_CLAIM_REVIEW_INVALID',
          documentId,
          line: diagnosticLine(example.line),
        });
      }
    }
  }

  for (const [documentId] of manifestById) {
    if (!RETAINED_DOCUMENT_IDS.some(retainedId => retainedId === documentId)) {
      diagnostics.push({ code: 'DOCS_CLAIM_REVIEW_INVALID', documentId, line: 1 });
    }
  }
  for (const [documentId] of bundleById) {
    if (!RETAINED_DOCUMENT_IDS.some(retainedId => retainedId === documentId)) {
      diagnostics.push({ code: 'DOCS_CLAIM_REVIEW_INVALID', documentId, line: 1 });
    }
  }
  for (const [documentId] of reviewById) {
    if (!RETAINED_DOCUMENT_IDS.some(retainedId => retainedId === documentId)) {
      diagnostics.push({ code: 'DOCS_CLAIM_REVIEW_INVALID', documentId, line: 1 });
    }
  }

  return deepFreeze({ ok: diagnostics.length === 0, diagnostics });
};

const linkPattern = /\[([^\]]+)\]\(bwd:\/\/docs\/glossary#([a-z0-9-]+)\s+"([^"]+)"\)/g;

const maskLinkDestinations = (content: string): string =>
  content.replace(/\]\([^)\n]*\)/g, matched => `]${' '.repeat(matched.length - 1)}`);

const maskNonProseCode = (content: string): string => {
  let fence: Readonly<{ marker: '`' | '~'; length: number }> | undefined;
  return content.split('\n').map(line => {
    const trimmed = line.trim();
    if (fence) {
      const closesFence = trimmed.length >= fence.length
        && [...trimmed].every(character => character === fence!.marker);
      if (closesFence) fence = undefined;
      return ' '.repeat(line.length);
    }
    const fenceStart = line.match(/^\s*(`{3,}|~{3,})/);
    if (fenceStart) {
      const delimiter = fenceStart[1]!;
      fence = { marker: delimiter[0] as '`' | '~', length: delimiter.length };
      return ' '.repeat(line.length);
    }
    return line.replace(
      INLINE_CODE_PATTERN,
      (matched: string, _ticks: string, code: string): string =>
        GLOSSARY_BY_TERM[code] ? matched : ' '.repeat(matched.length),
    );
  }).join('\n');
};

const diagnostic = (
  document: ConsumerDocument,
  line: number,
  message: string,
): ConsumerTerminologyDiagnostic => ({
  documentId: document.id,
  uri: document.uri,
  line,
  message,
});

export const validateConsumerTerminology = (
  documents: readonly ConsumerDocument[],
): ConsumerTerminologyValidation => {
  const diagnostics: ConsumerTerminologyDiagnostic[] = [];
  const glossaryDocuments = documents.filter(document => document.id === 'glossary');
  const glossary = glossaryDocuments[0];
  if (glossaryDocuments.length !== 1 || !glossary) {
    const target = glossary ?? documents[0];
    diagnostics.push(target
      ? diagnostic(
        target,
        1,
        `Expected exactly one glossary document; found ${glossaryDocuments.length}.`,
      )
      : {
        documentId: 'glossary',
        uri: 'bwd://docs/glossary',
        line: 1,
        message: 'Expected exactly one glossary document; found 0.',
      });
  } else {
    const expected = renderGlossaryContent(documents);
    if (glossary.content !== expected) {
      diagnostics.push(diagnostic(
        glossary,
        1,
        'Glossary definitions, identifiers, or using-chapter lists do not match the authored bundle.',
      ));
    }
  }

  for (const document of documents) {
    if (document.id === 'glossary') continue;
    const termRulesApply = !isGlossaryLinkExemptDocument(document);
    const linkCountByAnchor: Record<string, number> = {};
    const firstLinkIndexByAnchor: Record<string, number> = {};
    for (const match of document.content.matchAll(linkPattern)) {
      const label = match[1]!.replaceAll('`', '');
      const anchor = match[2]!;
      const inlineDefinition = match[3]!;
      const entry = GLOSSARY_BY_ANCHOR[anchor];
      const line = document.content.slice(0, match.index).split('\n').length;
      if (!entry) {
        diagnostics.push(diagnostic(document, line, `Unknown glossary anchor "${anchor}".`));
        continue;
      }
      linkCountByAnchor[anchor] = (linkCountByAnchor[anchor] ?? 0) + 1;
      firstLinkIndexByAnchor[anchor] ??= match.index;
      if (label !== entry.term) {
        diagnostics.push(diagnostic(
          document,
          line,
          `Use canonical spelling "${entry.term}" for glossary anchor "${anchor}".`,
        ));
      }
      if (inlineDefinition !== entry.definition) {
        diagnostics.push(diagnostic(
          document,
          line,
          `Use the canonical inline definition for "${entry.term}".`,
        ));
      }
    }

    const visibleContent = maskLinkDestinations(document.content);
    const proseContent = maskNonProseCode(visibleContent);
    const lines = visibleContent.split('\n');
    for (const entry of termRulesApply ? CORE_GLOSSARY_ENTRIES : []) {
      const separatorTolerantTerm = entry.term
        .split(' ')
        .map(part => escapeRegularExpression(part))
        .join('[ _-]+');
      const variantPattern = new RegExp(
        `(?<![A-Za-z0-9_])${separatorTolerantTerm}(?![A-Za-z0-9_])`,
        'gi',
      );
      let firstOccurrence = -1;
      for (const match of proseContent.matchAll(variantPattern)) {
        firstOccurrence = firstOccurrence < 0 ? match.index : firstOccurrence;
        if (match[0] !== entry.term) {
          const line = proseContent.slice(0, match.index).split('\n').length;
          diagnostics.push(diagnostic(
            document,
            line,
            `Use canonical spelling "${entry.term}" instead of "${match[0]}".`,
          ));
        }
      }

      const count = linkCountByAnchor[entry.anchor] ?? 0;
      if (count > 1) {
        diagnostics.push(diagnostic(
          document,
          1,
          `Glossary term "${entry.term}" must be linked only at its first occurrence.`,
        ));
      }
      const firstLinkIndex = firstLinkIndexByAnchor[entry.anchor];
      if (firstOccurrence >= 0 && (
        count === 0
        || (firstLinkIndex !== undefined && firstOccurrence < firstLinkIndex)
      )) {
        const line = proseContent.slice(0, firstOccurrence).split('\n').length;
        diagnostics.push(diagnostic(
          document,
          line,
          `Link the first occurrence of "${entry.term}" to its glossary entry.`,
        ));
      }
    }

    for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
      for (const codeMatch of lines[lineIndex]!.matchAll(/`([^`]+)`/g)) {
        const authoredIdentifier = codeMatch[1]!;
        const expectedIdentifier =
          IDENTIFIER_BY_FINGERPRINT[identifierFingerprint(authoredIdentifier)];
        if (expectedIdentifier && expectedIdentifier !== authoredIdentifier) {
          diagnostics.push(diagnostic(
            document,
            lineIndex + 1,
            `Preserve the exact public identifier "${expectedIdentifier}".`,
          ));
        }
      }
    }
  }

  return deepFreeze({ ok: diagnostics.length === 0, diagnostics });
};
