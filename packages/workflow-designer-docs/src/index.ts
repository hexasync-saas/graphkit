import {
  DESIGNER_DIAGNOSTIC_CATALOG,
  DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
  DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  type DesignerDiagnostic,
} from '@beehexa/workflow-designer-profile';
import {
  deriveCanonicalDocumentationIndex,
  lookupDocumentationIndex,
  renderCanonicalExplanationFromDocuments,
} from './canonicalKnowledge.js';
import { composeCanonicalProfileExamples } from './canonicalProfileExamples.js';
import { compileTopicDocuments } from './compileTopicDocuments.js';
import {
  assertConsumerDocumentationIndexMatches,
  createConsumerDocumentation,
} from './consumerDocumentation.js';
import {
  CONSUMER_DOCUMENTATION_ASSET_ROOT,
  validateConsumerDocumentationAssets,
  validatePackedConsumerDocumentationAssets,
} from './consumerDocumentationAssets.js';
import type {
  CanonicalProfileExample,
  ConsumerDocumentationIndexEntry,
  DiagnosticCatalogEntry,
  DocumentationLookupEntry,
  DocumentationLookupInput,
  TopicDocument,
} from './contracts.js';
import { canonicalTopicRecords } from './topicRecords.js';
import { renderGuidelines } from './renderGuidelines.js';

export * from './contracts.js';
export { compileTopicDocuments } from './compileTopicDocuments.js';
export {
  canonicalTopicDocumentHash,
  canonicalTopicDocumentJson,
  renderGuidelines,
  renderGuidelinesContent,
} from './renderGuidelines.js';
export {
  assertTroubleshootingRepresentation,
  consumerAuthoringVocabulary,
  createConsumerDiagnosticReferenceRepresentation,
  createConsumerTroubleshootingRepresentation,
  validateConsumerDocumentationReview,
  validateConsumerTerminology,
} from './consumerDocumentation.js';
export {
  CONSUMER_DOCUMENTATION_ASSET_ROOT,
  validateConsumerDocumentationAssets,
  validatePackedConsumerDocumentationAssets,
};
export { validateDocumentationRelease } from './validateDocumentationRelease.js';
export {
  assertAuthoringVocabularyProjection,
  createAuthoringVocabulary,
  projectDesignerProfileSchemaVocabulary,
  renderVocabularyReferenceContent,
  VocabularyReferenceInputError,
  VocabularySemanticParityError,
  type AuthoringVocabularyRepresentation,
  type VocabularyReferenceInput,
} from './renderVocabularyReference.js';
export {
  assertDiagnosticReferenceRepresentation,
  createDiagnosticReferenceRepresentation,
  diagnosticCodeAnchor,
  diagnosticCodeDirectLink,
  DIAGNOSTIC_REFERENCE_DOCUMENT_ID,
  DIAGNOSTIC_REFERENCE_URI,
  renderDiagnosticReferenceContent,
  DiagnosticReferenceInputError,
  type DiagnosticReferenceAuthorities,
  type DiagnosticReferenceEntry,
  type DiagnosticReferenceInput,
  type DiagnosticReferenceRepresentation,
  type DiagnosticReferenceSaveView,
  type DiagnosticReferenceTopic,
  type HostCommandCode,
} from './renderDiagnosticReference.js';
export {
  createTroubleshootingRepresentation,
  DIAGNOSTIC_TROUBLESHOOTING_GUIDANCE,
  renderTroubleshootingContent,
  troubleshootingCodeAnchor,
  troubleshootingCodeDirectLink,
  TROUBLESHOOTING_DOCUMENT_ID,
  TROUBLESHOOTING_URI,
  TroubleshootingRepresentationError,
  type TroubleshootingEntry,
  type TroubleshootingGuidance,
  type TroubleshootingRepresentation,
} from './renderTroubleshooting.js';
export {
  assertDiagnosticCatalogEvolution,
  DiagnosticCatalogEvolutionError,
  type DiagnosticCatalogEvolutionInput,
  type DiagnosticCatalogHistory,
  type DiagnosticCatalogSnapshot,
} from './diagnosticCatalogHistory.js';
export { DESIGNER_DIAGNOSTIC_PLAIN_LANGUAGE } from './diagnosticGlossary.js';
export {
  deriveCanonicalDocumentationIndex,
  lookupDocumentationIndex,
  renderCanonicalExplanationFromDocuments,
} from './canonicalKnowledge.js';
export { composeCanonicalProfileExamples } from './canonicalProfileExamples.js';
export {
  CANONICAL_TOPIC_IDS,
  canonicalTopicRecords,
  type CanonicalTopicId,
} from './topicRecords.js';
export {
  CANONICAL_TYPE_RESOLUTION_EXAMPLE,
  renderCanonicalTypeResolutionExample,
} from './canonicalTypeResolution.js';

export const canonicalDiagnosticCatalog: readonly DiagnosticCatalogEntry[] =
  DESIGNER_DIAGNOSTIC_CATALOG;
export const canonicalDiagnosticCatalogVersion =
  DESIGNER_DIAGNOSTIC_CATALOG_VERSION;

/** Canonical full diagnostic returned unchanged when a Guidelines topic lookup misses. */
export const canonicalTopicNotFoundDiagnostic: DesignerDiagnostic = Object.freeze({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: 'designer:guidelines:topic-not-found',
  code: 'DESIGNER_GUIDELINE_TOPIC_NOT_FOUND',
  severity: 'error',
  phase: 'compatibility',
  workflowPath: Object.freeze([]),
  safeMessage: 'The requested canonical Workflow Designer topic does not exist.',
  safeDetails: Object.freeze({}),
});

/** Canonical full diagnostic returned unchanged when a documentation lookup has no match. */
export const canonicalDocumentationLookupNotFoundDiagnostic: DesignerDiagnostic = Object.freeze({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: 'designer:documentation:lookup-not-found',
  code: 'DESIGNER_DOCUMENTATION_LOOKUP_NOT_FOUND',
  severity: 'error',
  phase: 'compatibility',
  workflowPath: Object.freeze([]),
  safeMessage: 'The requested canonical Workflow Designer documentation entry does not exist.',
  safeDetails: Object.freeze({}),
});

/** Canonical full diagnostic returned unchanged when a profile example id is unknown. */
export const canonicalProfileExampleNotFoundDiagnostic: DesignerDiagnostic = Object.freeze({
  schemaVersion: DESIGNER_DIAGNOSTIC_SCHEMA_VERSION,
  id: 'designer:profile-example:not-found',
  code: 'DESIGNER_PROFILE_EXAMPLE_NOT_FOUND',
  severity: 'error',
  phase: 'compatibility',
  workflowPath: Object.freeze([]),
  safeMessage: 'The requested canonical Workflow Designer profile example does not exist.',
  safeDetails: Object.freeze({}),
});

export const canonicalTopicDocuments: readonly TopicDocument[] =
  compileTopicDocuments(canonicalTopicRecords);

const consumerDocumentation = createConsumerDocumentation(canonicalTopicDocuments);
export const consumerDocumentationManifest = consumerDocumentation.manifest;
export const consumerDocumentationBundle = consumerDocumentation.bundle;
export const consumerDocumentationAssets = consumerDocumentation.assets;
export const consumerDocumentationReviewReport = consumerDocumentation.reviewReport;
export const consumerDocumentationIndex = consumerDocumentation.index;
export const assertConsumerDocumentationIndex = (
  value: readonly ConsumerDocumentationIndexEntry[],
): void => assertConsumerDocumentationIndexMatches(value, consumerDocumentationIndex);

export const canonicalGuidelines = renderGuidelines(canonicalTopicDocuments);

export const canonicalDocumentationIndex: readonly DocumentationLookupEntry[] =
  deriveCanonicalDocumentationIndex(canonicalTopicDocuments, canonicalDiagnosticCatalog);
export const canonicalProfileExamples: readonly CanonicalProfileExample[] =
  composeCanonicalProfileExamples(canonicalTopicDocuments);

export const renderCanonicalExplanation = (
  input: Readonly<{ readonly topicId: string; readonly fieldPath?: string }>,
): string => renderCanonicalExplanationFromDocuments(canonicalTopicDocuments, input);

export const lookupCanonicalDocumentation = (
  input: DocumentationLookupInput,
): readonly DocumentationLookupEntry[] =>
  lookupDocumentationIndex(canonicalDocumentationIndex, input);


/* The package's own released version, generated by the Workflow Designer release-cohort generator. */
export { WORKFLOW_DESIGNER_DOCS_PACKAGE_VERSION } from './packageVersion.js';
