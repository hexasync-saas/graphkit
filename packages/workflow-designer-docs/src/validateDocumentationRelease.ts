import { compileTopicDocuments } from './compileTopicDocuments.js';
import {
  PUBLIC_CHANGE_KINDS,
  TopicCompilationError,
  type DocumentationReleaseDiagnostic,
  type DocumentationReleaseInput,
  type DocumentationReleaseValidation,
  type PublicChange,
  type TopicDocument,
} from './contracts.js';
import {
  canonicalTopicDocumentHash,
  canonicalTopicDocumentJson,
  renderGuidelinesContent,
} from './renderGuidelines.js';
import {
  CANONICAL_TOPIC_IDS,
  canonicalTopicRecords,
} from './topicRecords.js';

const invalidRelease = (): DocumentationReleaseValidation => Object.freeze({
  ok: false,
  diagnostics: Object.freeze([Object.freeze({
    code: 'DOCS_RELEASE_INPUT_INVALID',
    message: 'Documentation release input is malformed.',
  })]),
});

const addDiagnostic = (
  diagnostics: DocumentationReleaseDiagnostic[],
  value: DocumentationReleaseDiagnostic,
): void => {
  diagnostics.push(Object.freeze(value));
};

const compileReleaseDocuments = (
  documents: readonly TopicDocument[],
  expectedSemanticJson: string,
  diagnostics: DocumentationReleaseDiagnostic[],
): boolean => {
  try {
    const compiled = compileTopicDocuments(documents);
    return canonicalTopicDocumentJson(compiled) === expectedSemanticJson;
  } catch (error) {
    if (error instanceof TopicCompilationError
      && (error.code === 'DOCS_TOPIC_REFERENCE_UNKNOWN'
        || error.code === 'DOCS_DIAGNOSTIC_REFERENCE_UNKNOWN')) {
      addDiagnostic(diagnostics, {
        code: error.code,
        message: error.message,
      });
    }
    return false;
  }
};

const validatePublicChange = (
  change: PublicChange,
  knownTopicIds: Readonly<Record<string, true>>,
  diagnostics: DocumentationReleaseDiagnostic[],
): void => {
  const changeId = change.changeId;
  if (typeof changeId !== 'string' || changeId.trim().length === 0
    || !PUBLIC_CHANGE_KINDS.includes(change.kind)) {
    addDiagnostic(diagnostics, {
      code: 'DOCS_RELEASE_INPUT_INVALID',
      message: 'Public changes require a nonblank id and a recognized kind.',
    });
    return;
  }

  const hasAffectedTopics = change.affectedTopicIds !== undefined;
  const hasNoImpact = change.docsNotAffected !== undefined;
  if (hasAffectedTopics && hasNoImpact) {
    addDiagnostic(diagnostics, {
      code: 'DOCS_RELEASE_INPUT_INVALID',
      changeId,
      message: 'A public change must declare affected topics or reviewed no-impact evidence, not both.',
    });
    return;
  }
  if (hasNoImpact) {
    const noImpact = change.docsNotAffected;
    if (noImpact === null
      || typeof noImpact !== 'object'
      || typeof noImpact.reason !== 'string'
      || typeof noImpact.reviewedBy !== 'string'
      || noImpact.reason.trim().length === 0
      || noImpact.reviewedBy.trim().length === 0) {
      addDiagnostic(diagnostics, {
        code: 'DOCS_NO_IMPACT_REVIEW_REQUIRED',
        changeId,
        message: 'A no-impact declaration requires a nonblank reason and reviewer.',
      });
    }
    return;
  }
  if (!hasAffectedTopics
    || !Array.isArray(change.affectedTopicIds)
    || change.affectedTopicIds.length === 0) {
    addDiagnostic(diagnostics, {
      code: 'DOCS_IMPACT_DECLARATION_REQUIRED',
      changeId,
      message: 'A public change requires at least one affected canonical topic.',
    });
    return;
  }

  const seenTopicIds = new Set<string>();
  for (const topicId of change.affectedTopicIds) {
    if (typeof topicId !== 'string' || knownTopicIds[topicId] !== true) {
      addDiagnostic(diagnostics, {
        code: 'DOCS_TOPIC_REFERENCE_UNKNOWN',
        changeId,
        topicId: typeof topicId === 'string' ? topicId : undefined,
        message: `Public change references an unknown canonical topic: ${
          typeof topicId === 'string' ? topicId : '<invalid>'
        }`,
      });
    } else if (seenTopicIds.has(topicId)) {
      addDiagnostic(diagnostics, {
        code: 'DOCS_RELEASE_INPUT_INVALID',
        changeId,
        topicId,
        message: `Public change repeats canonical topic: ${topicId}`,
      });
    }
    if (typeof topicId === 'string') seenTopicIds.add(topicId);
  }
};

const validateKnownRelease = (
  input: DocumentationReleaseInput,
): DocumentationReleaseValidation => {
  if (input === null
    || typeof input !== 'object'
    || !Array.isArray(input.topicDocuments)
    || !Array.isArray(input.publicChanges)
    || input.generatedGuidelines === null
    || typeof input.generatedGuidelines !== 'object'
    || typeof input.generatedGuidelines.content !== 'string'
    || input.generatedGuidelines.content.trim().length === 0
    || !Array.isArray(input.generatedGuidelines.topicDocuments)) {
    return invalidRelease();
  }

  const diagnostics: DocumentationReleaseDiagnostic[] = [];
  const expectedDocuments = compileTopicDocuments(canonicalTopicRecords);
  const expectedSemanticJson = canonicalTopicDocumentJson(expectedDocuments);
  const canonicalReleaseMatches = compileReleaseDocuments(
    input.topicDocuments,
    expectedSemanticJson,
    diagnostics,
  );
  const generatedReleaseMatches = compileReleaseDocuments(
    input.generatedGuidelines.topicDocuments,
    expectedSemanticJson,
    diagnostics,
  );
  if (!canonicalReleaseMatches || !generatedReleaseMatches) {
    addDiagnostic(diagnostics, {
      code: 'DOCS_GUIDELINES_SEMANTIC_DRIFT',
      message: 'Generated Guidelines TopicDocument IR does not match the canonical typed records.',
    });
  }
  if (typeof input.generatedGuidelines.canonicalHash !== 'string'
    || input.generatedGuidelines.canonicalHash !== canonicalTopicDocumentHash(expectedDocuments)) {
    addDiagnostic(diagnostics, {
      code: 'DOCS_GUIDELINES_HASH_DRIFT',
      message: 'Generated Guidelines hash does not match canonical TopicDocument IR.',
    });
  }

  /**
   * ⛔ The published Markdown is compared BYTE FOR BYTE, not merely checked for being nonblank.
   *
   * The shape guard above only asserts `content` is a non-empty string, so a Guidelines body that
   * had been hand-edited, truncated, or left behind by an older renderer passed this gate intact
   * while the IR and the hash beside it were current — and the body is the only part of the
   * artefact a reader ever sees. Re-rendering the canonical records and comparing is the one check
   * that makes "generated" a fact rather than a filename.
   */
  if (input.generatedGuidelines.content !== renderGuidelinesContent(expectedDocuments)) {
    addDiagnostic(diagnostics, {
      code: 'DOCS_GUIDELINES_CONTENT_DRIFT',
      message: 'Generated Guidelines content does not match the canonical rendering.',
    });
  }

  const knownTopicIds = Object.freeze(Object.fromEntries(
    CANONICAL_TOPIC_IDS.map(topicId => [topicId, true]),
  ) as Record<string, true>);
  for (const change of input.publicChanges) {
    if (change === null || typeof change !== 'object') {
      addDiagnostic(diagnostics, {
        code: 'DOCS_RELEASE_INPUT_INVALID',
        message: 'Public change records must be ordinary objects.',
      });
      continue;
    }
    validatePublicChange(change, knownTopicIds, diagnostics);
  }

  return Object.freeze({
    ok: diagnostics.length === 0,
    diagnostics: Object.freeze(diagnostics),
  });
};

export const validateDocumentationRelease = (
  input: DocumentationReleaseInput,
): DocumentationReleaseValidation => {
  try {
    return validateKnownRelease(input);
  } catch {
    return invalidRelease();
  }
};
