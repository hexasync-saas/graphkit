import {
  compileDesignerProfile,
  DESIGNER_DIAGNOSTIC_CATALOG,
  PROFILE_COMPILER_PROJECTED_MODEL_DIAGNOSTIC_CODES,
} from '@beehexa/workflow-designer-profile';
import { describe, expect, test } from 'vitest';
import {
  canonicalGuidelines,
  canonicalProfileExamples,
  canonicalTopicRecords,
  compileTopicDocuments,
  canonicalTopicDocumentHash,
  canonicalTopicDocumentJson,
  renderGuidelines,
  renderGuidelinesContent,
  TopicCompilationError,
  type TopicRecord,
} from '../index.js';

const cloneRecords = (): TopicRecord[] =>
  structuredClone(canonicalTopicRecords) as TopicRecord[];

const expectCompilationCode = (
  records: readonly TopicRecord[],
  code: TopicCompilationError['code'],
): void => {
  try {
    compileTopicDocuments(records);
    throw new Error('Expected topic compilation to fail.');
  } catch (error) {
    expect(error).toBeInstanceOf(TopicCompilationError);
    expect((error as TopicCompilationError).code).toBe(code);
  }
};

describe('canonical TopicDocument compiler', () => {
  test('normalizes canonical order and rejects duplicate, stale, or unresolved records', () => {
    expect(compileTopicDocuments(cloneRecords().reverse())).toEqual(canonicalGuidelines.topicDocuments);

    const duplicate = cloneRecords();
    duplicate[8] = structuredClone(duplicate[0]!);
    expectCompilationCode(duplicate, 'DOCS_TOPIC_ID_DUPLICATE');

    const stale = cloneRecords();
    stale[0] = { ...stale[0]!, version: '1.0' };
    expectCompilationCode(stale, 'DOCS_TOPIC_VERSION_INVALID');

    const unknownTopic = cloneRecords();
    unknownTopic[0] = { ...unknownTopic[0]!, relatedTopicIds: ['missing-topic'] };
    expectCompilationCode(unknownTopic, 'DOCS_TOPIC_REFERENCE_UNKNOWN');

    const unknownDiagnostic = cloneRecords();
    unknownDiagnostic[0] = {
      ...unknownDiagnostic[0]!,
      relatedDiagnosticCodes: ['DESIGNER_DIAGNOSTIC_DOES_NOT_EXIST'],
    };
    expectCompilationCode(unknownDiagnostic, 'DOCS_DIAGNOSTIC_REFERENCE_UNKNOWN');
  });

  test('accepts legacy TopicRecord producers without authoringVocabulary', () => {
    const records = cloneRecords();
    const current = records[0]!;
    records[0] = {
      id: current.id,
      version: current.version,
      fields: current.fields,
      relatedDiagnosticCodes: current.relatedDiagnosticCodes,
      relatedTopicIds: current.relatedTopicIds,
    };

    const compiled = compileTopicDocuments(records);

    expect(compiled[0]!.authoringVocabulary).toEqual([]);
    expect(Object.isFrozen(compiled[0]!.authoringVocabulary)).toBe(true);
  });

  test('escapes arbitrary vocabulary values without breaking Guidelines tables', () => {
    const records = cloneRecords();
    records[0] = {
      ...records[0]!,
      authoringVocabulary: [{
        vocabulary: 'semantic-token',
        key: 'tick``|line\nnext',
        valueType: 'one|two\nthree',
        description: 'first | second\nthird',
        group: 'test',
      }],
    };

    const content = renderGuidelines(compileTopicDocuments(records)).content;

    expect(content).toContain(
      '| semantic-token | <code>tick``&#124;line<br>next</code> '
      + '| one&#124;two<br>three | first &#124; second<br>third |',
    );
  });

  test('rejects non-JSON guidance and canonicalizes object key order for hashing', () => {
    const malformed = cloneRecords();
    const firstField = malformed[0]!.fields[0]!;
    malformed[0] = {
      ...malformed[0]!,
      fields: [{ ...firstField, defaultValue: Number.NaN }, ...malformed[0]!.fields.slice(1)],
    };
    expectCompilationCode(malformed, 'DOCS_TOPIC_RECORD_INVALID');

    const reordered = cloneRecords();
    const starterFieldIndex = reordered[0]!.fields.findIndex(field => field.path === '$.starterProfile');
    const starterField = reordered[0]!.fields[starterFieldIndex]!;
    const starterValue = starterField.defaultValue as Readonly<Record<string, never>>;
    const reorderedFields = [...reordered[0]!.fields];
    reorderedFields[starterFieldIndex] = {
      ...starterField,
      defaultValue: Object.fromEntries(Object.entries(starterValue).reverse()),
    };
    reordered[0] = { ...reordered[0]!, fields: reorderedFields };
    expect(renderGuidelines(compileTopicDocuments(reordered)).canonicalHash)
      .toBe(canonicalGuidelines.canonicalHash);
  });

  test('⛔ the canonical hash covers the PUBLISHED MARKDOWN, not the IR alone', () => {
    /**
     * The hash is the release-gate integrity marker carried on `bwd://guidelines`,
     * `bwd://catalog/documentation` and `bwd://examples/profiles`. While it was computed over the
     * normalized IR alone, the renderer could change the published bytes end to end with the
     * marker unmoved — a client comparing it would conclude "same documentation" about a document
     * that had been re-rendered. This recomputes the OLD preimage (IR only) with the same FNV-1a
     * and asserts the published hash is not it, so a regression to the narrower input is caught
     * rather than merely described in a comment.
     */
    const fnv1a32 = (value: string): string => {
      let hash = 0x811c9dc5;
      for (const byte of new TextEncoder().encode(value)) {
        hash ^= byte;
        hash = Math.imul(hash, 0x01000193) >>> 0;
      }
      return `fnv1a32:${hash.toString(16).padStart(8, '0')}`;
    };
    const documents = canonicalGuidelines.topicDocuments;
    const irOnly = fnv1a32(canonicalTopicDocumentJson(documents));

    expect(canonicalGuidelines.canonicalHash).not.toBe(irOnly);
    expect(canonicalGuidelines.canonicalHash).toBe(
      fnv1a32(`${canonicalTopicDocumentJson(documents)}\n${renderGuidelinesContent(documents)}`),
    );
    // One hash, one derivation: the renderer and the release validator cannot disagree.
    expect(canonicalTopicDocumentHash(documents)).toBe(canonicalGuidelines.canonicalHash);
    expect(canonicalGuidelines.content).toBe(renderGuidelinesContent(documents));
  });
});

describe('canonical guidance contract accuracy', () => {
  test('publishes compileable starter, node-rule, and connectivity examples', () => {
    const onboarding = canonicalGuidelines.topicDocuments.find(topic => topic.id === 'onboarding')!;
    const starterProfile = structuredClone(
      onboarding.fields.find(field => field.path === '$.starterProfile')!.defaultValue,
    ) as Record<string, unknown>;
    expect(() => compileDesignerProfile(starterProfile)).not.toThrow();

    const nodeRules = canonicalGuidelines.topicDocuments
      .find(topic => topic.id === 'node-rules')!
      .fields.find(field => field.path === '$.nodeRules')!
      .examples[0];
    expect(() => compileDesignerProfile({ ...starterProfile, nodeRules })).not.toThrow();

    const connectivityRules = canonicalGuidelines.topicDocuments
      .find(topic => topic.id === 'connectivity')!
      .fields.find(field => field.path === '$.connectivityRules')!
      .examples[0];
    expect(() => compileDesignerProfile({ ...starterProfile, connectivityRules })).not.toThrow();
  });

  test('uses the complete projected producer vocabulary and reverse topic coverage', () => {
    const catalogCodes = new Set(DESIGNER_DIAGNOSTIC_CATALOG.map(entry => entry.code));
    expect(DESIGNER_DIAGNOSTIC_CATALOG).toHaveLength(catalogCodes.size);
    for (const code of PROFILE_COMPILER_PROJECTED_MODEL_DIAGNOSTIC_CODES) {
      expect(catalogCodes.has(code), code).toBe(true);
    }
    for (const entry of DESIGNER_DIAGNOSTIC_CATALOG) {
      const topic = canonicalGuidelines.topicDocuments.find(candidate => candidate.id === entry.topicId);
      expect(topic?.relatedDiagnosticCodes.includes(entry.code), `${entry.code} -> ${entry.topicId}`)
        .toBe(true);
    }

    /**
     * ⛔ THE SAME REVERSE COVERAGE, EXTENDED TO THE EXAMPLE CATALOG (Story 4.6).
     *
     * `CanonicalProfileExample.relatedDiagnosticCodes` is CURATED per example rather than unioned
     * from its topics — `connectivity` back-references ~140 codes and ten copies of that would
     * dominate `bwd://examples/profiles` and the MCP tree budget. Curation is only safe if it cannot
     * drift into invention, which is exactly what this asserts: every code an example names must be
     * in the catalog AND back-referenced by one of that example's own source topics, so an example
     * can never claim a diagnostic its topics do not own.
     */
    for (const example of canonicalProfileExamples) {
      const owningTopics = canonicalGuidelines.topicDocuments
        .filter(topic => example.topicIds.includes(topic.id));
      expect(owningTopics.length, example.id).toBeGreaterThan(0);
      for (const code of example.relatedDiagnosticCodes) {
        expect((catalogCodes as ReadonlySet<string>).has(code), `${example.id} -> ${code}`).toBe(true);
        expect(
          owningTopics.some(topic => topic.relatedDiagnosticCodes.includes(code)),
          `${example.id} -> ${code} is not back-referenced by ${example.topicIds.join(', ')}`,
        ).toBe(true);
      }
      for (const topicId of example.relatedTopicIds) {
        expect(
          canonicalGuidelines.topicDocuments.some(topic => topic.id === topicId),
          `${example.id} -> ${topicId}`,
        ).toBe(true);
      }
    }
  });

  ;
});

describe('TopicDocument compiler hardening', () => {
  test('rejects unknown, accessor, and non-enumerable topic and field keys', () => {
    const unknownTopicKey = cloneRecords() as Array<TopicRecord & { rogue?: boolean }>;
    unknownTopicKey[0] = { ...unknownTopicKey[0]!, rogue: true };
    expectCompilationCode(unknownTopicKey, 'DOCS_TOPIC_RECORD_INVALID');

    const unknownFieldKey = cloneRecords();
    unknownFieldKey[0] = {
      ...unknownFieldKey[0]!,
      fields: [{ ...unknownFieldKey[0]!.fields[0]!, rogue: true } as never, ...unknownFieldKey[0]!.fields.slice(1)],
    };
    expectCompilationCode(unknownFieldKey, 'DOCS_TOPIC_RECORD_INVALID');

    const accessor = cloneRecords();
    Object.defineProperty(accessor[0]!, 'version', {
      get: () => '1.0.0',
      enumerable: true,
      configurable: true,
    });
    expectCompilationCode(accessor, 'DOCS_TOPIC_RECORD_INVALID');

    const hidden = cloneRecords();
    Object.defineProperty(hidden[0]!, 'hidden', {
      value: true,
      enumerable: false,
      configurable: true,
    });
    expectCompilationCode(hidden, 'DOCS_TOPIC_RECORD_INVALID');
  });

  test('preserves own __proto__ JSON keys without prototype mutation', () => {
    const records = cloneRecords();
    const value = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(value, '__proto__', {
      value: { safe: true },
      enumerable: true,
      configurable: true,
      writable: true,
    });
    records[0] = {
      ...records[0]!,
      fields: [{ ...records[0]!.fields[0]!, defaultValue: value as never }, ...records[0]!.fields.slice(1)],
    };

    const compiled = compileTopicDocuments(records);
    const normalized = compiled[0]!.fields.find(
      field => field.path === records[0]!.fields[0]!.path,
    )!.defaultValue as Record<string, unknown>;
    expect(Object.getPrototypeOf(normalized)).toBeNull();
    expect(Object.hasOwn(normalized, '__proto__')).toBe(true);
    expect(normalized.__proto__).toEqual({ safe: true });
  });

  test('applies one aggregate string-byte budget across examples', () => {
    const records = cloneRecords();
    records[0] = {
      ...records[0]!,
      fields: [{
        ...records[0]!.fields[0]!,
        examples: Array.from({ length: 33 }, () => 'x'.repeat(65_535)),
      }, ...records[0]!.fields.slice(1)],
    };
    expectCompilationCode(records, 'DOCS_TOPIC_RECORD_INVALID');
  });

  test('requires nonempty diagnostics and complete reverse catalog links', () => {
    const empty = cloneRecords();
    empty[0] = { ...empty[0]!, relatedDiagnosticCodes: [] };
    expectCompilationCode(empty, 'DOCS_DIAGNOSTIC_REFERENCE_UNKNOWN');

    const missingCatalogLink = cloneRecords();
    const connectivityIndex = missingCatalogLink.findIndex(topic => topic.id === 'connectivity');
    missingCatalogLink[connectivityIndex] = {
      ...missingCatalogLink[connectivityIndex]!,
      relatedDiagnosticCodes: missingCatalogLink[connectivityIndex]!.relatedDiagnosticCodes.slice(1),
    };
    expectCompilationCode(missingCatalogLink, 'DOCS_DIAGNOSTIC_REFERENCE_UNKNOWN');
  });
});

;
