import {
  DESIGNER_DIAGNOSTIC_CATALOG,
  DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
  DESIGNER_NODE_RULE_MATCH_FIELDS,
  DESIGNER_PROFILE_AUTHORING_VOCABULARY,
  DESIGNER_PROFILE_JSON_SCHEMA,
  DESIGNER_PROFILE_FOLDER_SAVE_CONFLICT_VIEW_SHAPES,
  DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES,
  DESIGNER_SEMANTIC_TOKEN_KEYS,
  DESIGNER_THEME_STYLE_PROPERTIES,
  DESIGNER_THEME_STYLE_REGIONS,
} from '@beehexa/workflow-designer-profile';
import { describe, expect, test } from 'vitest';
// @ts-expect-error -- the generator's own extractor, shared so the spec cannot drift from it.
import { readHostCommandCodes } from '../../scripts/lib/hostCommandCodes.mjs';
import {
  assertAuthoringVocabularyProjection,
  assertDiagnosticReferenceRepresentation,
  canonicalTopicDocuments,
  createAuthoringVocabulary,
  createDiagnosticReferenceRepresentation,
  DESIGNER_DIAGNOSTIC_PLAIN_LANGUAGE,
  DiagnosticReferenceInputError,
  diagnosticCodeAnchor,
  diagnosticCodeDirectLink,
  renderDiagnosticReferenceContent,
  troubleshootingCodeDirectLink,
  projectDesignerProfileSchemaVocabulary,
  renderVocabularyReferenceContent,
  VocabularyReferenceInputError,
  VocabularySemanticParityError,
  type DiagnosticReferenceAuthorities,
  type DiagnosticReferenceRepresentation,
  type HostCommandCode,
} from '../index.js';


const CONTENT_SLOTS = Object.freeze([
  'full-content', 'leading-icon', 'trailing-icon', 'eyebrow', 'title', 'body', 'badges', 'footer',
]);
const CONTENT_PRECEDENCE = Object.freeze(['inline', 'custom', 'shape', 'global']);

const repositoryRoot = new URL('../../../../', import.meta.url);
const HOST_COMMAND_CODES = await readHostCommandCodes(repositoryRoot) as readonly Readonly<{
  code: string;
  explanation: string;
}>[];

describe('generated vocabulary reference', () => {
  const input = {
    contentSlots: CONTENT_SLOTS,
    contentResolutionPrecedence: CONTENT_PRECEDENCE,
  };
  const vocabulary = createAuthoringVocabulary(input);
  const content = renderVocabularyReferenceContent(input);

  test('publishes counted sections and one fully described row for every authority entry', () => {
    const expectedSections = [
      ['Semantic tokens', DESIGNER_SEMANTIC_TOKEN_KEYS.length],
      ['Theme style regions', DESIGNER_THEME_STYLE_REGIONS.length],
      ['Theme style properties', DESIGNER_THEME_STYLE_PROPERTIES.length],
      ['Node-rule match fields', DESIGNER_NODE_RULE_MATCH_FIELDS.length],
      ['Content slots', CONTENT_SLOTS.length],
    ] as const;
    for (const [heading, count] of expectedSections) {
      expect(content).toContain(`## ${heading} (${count} entries)`);
    }
    for (const entry of vocabulary.entries) {
      const row = `| \`${entry.key}\` | ${entry.valueType} | ${entry.description} |`;
      expect(content.split(row), `${entry.vocabulary}/${entry.key}`).toHaveLength(2);
    }
  });

  ;

  ;

  test('keeps Guidelines and canonical schema semantics equal to the shared IR', () => {
    const guidelineRows = canonicalTopicDocuments.flatMap(
      document => document.authoringVocabulary,
    );
    assertAuthoringVocabularyProjection(
      vocabulary.entries,
      guidelineRows,
      'Guidelines',
    );
    expect(guidelineRows).toHaveLength(vocabulary.entries.length);
    const schemaRows = projectDesignerProfileSchemaVocabulary(
      DESIGNER_PROFILE_JSON_SCHEMA,
      'canonical schema',
    );
    assertAuthoringVocabularyProjection(
      DESIGNER_PROFILE_AUTHORING_VOCABULARY,
      schemaRows,
      'canonical schema',
    );
    expect(schemaRows).toHaveLength(DESIGNER_PROFILE_AUTHORING_VOCABULARY.length);
  });

  test('reports semantic projection drift with vocabulary, key, and field evidence', () => {
    const changed = vocabulary.entries.map(entry => entry.key === 'fontWeight'
      && entry.vocabulary === 'theme-style-property'
      ? { ...entry, description: 'drifted' }
      : entry);
    expect(() => assertAuthoringVocabularyProjection(
      vocabulary.entries,
      changed,
      'test projection',
    )).toThrowError(
      new VocabularySemanticParityError(
        'test projection semantic mismatch at theme-style-property/fontWeight/description: '
        + 'expected \"The numeric or named font weight used by text in the addressed region.\", '
        + 'received \"drifted\".',
      ),
    );
  });

  test('refuses malformed injected vocabularies', () => {
    expect(() => renderVocabularyReferenceContent({
      contentSlots: [],
      contentResolutionPrecedence: CONTENT_PRECEDENCE,
    })).toThrow(VocabularyReferenceInputError);
    expect(() => renderVocabularyReferenceContent({
      contentSlots: CONTENT_SLOTS,
      contentResolutionPrecedence: [''],
    })).toThrow(VocabularyReferenceInputError);
  });

  test('refuses to render a vocabulary entry nobody has described', () => {
    expect(() => renderVocabularyReferenceContent({
      contentSlots: [...CONTENT_SLOTS, 'undescribed-slot'],
      contentResolutionPrecedence: CONTENT_PRECEDENCE,
    })).toThrow('content-slot/undescribed-slot/description');
  });

  ;
});

describe('generated diagnostic reference', () => {
  const input = Object.freeze({
    hostCommandCodes: HOST_COMMAND_CODES,
    topicDocuments: canonicalTopicDocuments,
  });
  const authorities: DiagnosticReferenceAuthorities = Object.freeze({
    catalogueVersion: DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
    catalogue: DESIGNER_DIAGNOSTIC_CATALOG,
    meanings: DESIGNER_DIAGNOSTIC_PLAIN_LANGUAGE,
    saveViews: DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES,
    diagnosticSaveViewCount: DESIGNER_PROFILE_FOLDER_SAVE_CONFLICT_VIEW_SHAPES.length,
  });
  const reference = createDiagnosticReferenceRepresentation(input);
  const content = renderDiagnosticReferenceContent(reference);


  test('matches every canonical TopicDocument without parsing Markdown', () => {
    expect(reference.topics.map(topic => topic.topicId))
      .toEqual([...new Set(DESIGNER_DIAGNOSTIC_CATALOG.map(entry => entry.topicId))]);
    for (const topic of reference.topics) {
      const document = canonicalTopicDocuments.find(candidate => candidate.id === topic.topicId);
      expect(document?.relatedDiagnosticCodes, topic.topicId).toHaveLength(topic.count);
      expect(new Set(document?.relatedDiagnosticCodes), topic.topicId)
        .toEqual(new Set(topic.entries.map(entry => entry.code)));
      expect(topic.topicUri).toBe(`bwd://topic/${topic.topicId}`);
    }
  });

  test('accepts TopicDocument membership independently of presentation order', () => {
    const reorderedTopicDocuments = canonicalTopicDocuments.map(document => ({
      ...document,
      relatedDiagnosticCodes: [...document.relatedDiagnosticCodes].reverse(),
    }));
    const reordered = createDiagnosticReferenceRepresentation({
      ...input,
      topicDocuments: reorderedTopicDocuments,
    });
    expect(reordered.entries).toEqual(reference.entries);
    expect(reordered.topics).toEqual(reference.topics);
  });

  test('gives every code one safe collision-free anchor and stable direct link', () => {
    expect(new Set(reference.entries.map(entry => entry.anchor)).size).toBe(reference.entries.length);
    expect(new Set(reference.entries.map(entry => entry.directLink)).size).toBe(reference.entries.length);
    for (const entry of reference.entries) {
      expect(entry.anchor).toBe(diagnosticCodeAnchor(entry.code));
      expect(entry.directLink).toBe(diagnosticCodeDirectLink(entry.code));
      expect(entry.directLink).toBe(`bwd://docs/diagnostics-reference#${entry.anchor}`);
      expect(entry.troubleshootingLink).toBe(troubleshootingCodeDirectLink(entry.code));
      const row = `| <a id="${entry.anchor}"></a>\`${entry.code}\` | ${entry.meaning} | `
        + `[\`${entry.code}\`](${entry.directLink}) | `
        + `[Resolve this failure](${entry.troubleshootingLink}) |`;
      expect(content.split(row), entry.code).toHaveLength(2);
    }
  });

  test('keeps command codes and save views outside catalogue semantics', () => {
    expect(reference.supplements.hostCommandCodes.map(value => value.code)).toEqual([
      'DESIGNER_PROFILE_COMMAND_NO_TARGET',
      'DESIGNER_PROFILE_COMMAND_NO_SESSION',
      'DESIGNER_PROFILE_COMMAND_CANCELLED',
      'DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE',
      'DESIGNER_MCP_COMMAND_NO_TARGET',
      'DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL',
      'DESIGNER_MCP_COMMAND_NO_WORKSPACE',
      'DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE',
      'DESIGNER_MCP_COMMAND_PACKAGE_FAILED',
      'DESIGNER_MCP_COMMAND_TARGET_UNREADABLE',
    ]);
    expect(content.split('## Supplemental extension command codes')).toHaveLength(2);
    for (const entry of reference.supplements.hostCommandCodes) {
      const row = `| \`${entry.code}\` | ${entry.explanation} |`;
      expect(content.split(row), entry.code).toHaveLength(2);
    }
    expect(content.split('## Supplemental profile-folder save views')).toHaveLength(2);
    for (const shape of DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES) {
      expect(reference.supplements.saveViews).toContainEqual(shape);
      const row = `| \`${shape.status}\` | ${shape.diagnosticCode === null ? '—' : `\`${shape.diagnosticCode}\``} | `
        + `${shape.actions.length === 0 ? '—' : shape.actions.map(action => `\`${action}\``).join(', ')} | `
        + `${shape.meaning} | ${shape.nextStep} |`;
      expect(content.split(row), shape.id).toHaveLength(2);
    }
  });

  test.each([
    ['missing meaning', (changed: DiagnosticReferenceAuthorities) => {
      const meanings = { ...changed.meanings };
      delete meanings[DESIGNER_DIAGNOSTIC_CATALOG[0]!.code];
      return { ...changed, meanings };
    }],
    ['blank meaning', (changed: DiagnosticReferenceAuthorities) => ({
      ...changed,
      meanings: {
        ...changed.meanings,
        [DESIGNER_DIAGNOSTIC_CATALOG[0]!.code]: ' ',
      },
    })],
    ['orphaned meaning', (changed: DiagnosticReferenceAuthorities) => ({
      ...changed,
      meanings: { ...changed.meanings, ORPHANED_CODE: 'Not catalogued.' },
    })],
    ['duplicate code', (changed: DiagnosticReferenceAuthorities) => ({
      ...changed,
      catalogue: [...changed.catalogue, changed.catalogue[0]!],
    })],
    ['unknown topic', (changed: DiagnosticReferenceAuthorities) => ({
      ...changed,
      catalogue: [
        { ...changed.catalogue[0]!, topicId: 'unknown-topic' },
        ...changed.catalogue.slice(1),
      ],
    })],
    ['moved catalogue code', (changed: DiagnosticReferenceAuthorities) => ({
      ...changed,
      catalogue: [
        { ...changed.catalogue[0]!, topicId: changed.catalogue.at(-1)!.topicId },
        ...changed.catalogue.slice(1),
      ],
    })],
  ] as const)('rejects a semantic authority with a %s', (_scenario, mutate) => {
    expect(() => createDiagnosticReferenceRepresentation(input, mutate(authorities)))
      .toThrow(DiagnosticReferenceInputError);
  });

  test.each([
    ['missing topic', canonicalTopicDocuments.slice(1)],
    ['extra topic', [...canonicalTopicDocuments, {
      ...canonicalTopicDocuments[0]!,
      id: 'unexpected-topic',
      relatedDiagnosticCodes: [],
    }]],
    ['moved code', canonicalTopicDocuments.map((document, index) => {
      const movedCode = canonicalTopicDocuments[0]!.relatedDiagnosticCodes[0]!;
      if (index === 0) {
        return {
          ...document,
          relatedDiagnosticCodes: document.relatedDiagnosticCodes.slice(1),
        };
      }
      if (index === 1) {
        return {
          ...document,
          relatedDiagnosticCodes: [movedCode, ...document.relatedDiagnosticCodes],
        };
      }
      return document;
    })],
  ] as const)('rejects TopicDocument parity with a %s association', (_scenario, topicDocuments) => {
    expect(() => createDiagnosticReferenceRepresentation({
      ...input,
      topicDocuments,
    })).toThrow(DiagnosticReferenceInputError);
  });

  test.each([
    ['wrong total', (changed: DiagnosticReferenceRepresentation) => {
      const mutable = changed as unknown as { catalogueTotal: number };
      mutable.catalogueTotal += 1;
    }],
    ['wrong topic count', (changed: DiagnosticReferenceRepresentation) => {
      const mutable = changed.topics[0] as unknown as { count: number };
      mutable.count += 1;
    }],
    ['unsafe anchor', (changed: DiagnosticReferenceRepresentation) => {
      const mutable = changed.entries[0] as unknown as { anchor: string };
      mutable.anchor = 'unsafe anchor';
    }],
    ['missing anchor', (changed: DiagnosticReferenceRepresentation) => {
      const mutable = changed.entries[0] as unknown as { anchor: string };
      mutable.anchor = '';
    }],
    ['duplicate anchor', (changed: DiagnosticReferenceRepresentation) => {
      const mutable = changed.entries[1] as unknown as { anchor: string };
      mutable.anchor = changed.entries[0]!.anchor;
    }],
    ['missing direct link', (changed: DiagnosticReferenceRepresentation) => {
      const mutable = changed.entries[0] as unknown as { directLink: string };
      mutable.directLink = '';
    }],
    ['duplicate direct link', (changed: DiagnosticReferenceRepresentation) => {
      const mutable = changed.entries[1] as unknown as { directLink: string };
      mutable.directLink = changed.entries[0]!.directLink;
    }],
    ['unsafe direct link', (changed: DiagnosticReferenceRepresentation) => {
      const mutable = changed.entries[0] as unknown as { directLink: string };
      mutable.directLink = 'bwd://docs/diagnostics-reference#unsafe fragment';
    }],
    ['broken troubleshooting link', (changed: DiagnosticReferenceRepresentation) => {
      const mutable = changed.entries[0] as unknown as { troubleshootingLink: string };
      mutable.troubleshootingLink = 'bwd://docs/troubleshooting#orphan';
    }],
    ['wrong topic entry', (changed: DiagnosticReferenceRepresentation) => {
      const mutable = changed.topics[0]!.entries as DiagnosticReferenceRepresentation['entries'];
      const mutableEntries = mutable as unknown as DiagnosticReferenceRepresentation['entries'][number][];
      mutableEntries[0] = changed.topics[1]!.entries[0]!;
    }],
    ['supplemental-count pollution', (changed: DiagnosticReferenceRepresentation) => {
      const mutable = changed.supplements.hostCommandCodes as HostCommandCode[];
      mutable.push({
        code: 'DESIGNER_EXTRA_SUPPLEMENT',
        explanation: 'Not an authority.',
      });
    }],
  ] as const)('rejects a semantic representation with %s', (_scenario, mutate) => {
    const changed = structuredClone(reference);
    mutate(changed);
    expect(() => assertDiagnosticReferenceRepresentation(
      changed,
      input,
      authorities,
    )).toThrow(DiagnosticReferenceInputError);
  });

  test('keeps supplemental authorities separate before building the representation', () => {
    const catalogueCode = DESIGNER_DIAGNOSTIC_CATALOG[0]!.code;
    expect(() => createDiagnosticReferenceRepresentation({
      ...input,
      hostCommandCodes: [{
        code: catalogueCode,
        explanation: 'Must not be counted twice.',
      }, ...input.hostCommandCodes],
    })).toThrow(DiagnosticReferenceInputError);
    expect(() => createDiagnosticReferenceRepresentation(input, {
      ...authorities,
      diagnosticSaveViewCount: authorities.diagnosticSaveViewCount + 1,
    })).toThrow(DiagnosticReferenceInputError);
  });

  ;

  ;

  test('refuses malformed host command codes', () => {
    expect(() => createDiagnosticReferenceRepresentation({
      hostCommandCodes: [],
      topicDocuments: canonicalTopicDocuments,
    })).toThrow(DiagnosticReferenceInputError);
  });
});
