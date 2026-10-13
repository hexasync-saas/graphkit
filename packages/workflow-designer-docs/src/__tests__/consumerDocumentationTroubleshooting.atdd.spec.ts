import { DESIGNER_DIAGNOSTIC_CATALOG, DESIGNER_DIAGNOSTIC_CATALOG_VERSION } from '@beehexa/workflow-designer-profile';
import { describe, expect, test } from 'vitest';
import * as documentationApi from '../index.js';

type Authority = Readonly<{ kind: string; locator: string }>;
type TroubleshootingEntry = Readonly<{
  id: string;
  kind: 'catalogue' | 'non-code' | 'extension-local';
  code: string | null;
  topicId: string;
  symptom: string;
  cause: string;
  whatToChange: string;
  relatedTopicId: string;
  anchor: string;
  directLink: string;
  writeGuaranteed?: false;
  authorities: readonly Authority[];
}>;
type TroubleshootingRepresentation = Readonly<{
  documentId: 'troubleshooting';
  documentUri: 'bwd://docs/troubleshooting';
  catalogueVersion: string;
  catalogueTotal: number;
  entries: readonly TroubleshootingEntry[];
  indexes: Readonly<{
    codes: readonly Readonly<{ code: string; targetAnchor: string }>[];
    topics: readonly Readonly<{
      topicId: string;
      targetAnchor: string;
      targetAnchors: readonly string[];
    }>[];
    symptoms: readonly Readonly<{ entryId: string; label: string; targetAnchor: string }>[];
  }>;
}>;
type Story624Api = Readonly<{
  createConsumerTroubleshootingRepresentation?: (
    topicDocuments: typeof documentationApi.canonicalTopicDocuments,
  ) => TroubleshootingRepresentation;
  assertTroubleshootingRepresentation?: (
    value: TroubleshootingRepresentation,
    topicDocuments: typeof documentationApi.canonicalTopicDocuments,
  ) => void;
  renderTroubleshootingContent?: (value: TroubleshootingRepresentation) => string;
}>;

const api = documentationApi as unknown as Story624Api;
const requireApi = () => {
  expect(api.createConsumerTroubleshootingRepresentation).toBeTypeOf('function');
  expect(api.assertTroubleshootingRepresentation).toBeTypeOf('function');
  expect(api.renderTroubleshootingContent).toBeTypeOf('function');
  if (!api.createConsumerTroubleshootingRepresentation
    || !api.assertTroubleshootingRepresentation
    || !api.renderTroubleshootingContent) {
    throw new Error('Story 6.24 troubleshooting semantic API is not implemented.');
  }
  return {
    create: api.createConsumerTroubleshootingRepresentation,
    assert: api.assertTroubleshootingRepresentation,
    render: api.renderTroubleshootingContent,
  };
};
const create = () => requireApi().create(documentationApi.canonicalTopicDocuments);
const mutate = (
  representation: TroubleshootingRepresentation,
  change: (draft: { entries: TroubleshootingEntry[]; indexes: {
    codes: { code: string; targetAnchor: string }[];
    topics: { topicId: string; targetAnchor: string; targetAnchors: string[] }[];
    symptoms: { entryId: string; label: string; targetAnchor: string }[];
  } }) => void,
): TroubleshootingRepresentation => {
  const draft = structuredClone(representation) as unknown as {
    entries: TroubleshootingEntry[];
    indexes: {
      codes: { code: string; targetAnchor: string }[];
      topics: { topicId: string; targetAnchor: string; targetAnchors: string[] }[];
      symptoms: { entryId: string; label: string; targetAnchor: string }[];
    };
  };
  change(draft);
  return draft as unknown as TroubleshootingRepresentation;
};
const expectRejected = (value: TroubleshootingRepresentation) =>
  expect(() => requireApi().assert(value, documentationApi.canonicalTopicDocuments)).toThrow();

const UX_DR16_IDS = Object.freeze([
  'empty-workflow', 'missing-identity', 'missing-route', 'ambiguous-syntax',
  'reflection-failure', 'invalid-profile', 'wrong-version-import', 'stale-topology',
  'missing-registry', 'rule-timeout',
]);
const EXTENSION_CODES = Object.freeze([
  'DESIGNER_PROFILE_COMMAND_NO_TARGET',
  'DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE',
]);

const entryText = (entry: TroubleshootingEntry) =>
  [entry.symptom, entry.cause, entry.whatToChange].join(' ').toLowerCase();
const occurrences = (value: string, exact: string): number => value.split(exact).length - 1;


describe('Story 6.24 troubleshooting semantic representation (ATDD)', () => {
  test('[P0] joins the complete catalogue exactly once in authority order', () => {
    const representation = create();
    const catalogueEntries = representation.entries.filter(entry => entry.kind === 'catalogue');
    expect(representation).toMatchObject({
      documentId: 'troubleshooting',
      documentUri: 'bwd://docs/troubleshooting',
      catalogueVersion: DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
      catalogueTotal: DESIGNER_DIAGNOSTIC_CATALOG.length,
    });
    expect(catalogueEntries.map(entry => ({ code: entry.code, topicId: entry.topicId })))
      .toEqual(DESIGNER_DIAGNOSTIC_CATALOG);
    expect(representation.indexes.codes).toEqual(catalogueEntries.map(entry => ({
      code: entry.code!, targetAnchor: entry.anchor,
    })));
    expect(new Set(catalogueEntries.map(entry => entry.code)).size).toBe(DESIGNER_DIAGNOSTIC_CATALOG.length);
    expect(new Set(catalogueEntries.map(entry => entry.anchor)).size).toBe(DESIGNER_DIAGNOSTIC_CATALOG.length);
    expect(catalogueEntries.every(entry => entry.directLink === `${representation.documentUri}#${entry.anchor}`))
      .toBe(true);
  });

  test('[P0] provides one-navigation topic and symptom indexes, including repeated symptoms', () => {
    const representation = create();
    const catalogueEntries = representation.entries.filter(entry => entry.kind === 'catalogue');
    expect(representation.indexes.topics.map(topic => topic.topicId))
      .toEqual([...new Set(DESIGNER_DIAGNOSTIC_CATALOG.map(entry => entry.topicId))]);
    expect(representation.indexes.topics).toHaveLength(9);
    for (const topic of representation.indexes.topics) {
      expect(topic.targetAnchors).toEqual(catalogueEntries
        .filter(entry => entry.topicId === topic.topicId).map(entry => entry.anchor));
      expect(topic.targetAnchor).toBe(`troubleshooting-topic-${topic.topicId}`);
    }
    expect(representation.indexes.symptoms).toHaveLength(representation.entries.length);
    for (const row of representation.indexes.symptoms) {
      const target = representation.entries.find(entry => entry.id === row.entryId);
      expect(target, row.entryId).toBeDefined();
      expect(row).toMatchObject({ label: target!.symptom, targetAnchor: target!.anchor });
    }
    const symptomsByLabel = new Map<
      string,
      Array<(typeof representation.indexes.symptoms)[number]>
    >();
    for (const row of representation.indexes.symptoms) {
      const rows = symptomsByLabel.get(row.label) ?? [];
      rows.push(row);
      symptomsByLabel.set(row.label, rows);
    }
    const repeated = [...symptomsByLabel.values()].filter(rows => rows.length > 1);
    expect(repeated.length).toBeGreaterThan(0);
    expect(repeated.every(rows => new Set(rows.map(row => row.targetAnchor)).size === rows.length)).toBe(true);
    const rendered = requireApi().render(representation);
    for (const row of representation.indexes.codes) {
      expect(rendered).toContain(`- [\`${row.code}\`](#${row.targetAnchor})`);
      expect(occurrences(rendered, `<a id="${row.targetAnchor}"></a>`), row.code).toBe(1);
    }
    for (const row of representation.indexes.topics) {
      expect(rendered).toContain(
        `- [\`${row.topicId}\` (${row.targetAnchors.length})](#${row.targetAnchor})`,
      );
      expect(occurrences(rendered, `<a id="${row.targetAnchor}"></a>`), row.topicId).toBe(1);
    }
    for (const row of representation.indexes.symptoms) {
      const intended = representation.entries.find(entry => entry.id === row.entryId)!;
      expect(row.targetAnchor, row.entryId).toBe(intended.anchor);
      expect(rendered).toContain(`- [${row.label}](#${row.targetAnchor})`);
      expect(occurrences(rendered, `<a id="${row.targetAnchor}"></a>`), row.entryId).toBe(1);
    }
  });

  test('[P0] renders every entry in the fixed nonblank four-part order', () => {
    const representation = create();
    const rendered = requireApi().render(representation);
    for (const entry of representation.entries) {
      expect(entry.symptom.trim(), `${entry.id}/Symptom`).not.toBe('');
      expect(entry.cause.trim(), `${entry.id}/Cause`).not.toBe('');
      expect(entry.whatToChange.trim(), `${entry.id}/What to change`).not.toBe('');
      expect(entry.relatedTopicId.trim(), `${entry.id}/Related Guidelines topic`).not.toBe('');
      const sectionStart = rendered.indexOf(`<a id="${entry.anchor}"></a>`);
      const nextAnchor = rendered.indexOf('<a id="', sectionStart + 1);
      const section = rendered.slice(sectionStart, nextAnchor < 0 ? undefined : nextAnchor);
      const positions = ['**Symptom:**', '**Cause:**', '**What to change:**', '**Related Guidelines topic:**']
        .map(label => section.indexOf(label));
      expect(positions, entry.id).toEqual([...positions].sort((a, b) => a - b));
      expect(positions.every(position => position >= 0), entry.id).toBe(true);
      expect(section.split('\n').filter(line => line.startsWith('**'))).toEqual([
        `**Symptom:** ${entry.symptom}`,
        `**Cause:** ${entry.cause}`,
        `**What to change:** ${entry.whatToChange}`,
        `**Related Guidelines topic:** [\`${entry.relatedTopicId}\`](bwd://topic/${entry.relatedTopicId})`,
      ]);
    }
  });

  test('[P0] rejects omission, duplicate/orphan, bad anchor, wrong topic, and broken index links', () => {
    const representation = create();
    expectRejected(mutate(representation, draft => { draft.entries.shift(); }));
    expectRejected(mutate(representation, draft => { draft.entries.push(draft.entries[0]!); }));
    expectRejected(mutate(representation, draft => {
      draft.entries[0] = { ...draft.entries[0]!, anchor: 'missing-target' };
    }));
    expectRejected(mutate(representation, draft => {
      const currentTopic = draft.entries[0]!.topicId;
      const wrongTopic = currentTopic === 'storage' ? 'onboarding' : 'storage';
      draft.entries[0] = { ...draft.entries[0]!, topicId: wrongTopic, relatedTopicId: wrongTopic };
    }));
    expectRejected(mutate(representation, draft => { draft.indexes.codes[0]!.targetAnchor = 'orphan'; }));
    expectRejected(mutate(representation, draft => { draft.indexes.symptoms.pop(); }));
  });
  test('[P0] rejects a forged known-topic diagnostic-reference representation', () => {
    const diagnosticReference = documentationApi
      .createConsumerDiagnosticReferenceRepresentation(documentationApi.canonicalTopicDocuments);
    const forged = structuredClone(diagnosticReference) as unknown as {
      entries: Array<{ topicId: string }>;
    };
    forged.entries[0]!.topicId = forged.entries[0]!.topicId === 'storage'
      ? 'onboarding'
      : 'storage';
    expect(() => documentationApi.createTroubleshootingRepresentation(
      forged as unknown as typeof diagnosticReference,
      documentationApi.canonicalTopicDocuments,
    )).toThrow();
  });

  ;

  test('[P0] covers all ten UX-DR16 states with safest result, diagnostic, correction, and authority', () => {
    const representation = create();
    for (const id of UX_DR16_IDS) {
      const entry = representation.entries.find(candidate => candidate.id === `ux-dr16-${id}`);
      expect(entry, id).toBeDefined();
      expect(entry!.kind, id).toBe('non-code');
      expect(entryText(entry!), `${id}/safest result`).toMatch(/safe|retain|unchanged|empty|refus|diagnostic/u);
      expect(entry!.whatToChange.trim(), `${id}/correction`).not.toBe('');
      expect(entry!.authorities.length, `${id}/authority`).toBeGreaterThan(0);
    }
  });

  test('[P0] keeps two extension-local conditions exact and outside catalogue totals/topics', () => {
    const representation = create();
    const extensionEntries = EXTENSION_CODES.map(code =>
      representation.entries.find(entry => entry.code === code));
    expect(extensionEntries.every(Boolean)).toBe(true);
    expect(extensionEntries.map(entry => entry!.kind)).toEqual(['extension-local', 'extension-local']);
    expect(extensionEntries.every(entry => entry!.cause.trim() !== '' && entry!.whatToChange.trim() !== ''))
      .toBe(true);
    expect(representation.catalogueTotal).toBe(DESIGNER_DIAGNOSTIC_CATALOG.length);
    expect(representation.indexes.codes.map(entry => entry.code)).toEqual(DESIGNER_DIAGNOSTIC_CATALOG.map(entry => entry.code));
    expect(representation.indexes.topics.flatMap(topic => topic.targetAnchors)
      .some(anchor => extensionEntries.some(entry => entry!.anchor === anchor))).toBe(false);
  });

  test('[P0] makes every rendered diagnostic-reference row link to its troubleshooting entry', () => {
    const representation = create();
    const diagnosticDocument = documentationApi.consumerDocumentationBundle
      .find(document => document.id === 'diagnostics-reference');
    expect(diagnosticDocument).toBeDefined();
    for (const entry of representation.entries.filter(candidate => candidate.kind === 'catalogue')) {
      expect(diagnosticDocument!.content, entry.code!).toContain(`(${entry.directLink})`);
    }
  });

  ;
});
