import {
  DESIGNER_DIAGNOSTIC_CATALOG,
  DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
  DESIGNER_PROFILE_FOLDER_SAVE_CONFLICT_VIEW_SHAPES,
  DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES,
} from '@beehexa/workflow-designer-profile';
import { DESIGNER_DIAGNOSTIC_PLAIN_LANGUAGE } from './diagnosticGlossary.js';
import type { DiagnosticCatalogEntry, TopicDocument } from './contracts.js';
import { troubleshootingCodeDirectLink } from './renderTroubleshooting.js';

export const DIAGNOSTIC_REFERENCE_DOCUMENT_ID = 'diagnostics-reference' as const;
export const DIAGNOSTIC_REFERENCE_URI =
  `bwd://docs/${DIAGNOSTIC_REFERENCE_DOCUMENT_ID}` as const;

export interface HostCommandCode {
  readonly code: string;
  /** The extension's own fixed, non-interpolating explanation sentence. */
  readonly explanation: string;
}

export interface DiagnosticReferenceInput {
  readonly hostCommandCodes: readonly HostCommandCode[];
  readonly topicDocuments: readonly TopicDocument[];
}

export interface DiagnosticReferenceSaveView {
  readonly id: string;
  readonly status: string;
  readonly diagnosticCode: string | null;
  readonly actions: readonly string[];
  readonly carriesConfirmation: boolean;
  readonly origin: 'save-session' | 'permission-wrapper';
  readonly meaning: string;
  readonly nextStep: string;
}

export interface DiagnosticReferenceAuthorities {
  readonly catalogueVersion: string;
  readonly catalogue: readonly DiagnosticCatalogEntry[];
  readonly meanings: Readonly<Record<string, string>>;
  readonly saveViews: readonly DiagnosticReferenceSaveView[];
  /** Diagnostic-bearing save-session views; permission-wrapper rows remain separate. */
  readonly diagnosticSaveViewCount: number;
}

export interface DiagnosticReferenceEntry {
  readonly code: string;
  readonly topicId: string;
  readonly meaning: string;
  readonly anchor: string;
  readonly directLink: string;
  readonly troubleshootingLink: string;
}

export interface DiagnosticReferenceTopic {
  readonly topicId: string;
  readonly title: string;
  readonly topicUri: string;
  readonly count: number;
  readonly entries: readonly DiagnosticReferenceEntry[];
}

export interface DiagnosticReferenceRepresentation {
  readonly documentId: typeof DIAGNOSTIC_REFERENCE_DOCUMENT_ID;
  readonly documentUri: typeof DIAGNOSTIC_REFERENCE_URI;
  readonly catalogueVersion: string;
  readonly catalogueTotal: number;
  /** Declaration-order projection of the versioned model catalogue. */
  readonly entries: readonly DiagnosticReferenceEntry[];
  readonly topics: readonly DiagnosticReferenceTopic[];
  readonly supplements: Readonly<{
    readonly hostCommandCodes: readonly HostCommandCode[];
    readonly saveViews: readonly DiagnosticReferenceSaveView[];
    readonly diagnosticSaveViewCount: number;
  }>;
}

export class DiagnosticReferenceInputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'DiagnosticReferenceInputError';
  }
}

const TOPIC_TITLES: Readonly<Record<string, string>> = Object.freeze({
  onboarding: 'Getting started',
  playground: 'The playground',
  'import-export': 'Importing and exporting',
  'host-integration': 'Hosting and tooling',
  customization: 'Themes, shapes and tokens',
  'node-rules': 'Node rules',
  connectivity: 'Connections',
  storage: 'Saving and storage',
  'inline-content': 'Node content',
});
const KNOWN_TOPIC_IDS = Object.freeze(Object.keys(TOPIC_TITLES));

const DEFAULT_AUTHORITIES: DiagnosticReferenceAuthorities = Object.freeze({
  catalogueVersion: DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
  catalogue: DESIGNER_DIAGNOSTIC_CATALOG,
  meanings: DESIGNER_DIAGNOSTIC_PLAIN_LANGUAGE,
  saveViews: DESIGNER_PROFILE_FOLDER_SAVE_VIEW_SHAPES,
  diagnosticSaveViewCount: DESIGNER_PROFILE_FOLDER_SAVE_CONFLICT_VIEW_SHAPES.length,
});

const CODE_PATTERN = /^[A-Z][A-Z0-9_]*$/u;
const TOPIC_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
const ANCHOR_PATTERN = /^[a-z][a-z0-9-]*$/u;

const fail = (message: string): never => {
  throw new DiagnosticReferenceInputError(message);
};

const topicTitle = (topicId: string): string => TOPIC_TITLES[topicId] ?? topicId;

/** Collision-free for the catalogue's closed uppercase identifier grammar. */
export const diagnosticCodeAnchor = (code: string): string => {
  if (!CODE_PATTERN.test(code)) fail(`Unsafe diagnostic code cannot be anchored: ${code}.`);
  return `diagnostic-${code.toLowerCase().replaceAll('_', '-')}`;
};

export const diagnosticCodeDirectLink = (code: string): string =>
  `${DIAGNOSTIC_REFERENCE_URI}#${diagnosticCodeAnchor(code)}`;

const assertAuthorities = (
  input: DiagnosticReferenceInput,
  authorities: DiagnosticReferenceAuthorities,
): void => {
  if (typeof authorities.catalogueVersion !== 'string'
    || authorities.catalogueVersion.trim().length === 0) {
    fail('The diagnostic catalogue version must be a nonblank string.');
  }
  if (!Array.isArray(authorities.catalogue) || authorities.catalogue.length === 0) {
    fail('The diagnostic catalogue must contain at least one entry.');
  }

  const codes = new Set<string>();
  const anchors = new Set<string>();
  const topicIds = new Set<string>();
  for (const entry of authorities.catalogue) {
    if (typeof entry?.code !== 'string' || !CODE_PATTERN.test(entry.code)) {
      fail(`Unsafe or missing diagnostic code: ${String(entry?.code)}.`);
    }
    if (codes.has(entry.code)) fail(`Duplicate diagnostic code: ${entry.code}.`);
    codes.add(entry.code);
    if (typeof entry.topicId !== 'string'
      || !TOPIC_PATTERN.test(entry.topicId)
      || !Object.hasOwn(TOPIC_TITLES, entry.topicId)) {
      fail(`Unknown or unsafe topic for ${entry.code}: ${String(entry.topicId)}.`);
    }
    topicIds.add(entry.topicId);
    const anchor = diagnosticCodeAnchor(entry.code);
    if (!ANCHOR_PATTERN.test(anchor) || encodeURI(anchor) !== anchor) {
      fail(`Unsafe diagnostic anchor for ${entry.code}: ${anchor}.`);
    }
    if (anchors.has(anchor)) fail(`Duplicate diagnostic anchor: ${anchor}.`);
    anchors.add(anchor);
  }
  if (topicIds.size !== KNOWN_TOPIC_IDS.length
    || KNOWN_TOPIC_IDS.some(topicId => !topicIds.has(topicId))) {
    fail('The diagnostic catalogue must contain all and only the known Guidelines topics.');
  }

  const meaningCodes = Object.keys(authorities.meanings);
  const missing = [...codes].filter(code => {
    const meaning = authorities.meanings[code];
    return typeof meaning !== 'string' || meaning.trim().length === 0 || meaning !== meaning.trim();
  });
  if (missing.length > 0) {
    fail(`${missing.length} catalogued diagnostics have no nonblank plain-language meaning: ${missing.join(', ')}.`);
  }
  const orphaned = meaningCodes.filter(code => !codes.has(code));
  if (orphaned.length > 0) {
    fail(`${orphaned.length} meanings name codes the catalogue does not declare: ${orphaned.join(', ')}.`);
  }

  const documentsById = new Map<string, TopicDocument>();
  for (const document of input.topicDocuments) {
    if (documentsById.has(document.id)) fail(`Duplicate TopicDocument: ${document.id}.`);
    documentsById.set(document.id, document);
  }
  if (documentsById.size !== topicIds.size
    || [...topicIds].some(topicId => !documentsById.has(topicId))
    || [...documentsById].some(([topicId]) => !topicIds.has(topicId))) {
    fail('TopicDocuments must identify exactly the diagnostic catalogue topics.');
  }
  for (const topicId of topicIds) {
    const expected = authorities.catalogue
      .filter(entry => entry.topicId === topicId)
      .map(entry => entry.code);
    const actual = input.topicDocuments.find(document => document.id === topicId)!
      .relatedDiagnosticCodes;
    const actualCodes = new Set(actual);
    if (actual.length !== expected.length
      || actualCodes.size !== actual.length
      || expected.some(code => !actualCodes.has(code))) {
      fail(`TopicDocument diagnostic membership differs for ${topicId}.`);
    }
  }

  if (!Array.isArray(input.hostCommandCodes) || input.hostCommandCodes.length === 0) {
    fail('hostCommandCodes must be a non-empty list of code/explanation pairs.');
  }
  const supplementalCodes = new Set<string>();
  for (const value of input.hostCommandCodes) {
    if (typeof value?.code !== 'string' || !CODE_PATTERN.test(value.code)
      || typeof value.explanation !== 'string' || value.explanation.trim().length === 0) {
      fail('hostCommandCodes must be a non-empty list of code/explanation pairs.');
    }
    if (codes.has(value.code)) fail(`Supplemental host code is a catalogue code: ${value.code}.`);
    if (supplementalCodes.has(value.code)) fail(`Duplicate supplemental host code: ${value.code}.`);
    supplementalCodes.add(value.code);
  }
  if (!Array.isArray(authorities.saveViews) || authorities.saveViews.length === 0
    || !Number.isInteger(authorities.diagnosticSaveViewCount)
    || authorities.diagnosticSaveViewCount < 0
    || authorities.diagnosticSaveViewCount > authorities.saveViews.length) {
    fail('Profile-folder save views must be a non-empty, consistently counted supplement.');
  }
  const actualDiagnosticSaveViews = authorities.saveViews.filter(
    view => view.origin === 'save-session' && view.diagnosticCode !== null,
  ).length;
  if (actualDiagnosticSaveViews !== authorities.diagnosticSaveViewCount) {
    fail('Profile-folder save-session diagnostic view count differs from the supplied views.');
  }
}

const sameEntry = (
  actual: DiagnosticReferenceEntry,
  expected: DiagnosticReferenceEntry,
): boolean => actual.code === expected.code
  && actual.topicId === expected.topicId
  && actual.meaning === expected.meaning
  && actual.anchor === expected.anchor
  && actual.directLink === expected.directLink
  && actual.troubleshootingLink === expected.troubleshootingLink;

/**
 * Validates semantic reference IR against its authorities. Rendering is intentionally absent:
 * presentation bytes cannot prove catalogue, glossary, TopicDocument, or anchor correctness.
 */
export const assertDiagnosticReferenceRepresentation = (
  reference: DiagnosticReferenceRepresentation,
  input: DiagnosticReferenceInput,
  authorities: DiagnosticReferenceAuthorities = DEFAULT_AUTHORITIES,
): void => {
  assertAuthorities(input, authorities);
  if (reference.documentId !== DIAGNOSTIC_REFERENCE_DOCUMENT_ID
    || reference.documentUri !== DIAGNOSTIC_REFERENCE_URI) {
    fail('The diagnostic reference document identity changed.');
  }
  if (reference.catalogueVersion !== authorities.catalogueVersion) {
    fail('The diagnostic reference catalogue version differs from its authority.');
  }
  if (reference.catalogueTotal !== authorities.catalogue.length
    || reference.entries.length !== authorities.catalogue.length) {
    fail('The diagnostic reference catalogue total is polluted or incomplete.');
  }

  const expectedEntries = authorities.catalogue.map((entry): DiagnosticReferenceEntry => ({
    code: entry.code,
    topicId: entry.topicId,
    meaning: authorities.meanings[entry.code]!,
    anchor: diagnosticCodeAnchor(entry.code),
    directLink: diagnosticCodeDirectLink(entry.code),
    troubleshootingLink: troubleshootingCodeDirectLink(entry.code),
  }));
  for (const [index, expected] of expectedEntries.entries()) {
    const actual = reference.entries[index];
    if (actual === undefined || !sameEntry(actual, expected)) {
      fail(`Diagnostic reference entry differs at catalogue index ${index}.`);
    }
  }

  const expectedTopicIds = [...new Set(authorities.catalogue.map(entry => entry.topicId))];
  if (reference.topics.length !== expectedTopicIds.length) {
    fail('The diagnostic reference topic count differs from the catalogue.');
  }
  for (const [topicIndex, topicId] of expectedTopicIds.entries()) {
    const actual = reference.topics[topicIndex];
    const entries = expectedEntries.filter(entry => entry.topicId === topicId);
    if (actual === undefined
      || actual.topicId !== topicId
      || actual.title !== topicTitle(topicId)
      || actual.topicUri !== `bwd://topic/${topicId}`
      || actual.count !== entries.length
      || actual.entries.length !== entries.length
      || actual.entries.some((entry, index) => !sameEntry(entry, entries[index]!))) {
      fail(`Diagnostic reference topic differs for ${topicId}.`);
    }
  }
  if (reference.topics.reduce((total, topic) => total + topic.count, 0)
    !== reference.catalogueTotal) {
    fail('Diagnostic reference topic counts do not sum to the catalogue total.');
  }

  if (reference.supplements.hostCommandCodes.length !== input.hostCommandCodes.length
    || reference.supplements.hostCommandCodes.some((entry, index) =>
      entry.code !== input.hostCommandCodes[index]?.code
      || entry.explanation !== input.hostCommandCodes[index]?.explanation)
    || reference.supplements.saveViews.length !== authorities.saveViews.length
    || reference.supplements.saveViews.some((entry, index) => {
      const expected = authorities.saveViews[index];
      return expected === undefined
        || entry.id !== expected.id
        || entry.status !== expected.status
        || entry.diagnosticCode !== expected.diagnosticCode
        || entry.carriesConfirmation !== expected.carriesConfirmation
        || entry.origin !== expected.origin
        || entry.meaning !== expected.meaning
        || entry.nextStep !== expected.nextStep
        || entry.actions.length !== expected.actions.length
        || entry.actions.some((action, actionIndex) => action !== expected.actions[actionIndex]);
    })
    || reference.supplements.diagnosticSaveViewCount
      !== authorities.diagnosticSaveViewCount) {
    fail('Diagnostic reference supplements differ from their separate authorities.');
  }
};

export const createDiagnosticReferenceRepresentation = (
  input: DiagnosticReferenceInput,
  authorities: DiagnosticReferenceAuthorities = DEFAULT_AUTHORITIES,
): DiagnosticReferenceRepresentation => {
  assertAuthorities(input, authorities);
  const entries = Object.freeze(authorities.catalogue.map(entry => Object.freeze({
    code: entry.code,
    topicId: entry.topicId,
    meaning: authorities.meanings[entry.code]!,
    anchor: diagnosticCodeAnchor(entry.code),
    directLink: diagnosticCodeDirectLink(entry.code),
    troubleshootingLink: troubleshootingCodeDirectLink(entry.code),
  })));
  const topics = Object.freeze(
    [...new Set(entries.map(entry => entry.topicId))].map(topicId => {
      const topicEntries = Object.freeze(entries.filter(entry => entry.topicId === topicId));
      return Object.freeze({
        topicId,
        title: topicTitle(topicId),
        topicUri: `bwd://topic/${topicId}`,
        count: topicEntries.length,
        entries: topicEntries,
      });
    }),
  );
  const reference: DiagnosticReferenceRepresentation = Object.freeze({
    documentId: DIAGNOSTIC_REFERENCE_DOCUMENT_ID,
    documentUri: DIAGNOSTIC_REFERENCE_URI,
    catalogueVersion: authorities.catalogueVersion,
    catalogueTotal: entries.length,
    entries,
    topics,
    supplements: Object.freeze({
      hostCommandCodes: Object.freeze(input.hostCommandCodes.map(entry => Object.freeze({ ...entry }))),
      saveViews: Object.freeze(authorities.saveViews.map(view => Object.freeze({
        ...view,
        actions: Object.freeze([...view.actions]),
      }))),
      diagnosticSaveViewCount: authorities.diagnosticSaveViewCount,
    }),
  });
  assertDiagnosticReferenceRepresentation(reference, input, authorities);
  return reference;
};

/** Pure deterministic projection of the validated diagnostic-reference semantic IR. */
export const renderDiagnosticReferenceContent = (
  reference: DiagnosticReferenceRepresentation,
): string => {
  const lines: string[] = [
    '# Workflow Designer Diagnostics',
    '',
    'Generated from the shipped diagnostic catalogue. Edit the catalogue, not this projection.',
    '',
    '## Catalogue authority',
    '',
    `Catalogue version: \`${reference.catalogueVersion}\``,
    '',
    'The ordered code/topic identity below is the shipped model diagnostic catalogue.',
    'Each plain-language meaning comes from the shipped diagnostic glossary.',
    'The same version and ordered code/topic identity is available semantically from the exact'
    + ' `bwd://catalog/diagnostics` MCP resource.',
    'Catalogue history is append-only: a code or owning-topic change requires a new version, while'
    + ' every prior version remains unchanged.',
    'Every catalogue code appears exactly once under its owning Guidelines topic.',
    'Safe explanations omit machine-local data; use host-local logs when environmental detail is needed.',
    '',
    `Every diagnostic the Workflow Designer can report — ${reference.catalogueTotal} in all —`
    + ' is grouped below by the Guidelines topic that explains its feature.',
    '',
    'Direct links below use fragments inside this Markdown document. Read'
    + ` \`${reference.documentUri}\` through MCP; fragment-bearing URIs are navigation links,`
    + ' not separate MCP resources or `resources/read` requests.',
    '',
    '| Topic | Diagnostics | Covers |',
    '| --- | ---: | --- |',
  ];
  for (const topic of reference.topics) {
    lines.push(
      `| [${topic.title}](#${topic.topicId}) | ${topic.count} | `
      + `[Guidelines topic \`${topic.topicId}\`](${topic.topicUri}) |`,
    );
  }

  for (const topic of reference.topics) {
    lines.push(
      '',
      `## ${topic.topicId}`,
      '',
      `${topic.title}. Read [Guidelines topic \`${topic.topicId}\`](${topic.topicUri}) for the feature itself.`,
      '',
      '| Code | What it means | Direct link | Troubleshooting |',
      '| --- | --- | --- | --- |',
    );
    for (const entry of topic.entries) {
      lines.push(
        `| <a id="${entry.anchor}"></a>\`${entry.code}\` | ${entry.meaning} | `
        + `[\`${entry.code}\`](${entry.directLink}) | `
        + `[Resolve this failure](${entry.troubleshootingLink}) |`,
      );
    }
  }

  lines.push(
    '',
    '## Supplemental extension command codes',
    '',
    'These are reported by VS Code commands rather than by the versioned model catalogue, so they'
    + ` do not contribute to its ${reference.catalogueTotal} entries or topic counts. There are`
    + ` ${reference.supplements.hostCommandCodes.length}.`,
    '',
    '| Code | What it means |',
    '| --- | --- |',
  );
  for (const entry of reference.supplements.hostCommandCodes) {
    lines.push(`| \`${entry.code}\` | ${entry.explanation} |`);
  }

  lines.push(
    '',
    '## Supplemental profile-folder save views',
    '',
    'These save results are separate from the versioned model catalogue and its history. Saving a'
    + ' profile folder is all-or-nothing, and when it cannot complete it reports a *view* rather'
    + ' than throwing. A view is a status, the diagnostic that explains it, and the resolutions'
    + ' offered. There are'
    + ` ${reference.supplements.diagnosticSaveViewCount} save-session views that carry a diagnostic,`
    + ` out of ${reference.supplements.saveViews.length} views in all.`,
    '',
    '| Status | Diagnostic | You can | What happened | What to do |',
    '| --- | --- | --- | --- | --- |',
  );
  for (const value of reference.supplements.saveViews) {
    lines.push(
      `| \`${value.status}\` | ${value.diagnosticCode === null ? '—' : `\`${value.diagnosticCode}\``} | `
      + `${value.actions.length === 0 ? '—' : value.actions.map(action => `\`${action}\``).join(', ')} | `
      + `${value.meaning} | ${value.nextStep} |`,
    );
  }
  lines.push(
    '',
    'The last two rows come from the browser write-permission wrapper rather than from the save'
    + ' session itself; every other row is a view the save session can return directly.',
    '',
  );
  return `${lines.join('\n')}\n`;
};
