import { describe, expect, test } from 'vitest';

type JsonValue =
  | null
  | boolean
  | number
  | string
  | readonly JsonValue[]
  | Readonly<{ [key: string]: JsonValue }>;

type TopicRecord = Readonly<Record<string, unknown>>;

type TopicField = Readonly<{
  path: string;
  meaning: string;
  defaultValue: JsonValue;
  examples: readonly JsonValue[];
}>;

type TopicDocument = Readonly<{
  id: string;
  version: string;
  fields: readonly TopicField[];
  relatedDiagnosticCodes: readonly string[];
  relatedTopicIds: readonly string[];
}>;

type DiagnosticCatalogEntry = Readonly<{
  code: string;
  topicId: string;
}>;

type Guidelines = Readonly<{
  topicDocuments: readonly TopicDocument[];
  canonicalHash: string;
  content: string;
}>;

type DocsPublicApi = Readonly<{
  canonicalTopicRecords: readonly TopicRecord[];
  canonicalDiagnosticCatalog: readonly DiagnosticCatalogEntry[];
  compileTopicDocuments: (records: readonly TopicRecord[]) => readonly TopicDocument[];
  renderGuidelines: (topicDocuments: readonly TopicDocument[]) => Guidelines;
}>;

const PUBLIC_CONTRACT_SPECIFIER: string = '@beehexa/workflow-designer-docs';
const MISSING_PUBLIC_CONTRACT =
  'Missing public Story 3.1 contract: @beehexa/workflow-designer-docs';

// The variable specifier and Vite guard let this skipped RED scaffold collect before the package exists.
const loadPublicContract = async (): Promise<DocsPublicApi> => {
  try {
    return (await import(
      /* @vite-ignore */ PUBLIC_CONTRACT_SPECIFIER
    )) as unknown as DocsPublicApi;
  } catch {
    throw new Error(MISSING_PUBLIC_CONTRACT);
  }
};

const REQUIRED_TOPIC_IDS = Object.freeze([
  'onboarding',
  'playground',
  'import-export',
  'host-integration',
  'customization',
  'node-rules',
  'connectivity',
  'storage',
  'inline-content',
]);

const requirePublicApi = async (): Promise<DocsPublicApi> => {
  const api = await loadPublicContract();
  expect(api.canonicalTopicRecords, 'canonical typed topic records').toBeInstanceOf(Array);
  expect(api.canonicalDiagnosticCatalog, 'canonical diagnostic catalog').toBeInstanceOf(Array);
  expect(api.compileTopicDocuments, 'public TopicDocument compiler').toBeTypeOf('function');
  expect(api.renderGuidelines, 'public Guidelines renderer').toBeTypeOf('function');
  return api;
};

const clone = <T>(value: T): T => structuredClone(value);
const snapshot = (value: unknown): string => JSON.stringify(value);

const expectDeeplyFrozen = (value: unknown, seen = new Set<object>()): void => {
  if (value === null || typeof value !== 'object' || seen.has(value)) return;
  seen.add(value);
  expect(Object.isFrozen(value)).toBe(true);
  for (const nested of Object.values(value as Record<string, unknown>)) {
    expectDeeplyFrozen(nested, seen);
  }
};

const semanticProjection = (documents: readonly TopicDocument[]) =>
  documents.map(topic => ({
    id: topic.id,
    version: topic.version,
    fields: topic.fields.map(field => ({
      path: field.path,
      meaning: field.meaning,
      defaultValue: field.defaultValue,
      examples: field.examples,
    })),
    relatedDiagnosticCodes: topic.relatedDiagnosticCodes,
    relatedTopicIds: topic.relatedTopicIds,
  }));


describe('Story 3.1 — canonical Guidelines from TopicDocument records (ATDD)', () => {
  test('[P1] 3.1-UNIT-001 compiles the complete canonical immutable TopicDocument collection', async () => {
    const api = await requirePublicApi();
    const sourceRecords = clone(api.canonicalTopicRecords);
    const sourceBefore = snapshot(sourceRecords);

    const first = api.compileTopicDocuments(sourceRecords);
    const second = api.compileTopicDocuments(clone(sourceRecords));

    expect(snapshot(sourceRecords)).toBe(sourceBefore);
    expect(second).toEqual(first);
    expect(first.map(topic => topic.id).slice().sort()).toEqual(
      REQUIRED_TOPIC_IDS.slice().sort(),
    );
    expect(new Set(first.map(topic => topic.id)).size).toBe(REQUIRED_TOPIC_IDS.length);

    const knownTopicIds = new Set(first.map(topic => topic.id));
    const diagnosticCodes = new Set(api.canonicalDiagnosticCatalog.map(entry => entry.code));
    expect(diagnosticCodes.size).toBe(api.canonicalDiagnosticCatalog.length);
    for (const entry of api.canonicalDiagnosticCatalog) {
      expect(entry.code).not.toHaveLength(0);
      expect(knownTopicIds.has(entry.topicId), `${entry.code} -> ${entry.topicId}`).toBe(true);
      expect(
        first.find(topic => topic.id === entry.topicId)?.relatedDiagnosticCodes.includes(entry.code),
        `${entry.code} reverse topic coverage`,
      ).toBe(true);
    }
    for (const topic of first) {
      expect(topic.version, `${topic.id} topic version`).not.toHaveLength(0);
      expect(topic.fields.length, `${topic.id} machine-readable fields`).toBeGreaterThan(0);
      for (const field of topic.fields) {
        expect(field.path, `${topic.id} field path`).not.toHaveLength(0);
        expect(field.meaning, `${topic.id}:${field.path} meaning`).not.toHaveLength(0);
        expect(Object.hasOwn(field, 'defaultValue'), `${topic.id}:${field.path} default`).toBe(true);
        expect(field.examples.length, `${topic.id}:${field.path} examples`).toBeGreaterThan(0);
      }
      expect(
        topic.relatedDiagnosticCodes.length,
        `${topic.id} related diagnostic codes`,
      ).toBeGreaterThan(0);
      for (const code of topic.relatedDiagnosticCodes) {
        expect(diagnosticCodes.has(code), `${topic.id} -> ${code}`).toBe(true);
      }
      for (const relatedTopicId of topic.relatedTopicIds) {
        expect(knownTopicIds.has(relatedTopicId), `${topic.id} -> ${relatedTopicId}`).toBe(true);
      }
    }

    expectDeeplyFrozen(first);
    const firstTopic = first[0]!;
    const originalVersion = firstTopic.version;
    expect(Reflect.set(firstTopic, 'version', 'tampered')).toBe(false);
    expect(firstTopic.version).toBe(originalVersion);
  });

  test('[P1] 3.1-UNIT-002 renders Guidelines with exact canonical IR parity before formatting', async () => {
    const api = await requirePublicApi();
    const documents = api.compileTopicDocuments(clone(api.canonicalTopicRecords));
    const rendered = api.renderGuidelines(documents);
    const equivalentRender = api.renderGuidelines(clone(documents));

    expect(rendered.topicDocuments).toEqual(documents);
    expect(semanticProjection(rendered.topicDocuments)).toEqual(semanticProjection(documents));
    expect(rendered.canonicalHash).not.toHaveLength(0);
    expect(equivalentRender.canonicalHash).toBe(rendered.canonicalHash);
    expect(equivalentRender.content).toBe(rendered.content);
    expect(rendered.content.trim()).not.toHaveLength(0);

    for (const topic of documents) {
      expect(rendered.content).toContain(topic.id);
      expect(rendered.content).toContain(topic.version);
      for (const field of topic.fields) {
        expect(rendered.content).toContain(field.path);
        expect(rendered.content).toContain(field.meaning);
      }
      for (const code of topic.relatedDiagnosticCodes) expect(rendered.content).toContain(code);
    }

  });

  ;
});
