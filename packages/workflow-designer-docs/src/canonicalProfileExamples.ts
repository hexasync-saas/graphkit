import {
  compileDesignerProfile,
  exportDesignerProfileYaml,
  prepareDesignerProfileYamlImport,
  type CompiledDesignerProfile,
} from '@beehexa/workflow-designer-profile';
import type {
  CanonicalProfileExample,
  CanonicalProfileExampleId,
  CanonicalProfileExampleSource,
  JsonObject,
  JsonValue,
  TopicDocument,
  TopicField,
} from './contracts.js';

type SourceSelector = Readonly<{
  topicId: string;
  fieldPath: string;
  exampleIndex: number;
}>;

type ResolvedSource = Readonly<{
  citation: CanonicalProfileExampleSource;
  field: TopicField;
  value: JsonValue;
}>;

type ExampleDefinition = Readonly<{
  id: CanonicalProfileExampleId;
  title: string;
  sources: readonly SourceSelector[];
  /**
   * JSON-Pointer paths into `DESIGNER_PROFILE_JSON_SCHEMA` that govern this example's shape.
   *
   * ⛔ Declared here rather than derived, because the docs package must not import the schema at
   * runtime — `canonicalProfileExamples.schema.spec.ts` resolves every one of these against the real
   * schema and fails on a path that does not resolve, which is the check a derivation would skip.
   */
  schemaPaths: readonly string[];
  /**
   * Catalog diagnostic codes this example resolves or guards against.
   *
   * ⛔ CURATED, not the union of the source topics' `relatedDiagnosticCodes`: `connectivity` alone
   * back-references ~140 codes, and inlining them ten times over would put hundreds of KB of
   * repeated text into `bwd://examples/profiles` and into the staged MCP tree it is measured
   * against. `canonicalGuidelines.spec.ts` asserts each one is in the catalog AND back-referenced by
   * an owning topic, so curation cannot drift into invention.
   */
  diagnosticCodes: readonly string[];
  compose: (sources: readonly ResolvedSource[]) => unknown;
}>;

const jsonObject = (value: JsonValue, owner: string): JsonObject => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${owner} must be a canonical JSON object.`);
  }
  return value as JsonObject;
};

const resolvedSource = (
  documents: readonly TopicDocument[],
  selector: SourceSelector,
): ResolvedSource => {
  const topic = documents.find(candidate => candidate.id === selector.topicId);
  const field = topic?.fields.find(candidate => candidate.path === selector.fieldPath);
  const value = field?.examples[selector.exampleIndex];
  if (topic === undefined || field === undefined || value === undefined) {
    throw new RangeError(
      `Canonical profile example source is missing: ${selector.topicId}:${selector.fieldPath}[${selector.exampleIndex}]`,
    );
  }
  return Object.freeze({
    citation: Object.freeze({
      topicId: topic.id,
      topicVersion: topic.version,
      fieldPath: field.path,
      exampleIndex: selector.exampleIndex,
    }),
    field,
    value,
  });
};

const starterSelector = Object.freeze({
  topicId: 'onboarding',
  fieldPath: '$.starterProfile',
  exampleIndex: 0,
});

const starterRecord = (sources: readonly ResolvedSource[]): JsonObject =>
  jsonObject(sources[0]!.value, 'The onboarding starter profile');

const definitions: readonly ExampleDefinition[] = Object.freeze([
  Object.freeze({
    id: 'connectivity',
    title: 'Endpoint-aware connectivity',
    schemaPaths: Object.freeze([
      '/properties/connectivityRules',
      '/$defs/connectivityRule',
      '/$defs/connectivityRule/properties/selector',
      '/$defs/connectivityRule/properties/appearance',
    ]),
    diagnosticCodes: Object.freeze([
      'DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH',
      'DESIGNER_CONNECTIVITY_LIMIT_EXCEEDED',
    ]),
    sources: Object.freeze([
      starterSelector,
      Object.freeze({ topicId: 'connectivity', fieldPath: '$.connectivityRules', exampleIndex: 0 }),
    ]),
    compose: (sources: readonly ResolvedSource[]) => ({
      ...starterRecord(sources),
      connectivityRules: sources[1]!.value,
    }),
  }),
  Object.freeze({
    id: 'inline-content',
    title: 'Portable inline-content keys',
    schemaPaths: Object.freeze([
      '/properties/fallbackContentKey',
      '/properties/shapes',
      '/$defs/shapeDeclaration/properties/contentKey',
    ]),
    diagnosticCodes: Object.freeze([
      'DESIGNER_CONTENT_REGISTRATION_MISSING',
      'DESIGNER_CONTENT_REGISTRATION_INCOMPATIBLE',
    ]),
    sources: Object.freeze([
      starterSelector,
      Object.freeze({ topicId: 'inline-content', fieldPath: '$.fallbackContentKey', exampleIndex: 0 }),
      Object.freeze({ topicId: 'inline-content', fieldPath: '$.shapes.*.contentKey', exampleIndex: 0 }),
    ]),
    compose: (sources: readonly ResolvedSource[]) => {
      const starter = starterRecord(sources);
      const shapes = jsonObject(starter.shapes!, 'The starter shape catalog');
      const contentKey = sources[2]!.value;
      const keyedShapes = Object.fromEntries(Object.entries(shapes).map(([shapeId, shape]) => [
        shapeId,
        { ...jsonObject(shape, `Shape ${shapeId}`), contentKey },
      ]));
      return {
        ...starter,
        fallbackContentKey: sources[1]!.value,
        shapes: keyedShapes,
      };
    },
  }),
  Object.freeze({
    id: 'node-rules',
    title: 'Deterministic node rules',
    schemaPaths: Object.freeze([
      '/properties/nodeRules',
      '/$defs/nodeRule',
      '/$defs/nodeMatcher',
      '/$defs/nodeResult',
    ]),
    diagnosticCodes: Object.freeze([
      'DESIGNER_NODE_RULE_FIELD_UNSUPPORTED',
      'DESIGNER_NODE_RULE_MATCHER_INVALID',
      'DESIGNER_NODE_RULE_MULTI_MATCH',
      'DESIGNER_JSONATA_SYNTAX_INVALID',
    ]),
    sources: Object.freeze([
      starterSelector,
      Object.freeze({ topicId: 'node-rules', fieldPath: '$.nodeRules', exampleIndex: 0 }),
    ]),
    compose: (sources: readonly ResolvedSource[]) => ({
      ...starterRecord(sources),
      nodeRules: sources[1]!.value,
    }),
  }),
  Object.freeze({
    id: 'starter-profile',
    title: 'Safe starter profile',
    schemaPaths: Object.freeze([
      '/properties/schemaVersion',
      '/properties/metadata',
      '/properties/activeThemeId',
      '/properties/shapes',
    ]),
    // ⚠️ `onboarding` is this example's only source topic, so only `onboarding`'s own codes may be
    // named here — the DESIGNER_PROFILE_* structural codes belong to `customization`.
    diagnosticCodes: Object.freeze([
      'DESIGNER_PROFILE_VERSION_UNSUPPORTED',
    ]),
    sources: Object.freeze([starterSelector]),
    compose: (sources: readonly ResolvedSource[]) => starterRecord(sources),
  }),
  Object.freeze({
    id: 'tokens-and-shape',
    title: 'Theme tokens and shape',
    schemaPaths: Object.freeze([
      '/properties/themes',
      '/$defs/themeDeclaration/properties/tokens',
      '/properties/shapes',
      '/$defs/shapeDeclaration',
      '/$defs/shapeDeclaration/properties/sizing',
    ]),
    diagnosticCodes: Object.freeze([
      'DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED',
      'DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY',
      'DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED',
    ]),
    sources: Object.freeze([
      starterSelector,
      Object.freeze({ topicId: 'customization', fieldPath: '$.themes.<themeId>.tokens', exampleIndex: 0 }),
      Object.freeze({ topicId: 'customization', fieldPath: '$.shapes', exampleIndex: 0 }),
    ]),
    compose: (sources: readonly ResolvedSource[]) => ({
      ...starterRecord(sources),
      themes: { operations: { parentId: 'light', tokens: sources[1]!.value } },
      activeThemeId: 'operations',
      shapes: {
        ...jsonObject(starterRecord(sources).shapes!, 'The starter shape catalog'),
        ...jsonObject(sources[2]!.value, 'The canonical shape fragment'),
      },
    }),
  }),
  Object.freeze({
    id: 'theme',
    title: 'Safe theme inheritance',
    schemaPaths: Object.freeze([
      '/properties/themes',
      '/properties/activeThemeId',
      '/$defs/themeDeclaration',
      '/$defs/themeDeclaration/properties/styles',
    ]),
    diagnosticCodes: Object.freeze([
      'DESIGNER_PROFILE_THEME_UNSUPPORTED',
      'DESIGNER_PROFILE_THEME_PARENT_MISSING',
      'DESIGNER_PROFILE_THEME_PARENT_MULTIPLE',
      'DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE',
      'DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED',
    ]),
    sources: Object.freeze([
      starterSelector,
      Object.freeze({ topicId: 'customization', fieldPath: '$.themes.<themeId>', exampleIndex: 0 }),
    ]),
    compose: (sources: readonly ResolvedSource[]) => ({
      ...starterRecord(sources),
      themes: { operations: sources[1]!.value },
      activeThemeId: 'operations',
    }),
  }),
  Object.freeze({
    id: 'layout',
    title: 'Portable canvas layout',
    schemaPaths: Object.freeze([
      '/properties/canvas',
      '/$defs/jsonObject',
      '/$defs/jsonValue',
    ]),
    diagnosticCodes: Object.freeze([
      'DESIGNER_PROFILE_NON_JSON_VALUE',
      'DESIGNER_PROFILE_DEPTH_LIMIT_EXCEEDED',
      'DESIGNER_PROFILE_ITEM_LIMIT_EXCEEDED',
    ]),
    sources: Object.freeze([
      starterSelector,
      Object.freeze({ topicId: 'customization', fieldPath: '$.canvas', exampleIndex: 0 }),
    ]),
    compose: (sources: readonly ResolvedSource[]) => ({
      ...starterRecord(sources),
      canvas: sources[1]!.value,
    }),
  }),
  Object.freeze({
    id: 'semantic-tokens',
    title: 'Published semantic tokens',
    schemaPaths: Object.freeze([
      '/properties/themes',
      '/$defs/themeDeclaration/properties/tokens',
    ]),
    diagnosticCodes: Object.freeze([
      'DESIGNER_PROFILE_THEME_UNSUPPORTED',
      'DESIGNER_PROFILE_STYLE_PROPERTY_UNSUPPORTED',
    ]),
    sources: Object.freeze([
      starterSelector,
      Object.freeze({ topicId: 'customization', fieldPath: '$.themes.<themeId>.tokens', exampleIndex: 0 }),
    ]),
    compose: (sources: readonly ResolvedSource[]) => ({
      ...starterRecord(sources),
      themes: { operations: { parentId: 'light', tokens: sources[1]!.value } },
      activeThemeId: 'operations',
    }),
  }),
  Object.freeze({
    id: 'node-template',
    title: 'Reusable node template',
    schemaPaths: Object.freeze([
      '/properties/shapes',
      '/$defs/shapeDeclaration',
      '/properties/nodeRules',
      '/$defs/nodeRule',
    ]),
    diagnosticCodes: Object.freeze([
      'DESIGNER_NODE_RULE_FIELD_UNSUPPORTED',
      'DESIGNER_NODE_RULE_MATCHER_INVALID',
      'DESIGNER_NODE_RULE_MULTI_MATCH',
    ]),
    sources: Object.freeze([
      starterSelector,
      Object.freeze({ topicId: 'node-rules', fieldPath: '$.nodeRules[].nodeTemplate', exampleIndex: 0 }),
    ]),
    compose: (sources: readonly ResolvedSource[]) => {
      const starter = starterRecord(sources);
      const template = jsonObject(sources[1]!.value, 'The canonical node template');
      const shapeId = template.shapeId;
      if (typeof shapeId !== 'string') {
        throw new TypeError('The canonical node template must name a shape id.');
      }
      return {
        ...starter,
        shapes: {
          ...jsonObject(starter.shapes!, 'The starter shape catalog'),
          [shapeId]: template.shape,
        },
        nodeRules: [template.rule],
      };
    },
  }),
  Object.freeze({
    id: 'diagnostic-fix',
    title: 'Corrected connectivity precedence',
    schemaPaths: Object.freeze([
      '/properties/connectivityRules',
      '/$defs/connectivityRule',
      '/$defs/connectivityRule/properties/priority',
      '/$defs/connectivityRule/properties/selector',
    ]),
    diagnosticCodes: Object.freeze([
      'DESIGNER_CONNECTIVITY_RULE_MULTI_MATCH',
    ]),
    sources: Object.freeze([
      starterSelector,
      Object.freeze({ topicId: 'connectivity', fieldPath: '$.connectivityRules[].correctedForm', exampleIndex: 0 }),
    ]),
    compose: (sources: readonly ResolvedSource[]) => ({
      ...starterRecord(sources),
      connectivityRules: sources[1]!.value,
    }),
  }),
]);

const canonicalYaml = (profile: CompiledDesignerProfile): string => {
  const bytes = exportDesignerProfileYaml(profile);
  const validation = prepareDesignerProfileYamlImport(bytes);
  if (!validation.ok || validation.diagnostics.length !== 0) {
    throw new TypeError('A canonical documentation profile example failed YAML import validation.');
  }
  return new TextDecoder().decode(bytes);
};

const deepFreeze = <T>(value: T): T => {
  if (value === null || typeof value !== 'object' || Object.isFrozen(value)) return value;
  for (const key of Object.keys(value)) deepFreeze((value as Record<string, unknown>)[key]);
  return Object.freeze(value);
};

export const composeCanonicalProfileExamples = (
  documents: readonly TopicDocument[],
): readonly CanonicalProfileExample[] => Object.freeze(definitions.map(definition => {
  const sources = Object.freeze(definition.sources.map(selector =>
    resolvedSource(documents, selector)));
  // ⛔ The composed object is captured BEFORE compilation, because `compileDesignerProfile` returns
  // the compiler's IR, not a DesignerProfile document — and only a document can be checked against
  // `DESIGNER_PROFILE_JSON_SCHEMA`. This is the artefact that makes "validated" a proof.
  const composed = deepFreeze(definition.compose(sources)) as JsonObject;
  const profile = compileDesignerProfile(composed);
  const topicIds = Object.freeze([...new Set(sources.map(source => source.citation.topicId))]);
  const sourceTopics = topicIds
    .map(topicId => documents.find(candidate => candidate.id === topicId))
    .filter((topic): topic is TopicDocument => topic !== undefined);
  /**
   * ⛔ RELATED means "related and not already a source".
   *
   * `topicIds` and `relatedTopicIds` are rendered as ONE "Related topics" list by the MCP recipe
   * prompt (`server.ts`), so a topic that is both a source of the example and a relation of
   * another source appeared TWICE in the body a client reads — measured on four of the ten
   * canonical examples (`tokens-and-shape`, `theme`, `layout`, `semantic-tokens`, each listing
   * `customization` twice). Subtracting the sources here keeps the two lists disjoint at the
   * source, so every consumer of the published example gets it right rather than each one
   * de-duplicating for itself.
   */
  const relatedTopicIds = Object.freeze([...new Set(
    sourceTopics.flatMap(topic => topic.relatedTopicIds),
  )].filter(topicId => !topicIds.includes(topicId)));
  return Object.freeze({
    id: definition.id,
    title: definition.title,
    explanation: sources.map(source => source.field.meaning).join('\n\n'),
    topicIds,
    sources: Object.freeze(sources.map(source => source.citation)),
    source: composed,
    schemaPaths: definition.schemaPaths,
    relatedDiagnosticCodes: definition.diagnosticCodes,
    relatedTopicIds,
    profile,
    canonicalYaml: canonicalYaml(profile),
  });
}));
