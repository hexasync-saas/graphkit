import {
  DESIGNER_DIAGNOSTIC_CATALOG,
  DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
  type DesignerDiagnosticCatalogCode,
} from '@beehexa/workflow-designer-profile';
import type { ReviewSource, TopicDocument } from './contracts.js';
import { DESIGNER_DIAGNOSTIC_PLAIN_LANGUAGE } from './diagnosticGlossary.js';
import { REVIEWED_TROUBLESHOOTING_GUIDANCE } from './troubleshootingGuidance.js';
import type {
  DiagnosticReferenceEntry,
  DiagnosticReferenceRepresentation,
} from './renderDiagnosticReference.js';

export const TROUBLESHOOTING_DOCUMENT_ID = 'troubleshooting' as const;
export const TROUBLESHOOTING_URI = `bwd://docs/${TROUBLESHOOTING_DOCUMENT_ID}` as const;

export interface TroubleshootingGuidance {
  readonly cause: string;
  readonly whatToChange: string;
  readonly authorities: readonly ReviewSource[];
}

export interface TroubleshootingEntry {
  readonly id: string;
  readonly kind: 'catalogue' | 'non-code' | 'extension-local';
  readonly code: string | null;
  readonly topicId: string;
  readonly symptom: string;
  readonly cause: string;
  readonly whatToChange: string;
  readonly relatedTopicId: string;
  readonly anchor: string;
  readonly writeGuaranteed?: false;
  readonly directLink: string;
  readonly authorities: readonly ReviewSource[];
}

export interface TroubleshootingRepresentation {
  readonly documentId: typeof TROUBLESHOOTING_DOCUMENT_ID;
  readonly documentUri: typeof TROUBLESHOOTING_URI;
  readonly catalogueVersion: string;
  readonly catalogueTotal: number;
  readonly entries: readonly TroubleshootingEntry[];
  readonly indexes: Readonly<{
    readonly codes: readonly Readonly<{ readonly code: string; readonly targetAnchor: string }>[];
    readonly topics: readonly Readonly<{
      readonly topicId: string;
      readonly targetAnchor: string;
      readonly targetAnchors: readonly string[];
    }>[];
    readonly symptoms: readonly Readonly<{
      readonly entryId: string;
      readonly label: string;
      readonly targetAnchor: string;
    }>[];
  }>;
}

export class TroubleshootingRepresentationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'TroubleshootingRepresentationError';
  }
}

const fail = (message: string): never => {
  throw new TroubleshootingRepresentationError(message);
};

const api = (locator: string): ReviewSource => Object.freeze({ kind: 'public-api', locator });
const behavior = (locator: string): ReviewSource =>
  Object.freeze({ kind: 'implemented-behavior', locator });

const reviewedGuidanceEntries = REVIEWED_TROUBLESHOOTING_GUIDANCE.map(
  (reviewed, index): readonly [DesignerDiagnosticCatalogCode, TroubleshootingGuidance] => {
    const catalogueEntry = DESIGNER_DIAGNOSTIC_CATALOG[index];
    if (catalogueEntry === undefined
      || reviewed.code !== catalogueEntry.code
      || reviewed.topicId !== catalogueEntry.topicId) {
      fail(`Reviewed troubleshooting guidance differs at catalogue index ${index}.`);
    }
    if (reviewed.cause.trim() !== reviewed.cause || reviewed.cause.length === 0
      || reviewed.whatToChange.trim() !== reviewed.whatToChange
      || reviewed.whatToChange.length === 0
      || reviewed.authorities.some(locator => locator.trim() !== locator || locator.length === 0)) {
      fail(`Reviewed troubleshooting guidance is incomplete for ${reviewed.code}.`);
    }
    return Object.freeze([
      catalogueEntry.code,
      Object.freeze({
        cause: reviewed.cause,
        whatToChange: reviewed.whatToChange,
        authorities: Object.freeze(reviewed.authorities.map(locator => behavior(locator))),
      }),
    ]);
  },
);
if (reviewedGuidanceEntries.length !== DESIGNER_DIAGNOSTIC_CATALOG.length
  || new Set(reviewedGuidanceEntries.map(([code]) => code)).size
    !== DESIGNER_DIAGNOSTIC_CATALOG.length) {
  fail('Reviewed troubleshooting guidance must cover the exact diagnostic catalogue once.');
}

/** Exact catalogue-ordered reviewed cause, correction, and implementing authorities. */
const guidanceByCode = Object.fromEntries(reviewedGuidanceEntries) as Record<
  DesignerDiagnosticCatalogCode, TroubleshootingGuidance
>;
export const DIAGNOSTIC_TROUBLESHOOTING_GUIDANCE: Readonly<
  Record<DesignerDiagnosticCatalogCode, TroubleshootingGuidance>
> = Object.freeze(guidanceByCode);

const slug = (value: string): string => value.toLowerCase().replaceAll('_', '-');
const SAFE_ANCHOR = /^[a-z][a-z0-9-]*$/u;
const SAFE_CODE = /^[A-Z][A-Z0-9_]*$/u;

export const troubleshootingCodeAnchor = (code: string): string => {
  if (!SAFE_CODE.test(code)) fail(`Unsafe diagnostic code cannot be anchored: ${code}.`);
  return `troubleshooting-${slug(code)}`;
};

export const troubleshootingCodeDirectLink = (code: string): string =>
  `${TROUBLESHOOTING_URI}#${troubleshootingCodeAnchor(code)}`;

export const troubleshootingTopicAnchor = (topicId: string): string => {
  const anchor = `troubleshooting-topic-${topicId}`;
  if (!SAFE_ANCHOR.test(anchor)) fail(`Unsafe troubleshooting topic anchor: ${topicId}.`);
  return anchor;
};

const entry = (input: Omit<TroubleshootingEntry, 'anchor' | 'directLink'>): TroubleshootingEntry => {
  const anchor = input.kind === 'catalogue' && input.code
    ? troubleshootingCodeAnchor(input.code)
    : `troubleshooting-${slug(input.id)}`;
  if (!SAFE_ANCHOR.test(anchor)) fail(`Unsafe troubleshooting anchor for ${input.id}: ${anchor}.`);
  return Object.freeze({
    ...input,
    authorities: Object.isFrozen(input.authorities)
      ? input.authorities
      : Object.freeze([...input.authorities]),
    anchor,
    directLink: `${TROUBLESHOOTING_URI}#${anchor}`,
  });
};

const folderEntries = (): readonly TroubleshootingEntry[] => Object.freeze([
  entry({
      id: 'profile-folder-read-only', kind: 'non-code', code: null, topicId: 'storage', relatedTopicId: 'storage',
      symptom: 'A profile folder opens read-only and offers no save operation.',
      cause: 'Read-only is an adapter-level permission wrapper; it is separate from and is not a save-session status.',
      whatToChange: 'Use a writable adapter and trusted workspace if editing is required, or continue inspecting the folder without promising a write.',
      authorities: [behavior('bwd://topic/storage')],
    }),
  entry({
      id: 'profile-folder-dirty', kind: 'non-code', code: null, topicId: 'storage', relatedTopicId: 'storage',
      symptom: 'The active profile folder has local edits that are not published.',
      cause: 'The save session marks its candidate dirty after an edit while retaining the published baseline used for conflict detection.',
      whatToChange: 'Save against the retained baseline, or reload if the local edits should be discarded.',
      authorities: [behavior('bwd://topic/storage')],
    }),
  entry({
      id: 'profile-folder-externally-changed', kind: 'non-code', code: null, topicId: 'storage', relatedTopicId: 'storage',
      symptom: 'The published profile folder changed outside the active save session.',
      cause: 'A fresh inspection no longer matches the session baseline, so the external revision is not adopted as a local save.',
      whatToChange: 'Reload the published folder before editing further; saving stale local input remains refused.',
      authorities: [behavior('bwd://topic/storage')],
    }),
  entry({
      id: 'profile-folder-conflict', kind: 'non-code', code: null, topicId: 'storage', relatedTopicId: 'storage',
      symptom: 'A save is refused because both the active candidate and published profile folder moved.',
      cause: 'The candidate was built from a stale snapshot, so an atomic publication cannot prove that it preserves the external change.',
      whatToChange: 'Choose reload, or use the conflict view’s current single-use overwrite confirmation; a dismissed or stale confirmation writes nothing.',
      authorities: [behavior('bwd://topic/storage')],
    }),
  entry({
      id: 'profile-folder-staging', kind: 'non-code', code: null, topicId: 'storage', relatedTopicId: 'storage',
      symptom: 'A candidate profile-folder revision is being staged before atomic publication.',
      cause: 'The save session has created a private staging record but has not yet proved and committed it as the published folder.',
      whatToChange: 'Wait for the session result; do not treat staging as saved or edit the private staging tree.',
      authorities: [behavior('bwd://topic/storage')],
    }),
  entry({
      id: 'profile-folder-saved', kind: 'non-code', code: null, topicId: 'storage', relatedTopicId: 'storage',
      symptom: 'The active profile-folder state matches the atomically published snapshot.',
      cause: 'The staged candidate was inspected and committed against the expected current revision.',
      whatToChange: 'No correction is required; begin a new edit from this saved snapshot.',
      authorities: [behavior('bwd://topic/storage')],
    }),
  entry({
      id: 'profile-folder-recovery', kind: 'non-code', code: null, topicId: 'storage', relatedTopicId: 'storage',
      symptom: 'An abandoned or failed staging revision requires an explicit recovery decision.',
      cause: 'A staging record remains without proof that this save session published it, so it cannot be treated as saved.',
      whatToChange: 'Select the offered staged revision and recover it only if it still matches the published snapshot, or discard/reload it.',
      authorities: [behavior('bwd://topic/storage')],
    }),
  entry({
      id: 'profile-folder-re-conflict', kind: 'non-code', code: null, topicId: 'storage', relatedTopicId: 'storage',
      symptom: 'A save is refused because both the active candidate and published profile folder moved.',
      cause: 'Overwrite re-inspects before writing; movement invalidates the spent single-use decision and a staged re-conflict may offer recovery instead of another confirmation.',
      whatToChange: 'Use the fresh confirmation when offered, or follow recover when the re-conflict offers it. Stop after a combined maximum of five overwrite attempts and recoveries; the process never guarantees a write.',
      writeGuaranteed: false,
      authorities: [behavior('bwd://topic/storage')],
    }),
]);

const uxEntries = (): readonly TroubleshootingEntry[] => Object.freeze([
  entry({
      id: 'ux-dr16-empty-workflow', kind: 'non-code', code: null, topicId: 'onboarding', relatedTopicId: 'onboarding',
      symptom: 'The workflow has no steps to draw.',
      cause: 'The renderer received no populated steps, so it emits one empty-workflow placeholder instead of a bare chart.',
      whatToChange: 'Supply at least one step when a diagram is expected; otherwise retain the implemented empty-workflow placeholder.',
      authorities: [behavior('bwd://topic/onboarding')],
    }),
  entry({
      id: 'ux-dr16-missing-identity', kind: 'non-code', code: null, topicId: 'onboarding', relatedTopicId: 'onboarding',
      symptom: 'A workflow or step has no usable stable identity.',
      cause: 'The designer cannot safely join, address, or retain presentation for an unidentified item.',
      whatToChange: 'Supply the required workflow and step identity named by the blocking diagnostic before using the affected view.',
      authorities: [behavior('bwd://topic/onboarding')],
    }),
  entry({
      id: 'ux-dr16-missing-route', kind: 'non-code', code: null, topicId: 'connectivity', relatedTopicId: 'connectivity',
      symptom: 'A route names a target that is absent from the same workflow.',
      cause: 'The target cannot be resolved without inventing topology, so only the valid remainder is safe to render.',
      whatToChange: 'Correct or remove the named route target; retain the valid remainder and use the route diagnostic to locate the declaration.',
      authorities: [behavior('bwd://topic/connectivity')],
    }),
  entry({
      id: 'ux-dr16-ambiguous-syntax', kind: 'non-code', code: null, topicId: 'connectivity', relatedTopicId: 'connectivity',
      symptom: 'The workflow contains evidence for more than one routing syntax.',
      cause: 'Choosing a routing reader by guess could draw connections with the wrong meaning.',
      whatToChange: 'Supply or select the explicit routing reader requested by the diagnostic; until then retain the safest valid nodes without guessed routes.',
      authorities: [behavior('bwd://topic/connectivity')],
    }),
  entry({
      id: 'ux-dr16-reflection-failure', kind: 'non-code', code: null, topicId: 'node-rules', relatedTopicId: 'node-rules',
      symptom: 'Part of the supplied workflow, profile, design, or rule input cannot be safely inspected.',
      cause: 'Reflection failed at a trust boundary, so continuing with partially observed data could expose a raw exception or inconsistent view.',
      whatToChange: 'Replace accessors, proxies, exotics, or revoked values with inert own data; retain the last valid view and follow the stable diagnostic path.',
      authorities: [behavior('bwd://topic/node-rules')],
    }),
  entry({
      id: 'ux-dr16-invalid-profile', kind: 'non-code', code: null, topicId: 'customization', relatedTopicId: 'customization',
      symptom: 'The candidate Designer Profile fails schema or semantic compilation.',
      cause: 'The candidate violates a required field, closed vocabulary, reference, bound, or inert-data rule.',
      whatToChange: 'Correct the exact profile path and code reported by the diagnostic; retain the previous compiled profile until the candidate succeeds.',
      authorities: [api('@beehexa/workflow-designer-profile: compileDesignerProfile'), behavior('bwd://topic/customization')],
    }),
  entry({
      id: 'ux-dr16-wrong-version-import', kind: 'non-code', code: null, topicId: 'import-export', relatedTopicId: 'import-export',
      symptom: 'An imported profile, bundle, or design snapshot declares an unsupported version.',
      cause: 'The current contract cannot interpret a different version without an explicit supported migration.',
      whatToChange: 'Preview and migrate a supported profile source, or provide a design snapshot with the exact current schema version; retain the unchanged current/default view after refusal.',
      authorities: [behavior('bwd://topic/import-export')],
    }),
  entry({
      id: 'ux-dr16-stale-topology', kind: 'non-code', code: null, topicId: 'storage', relatedTopicId: 'storage',
      symptom: 'A valid design snapshot names workflow topology identities that no longer exist.',
      cause: 'The workflow changed after the presentation snapshot was recorded.',
      whatToChange: 'Retain matching presentation, keep defaults for current identities absent from the snapshot, and remove the stale entries reported as ignored.',
      authorities: [behavior('bwd://topic/storage')],
    }),
  entry({
      id: 'ux-dr16-missing-registry', kind: 'non-code', code: null, topicId: 'host-integration', relatedTopicId: 'host-integration',
      symptom: 'No active compatible host registration owns the requested route or selected content key.',
      cause: 'The designer refuses to invent host authority or execute an unregistered implementation.',
      whatToChange: 'Register the exact host, route, adapter, protocol, or content key named by the diagnostic; retain the inactive route or default shell until then.',
      authorities: [behavior('bwd://topic/host-integration')],
    }),
  entry({
      id: 'ux-dr16-rule-timeout', kind: 'non-code', code: null, topicId: 'node-rules', relatedTopicId: 'node-rules',
      symptom: 'A dynamic node rule exceeds its tier deadline.',
      cause: 'The isolated evaluator reached its fixed time bound and stopped the expression before accepting a result.',
      whatToChange: 'Simplify or remove the timed-out expression and keep its input bounded; retain the fallback classification and the timeout diagnostic meanwhile.',
      authorities: [behavior('bwd://topic/node-rules')],
    }),
]);

const extensionEntries = (): readonly TroubleshootingEntry[] => Object.freeze([
  entry({
      id: 'extension-designer-profile-command-no-target', kind: 'extension-local',
      code: 'DESIGNER_PROFILE_COMMAND_NO_TARGET', topicId: 'host-integration', relatedTopicId: 'host-integration',
      symptom: 'A profile command has neither a URI argument nor an open profile folder to target.',
      cause: 'Profile commands do not invent a target or open a file picker.',
      whatToChange: 'Supply a profile or bundle file as the command target, or open a profile folder first (`open-profile-folder`).',
      authorities: [behavior('bwd://topic/host-integration')],
    }),
  entry({
      id: 'extension-designer-profile-command-state-unavailable', kind: 'extension-local',
      code: 'DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE', topicId: 'host-integration', relatedTopicId: 'host-integration',
      symptom: 'The open profile folder cannot be read as canonical profile and sample state.',
      cause: 'A folder member read or canonical profile/sample projection failed, so the command has no safe active state to return.',
      whatToChange: 'Check the profile-folder members (`check-profile-folder-members`) and run the command again after they can be read and projected.',
      authorities: [behavior('bwd://topic/host-integration')],
    }),
]);

const sameJson = (left: unknown, right: unknown): boolean => JSON.stringify(left) === JSON.stringify(right);
const sameDiagnosticReferenceEntry = (
  actual: DiagnosticReferenceEntry | undefined,
  code: string,
  topicId: string,
): boolean => {
  const meaning = DESIGNER_DIAGNOSTIC_PLAIN_LANGUAGE[code];
  const anchor = `diagnostic-${slug(code)}`;
  return actual !== undefined
    && actual.code === code
    && actual.topicId === topicId
    && actual.meaning === meaning
    && actual.anchor === anchor
    && actual.directLink === `bwd://docs/diagnostics-reference#${anchor}`
    && actual.troubleshootingLink === troubleshootingCodeDirectLink(code);
};

const assertCanonicalDiagnosticReference = (
  reference: DiagnosticReferenceRepresentation,
  topicDocuments: readonly TopicDocument[],
): void => {
  if (reference.documentId !== 'diagnostics-reference'
    || reference.documentUri !== 'bwd://docs/diagnostics-reference'
    || reference.catalogueVersion !== DESIGNER_DIAGNOSTIC_CATALOG_VERSION
    || reference.catalogueTotal !== DESIGNER_DIAGNOSTIC_CATALOG.length
    || reference.entries.length !== DESIGNER_DIAGNOSTIC_CATALOG.length) {
    fail('Troubleshooting requires the canonical diagnostics-reference identity, version, and total.');
  }
  for (const [index, catalogueEntry] of DESIGNER_DIAGNOSTIC_CATALOG.entries()) {
    if (!sameDiagnosticReferenceEntry(
      reference.entries[index],
      catalogueEntry.code,
      catalogueEntry.topicId,
    )) {
      fail(`Troubleshooting diagnostics-reference entry differs at catalogue index ${index}.`);
    }
  }

  const expectedTopicIds = [...new Set(DESIGNER_DIAGNOSTIC_CATALOG.map(row => row.topicId))];
  const topicDocumentsById = new Map(topicDocuments.map(document => [document.id, document]));
  if (topicDocumentsById.size !== topicDocuments.length
    || topicDocumentsById.size !== expectedTopicIds.length
    || reference.topics.length !== expectedTopicIds.length) {
    fail('Troubleshooting topic ownership differs from the canonical catalogue.');
  }
  for (const [topicIndex, topicId] of expectedTopicIds.entries()) {
    const expectedEntries = DESIGNER_DIAGNOSTIC_CATALOG.filter(row => row.topicId === topicId);
    const topic = reference.topics[topicIndex];
    const document = topicDocumentsById.get(topicId);
    if (topic === undefined
      || document === undefined
      || topic.topicId !== topicId
      || topic.topicUri !== `bwd://topic/${topicId}`
      || topic.count !== expectedEntries.length
      || topic.entries.length !== expectedEntries.length
      || topic.entries.some((actual, index) => {
        const expected = expectedEntries[index]!;
        return !sameDiagnosticReferenceEntry(actual, expected.code, expected.topicId);
      })
      || document.relatedDiagnosticCodes.length !== expectedEntries.length
      || new Set(document.relatedDiagnosticCodes).size !== expectedEntries.length
      || expectedEntries.some(expected =>
        !document.relatedDiagnosticCodes.includes(expected.code))) {
      fail(`Troubleshooting topic ownership differs for ${topicId}.`);
    }
  }
};


const buildTroubleshootingRepresentation = (
  diagnosticReference: DiagnosticReferenceRepresentation,
  topicDocuments: readonly TopicDocument[],
): TroubleshootingRepresentation => {
  assertCanonicalDiagnosticReference(diagnosticReference, topicDocuments);

  const catalogueEntries = diagnosticReference.entries.map((diagnostic: DiagnosticReferenceEntry) => {
    const code = diagnostic.code as DesignerDiagnosticCatalogCode;
    const guidance = DIAGNOSTIC_TROUBLESHOOTING_GUIDANCE[code];
    if (!guidance) fail(`Missing troubleshooting guidance for ${diagnostic.code}.`);
    return entry({
      id: `catalogue-${slug(diagnostic.code)}`,
      kind: 'catalogue',
      code: diagnostic.code,
      topicId: diagnostic.topicId,
      symptom: diagnostic.meaning,
      cause: guidance.cause,
      whatToChange: guidance.whatToChange,
      relatedTopicId: diagnostic.topicId,
      authorities: guidance.authorities,
    });
  });
  const entries = Object.freeze([
    ...catalogueEntries,
    ...folderEntries(),
    ...uxEntries(),
    ...extensionEntries(),
  ]);
  const catalogueTopicIds = [...new Set(catalogueEntries.map(value => value.topicId))];
  return Object.freeze({
    documentId: TROUBLESHOOTING_DOCUMENT_ID,
    documentUri: TROUBLESHOOTING_URI,
    catalogueVersion: diagnosticReference.catalogueVersion,
    catalogueTotal: diagnosticReference.catalogueTotal,
    entries,
    indexes: Object.freeze({
      codes: Object.freeze(catalogueEntries.map(value => Object.freeze({
        code: value.code!, targetAnchor: value.anchor,
      }))),
      topics: Object.freeze(catalogueTopicIds.map(topicId => Object.freeze({
        topicId,
        targetAnchor: troubleshootingTopicAnchor(topicId),
        targetAnchors: Object.freeze(catalogueEntries
          .filter(value => value.topicId === topicId).map(value => value.anchor)),
      }))),
      symptoms: Object.freeze(entries.map(value => Object.freeze({
        entryId: value.id, label: value.symptom, targetAnchor: value.anchor,
      }))),
    }),
  });
};

export const assertTroubleshootingRepresentation = (
  value: TroubleshootingRepresentation,
  diagnosticReference: DiagnosticReferenceRepresentation,
  topicDocuments: readonly TopicDocument[],
): void => {
  const expected = buildTroubleshootingRepresentation(diagnosticReference, topicDocuments);
  if (!sameJson(value, expected)) {
    fail('Troubleshooting representation differs from its catalogue, topic, guidance, or navigation authority.');
  }
};

export const createTroubleshootingRepresentation = (
  diagnosticReference: DiagnosticReferenceRepresentation,
  topicDocuments: readonly TopicDocument[],
): TroubleshootingRepresentation => {
  const representation = buildTroubleshootingRepresentation(diagnosticReference, topicDocuments);
  assertTroubleshootingRepresentation(representation, diagnosticReference, topicDocuments);
  return representation;
};

const renderIndexLink = (label: string, anchor: string): string =>
  `- [${label}](#${anchor})`;

const renderEntry = (value: TroubleshootingEntry): readonly string[] => [
  `<a id="${value.anchor}"></a>`,
  `### ${value.code ? `\`${value.code}\`` : value.symptom}`,
  '',
  `**Symptom:** ${value.symptom}`,
  '',
  `**Cause:** ${value.cause}`,
  '',
  `**What to change:** ${value.whatToChange}`,
  '',
  `**Related Guidelines topic:** [\`${value.relatedTopicId}\`](bwd://topic/${value.relatedTopicId})`,
];

/** Pure deterministic projection of validated troubleshooting semantic data. */
export const renderTroubleshootingContent = (
  representation: TroubleshootingRepresentation,
): string => {
  const lines: string[] = [
    '# Troubleshooting',
    '',
    'Use the code, Guidelines topic, or visible symptom to reach one reviewed resolution entry.',
    `Catalogue entries come from version \`${representation.catalogueVersion}\` of the generated [Diagnostics reference](bwd://docs/diagnostics-reference).`,
    'Fragment links navigate inside this document; read `bwd://docs/troubleshooting` through MCP because fragments are not separate resources.',
    '',
    '## Code index',
    '',
    ...representation.indexes.codes.map(row => renderIndexLink(`\`${row.code}\``, row.targetAnchor)),
    '',
    '## Topic index',
    '',
    ...representation.indexes.topics.map(row => renderIndexLink(
      `\`${row.topicId}\` (${row.targetAnchors.length})`, row.targetAnchor,
    )),
    '',
    '## Symptom index',
    '',
    ...representation.indexes.symptoms.map(row => renderIndexLink(row.label, row.targetAnchor)),
    '',
    '## Catalogue entries',
  ];

  for (const topic of representation.indexes.topics) {
    lines.push('', `<a id="${topic.targetAnchor}"></a>`, `## ${topic.topicId}`, '');
    const anchors = new Set(topic.targetAnchors);
    for (const value of representation.entries) {
      if (value.kind === 'catalogue' && anchors.has(value.anchor)) {
        lines.push(...renderEntry(value), '');
      }
    }
  }

  lines.push('## Named non-code states', '');
  for (const value of representation.entries) {
    if (value.kind === 'non-code') lines.push(...renderEntry(value), '');
  }
  lines.push('## Extension-local command conditions', '');
  for (const value of representation.entries) {
    if (value.kind === 'extension-local') lines.push(...renderEntry(value), '');
  }
  return `${lines.join('\n').trimEnd()}\n`;
};
