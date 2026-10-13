import {
  DESIGNER_NODE_RULE_PRECEDENCE,
  DESIGNER_NODE_RULE_RESULT_FIELDS,
  DESIGNER_PROFILE_AUTHORING_VOCABULARY,
  DESIGNER_THEME_VOCABULARY_VERSION,
} from '@beehexa/workflow-designer-profile';
import type {
  AuthoringVocabulary,
  AuthoringVocabularyEntry,
} from './contracts.js';

/**
 * Core owns these two lists. They stay injected so the documentation package does not reverse the
 * one-way package graph merely to print eight slot names.
 */
export interface VocabularyReferenceInput {
  /** `CONTENT_SLOT_ORDER` from `@beehexa/workflow-designer-core`. */
  readonly contentSlots: readonly string[];
  /** `CONTENT_RESOLUTION_PRECEDENCE` from `@beehexa/workflow-designer-core`. */
  readonly contentResolutionPrecedence: readonly string[];
}

export interface AuthoringVocabularyRepresentation {
  readonly themeVocabularyVersion: number;
  readonly entries: readonly AuthoringVocabularyEntry[];
  readonly contentResolutionPrecedence: readonly string[];
}

export class VocabularyReferenceInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VocabularyReferenceInputError';
  }
}

export class VocabularySemanticParityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'VocabularySemanticParityError';
  }
}

const SEMANTIC_TOKEN_GROUP_MEANINGS: Readonly<Record<string, string>> = Object.freeze({
  canvas: 'The drawing surface itself — its background, grid, minimap and on-canvas controls.',
  node: 'Every part of a node box: its fill, border, shadow, corner rounding, icons and text.',
  typography: 'The one type scale the whole diagram is drawn with.',
  connection: 'The arrows between nodes, their labels and their arrowheads.',
  handle: 'The small dots on a node where a connection may start or end.',
  selection: 'How a selected node or connection is marked.',
  focus: 'How the keyboard focus ring is drawn.',
  resize: 'The grab handles shown when a node can be resized.',
  diagnostic: 'The warning, error and conflict decorations drawn on top of a node.',
});

const CONTENT_SLOT_MEANINGS: Readonly<Record<string, string>> = Object.freeze({
  'full-content': 'Replaces only the clipped content-safe interior. When it is filled, no other registered region is drawn and the designer-owned shell remains.',
  'leading-icon': 'The icon at the start of the node.',
  'trailing-icon': 'The icon at the end of the node.',
  eyebrow: 'A small line of text above the title.',
  title: 'The node’s main line of text.',
  body: 'The node’s descriptive text.',
  badges: 'Short status markers on the node.',
  footer: 'A line of text below the body.',
});

const CONTENT_SLOT_VALUE_TYPE =
  'React render prop, Vue component, or Vanilla DOM renderer';

const assertNonEmptyUniqueStrings = (values: readonly string[], name: string): void => {
  if (!Array.isArray(values) || values.length === 0
    || values.some(value => typeof value !== 'string' || value.length === 0)) {
    throw new VocabularyReferenceInputError(
      `${name} must be a non-empty list of non-empty strings.`,
    );
  }
  const seen = new Set<string>();
  for (const value of values) {
    if (seen.has(value)) {
      throw new VocabularyReferenceInputError(`${name} contains duplicate entry \`${value}\`.`);
    }
    seen.add(value);
  }
};

const requiredDescription = (
  descriptions: Readonly<Record<string, string>>,
  vocabulary: AuthoringVocabulary,
  key: string,
): string => {
  const description = descriptions[key];
  if (description === undefined || description.length === 0) {
    throw new VocabularyReferenceInputError(
      `Authoring vocabulary metadata is missing: ${vocabulary}/${key}/description. `
      + 'Add the metadata and re-run `yarn docs:release:write`.',
    );
  }
  return description;
};

const frozenEntry = (
  entry: Readonly<{
    readonly vocabulary: AuthoringVocabulary;
    readonly key: string;
    readonly valueType: string;
    readonly description: string;
    readonly group: string | null;
  }>,
): AuthoringVocabularyEntry => {
  for (const field of ['key', 'valueType', 'description'] as const) {
    if (entry[field].length === 0) {
      throw new VocabularyReferenceInputError(
        `Authoring vocabulary metadata is missing: ${entry.vocabulary}/${entry.key}/${field}.`,
      );
    }
  }
  return Object.freeze({ ...entry });
};

export const createAuthoringVocabulary = (
  input: VocabularyReferenceInput,
): AuthoringVocabularyRepresentation => {
  assertNonEmptyUniqueStrings(input.contentSlots, 'contentSlots');
  assertNonEmptyUniqueStrings(input.contentResolutionPrecedence, 'contentResolutionPrecedence');

  const profileEntries = DESIGNER_PROFILE_AUTHORING_VOCABULARY.map(entry =>
    frozenEntry(entry));
  const contentEntries = input.contentSlots.map(key => frozenEntry({
    vocabulary: 'content-slot',
    key,
    valueType: CONTENT_SLOT_VALUE_TYPE,
    description: requiredDescription(CONTENT_SLOT_MEANINGS, 'content-slot', key),
    group: null,
  }));
  return Object.freeze({
    themeVocabularyVersion: DESIGNER_THEME_VOCABULARY_VERSION,
    entries: Object.freeze([...profileEntries, ...contentEntries]),
    contentResolutionPrecedence: Object.freeze([...input.contentResolutionPrecedence]),
  });
};

const vocabularyEntries = (
  vocabulary: AuthoringVocabularyRepresentation,
  name: AuthoringVocabulary,
): readonly AuthoringVocabularyEntry[] =>
  vocabulary.entries.filter(entry => entry.vocabulary === name);

interface SemanticTokenGroup {
  readonly name: string;
  readonly description: string;
  readonly entries: readonly AuthoringVocabularyEntry[];
}

const semanticTokenGroups = (
  entries: readonly AuthoringVocabularyEntry[],
): readonly SemanticTokenGroup[] => {
  const groups: SemanticTokenGroup[] = [];
  const closedGroups = new Set<string>();
  let current: { name: string; description: string; entries: AuthoringVocabularyEntry[] }
    | undefined;
  for (const entry of entries) {
    const group = entry.group;
    if (group === null) {
      throw new VocabularyReferenceInputError(
        `Semantic token \`${entry.key}\` has no group metadata.`,
      );
    }
    const description = SEMANTIC_TOKEN_GROUP_MEANINGS[group];
    if (description === undefined) {
      throw new VocabularyReferenceInputError(
        `Semantic token \`${entry.key}\` has unknown group \`${group}\`.`,
      );
    }
    if (current?.name !== group) {
      if (closedGroups.has(group)) {
        throw new VocabularyReferenceInputError(
          `Semantic token group \`${group}\` is non-contiguous at \`${entry.key}\`.`,
        );
      }
      if (current !== undefined) {
        closedGroups.add(current.name);
        groups.push(Object.freeze({
          name: current.name,
          description: current.description,
          entries: Object.freeze(current.entries),
        }));
      }
      current = { name: group, description, entries: [] };
    }
    current.entries.push(entry);
  }
  if (current !== undefined) {
    groups.push(Object.freeze({
      name: current.name,
      description: current.description,
      entries: Object.freeze(current.entries),
    }));
  }
  return Object.freeze(groups);
};

const entryIdentity = (entry: AuthoringVocabularyEntry): string =>
  `${entry.vocabulary}/${entry.key}`;

export const assertAuthoringVocabularyProjection = (
  expected: readonly AuthoringVocabularyEntry[],
  actual: readonly AuthoringVocabularyEntry[],
  projection: string,
): void => {
  const fields = ['vocabulary', 'key', 'valueType', 'description', 'group'] as const;
  const expectedIdentities = new Set(expected.map(entryIdentity));
  const actualIdentities = new Set<string>();
  for (const entry of actual) {
    const identity = entryIdentity(entry);
    if (actualIdentities.has(identity)) {
      throw new VocabularySemanticParityError(
        `${projection} semantic mismatch at ${identity}/key: duplicate entry.`,
      );
    }
    actualIdentities.add(identity);
  }
  const rowCount = Math.max(expected.length, actual.length);
  for (let index = 0; index < rowCount; index += 1) {
    const expectedEntry = expected[index];
    const actualEntry = actual[index];
    if (expectedEntry === undefined) {
      throw new VocabularySemanticParityError(
        `${projection} semantic mismatch at ${entryIdentity(actualEntry!)}/key: unexpected entry.`,
      );
    }
    if (actualEntry === undefined) {
      throw new VocabularySemanticParityError(
        `${projection} semantic mismatch at ${entryIdentity(expectedEntry)}/key: missing entry.`,
      );
    }
    if (entryIdentity(expectedEntry) !== entryIdentity(actualEntry)) {
      const actualIdentity = entryIdentity(actualEntry);
      const field = expectedIdentities.has(actualIdentity) ? 'order' : 'key';
      throw new VocabularySemanticParityError(
        `${projection} semantic mismatch at ${entryIdentity(expectedEntry)}/${field}: `
        + `received ${actualIdentity}.`,
      );
    }
    for (const field of fields) {
      if (expectedEntry[field] !== actualEntry[field]) {
        throw new VocabularySemanticParityError(
          `${projection} semantic mismatch at ${entryIdentity(expectedEntry)}/${field}: `
          + `expected ${JSON.stringify(expectedEntry[field])}, `
          + `received ${JSON.stringify(actualEntry[field])}.`,
        );
      }
    }
  }
};

const schemaRecord = (value: unknown, projection: string, path: string): Record<string, unknown> => {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new VocabularySemanticParityError(
      `${projection} semantic mismatch at ${path}/schema: expected an object.`,
    );
  }
  return value as Record<string, unknown>;
};

const schemaVocabularyEntries = (
  propertiesValue: unknown,
  vocabulary: AuthoringVocabulary,
  projection: string,
  path: string,
  groupFromKey: boolean,
): readonly AuthoringVocabularyEntry[] => {
  const properties = schemaRecord(propertiesValue, projection, path);
  return Object.freeze(Object.entries(properties).map(([key, value]) => {
    const schema = schemaRecord(value, projection, `${path}.${key}`);
    const schemaVocabulary = schema['x-designer-vocabulary'];
    const valueType = schema['x-designer-value-type'];
    const description = schema.description;
    for (const [field, fieldValue] of [
      ['vocabulary', schemaVocabulary],
      ['valueType', valueType],
      ['description', description],
    ] as const) {
      if (typeof fieldValue !== 'string' || fieldValue.length === 0) {
        throw new VocabularySemanticParityError(
          `${projection} semantic mismatch at ${vocabulary}/${key}/${field}: `
          + 'missing semantic metadata.',
        );
      }
    }
    if (schemaVocabulary !== vocabulary) {
      throw new VocabularySemanticParityError(
        `${projection} semantic mismatch at ${vocabulary}/${key}/vocabulary: `
        + `received ${JSON.stringify(schemaVocabulary)}.`,
      );
    }
    return Object.freeze({
      vocabulary,
      key,
      valueType: valueType as string,
      description: description as string,
      group: groupFromKey ? (key.split('.')[0] ?? key) : null,
    });
  }));
};

export const projectDesignerProfileSchemaVocabulary = (
  schemaValue: unknown,
  projection: string,
): readonly AuthoringVocabularyEntry[] => {
  const root = schemaRecord(schemaValue, projection, '$');
  const defs = schemaRecord(root.$defs, projection, '$.$defs');
  const themeDeclaration = schemaRecord(
    defs.themeDeclaration,
    projection,
    '$.$defs.themeDeclaration',
  );
  const themeProperties = schemaRecord(
    themeDeclaration.properties,
    projection,
    '$.$defs.themeDeclaration.properties',
  );
  const tokenSchema = schemaRecord(
    themeProperties.tokens,
    projection,
    '$.$defs.themeDeclaration.properties.tokens',
  );
  const styleSchema = schemaRecord(
    themeProperties.styles,
    projection,
    '$.$defs.themeDeclaration.properties.styles',
  );
  const tokenEntries = schemaVocabularyEntries(
    schemaRecord(tokenSchema.properties, projection, 'tokens.properties'),
    'semantic-token',
    projection,
    'tokens.properties',
    true,
  );
  const styleRegions = schemaRecord(styleSchema.properties, projection, 'styles.properties');
  const regionEntries = schemaVocabularyEntries(
    styleRegions,
    'theme-style-region',
    projection,
    'styles.properties',
    false,
  );
  const firstRegion = regionEntries[0];
  if (firstRegion === undefined) {
    throw new VocabularySemanticParityError(
      `${projection} semantic mismatch at theme-style-region/key: no entries.`,
    );
  }
  const firstRegionSchema = schemaRecord(
    styleRegions[firstRegion.key],
    projection,
    `styles.properties.${firstRegion.key}`,
  );
  const propertyEntries = schemaVocabularyEntries(
    firstRegionSchema.properties,
    'theme-style-property',
    projection,
    `styles.properties.${firstRegion.key}.properties`,
    false,
  );
  for (const region of regionEntries.slice(1)) {
    const regionSchema = schemaRecord(
      styleRegions[region.key],
      projection,
      `styles.properties.${region.key}`,
    );
    const projectedProperties = schemaVocabularyEntries(
      regionSchema.properties,
      'theme-style-property',
      projection,
      `styles.properties.${region.key}.properties`,
      false,
    );
    assertAuthoringVocabularyProjection(
      propertyEntries,
      projectedProperties,
      `${projection} region ${region.key}`,
    );
  }
  const nodeMatcher = schemaRecord(defs.nodeMatcher, projection, '$.$defs.nodeMatcher');
  const matcherEntries = schemaVocabularyEntries(
    nodeMatcher.properties,
    'node-rule-match-field',
    projection,
    '$.$defs.nodeMatcher.properties',
    false,
  );
  return Object.freeze([
    ...tokenEntries,
    ...regionEntries,
    ...propertyEntries,
    ...matcherEntries,
  ]);
};

const renderRows = (
  lines: string[],
  entries: readonly AuthoringVocabularyEntry[],
  keyLabel: string,
): void => {
  lines.push(
    `| ${keyLabel} | Value type | Description |`,
    '| --- | --- | --- |',
  );
  for (const entry of entries) {
    lines.push(`| \`${entry.key}\` | ${entry.valueType} | ${entry.description} |`);
  }
};

export const renderAuthoringVocabularyContent = (
  vocabulary: AuthoringVocabularyRepresentation,
): string => {
  const tokens = vocabularyEntries(vocabulary, 'semantic-token');
  const regions = vocabularyEntries(vocabulary, 'theme-style-region');
  const properties = vocabularyEntries(vocabulary, 'theme-style-property');
  const matchFields = vocabularyEntries(vocabulary, 'node-rule-match-field');
  const contentSlots = vocabularyEntries(vocabulary, 'content-slot');
  const tokenGroups = semanticTokenGroups(tokens);
  const lines: string[] = [
    '# Workflow Designer Authoring Vocabularies',
    '',
    'Generated from the shipped constants. Edit the constants and semantic metadata, not this projection.',
    '',
    `Theme vocabulary version: \`${vocabulary.themeVocabularyVersion}\``,
    '',
    'Five closed lists decide what a Designer Profile or content registration may say. Nothing outside them is accepted:',
    '',
    '| Vocabulary | Entries | Where you write it |',
    '| --- | --- | --- |',
    `| Semantic tokens | ${tokens.length} | a theme’s \`tokens\` |`,
    `| Theme style regions | ${regions.length} | a theme’s \`styles\` |`,
    `| Theme style properties | ${properties.length} | inside each \`styles\` region |`,
    `| Node-rule match fields | ${matchFields.length} | a node rule’s matcher |`,
    `| Content slots | ${contentSlots.length} | a content registration |`,
    '',
    `## Semantic tokens (${tokens.length} entries)`,
    '',
    'These are all keys a theme may set. A theme that sets any other key is rejected.',
  ];

  for (const group of tokenGroups) {
    lines.push(
      '',
      `### \`${group.name}.*\` (${group.entries.length} entries)`,
      '',
      group.description,
      '',
    );
    renderRows(lines, group.entries, 'Token');
  }

  lines.push(
    '',
    `## Theme style regions (${regions.length} entries)`,
    '',
    'These are the named parts of the diagram a theme’s `styles` block may address.',
    '',
  );
  renderRows(lines, regions, 'Region');

  lines.push(
    '',
    `## Theme style properties (${properties.length} entries)`,
    '',
    'Each style region accepts these properties and their stated value domains.',
    '',
  );
  renderRows(lines, properties, 'Property');

  lines.push(
    '',
    `## Node-rule match fields (${matchFields.length} entries)`,
    '',
    'A simple node-rule matcher may test these workflow-step fields.',
    '',
  );
  renderRows(lines, matchFields, 'Field');
  lines.push(
    '',
    `A matching rule may set: ${DESIGNER_NODE_RULE_RESULT_FIELDS.map(value => `\`${value}\``).join(', ')}.`,
    '',
    `When several rules match, they are ordered by: ${DESIGNER_NODE_RULE_PRECEDENCE.map(value => `\`${value}\``).join(', then ')}.`,
    '',
    `## Content slots (${contentSlots.length} entries)`,
    '',
    'These are the places registered content can be drawn in a node, in drawing order.',
    '',
  );
  renderRows(lines, contentSlots, 'Slot');
  lines.push(
    '',
    'When more than one source offers content for the same slot, the first of these wins: '
    + `${vocabulary.contentResolutionPrecedence.map(value => `\`${value}\``).join(', ')}.`,
    '',
  );

  return `${lines.join('\n')}\n`;
};

export const renderVocabularyReferenceContent = (
  input: VocabularyReferenceInput,
): string => renderAuthoringVocabularyContent(createAuthoringVocabulary(input));
