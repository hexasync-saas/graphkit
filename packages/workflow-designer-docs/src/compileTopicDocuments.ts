import {
  DESIGNER_DIAGNOSTIC_CATALOG,
  type DesignerDiagnosticCatalogEntry,
} from '@beehexa/workflow-designer-profile';
import {
  AUTHORING_VOCABULARIES,
  TopicCompilationError,
  type AuthoringVocabulary,
  type AuthoringVocabularyEntry,
  type JsonObject,
  type JsonValue,
  type TopicDocument,
  type TopicField,
  type TopicRecord,
} from './contracts.js';
import { CANONICAL_TOPIC_IDS } from './topicRecords.js';

const MAX_JSON_DEPTH = 64;
const MAX_ARRAY_ITEMS = 10_000;
const MAX_COMPILATION_ITEMS = 100_000;
const MAX_COMPILATION_STRINGS = 20_000;
const MAX_STRING_UTF8_BYTES = 65_536;
const MAX_COMPILATION_UTF8_BYTES = 2 * 1024 * 1024;
const SEMVER = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/u;
const TOPIC_RECORD_REQUIRED_KEYS = Object.freeze([
  'id',
  'version',
  'fields',
  'relatedDiagnosticCodes',
  'relatedTopicIds',
] as const);
const TOPIC_RECORD_OPTIONAL_KEYS = Object.freeze(['authoringVocabulary'] as const);
const TOPIC_FIELD_KEYS = Object.freeze(['path', 'meaning', 'defaultValue', 'examples'] as const);
const AUTHORING_VOCABULARY_ENTRY_KEYS = Object.freeze([
  'vocabulary',
  'key',
  'valueType',
  'description',
  'group',
] as const);

interface CompilationBudget {
  items: number;
  strings: number;
  utf8Bytes: number;
  readonly ancestors: object[];
}

const fail = (
  code: ConstructorParameters<typeof TopicCompilationError>[0],
  path: string,
  message: string,
): never => {
  throw new TopicCompilationError(code, path, message);
};

const inspect = <T>(path: string, operation: () => T): T => {
  try {
    return operation();
  } catch (error) {
    if (error instanceof TopicCompilationError) throw error;
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Topic record data could not be inspected safely.');
  }
};

const compareCodeUnits = (left: string, right: string): number => {
  const length = Math.min(left.length, right.length);
  for (let index = 0; index < length; index += 1) {
    const difference = left.charCodeAt(index) - right.charCodeAt(index);
    if (difference !== 0) return difference;
  }
  return left.length - right.length;
};

const hasLoneSurrogate = (value: string): boolean => {
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit >= 0xd800 && unit <= 0xdbff) {
      const next = value.charCodeAt(index + 1);
      if (!(next >= 0xdc00 && next <= 0xdfff)) return true;
      index += 1;
    } else if (unit >= 0xdc00 && unit <= 0xdfff) {
      return true;
    }
  }
  return false;
};

const utf8ByteLength = (value: string): number => {
  let bytes = 0;
  for (let index = 0; index < value.length; index += 1) {
    const unit = value.charCodeAt(index);
    if (unit <= 0x7f) bytes += 1;
    else if (unit <= 0x7ff) bytes += 2;
    else if (unit >= 0xd800 && unit <= 0xdbff) {
      bytes += 4;
      index += 1;
    } else bytes += 3;
  }
  return bytes;
};

const consumeItems = (
  budget: CompilationBudget,
  count: number,
  path: string,
): void => {
  if (!Number.isSafeInteger(count) || count < 0 || budget.items > MAX_COMPILATION_ITEMS - count) {
    fail('DOCS_TOPIC_RECORD_INVALID', path, 'Topic records exceed the aggregate item limit.');
  }
  budget.items += count;
};

const consumeString = (
  value: unknown,
  path: string,
  budget: CompilationBudget,
  requireNonblank: boolean,
): string => {
  if (typeof value !== 'string'
    || (requireNonblank && value.trim().length === 0)
    || hasLoneSurrogate(value)) {
    return fail(
      'DOCS_TOPIC_RECORD_INVALID',
      path,
      requireNonblank ? 'Expected a nonblank well-formed string.' : 'Expected a well-formed string.',
    );
  }
  const bytes = utf8ByteLength(value);
  if (bytes > MAX_STRING_UTF8_BYTES
    || budget.strings >= MAX_COMPILATION_STRINGS
    || budget.utf8Bytes > MAX_COMPILATION_UTF8_BYTES - bytes) {
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Topic record strings exceed their resource limit.');
  }
  budget.strings += 1;
  budget.utf8Bytes += bytes;
  return value;
};

const ordinaryRecord = (value: unknown, path: string): Record<string, unknown> => {
  if (value === null || typeof value !== 'object' || inspect(path, () => Array.isArray(value))) {
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Expected an ordinary record.');
  }
  const prototype = inspect(path, () => Object.getPrototypeOf(value));
  if (prototype !== Object.prototype && prototype !== null) {
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Expected an ordinary record.');
  }
  return value as Record<string, unknown>;
};

const ownEnumerableDataKeys = (
  record: Record<string, unknown>,
  path: string,
): readonly string[] => {
  const keys = inspect(path, () => Reflect.ownKeys(record));
  const names: string[] = [];
  for (const key of keys) {
    if (typeof key !== 'string') {
      return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Symbol properties are not supported.');
    }
    const descriptor = inspect(`${path}.${key}`, () => Object.getOwnPropertyDescriptor(record, key));
    if (descriptor === undefined || !('value' in descriptor) || !descriptor.enumerable) {
      return fail('DOCS_TOPIC_RECORD_INVALID', `${path}.${key}`, 'Expected an enumerable data property.');
    }
    names.push(key);
  }
  return names;
};

const assertExactDataKeys = (
  record: Record<string, unknown>,
  path: string,
  required: readonly string[],
  optional: readonly string[] = [],
): void => {
  const keys = ownEnumerableDataKeys(record, path);
  const allowed = new Set([...required, ...optional]);
  for (const key of keys) {
    if (!allowed.has(key)) {
      fail('DOCS_TOPIC_RECORD_INVALID', `${path}.${key}`, `Unknown topic record field: ${key}`);
    }
  }
  for (const key of required) {
    if (!keys.includes(key)) {
      fail('DOCS_TOPIC_RECORD_INVALID', `${path}.${key}`, 'Required topic record field is missing.');
    }
  }
};

const dataField = (
  record: Record<string, unknown>,
  key: string,
  path: string,
): unknown => {
  const descriptor = inspect(path, () => Object.getOwnPropertyDescriptor(record, key));
  if (descriptor === undefined || !('value' in descriptor) || !descriptor.enumerable) {
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Expected an enumerable data property.');
  }
  return descriptor.value;
};

interface InspectedArray {
  readonly value: readonly unknown[];
  readonly length: number;
}

const inspectedArray = (
  value: unknown,
  path: string,
  budget: CompilationBudget,
): InspectedArray => {
  if (!inspect(path, () => Array.isArray(value))) {
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Expected an ordinary array.');
  }
  const array = value as readonly unknown[];
  if (inspect(path, () => Object.getPrototypeOf(array)) !== Array.prototype) {
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Expected an ordinary array.');
  }
  const lengthDescriptor = inspect(`${path}.length`, () => Object.getOwnPropertyDescriptor(array, 'length'));
  const length = lengthDescriptor !== undefined && 'value' in lengthDescriptor
    ? lengthDescriptor.value
    : undefined;
  if (typeof length !== 'number'
    || !Number.isSafeInteger(length)
    || length < 0
    || length > MAX_ARRAY_ITEMS) {
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Array exceeds its fixed item limit.');
  }
  const ownKeys = inspect(path, () => Reflect.ownKeys(array));
  if (ownKeys.length !== length + 1 || ownKeys[ownKeys.length - 1] !== 'length') {
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Expected a dense array without custom properties.');
  }
  for (let index = 0; index < length; index += 1) {
    if (ownKeys[index] !== String(index)) {
      return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Expected a dense array without custom properties.');
    }
    dataField(array as unknown as Record<string, unknown>, String(index), `${path}[${index}]`);
  }
  consumeItems(budget, length + 1, path);
  return { value: array, length };
};

const normalizeJson = (
  value: unknown,
  path: string,
  depth: number,
  budget: CompilationBudget,
): JsonValue => {
  consumeItems(budget, 1, path);
  if (depth > MAX_JSON_DEPTH) {
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'JSON guidance value exceeds its depth limit.');
  }
  if (value === null || typeof value === 'boolean') return value;
  if (typeof value === 'string') return consumeString(value, path, budget, false);
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return fail('DOCS_TOPIC_RECORD_INVALID', path, 'JSON guidance numbers must be finite.');
    }
    return Object.is(value, -0) ? 0 : value;
  }
  if (typeof value !== 'object') {
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Expected a JSON value.');
  }
  if (budget.ancestors.includes(value)) {
    return fail('DOCS_TOPIC_RECORD_INVALID', path, 'Cyclic guidance values are not supported.');
  }
  budget.ancestors.push(value);
  try {
    if (inspect(path, () => Array.isArray(value))) {
      const { value: array, length } = inspectedArray(value, path, budget);
      const normalized: JsonValue[] = [];
      for (let index = 0; index < length; index += 1) {
        normalized.push(normalizeJson(
          dataField(array as unknown as Record<string, unknown>, String(index), `${path}[${index}]`),
          `${path}[${index}]`,
          depth + 1,
          budget,
        ));
      }
      return Object.freeze(normalized);
    }
    const record = ordinaryRecord(value, path);
    const keys = [...ownEnumerableDataKeys(record, path)].sort(compareCodeUnits);
    consumeItems(budget, keys.length + 1, path);
    const normalized = Object.create(null) as Record<string, JsonValue>;
    for (const key of keys) {
      consumeString(key, `${path}.${key}`, budget, false);
      const normalizedValue = normalizeJson(
        dataField(record, key, `${path}.${key}`),
        `${path}.${key}`,
        depth + 1,
        budget,
      );
      Object.defineProperty(normalized, key, {
        value: normalizedValue,
        enumerable: true,
        configurable: false,
        writable: false,
      });
    }
    return Object.freeze(normalized) as JsonObject;
  } finally {
    budget.ancestors.pop();
  }
};

const normalizeStringList = (
  value: unknown,
  path: string,
  budget: CompilationBudget,
): readonly string[] => {
  const { value: values, length } = inspectedArray(value, path, budget);
  const seen = new Set<string>();
  const normalized: string[] = [];
  for (let index = 0; index < length; index += 1) {
    const item = consumeString(dataField(
      values as unknown as Record<string, unknown>,
      String(index),
      `${path}[${index}]`,
    ), `${path}[${index}]`, budget, true);
    if (seen.has(item)) {
      return fail('DOCS_TOPIC_RECORD_INVALID', `${path}[${index}]`, 'Duplicate list entries are not supported.');
    }
    seen.add(item);
    normalized.push(item);
  }
  normalized.sort(compareCodeUnits);
  return Object.freeze(normalized);
};

const catalogByCode: Readonly<Record<string, DesignerDiagnosticCatalogEntry>> =
  Object.freeze(Object.fromEntries(
    DESIGNER_DIAGNOSTIC_CATALOG.map(catalogEntry => [catalogEntry.code, catalogEntry]),
  ));

const topicOrder: Readonly<Record<string, number>> = Object.freeze(Object.fromEntries(
  CANONICAL_TOPIC_IDS.map((topicId, index) => [topicId, index]),
));

const normalizeField = (
  value: unknown,
  path: string,
  budget: CompilationBudget,
): TopicField => {
  consumeItems(budget, 1, path);
  const field = ordinaryRecord(value, path);
  assertExactDataKeys(field, path, TOPIC_FIELD_KEYS);
  const fieldPath = consumeString(dataField(field, 'path', `${path}.path`), `${path}.path`, budget, true);
  const meaning = consumeString(dataField(field, 'meaning', `${path}.meaning`), `${path}.meaning`, budget, true);
  const { value: exampleValues, length: exampleCount } = inspectedArray(
    dataField(field, 'examples', `${path}.examples`),
    `${path}.examples`,
    budget,
  );
  if (exampleCount === 0) {
    return fail('DOCS_TOPIC_RECORD_INVALID', `${path}.examples`, 'Topic fields require at least one example.');
  }
  const examples: JsonValue[] = [];
  for (let index = 0; index < exampleCount; index += 1) {
    examples.push(normalizeJson(
      dataField(exampleValues as unknown as Record<string, unknown>, String(index), `${path}.examples[${index}]`),
      `${path}.examples[${index}]`,
      0,
      budget,
    ));
  }
  return Object.freeze({
    path: fieldPath,
    meaning,
    defaultValue: normalizeJson(
      dataField(field, 'defaultValue', `${path}.defaultValue`),
      `${path}.defaultValue`,
      0,
      budget,
    ),
    examples: Object.freeze(examples),
  });
};
const normalizeAuthoringVocabularyEntry = (
  value: unknown,
  path: string,
  budget: CompilationBudget,
): AuthoringVocabularyEntry => {
  consumeItems(budget, 1, path);
  const entry = ordinaryRecord(value, path);
  assertExactDataKeys(entry, path, AUTHORING_VOCABULARY_ENTRY_KEYS);
  const vocabulary = consumeString(
    dataField(entry, 'vocabulary', `${path}.vocabulary`),
    `${path}.vocabulary`,
    budget,
    true,
  );
  if (!AUTHORING_VOCABULARIES.includes(vocabulary as AuthoringVocabulary)) {
    return fail(
      'DOCS_TOPIC_RECORD_INVALID',
      `${path}.vocabulary`,
      `Unknown authoring vocabulary: ${vocabulary}`,
    );
  }
  const groupValue = dataField(entry, 'group', `${path}.group`);
  if (groupValue !== null && typeof groupValue !== 'string') {
    return fail(
      'DOCS_TOPIC_RECORD_INVALID',
      `${path}.group`,
      'Authoring vocabulary group must be a non-empty string or null.',
    );
  }
  const group = groupValue === null
    ? null
    : consumeString(groupValue, `${path}.group`, budget, true);
  return Object.freeze({
    vocabulary: vocabulary as AuthoringVocabulary,
    key: consumeString(dataField(entry, 'key', `${path}.key`), `${path}.key`, budget, true),
    valueType: consumeString(
      dataField(entry, 'valueType', `${path}.valueType`),
      `${path}.valueType`,
      budget,
      true,
    ),
    description: consumeString(
      dataField(entry, 'description', `${path}.description`),
      `${path}.description`,
      budget,
      true,
    ),
    group,
  });
};


const normalizeRecord = (
  value: unknown,
  index: number,
  budget: CompilationBudget,
): TopicDocument => {
  const path = `$[${index}]`;
  consumeItems(budget, 1, path);
  const record = ordinaryRecord(value, path);
  assertExactDataKeys(
    record,
    path,
    TOPIC_RECORD_REQUIRED_KEYS,
    TOPIC_RECORD_OPTIONAL_KEYS,
  );
  const id = consumeString(dataField(record, 'id', `${path}.id`), `${path}.id`, budget, true);
  if (topicOrder[id] === undefined) {
    return fail('DOCS_TOPIC_REFERENCE_UNKNOWN', `${path}.id`, `Unknown canonical topic id: ${id}`);
  }
  const version = consumeString(dataField(record, 'version', `${path}.version`), `${path}.version`, budget, true);
  if (!SEMVER.test(version)) {
    return fail('DOCS_TOPIC_VERSION_INVALID', `${path}.version`, 'Topic versions must be stable semantic versions.');
  }
  const { value: fieldValues, length: fieldCount } = inspectedArray(
    dataField(record, 'fields', `${path}.fields`),
    `${path}.fields`,
    budget,
  );
  if (fieldCount === 0) {
    return fail('DOCS_TOPIC_RECORD_INVALID', `${path}.fields`, 'Topics require at least one documented field.');
  }
  const fields: TopicField[] = [];
  for (let fieldIndex = 0; fieldIndex < fieldCount; fieldIndex += 1) {
    fields.push(normalizeField(
      dataField(fieldValues as unknown as Record<string, unknown>, String(fieldIndex), `${path}.fields[${fieldIndex}]`),
      `${path}.fields[${fieldIndex}]`,
      budget,
    ));
  }
  const seenPaths = new Set<string>();
  for (const field of fields) {
    if (seenPaths.has(field.path)) {
      return fail('DOCS_FIELD_PATH_DUPLICATE', `${path}.fields`, `Duplicate topic field path: ${field.path}`);
    }
    seenPaths.add(field.path);
  }
  fields.sort((left, right) => compareCodeUnits(left.path, right.path));
  const authoringVocabularyInput = Object.hasOwn(record, 'authoringVocabulary')
    ? dataField(record, 'authoringVocabulary', `${path}.authoringVocabulary`)
    : [];
  const {
    value: authoringVocabularyValues,
    length: authoringVocabularyCount,
  } = inspectedArray(
    authoringVocabularyInput,
    `${path}.authoringVocabulary`,
    budget,
  );
  const authoringVocabulary: AuthoringVocabularyEntry[] = [];
  const seenVocabularyEntries = new Set<string>();
  for (let vocabularyIndex = 0; vocabularyIndex < authoringVocabularyCount; vocabularyIndex += 1) {
    const entry = normalizeAuthoringVocabularyEntry(
      dataField(
        authoringVocabularyValues as unknown as Record<string, unknown>,
        String(vocabularyIndex),
        `${path}.authoringVocabulary[${vocabularyIndex}]`,
      ),
      `${path}.authoringVocabulary[${vocabularyIndex}]`,
      budget,
    );
    const identity = `${entry.vocabulary}\u0000${entry.key}`;
    if (seenVocabularyEntries.has(identity)) {
      return fail(
        'DOCS_TOPIC_RECORD_INVALID',
        `${path}.authoringVocabulary[${vocabularyIndex}]`,
        `Duplicate authoring vocabulary entry: ${entry.vocabulary}/${entry.key}`,
      );
    }
    seenVocabularyEntries.add(identity);
    authoringVocabulary.push(entry);
  }
  const relatedDiagnosticCodes = normalizeStringList(
    dataField(record, 'relatedDiagnosticCodes', `${path}.relatedDiagnosticCodes`),
    `${path}.relatedDiagnosticCodes`,
    budget,
  );
  if (relatedDiagnosticCodes.length === 0) {
    return fail('DOCS_DIAGNOSTIC_REFERENCE_UNKNOWN', `${path}.relatedDiagnosticCodes`, 'Topics require at least one related diagnostic code.');
  }
  return Object.freeze({
    id,
    version,
    fields: Object.freeze(fields),
    authoringVocabulary: Object.freeze(authoringVocabulary),
    relatedDiagnosticCodes,
    relatedTopicIds: normalizeStringList(
      dataField(record, 'relatedTopicIds', `${path}.relatedTopicIds`),
      `${path}.relatedTopicIds`,
      budget,
    ),
  });
};

export const compileTopicDocuments = (
  records: readonly TopicRecord[],
): readonly TopicDocument[] => {
  const budget: CompilationBudget = { items: 0, strings: 0, utf8Bytes: 0, ancestors: [] };
  const { value: recordValues, length: recordCount } = inspectedArray(records, '$', budget);
  const documents: TopicDocument[] = [];
  const seenIds = new Set<string>();
  for (let index = 0; index < recordCount; index += 1) {
    const document = normalizeRecord(dataField(
      recordValues as unknown as Record<string, unknown>,
      String(index),
      `$[${index}]`,
    ), index, budget);
    if (seenIds.has(document.id)) {
      return fail('DOCS_TOPIC_ID_DUPLICATE', `$[${index}].id`, `Duplicate topic id: ${document.id}`);
    }
    seenIds.add(document.id);
    documents.push(document);
  }
  for (const requiredTopicId of CANONICAL_TOPIC_IDS) {
    if (!seenIds.has(requiredTopicId)) {
      return fail('DOCS_TOPIC_REQUIRED_MISSING', '$', `Missing canonical topic: ${requiredTopicId}`);
    }
  }
  // ⛔ Unreachable by construction today, and KEPT as the invariant that makes the three checks
  // above add up: `normalizeRecord` rejects any id outside `CANONICAL_TOPIC_IDS`, duplicates are
  // rejected, and every canonical id is required — so the count can only be the constant's length.
  // The message is DERIVED from the constant rather than spelling out "nine": the two drifted apart
  // the moment a topic was added, and a count hardcoded in a message about a count is exactly the
  // claim that stops being true in silence.
  if (documents.length !== CANONICAL_TOPIC_IDS.length) {
    return fail(
      'DOCS_TOPIC_RECORD_INVALID',
      '$',
      `The canonical topic collection must contain exactly ${CANONICAL_TOPIC_IDS.length} topics; received ${documents.length}.`,
    );
  }
  const documentById = new Map(documents.map(document => [document.id, document]));
  for (const document of documents) {
    for (const relatedTopicId of document.relatedTopicIds) {
      if (!seenIds.has(relatedTopicId)) {
        return fail('DOCS_TOPIC_REFERENCE_UNKNOWN', `${document.id}.relatedTopicIds`, `Unknown related topic id: ${relatedTopicId}`);
      }
    }
    for (const code of document.relatedDiagnosticCodes) {
      const catalogEntry = catalogByCode[code];
      if (catalogEntry === undefined || catalogEntry.topicId !== document.id) {
        return fail('DOCS_DIAGNOSTIC_REFERENCE_UNKNOWN', `${document.id}.relatedDiagnosticCodes`, `Unknown diagnostic reference for ${document.id}: ${code}`);
      }
    }
  }
  const vocabularyOwnerByIdentity = new Map<string, string>();
  for (const document of documents) {
    for (const entry of document.authoringVocabulary) {
      const identity = `${entry.vocabulary}\u0000${entry.key}`;
      const existingTopicId = vocabularyOwnerByIdentity.get(identity);
      if (existingTopicId !== undefined) {
        return fail(
          'DOCS_TOPIC_RECORD_INVALID',
          `${document.id}.authoringVocabulary`,
          `Duplicate authoring vocabulary entry ${entry.vocabulary}/${entry.key} `
          + `also appears in ${existingTopicId}.`,
        );
      }
      vocabularyOwnerByIdentity.set(identity, document.id);
    }
  }
  for (const catalogEntry of DESIGNER_DIAGNOSTIC_CATALOG) {
    const document = documentById.get(catalogEntry.topicId);
    if (document === undefined || !document.relatedDiagnosticCodes.includes(catalogEntry.code)) {
      return fail(
        'DOCS_DIAGNOSTIC_REFERENCE_UNKNOWN',
        `${catalogEntry.topicId}.relatedDiagnosticCodes`,
        `Canonical diagnostic is not linked from its topic: ${catalogEntry.code}`,
      );
    }
  }
  documents.sort((left, right) => topicOrder[left.id]! - topicOrder[right.id]!);
  return Object.freeze(documents);
};
