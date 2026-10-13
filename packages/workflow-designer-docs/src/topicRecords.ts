import {
  BUILT_IN_DESIGNER_THEME_IDS,
  DESIGNER_COMPILER_PROTOCOL_VERSION,
  DESIGNER_CONNECTIVITY_EDGE_PATHS,
  DESIGNER_CONNECTIVITY_HANDLE_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS,
  DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
  DESIGNER_CONNECTIVITY_STROKES,
  DESIGNER_DIAGNOSTIC_CATALOG,
  DESIGNER_PROFILE_AUTHORING_VOCABULARY,
  DESIGNER_NODE_RULE_MATCH_FIELDS,
  DESIGNER_NODE_RULE_PRECEDENCE,
  DESIGNER_PROFILE_LIMITS,
  DESIGNER_PROFILE_SCHEMA_VERSION,
  type DesignerDiagnosticTopicId,
} from '@beehexa/workflow-designer-profile';
import type { AuthoringVocabularyEntry, JsonValue, TopicRecord } from './contracts.js';
import { consumerAuthoringVocabulary } from './consumerDocumentation.js';
import { CANONICAL_TYPE_RESOLUTION_EXAMPLE } from './canonicalTypeResolution.js';

export const CANONICAL_TOPIC_IDS = Object.freeze([
  'onboarding',
  'playground',
  'import-export',
  'host-integration',
  'customization',
  'node-rules',
  'connectivity',
  'storage',
  'inline-content',
] as const);

export type CanonicalTopicId = typeof CANONICAL_TOPIC_IDS[number];

const deepFreeze = <T>(value: T): T => {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  return Object.freeze(value);
};

const diagnosticCodesForTopic = (topicId: DesignerDiagnosticTopicId): readonly string[] =>
  DESIGNER_DIAGNOSTIC_CATALOG
    .filter(entry => entry.topicId === topicId)
    .map(entry => entry.code);

const starterShape = {
  geometry: 'rectangle',
  sizing: { mode: 'fixed', width: 240, height: 96 },
} as const;

const starterProfile = {
  schemaVersion: DESIGNER_PROFILE_SCHEMA_VERSION,
  metadata: { id: 'starter', name: 'Starter profile' },
  activeThemeId: BUILT_IN_DESIGNER_THEME_IDS[0],
  themes: {},
  tokens: {},
  shapes: {
    default: starterShape,
    unknown: starterShape,
    action: starterShape,
    source: starterShape,
    target: starterShape,
  },
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
} as const;
type AuthoredTopicRecord = Omit<TopicRecord, 'authoringVocabulary'>;

const authoringVocabularyByTopic: Readonly<
  Partial<Record<CanonicalTopicId, readonly AuthoringVocabularyEntry[]>>
> = Object.freeze({
  customization: Object.freeze(DESIGNER_PROFILE_AUTHORING_VOCABULARY.filter(entry =>
    entry.vocabulary === 'semantic-token'
    || entry.vocabulary === 'theme-style-region'
    || entry.vocabulary === 'theme-style-property')),
  'node-rules': Object.freeze(DESIGNER_PROFILE_AUTHORING_VOCABULARY.filter(entry =>
    entry.vocabulary === 'node-rule-match-field')),
  'inline-content': Object.freeze(consumerAuthoringVocabulary.entries.filter(entry =>
    entry.vocabulary === 'content-slot')),
});


/**
 * The sole author-owned semantic source for workflow-designer guidance.
 * Rendered prose and hashes are derived from these typed records.
 */
const authoredTopicRecords: readonly AuthoredTopicRecord[] = [
  {
    id: 'onboarding',
    version: '2.2.0',
    fields: [
      {
        path: '$.packageResponsibilities',
        meaning: 'Graphkit owns independent packages: profile validates portable policy, core compiles renderer-neutral scenes, React/Vue/Vanilla mount views, playground hosts authoring, docs owns canonical knowledge, MCP exposes it to agents, and the AI toolkit installs skills or client configuration. The dedicated extension bundles these capabilities but is not required.',
        defaultValue: {
          '@beehexa/workflow-designer-profile': 'portable profile contracts',
          '@beehexa/workflow-designer-core': 'profile and workflow compilation',
          '@beehexa/workflow-designer-playground': 'interactive authoring host',
          '@beehexa/workflow-designer-docs': 'canonical guidance and documentation validation',
          '@beehexa/workflow-designer-mcp': 'independent stdio tools and resources',
          '@beehexa/workflow-designer-ai-toolkit': 'independent agent skills and explicit client setup',
          '@beehexa/workflow-designer-vscode': 'dedicated extension bundling MCP, toolkit and playground',
        },
        examples: [{
          adapters: [
            '@beehexa/workflow-designer-react',
            '@beehexa/workflow-designer-vue',
            '@beehexa/workflow-designer-vanilla',
          ],
        }],
      },
      {
        path: '$.installation',
        meaning: 'Builds in the standalone Graphkit repository, then chooses MCP, AI toolkit, playground, consumer packages or the dedicated VSIX independently. Registry publication and external approvals are not functional prerequisites.',
        defaultValue: [
          'corepack yarn install',
          'corepack yarn build:packages',
          'corepack yarn package:local',
          'code --install-extension <generated-vsix> --force',
        ],
        examples: [{
          prerequisites: [
            'Graphkit checkout with Node >=22.13 and Corepack for development',
            'only the VSIX route needs VS Code ^1.90.0 and redhat.vscode-yaml >=1.22.0',
          ],
          routeStatus: 'Local packed artifacts work outside the checkout; registry publication and Marketplace listing are outside development scope.',
          standalonePlayground: 'corepack yarn playground',
          standaloneMcp: 'corepack yarn mcp',
        }],
      },
      {
        path: '$.mcpSourceAlternative',
        meaning: 'Runs the standalone MCP without an extension. Packed local archives use explicit --package arguments and the workflow-designer-mcp binary; agent authentication is separate from server protocol functionality.',
        defaultValue: {
          configPath: '<consumer-project>/.mcp.json',
          launchMode: 'local-package',
          savedEntry: {
            command: 'npx',
            args: ['--yes', '--package=/absolute/path/to/workflow-designer-mcp.tgz', 'workflow-designer-mcp'],
          },
        } as JsonValue,
        examples: [{
          prerequisite: 'An installed Node runtime meeting the MCP package engine requirement and locally packed dependency closure',
          dependencyArchives: 'Add --package=/absolute/path/to/sibling.tgz for each required unpublished sibling archive before the executable.',
          skillsOnly: 'workflow-designer-ai-toolkit install --client claude --scope project --skills-only',
          mcpOnly: 'workflow-designer-ai-toolkit install --client claude --scope project --mcp-only --mcp-package=/absolute/path/to/workflow-designer-mcp.tgz',
          routeStatus: 'No editor, registry publication, fixed historical client version or review approval is required.',
        } as JsonValue],
      },
      {
        path: '$.starterProfile',
        meaning: 'Provides a complete safe DesignerProfile v1 that compiles before any optional theme, rule, content, canvas, or sample-workflow customization is added.',
        defaultValue: starterProfile as JsonValue,
        examples: [starterProfile as JsonValue],
      },
      {
        path: '$.start',
        meaning: 'Starts by validating the complete profile with compileDesignerProfile, then passes profile, workflow, design, and registrations to the core compile boundary before mounting a renderer or workspace.',
        defaultValue: 'const profile = compileDesignerProfile(starterProfile);',
        examples: [
          'const result = await compile({ profile, workflow, design, registrations: [] });',
          'const mount = mountPlaygroundWorkspace({ container, studioSession, compositionSession, historySession, renderers: { adapters: { vanilla: createVanillaPlaygroundRendererAdapter({ designer, handlers }) }, initialMode: \'vanilla\' }, initialViewportWidth: 1280 });',
        ],
      },
      {
        path: '$.continueWith',
        meaning: 'Continues with customization and node rules, then connectivity, inline content, playground, import/export, storage, and host integration.',
        defaultValue: ['customization', 'node-rules', 'connectivity'],
        examples: [['inline-content', 'playground'], ['import-export', 'storage', 'host-integration']],
      },
    ],
    relatedDiagnosticCodes: diagnosticCodesForTopic('onboarding'),
    relatedTopicIds: ['customization', 'playground'],
  },
  {
    id: 'playground',
    version: '1.2.0',
    fields: [
      {
        path: '$.initialDestination',
        meaning: 'Selects a published PlaygroundWorkspaceDestinationId; mountPlaygroundWorkspace defaults to workbench and does not create a parallel served route.',
        defaultValue: 'workbench',
        examples: ['workbench', 'workflow-composer', 'theme-studio', 'shape-studio', 'node-rule-studio', 'connectivity-studio', 'content-preview', 'import-export', 'storage', 'diagnostics', 'guidelines'],
      },
      {
        path: '$.rendererMode',
        meaning: 'The @beehexa/workflow-designer-playground library starts with no active renderer until createPlaygroundSession(...).activate(mode) succeeds, then selects exactly one published PlaygroundRendererMode over the same renderer-neutral workflow scene. mountPlaygroundWorkspace mounts its required renderers.initialMode into the Workflow canvas, offers every registered adapter as a Renderer toolbar button, and switches through setRendererMode without changing profile, workflow, selection or diagnostics; a mode that fails to mount leaves the previous renderer showing and states DESIGNER_PLAYGROUND_RENDERER_MOUNT_FAILED on the canvas. React, Vue, and Vanilla are library modes; the shipped playground app is vanilla-only and does not offer a renderer switcher.',
        defaultValue: null,
        examples: ['react', 'vue', 'vanilla', null],
      },
      {
        path: '$.sampleWorkflowId',
        meaning: 'Selects a bounded sample workflow from the active profile for interactive inspection.',
        defaultValue: null,
        examples: ['sample-order-sync', null],
      },
    ],
    relatedDiagnosticCodes: diagnosticCodesForTopic('playground'),
    relatedTopicIds: ['onboarding', 'storage'],
  },
  {
    id: 'import-export',
    version: '1.1.0',
    fields: [
      {
        path: '$.format',
        meaning: 'Selects YAML profile text or the bounded portable sample-bundle envelope at an explicit import boundary.',
        defaultValue: 'yaml',
        examples: ['yaml', 'sample-bundle'],
      },
      {
        path: '$.portableProfile',
        meaning: 'Contains only portable profile fields; local handles, compiled objects, functions, and host state are rejected.',
        defaultValue: starterProfile as JsonValue,
        examples: [starterProfile as JsonValue],
      },
      {
        path: '$.secretAcknowledgements',
        meaning: 'Records explicit acknowledgements for every credential-shaped value detected before export.',
        defaultValue: [],
        examples: [['designer.yaml::$.tokens.clientSecret']],
      },
      {
        path: '$.yamlByteLimit',
        meaning: 'Caps YAML input before parsing so preview and import share the same resource boundary.',
        defaultValue: DESIGNER_PROFILE_LIMITS.maxYamlBytes,
        examples: [DESIGNER_PROFILE_LIMITS.maxYamlBytes],
      },
      {
        path: '$.migrationPreview',
        meaning: 'Validates and migrates YAML through prepareDesignerProfileYamlImport, reports source and target schema versions, and serializes canonical migrated YAML without activating a profile or accepting a workspace/file target.',
        defaultValue: { sourceSchemaVersion: 1, targetSchemaVersion: 1, migrationRequired: false },
        examples: [{ sourceSchemaVersion: 0, targetSchemaVersion: 1, migrationRequired: true }],
      },
    ],
    relatedDiagnosticCodes: diagnosticCodesForTopic('import-export'),
    relatedTopicIds: ['storage', 'customization'],
  },
  {
    id: 'host-integration',
    version: '1.5.0',
    fields: [
      {
        path: '$.compilerProtocolVersion',
        meaning: 'Negotiates the supported compiler protocol before a host registers designer capabilities.',
        defaultValue: DESIGNER_COMPILER_PROTOCOL_VERSION,
        examples: [DESIGNER_COMPILER_PROTOCOL_VERSION],
      },
      {
        path: '$.diagnosticEnvelope',
        meaning: 'Carries stable codes and payload-safe details instead of leaking arbitrary thrown values across host boundaries.',
        defaultValue: { severity: 'error', phase: 'compatibility' },
        examples: [{ code: 'DESIGNER_PROTOCOL_VERSION_UNSUPPORTED', severity: 'error', phase: 'compatibility' }],
      },
      {
        path: '$.releaseCohort',
        meaning: 'Reports exact profile, compiler, renderer, documentation, MCP, extension, protocol, and release BOM versions; startup rejects any mismatch with DESIGNER_RELEASE_COHORT_INCOMPATIBLE instead of selecting a semver fallback or runtime download.',
        defaultValue: {
          status: 'compatible',
          diagnostic: 'DESIGNER_RELEASE_COHORT_INCOMPATIBLE',
        } as JsonValue,
        examples: [{
          status: 'incompatible',
          diagnostic: 'DESIGNER_RELEASE_COHORT_INCOMPATIBLE',
        } as JsonValue],
      },
      {
        path: '$.registrationAdapters',
        meaning: 'Declares unique opaque consumer capability names; requiredCapability gates active lease actions. Protocol 1 has no separate capability-version field: consumers version their own names. Explicit host/route registration, exact acknowledgement, duplicate revocation, metadata lookup and disposal follow the public contract in bwd://docs/embedding-vanilla. Consumer adapters alone own semantic writeback; playground design authoring is not writeback and product release never depends on consumer adoption.',
        defaultValue: [],
        examples: [['consumer.step-edit.v1']],
      },
      {
        path: '$.mcpClientRegistration',
        meaning: 'Generates safe stdio client configuration for known supported/manual profiles. Exact measured clientVersion/platform pairs return supported with evidence; unmeasured pairs return manual/unverified guidance and no evidence ID, not certification or blanket denial. Only supported registrations install one beehexa-workflow-designer entry at an explicit absolute target with reviewed-hash compare-and-swap publication. Engine eligibility and protocol compatibility are not measured support.',
        defaultValue: {
          serverName: 'beehexa-workflow-designer',
          protocolVersion: '2025-06-18',
          transport: 'stdio',
        } as JsonValue,
        examples: [{
          supportedClients: ['vscode-copilot', 'claude-code', 'codex'],
          manualClients: ['cursor', 'windsurf', 'qwencode', 'generic-stdio'],
          unsupportedClients: ['claude-desktop', 'antigravity', 'gemini-compatible'],
        } as JsonValue],
      },
      {
        path: '$.mcpDoctor',
        meaning: 'After configuration preflight succeeds, diagnoses thirteen ordered checks across compatibility, exact saved registration, executable, versions, protocol, documentation, prompts, examples, profile validation, connectivity trace, workspace, baseline tools, and clean shutdown. Preflight rejection returns no Doctor report; pass, fail, and could-not-measure remain distinct.',
        defaultValue: {
          requiredChecks: ['client-compatibility', 'config-registration', 'executable-resolution', 'version-cohort', 'protocol-negotiation', 'docs-resources', 'prompt-recipes', 'example-catalog', 'profile-validation', 'trace-baseline', 'workspace-access', 'baseline-tool-call', 'clean-shutdown'],
        } as JsonValue,
        examples: [{ status: 'healthy', diagnostics: [], requirement: 'all thirteen checks pass' } as JsonValue],
      },
    ],
    relatedDiagnosticCodes: diagnosticCodesForTopic('host-integration'),
    relatedTopicIds: ['inline-content', 'playground'],
  },
  {
    id: 'customization',
    version: '1.7.0',
    fields: [
      {
        path: '$.canvas',
        meaning: 'Requires a bounded canonical JSON object. Profile validates JSON boundaries, captures own data properties without invoking accessors, lexicographically key-sorts, detaches, and deeply freezes it, but does not interpret layout semantics. Current Core omits canvas from WorkflowRendererScene and invokes Model initial layout with direction right, horizontalGap 96, verticalGap 56, workflowPadding 32, groupPadding 20, and maxOperations 250000, so React, Vue, and Vanilla receive no canvas field and canvas.direction does not configure layout. Model computeInitialLayout separately accepts only right or down as baseline layer placement; saved presentation positions are restored unless relayout is requested.',
        defaultValue: {} as JsonValue,
        examples: [{
          authoringMetadata: { gridLabel: 'sixteen-pixel-grid', preferredDirection: 'right' },
        } as JsonValue],
      },
      {
        path: '$.shapes',
        meaning: 'Maps author-defined profile-local shape ids to closed declarations with required geometry and sizing. Geometry selects one of the ten published kinds; sizing is either fixed width/height or resizable initial dimensions with optional inclusive bounds. An optional contentKey is an inert host-registry key, not inline or executable content.',
        defaultValue: {},
        examples: [{ action: starterShape }],
      },
      {
        path: '$.themes',
        meaning: 'Declares bounded theme inheritance over the built-in light and dark bases.',
        defaultValue: {},
        examples: [{ operations: { parentId: 'dark', tokens: { 'node.radius': 8 } } }],
      },
      {
        path: '$.themes.<themeId>',
        meaning: 'Declares one custom theme by naming exactly one parentId — a built-in base or another custom theme — and overriding only published semantic tokens and style regions. Inheritance is single-parent and acyclic, and every chain must terminate at a built-in base; unknown regions, unknown style properties, a missing parent, two parents, or an inheritance cycle are rejected.',
        defaultValue: { parentId: 'light' } as JsonValue,
        examples: [{
          parentId: 'dark',
          styles: {
            node: { backgroundColor: '#0f172a', borderColor: '#334155', borderStyle: 'solid', borderWidth: 2 },
            nodeTitle: { color: '#e2e8f0', fontWeight: 600 },
          },
        } as JsonValue],
      },
      {
        path: '$.themes.<themeId>.tokens',
        meaning: 'Overrides published semantic token keys inside one theme declaration; numeric tokens take numbers, focus.ringStyle takes a published ring style, and every other token takes a bounded nonblank string.',
        defaultValue: {} as JsonValue,
        examples: [{
          'node.radius': 12,
          'node.background': '#0f172a',
          'node.border': '#334155',
          'connection.strokeWidth': 2,
          'focus.ringStyle': 'solid',
        } as JsonValue],
      },
      {
        path: '$.themes.<themeId>.styles',
        meaning: 'Authors published theme-style regions. Seventeen regions reach actual vanilla, React and Vue consumers; minimap, controls, diagnosticWarning and diagnosticConflict have no rendered surface. Authoring these four, including an empty region, remains legal but emits severity-warning DESIGNER_THEME_STYLE_NOT_PROJECTED with the product-owned reason. Properties outside the declared honored sets of canvasGrid, selection, focus and connectionMarker emit the same non-fatal code. Successful YAML result/preview and compiled scenes expose frozen ordered records with themeId, region, optional property, sourcePath and a stable versioned declaration id. Diagnose all declarations, including inactive themes and overridden ancestors; omitted regions and honored properties remain quiet. Suppress by diagnostic code/id, not message matching. Each controlled replacement scene delivers its exact records in order without repeating readiness/get-designer notification or globally deduplicating IDs. Empty diagnostic workflow paths use the complete scene path only for interaction scope; nonempty diagnostic paths retain their original scope and records remain borrowed unmodified. Warnings share the existing 4,096 diagnostic ceiling; higher-priority scene errors may displace warnings, without an overflow diagnostic/marker or new aggregation policy. Semantic endpoint/connection appearance still overrides theme port fill/border and route stroke/dash.',
        defaultValue: {} as JsonValue,
        examples: [{
          nodeTitle: { color: '#123456' },
          selection: { borderColor: '#345678', borderWidth: 3 },
          controls: {},
        } as JsonValue],
      },
      {
        path: '$.tokens',
        meaning: 'Retains bounded generic portable JSON for host use. It is not the semantic theme-token channel and has no current compiler or renderer styling stage; rendered semantic overrides belong at themes.<themeId>.tokens.',
        defaultValue: {},
        examples: [{ authorNamespace: { density: 'compact' } }],
      },
    ],
    relatedDiagnosticCodes: diagnosticCodesForTopic('customization'),
    relatedTopicIds: ['node-rules', 'inline-content'],
  },
  {
    id: 'node-rules',
    version: '1.6.0',
    fields: [
      {
        path: '$.nodeRules',
        meaning: 'Declares complete enabled simple or JSONata classification rules using the published DesignerNodeRuleDeclaration grammar.',
        defaultValue: [],
        examples: [[
          {
            id: 'http',
            enabled: true,
            priority: 10,
            matcher: { displayType: 'http' },
            result: { shapeId: 'action', contentKey: 'summary', semanticRole: 'network' },
          },
          {
            id: 'jsonata-http',
            enabled: true,
            priority: 5,
            classifier: { language: 'jsonata', expression: '{"shapeId":"action"}' },
          },
        ] as JsonValue],
      },
      {
        path: '$.typeResolutionChain',
        meaning: 'Normative. DesignerProfile schema version 1 deliberately has NO fixed node-type or edge-type enum, and none is planned in the profile schema contract; schema version 1 is not a future release boundary. '
          + 'A node and its outgoing connection acquire their resolved appearance through exactly five steps. '
          + 'STEP 1 — capture the model. WorkflowStep has exactly seven optional generic members: id, key, type, displayType, provider, next and rootStep. WorkflowDefinition separately has optional entryStepIdentity; it is not an eighth simple-matcher field. WorkflowStep has no required name or routing/dialect field. '
          + 'STEP 2 — classify the node. A simple matcher declares at least one member over the seven published matcher fields, but retained unsupported or non-scalar members may normalize to zero valid exact predicates. Every normalized valid predicate must match a present snapshot field using JavaScript SameValue semantics (Object.is): comparison is case-sensitive and +0 differs from -0. Specificity counts only normalized valid exact matcher fields. Matching rules use priority descending, specificity descending, declaration index ascending and rule id ascending. JSONata is the alternative classifier branch, may inspect the broader immutable RuleInputSnapshot, and has specificity zero. '
          + 'STEP 3 — resolve the shape result. A winner returns shapeId plus optional semanticRole, contentKey, styleKey and connectivityKey. shapeId is required and must reference the shapes catalog. No match resolves to default. A retained invalid matcher makes the rule applicable and resolves to unknown only after all of that rule’s normalized valid predicates match; otherwise that rule is ignored and ordinary winner or no-match fallback resolution continues. A failed applicable JSONata evaluation also resolves to unknown. Profiles with node rules must declare default and a fixed rectangle unknown shape. '
          + 'STEP 4 — select by endpoints. A connectivity selector contains only optional sourceShapeId and targetShapeId, requires at least one, treats an omitted endpoint as a wildcard, and checks supplied ids against the shapes catalog. It cannot inspect step fields, semanticRole, connectivityKey, labels or route kinds. Rules use priority descending, endpoint specificity descending, declaration index ascending and rule id ascending. '
          + 'STEP 5 — resolve the complete connection appearance. The winning connectivity rule supplies color, edge path and stroke, marker form and placement, and source and target handle forms. When no rule matches, only color comes from the active theme token connection.stroke; Core supplies the fixed defaults edge orthogonal/solid, marker closed-triangle/end, and circle source and target handles. '
          + 'AUTHOR-DEFINED STRINGS. shapeId, semanticRole, contentKey, styleKey and connectivityKey are open author-defined bounded strings, not a shared fixed vocabulary or shared nonblank grammar. boundedCatalogString requires each to be a non-empty valid-Unicode string no longer than DESIGNER_PROFILE_LIMITS.maxStringLength. Whitespace-only values are accepted for shapeId, semanticRole, styleKey and connectivityKey, while contentKey adds a nonblank check. Only shapeId is checked referentially against the shapes catalog. '
          + 'CURRENT CONSUMPTION AT THE DOCUMENTED COMMIT. Built-in stages consume shapeId for geometry, sizing and endpoint selection, and contentKey with precedence inline, custom, shape, global. semanticRole, styleKey and connectivityKey remain validated and carried for host use; built-in stages do not consume them, and styleKey selects no theme style.',
        defaultValue: {
          stepFields: DESIGNER_NODE_RULE_MATCH_FIELDS,
          workflowDefinitionEntryField: 'entryStepIdentity',
          nodeRulePrecedence: DESIGNER_NODE_RULE_PRECEDENCE,
          jsonataSpecificity: 0,
          connectivitySelectorFields: ['sourceShapeId', 'targetShapeId'],
          connectivityRulePrecedence: DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
          authorDefinedStrings: ['shapeId', 'semanticRole', 'contentKey', 'styleKey', 'connectivityKey'],
          currentlyConsumed: ['shapeId', 'contentKey'],
          carriedForHostUse: ['semanticRole', 'styleKey', 'connectivityKey'],
          contentResolutionPrecedence: ['inline', 'custom', 'shape', 'global'],
          noMatchAppearance: {
            colorSource: 'activeTheme.tokens.connection.stroke',
            edge: { path: 'orthogonal', stroke: 'solid' },
            marker: { form: 'closed-triangle', placement: 'end' },
            sourceHandle: { form: 'circle' },
            targetHandle: { form: 'circle' },
          },
        } as JsonValue,
        examples: [CANONICAL_TYPE_RESOLUTION_EXAMPLE as JsonValue],
      },
      {
        path: '$.nodeRules[].classifier',
        meaning: 'Defines the JSONata branch as exactly language jsonata plus a bounded expression; this branch does not declare matcher or result.',
        defaultValue: { language: 'jsonata', expression: '{"shapeId":"action"}' } as JsonValue,
        examples: [{ language: 'jsonata', expression: '{"shapeId":"action","semanticRole":"source"}' } as JsonValue],
      },
      {
        path: '$.nodeRules[].matcher',
        meaning: 'Declares at least one matcher member over id, key, type, displayType, provider, next, or rootStep. Unsupported and non-scalar members are retained but may leave zero normalized valid predicates and do not increase specificity. Valid predicates use Object.is SameValue matching.',
        defaultValue: { displayType: 'http' } as JsonValue,
        examples: [{ displayType: 'http' } as JsonValue, { provider: 'hexasync', rootStep: true } as JsonValue],
      },
      {
        path: '$.nodeRules[].precedence',
        meaning: 'Orders matches by priority, specificity, declaration index, and rule id; tied winners produce a stable diagnostic.',
        defaultValue: DESIGNER_NODE_RULE_PRECEDENCE,
        examples: [DESIGNER_NODE_RULE_PRECEDENCE],
      },
      {
        path: '$.nodeRules[].trace',
        meaning: 'Projects the compiler-owned classification trace with canonical precedence, every matched provenance record, the deterministic winner, or the resolved default/unknown fallback without re-running matcher logic.',
        defaultValue: { matches: [], winner: null, fallback: { shapeId: 'default', reason: 'no-match' } } as JsonValue,
        examples: [{ matches: [], winner: null, fallback: { shapeId: 'unknown', reason: 'invalid-rule' } } as JsonValue],
      },
      {
        path: '$.nodeRules[].nodeTemplate',
        meaning: 'Expresses a reusable node template as published grammar only — one shape declaration plus the simple rule that selects it — because DesignerProfile/v1 has no separate template collection and inventing one would be a second contract.',
        defaultValue: {
          shapeId: 'action',
          shape: { geometry: 'rectangle', sizing: { mode: 'fixed', width: 240, height: 96 } },
          rule: { id: 'template-action', enabled: true, priority: 10, matcher: { displayType: 'action' }, result: { shapeId: 'action' } },
        } as JsonValue,
        examples: [{
          shapeId: 'approval',
          shape: {
            geometry: 'hexagon',
            sizing: { mode: 'resizable', initialWidth: 280, initialHeight: 120, minWidth: 180, minHeight: 80 },
            contentKey: 'summary',
          },
          rule: {
            id: 'template-approval',
            enabled: true,
            priority: 30,
            description: 'Selects the approval node template for approval display types.',
            matcher: { displayType: 'approval' },
            result: { shapeId: 'approval', contentKey: 'summary', semanticRole: 'decision' },
          },
        } as JsonValue],
      },
      {
        path: '$.nodeRules[].result',
        meaning: 'Defines the simple-rule classification with required shapeId and optional contentKey, styleKey, connectivityKey, and semanticRole.',
        defaultValue: { shapeId: 'action' } as JsonValue,
        examples: [{ shapeId: 'action', semanticRole: 'source', contentKey: 'summary' } as JsonValue],
      },
    ],
    relatedDiagnosticCodes: diagnosticCodesForTopic('node-rules'),
    relatedTopicIds: ['customization', 'connectivity'],
  },
  {
    id: 'connectivity',
    version: '1.5.0',
    fields: [
      {
        path: '$.connectivityRules',
        meaning: 'Declares complete enabled visual connection rules over source and target shape ids without inventing graph edges.',
        defaultValue: [],
        examples: [[{
          id: 'source-to-target',
          enabled: true,
          priority: 20,
          selector: { sourceShapeId: 'source', targetShapeId: 'target' },
          appearance: {
            color: '#2563eb',
            edge: { path: 'smooth-step', stroke: 'dashed' },
            marker: { form: 'closed-triangle', placement: 'end' },
            sourceHandle: { form: 'circle' },
            targetHandle: { form: 'square' },
          },
        }] as JsonValue],
      },
      {
        path: '$.connectivityRules[].appearance',
        meaning: `Uses these exact ordered closed vocabularies: DESIGNER_CONNECTIVITY_EDGE_PATHS (${DESIGNER_CONNECTIVITY_EDGE_PATHS.length}): ${DESIGNER_CONNECTIVITY_EDGE_PATHS.join(', ')}; DESIGNER_CONNECTIVITY_STROKES (${DESIGNER_CONNECTIVITY_STROKES.length}): ${DESIGNER_CONNECTIVITY_STROKES.join(', ')}; DESIGNER_CONNECTIVITY_MARKER_FORMS (${DESIGNER_CONNECTIVITY_MARKER_FORMS.length}): ${DESIGNER_CONNECTIVITY_MARKER_FORMS.join(', ')}; DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS (${DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS.length}): ${DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS.join(', ')}; DESIGNER_CONNECTIVITY_HANDLE_FORMS (${DESIGNER_CONNECTIVITY_HANDLE_FORMS.length}): ${DESIGNER_CONNECTIVITY_HANDLE_FORMS.join(', ')}. For a matched rule, Core carries its resolved color unchanged and the built-in React, Vue, and Vanilla adapters apply it to the edge, applicable marker paint channels, and both endpoint handles. Matched marker strokeWidth and opacity remain theme-controlled while matched color and strokeColor are overridden. With no match, connectionMarker theme styling can override marker paint; none and open geometry do not literally expose every fill/stroke channel.`,
        defaultValue: {
          color: '#64748b',
          edge: { path: 'orthogonal', stroke: 'solid' },
          marker: { form: 'closed-triangle', placement: 'end' },
          sourceHandle: { form: 'circle' },
          targetHandle: { form: 'circle' },
        } as JsonValue,
        examples: [{
          color: '#2563eb',
          edge: { path: 'smooth-step', stroke: 'dashed' },
          marker: { form: 'closed-triangle', placement: 'end' },
          sourceHandle: { form: 'circle' },
          targetHandle: { form: 'square' },
        } as JsonValue],
      },
      {
        path: '$.connectivityRules[].correctedForm',
        meaning: 'Resolves DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH by giving each rule a distinct priority and a selector that cannot tie on endpoint specificity, instead of leaving two equally specific equal-priority rules to be reported as a stable conflict.',
        defaultValue: [] as JsonValue,
        examples: [[
          {
            id: 'source-to-target-primary',
            enabled: true,
            priority: 30,
            description: 'Highest priority, both endpoints selected, so it cannot tie with the single-endpoint rule.',
            selector: { sourceShapeId: 'source', targetShapeId: 'target' },
            appearance: {
              color: '#2563eb',
              edge: { path: 'smooth-step', stroke: 'solid' },
              marker: { form: 'closed-triangle', placement: 'end' },
              sourceHandle: { form: 'circle' },
              targetHandle: { form: 'square' },
            },
          },
          {
            id: 'source-to-anything-fallback',
            enabled: true,
            priority: 10,
            description: 'Lower priority and one endpoint less specific, so precedence is deterministic.',
            selector: { sourceShapeId: 'source' },
            appearance: {
              color: '#64748b',
              edge: { path: 'straight', stroke: 'dashed' },
              marker: { form: 'none', placement: 'end' },
              sourceHandle: { form: 'circle' },
              targetHandle: { form: 'circle' },
            },
          },
        ] as JsonValue],
      },
      {
        path: '$.connectivityRules[].precedence',
        meaning: 'Orders matches by priority, endpoint specificity, declaration index, and rule id with deterministic conflict reporting.',
        defaultValue: DESIGNER_CONNECTIVITY_RULE_PRECEDENCE,
        examples: [DESIGNER_CONNECTIVITY_RULE_PRECEDENCE],
      },
      {
        path: '$.connectivityRules[].trace',
        meaning: 'Projects each exact compiled route appearance and compiler-owned connection trace in canonical route order; a null winner reports the already-resolved theme-default appearance rather than re-evaluating selectors.',
        defaultValue: { matches: [], winner: null, fallback: 'theme-default' } as JsonValue,
        examples: [{ matches: [], winner: null, fallback: 'theme-default' } as JsonValue],
      },
      {
        path: '$.connectivityRules[].selector',
        meaning: 'Matches only the published optional sourceShapeId and targetShapeId fields; at least one endpoint selector is required, and an omitted endpoint is a wildcard. There is no edge-type enum and no selector on step fields, semanticRole, connectivityKey, labels or route kinds: an edge is selected purely by the shape ids its two endpoint nodes resolved to, so arrow styling is reached through node classification. See the node-rules topic field $.typeResolutionChain for the full chain.',
        defaultValue: { sourceShapeId: 'source' } as JsonValue,
        examples: [{ sourceShapeId: 'source', targetShapeId: 'target' } as JsonValue],
      },
    ],
    relatedDiagnosticCodes: diagnosticCodesForTopic('connectivity'),
    relatedTopicIds: ['node-rules', 'host-integration'],
  },
  {
    id: 'storage',
    version: '1.0.0',
    fields: [
      {
        path: '$.profileFolder',
        meaning: 'Represents a user-approved local profile folder through explicit permission and recovery boundaries.',
        defaultValue: null,
        examples: [{ kind: 'directory', permission: 'readwrite' }, null],
      },
      {
        path: '$.workspace.revision',
        meaning: 'Provides optimistic concurrency for atomic local workspace saves and conflict recovery.',
        defaultValue: 0,
        examples: [0, 42],
      },
      {
        path: '$.workspace.schemaVersion',
        meaning: 'Versions the browser-local workspace envelope independently from DesignerProfile schema changes.',
        defaultValue: 1,
        examples: [1],
      },
    ],
    relatedDiagnosticCodes: diagnosticCodesForTopic('storage'),
    relatedTopicIds: ['import-export', 'playground'],
  },
  {
    id: 'inline-content',
    version: '1.4.0',
    fields: [
      {
        path: '$.content',
        meaning: 'Supplies a ReactWorkflowContentRegistry, VueWorkflowContentRegistry, or VanillaWorkflowContentRegistry: a record keyed by content key whose exact keys select trusted, unsandboxed host-native executable code, not an array of renderer ids or workflow-authored plugins.',
        defaultValue: {} as JsonValue,
        examples: [
          'const content: ReactWorkflowContentRegistry = { summary: { schemaVersion: 1, adapter: "react", slots: { "full-content": SummaryRenderProp } } };',
          'const content: VueWorkflowContentRegistry = { summary: { schemaVersion: 1, adapter: "vue", slots: { "full-content": SummaryComponent } } };',
          'const content: VanillaWorkflowContentRegistry = { summary: { schemaVersion: 1, adapter: "vanilla", slots: { "full-content": renderSummary } } };',
        ],
      },
      {
        path: '$.content.<contentKey>',
        meaning: 'Registers schemaVersion 1, the exact adapter discriminator, a partial slot record of adapter-native render functions/components, and an optional onLifecycle callback. Registrations run with host privileges; runtime fallback is not a sandbox.',
        defaultValue: { schemaVersion: 1, adapter: 'react', slots: {} } as JsonValue,
        examples: [
          { schemaVersion: 1, adapter: 'react', slots: { 'full-content': 'ReactWorkflowContentRenderProp' }, onLifecycle: 'optional callback' } as JsonValue,
          { schemaVersion: 1, adapter: 'vue', slots: { 'leading-icon': 'Vue Component' }, onLifecycle: 'optional callback' } as JsonValue,
          { schemaVersion: 1, adapter: 'vanilla', slots: { 'trailing-icon': 'VanillaWorkflowContentRenderer' }, onLifecycle: 'optional callback' } as JsonValue,
        ],
      },
      {
        path: '$.content.<contentKey>.slots',
        meaning: 'Accepts exactly the eight published slot keys, in draw order: full-content, leading-icon, trailing-icon, eyebrow, title, body, badges, footer. An admitted full-content implementation replaces only the clipped content-safe interior and suppresses the remaining seven while the designer-owned shell remains. Otherwise the seven structured slots compose in draw order. This is not content-resolution order. There is no leading, trailing or overlay slot. Example type-name strings denote adapter-native executable values rather than runtime string renderers.',
        defaultValue: {} as JsonValue,
        examples: [
          { 'full-content': 'adapter-native renderer' } as JsonValue,
          {
            'leading-icon': 'adapter-native renderer',
            eyebrow: 'adapter-native renderer',
            title: 'adapter-native renderer',
            body: 'adapter-native renderer',
            badges: 'adapter-native renderer',
            footer: 'adapter-native renderer',
            'trailing-icon': 'adapter-native renderer',
          } as JsonValue,
        ],
      },
      {
        path: '$.fallbackContentKey',
        meaning: 'Names the inert exact registry key selected only when inline, matching custom rule, and shape content keys are absent. Delivery and registry lookup require a resolved shape; without one, the selected four-entry trace remains but there is no delivery or registration diagnostic. With a resolved shape, a selected missing, incompatible, or failing registration uses visible text fallback and does not retry lower-precedence candidates.',
        defaultValue: null,
        examples: ['summary', null],
      },
      {
        path: '$.shapes.*.contentKey',
        meaning: 'Associates a portable shape declaration with an inert exact registry key while executable renderer values stay in the trusted host-owned content registry. URL-, markup-, template-, import-, and network-looking keys are not interpreted by designer-owned rendering.',
        defaultValue: null,
        examples: ['summary', 'metrics', null],
      },
    ],
    relatedDiagnosticCodes: diagnosticCodesForTopic('inline-content'),
    relatedTopicIds: ['customization', 'host-integration'],
  },
] satisfies readonly AuthoredTopicRecord[];

export const canonicalTopicRecords: readonly TopicRecord[] = deepFreeze(
  authoredTopicRecords.map(record => ({
    ...record,
    authoringVocabulary: authoringVocabularyByTopic[record.id as CanonicalTopicId] ?? [],
  })),
);
