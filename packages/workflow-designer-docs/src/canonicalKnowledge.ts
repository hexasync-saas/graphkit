import type {
  DiagnosticCatalogEntry,
  DocumentationLookupEntry,
  DocumentationLookupInput,
  DocumentationLookupKind,
  JsonValue,
  TopicDocument,
  TopicField,
} from './contracts.js';

const renderJson = (value: JsonValue): string => JSON.stringify(value, null, 2);

const renderDiagnosticsAndTopics = (
  lines: string[],
  topic: TopicDocument,
  diagnosticsHeading: string,
  topicsHeading: string,
): void => {
  lines.push(diagnosticsHeading, '');
  for (const code of topic.relatedDiagnosticCodes) lines.push(`- \`${code}\``);
  lines.push('', topicsHeading, '');
  for (const topicId of topic.relatedTopicIds) lines.push(`- \`${topicId}\``);
};

const renderField = (lines: string[], field: TopicField, heading: string): void => {
  lines.push(
    `${heading} \`${field.path}\``,
    '',
    field.meaning,
    '',
    'Default:',
    '',
    '```json',
    renderJson(field.defaultValue),
    '```',
    '',
    'Examples:',
    '',
  );
  for (const example of field.examples) {
    lines.push('```json', renderJson(example), '```', '');
  }
};

export const renderCanonicalExplanationFromDocuments = (
  documents: readonly TopicDocument[],
  input: Readonly<{ readonly topicId: string; readonly fieldPath?: string }>,
): string => {
  const topic = documents.find(candidate => candidate.id === input.topicId);
  if (topic === undefined) throw new RangeError(`Unknown canonical topic: ${input.topicId}`);
  const field = input.fieldPath === undefined
    ? undefined
    : topic.fields.find(candidate => candidate.path === input.fieldPath);
  if (input.fieldPath !== undefined && field === undefined) {
    throw new RangeError(`Unknown canonical field for ${input.topicId}: ${input.fieldPath}`);
  }
  const lines = [
    `# Workflow Designer: ${topic.id}`,
    '',
    `Topic version: \`${topic.version}\``,
    '',
  ];
  if (field === undefined) {
    for (const topicField of topic.fields) renderField(lines, topicField, '##');
  } else {
    renderField(lines, field, '##');
  }
  renderDiagnosticsAndTopics(lines, topic, '## Related diagnostics', '## Related topics');
  return `${lines.join('\n')}\n`;
};

const compareCodeUnits = (left: string, right: string): number =>
  left < right ? -1 : left > right ? 1 : 0;

const entryOrder = (
  left: DocumentationLookupEntry,
  right: DocumentationLookupEntry,
): number => compareCodeUnits(left.kind, right.kind)
  || compareCodeUnits(left.key, right.key)
  || compareCodeUnits(left.topicId, right.topicId)
  || compareCodeUnits(left.fieldPath ?? '', right.fieldPath ?? '');
const isJsonObject = (value: JsonValue): value is Readonly<Record<string, JsonValue>> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);

const collectNamedStringValues = (
  value: JsonValue,
  names: Readonly<Record<string, true>>,
  output: Set<string>,
): void => {
  if (Array.isArray(value)) {
    for (const item of value) collectNamedStringValues(item, names, output);
    return;
  }
  if (!isJsonObject(value)) return;
  for (const [key, nested] of Object.entries(value)) {
    if (names[key] === true && typeof nested === 'string') output.add(nested);
    collectNamedStringValues(nested, names, output);
  }
};

const collectObjectKeysNamed = (
  value: JsonValue,
  names: Readonly<Record<string, true>>,
  output: Set<string>,
): void => {
  if (Array.isArray(value)) {
    for (const item of value) collectObjectKeysNamed(item, names, output);
    return;
  }
  if (!isJsonObject(value)) return;
  for (const [key, nested] of Object.entries(value)) {
    if (names[key] === true && isJsonObject(nested)) {
      for (const nestedKey of Object.keys(nested)) output.add(nestedKey);
    }
    collectObjectKeysNamed(nested, names, output);
  }
};

const fieldEntry = (
  kind: DocumentationLookupKind,
  key: string,
  topic: TopicDocument,
  field: TopicField,
): DocumentationLookupEntry => Object.freeze({
  kind,
  key,
  topicId: topic.id,
  topicVersion: topic.version,
  fieldPath: field.path,
  meaning: field.meaning,
  defaultValue: field.defaultValue,
  examples: field.examples,
  relatedDiagnosticCodes: topic.relatedDiagnosticCodes,
});

const SHAPE_VALUE_KEYS = Object.freeze({
  shapeId: true,
  sourceShapeId: true,
  targetShapeId: true,
} as const);
const SHAPE_CATALOG_KEYS = Object.freeze({ shapes: true } as const);

export const deriveCanonicalDocumentationIndex = (
  documents: readonly TopicDocument[],
  diagnostics: readonly DiagnosticCatalogEntry[],
): readonly DocumentationLookupEntry[] => {
  const entries: DocumentationLookupEntry[] = [];
  for (const topic of documents) {
    for (const field of topic.fields) {
      entries.push(fieldEntry('profile-field', field.path, topic, field));
      const shapeIds = new Set<string>();
      const tokenKeys = new Set<string>();
      const capabilityIds = new Set<string>();
      const sourceValues = [field.defaultValue, ...field.examples];

      if (field.path === '$.shapes' || field.path === '$.starterProfile') {
        for (const value of sourceValues) {
          collectObjectKeysNamed(value, SHAPE_CATALOG_KEYS, shapeIds);
          if (field.path === '$.shapes' && isJsonObject(value)) {
            for (const key of Object.keys(value)) shapeIds.add(key);
          }
        }
      }
      for (const value of sourceValues) {
        collectNamedStringValues(value, SHAPE_VALUE_KEYS, shapeIds);
      }
      if (field.path === '$.themes.<themeId>.tokens') {
        for (const value of sourceValues) {
          if (!isJsonObject(value)) continue;
          for (const key of Object.keys(value)) tokenKeys.add(key);
        }
      }
      if (field.path === '$.registrationAdapters') {
        for (const value of sourceValues) {
          if (!Array.isArray(value)) continue;
          for (const candidate of value) {
            if (typeof candidate === 'string') capabilityIds.add(candidate);
          }
        }
      }
      for (const key of shapeIds) entries.push(fieldEntry('shape', key, topic, field));
      for (const key of tokenKeys) entries.push(fieldEntry('token', key, topic, field));
      for (const key of capabilityIds) entries.push(fieldEntry('capability', key, topic, field));
    }
  }
  const topics = new Map(documents.map(topic => [topic.id, topic]));
  for (const diagnostic of diagnostics) {
    const topic = topics.get(diagnostic.topicId);
    if (topic === undefined) continue;
    entries.push(Object.freeze({
      kind: 'diagnostic',
      key: diagnostic.code,
      topicId: topic.id,
      topicVersion: topic.version,
      meaning: topic.fields.map(field => field.meaning).join(' '),
      relatedDiagnosticCodes: topic.relatedDiagnosticCodes,
    }));
  }
  entries.sort(entryOrder);
  return Object.freeze(entries);
};

const normalizeSearchText = (value: string): string => value.toLowerCase();

const matchRank = (entry: DocumentationLookupEntry, query: string): number | undefined => {
  const key = normalizeSearchText(entry.key);
  if (key === query) return 0;
  if (key.startsWith(query)) return 1;
  if (key.includes(query)) return 2;
  const semanticText = [
    entry.topicId,
    entry.fieldPath ?? '',
    entry.meaning,
  ].map(normalizeSearchText);
  return semanticText.some(value => value.includes(query)) ? 3 : undefined;
};

export const lookupDocumentationIndex = (
  index: readonly DocumentationLookupEntry[],
  input: DocumentationLookupInput,
): readonly DocumentationLookupEntry[] => {
  const query = normalizeSearchText(input.query);
  const matches = index
    .filter(entry => entry.kind === input.kind)
    .map(entry => ({ entry, rank: matchRank(entry, query) }))
    .filter((candidate): candidate is Readonly<{
      entry: DocumentationLookupEntry;
      rank: number;
    }> => candidate.rank !== undefined)
    .sort((left, right) => left.rank - right.rank || entryOrder(left.entry, right.entry))
    .map(candidate => candidate.entry);
  return Object.freeze(matches);
};
