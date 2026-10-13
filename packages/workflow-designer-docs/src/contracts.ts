import type { CompiledDesignerProfile } from '@beehexa/workflow-designer-profile';

export type JsonPrimitive = null | boolean | number | string;
export type JsonValue = JsonPrimitive | readonly JsonValue[] | JsonObject;
export type JsonObject = Readonly<{ [key: string]: JsonValue }>;
export const AUTHORING_VOCABULARIES = Object.freeze([
  'semantic-token',
  'theme-style-region',
  'theme-style-property',
  'node-rule-match-field',
  'content-slot',
] as const);

export type AuthoringVocabulary = typeof AUTHORING_VOCABULARIES[number];

export interface AuthoringVocabularyEntry {
  readonly vocabulary: AuthoringVocabulary;
  readonly key: string;
  readonly valueType: string;
  readonly description: string;
  readonly group: string | null;
}


export interface TopicField {
  readonly path: string;
  readonly meaning: string;
  readonly defaultValue: JsonValue;
  readonly examples: readonly JsonValue[];
}

export interface TopicDocument {
  readonly id: string;
  readonly version: string;
  readonly fields: readonly TopicField[];
  readonly authoringVocabulary: readonly AuthoringVocabularyEntry[];
  readonly relatedDiagnosticCodes: readonly string[];
  readonly relatedTopicIds: readonly string[];
}

export type ConsumerDocumentKind = 'subject' | 'glossary' | 'generated-reference';

export type ConsumerDocumentationClass =
  | 'chapter'
  | 'generated-reference'
  | 'package-readme'
  | 'example-document'
  | 'best-practice'
  | 'use-case';

export type ConsumerDocumentationLocatorKind = 'mcp-uri' | 'artifact-relative';

export interface ConsumerDocumentationIndexEntry {
  readonly id: string;
  readonly documentClass: ConsumerDocumentationClass;
  readonly title: string;
  readonly owningArtifact: string | null;
  readonly locatorKind: ConsumerDocumentationLocatorKind;
  readonly locator: string;
}

export type ReviewSourceKind =
  | 'public-source'
  | 'public-api'
  | 'schema'
  | 'manifest'
  | 'implemented-behavior';

export interface ReviewSource {
  readonly kind: ReviewSourceKind;
  readonly locator: string;
}

export type ConsumerDocumentNonCodingPath =
  | Readonly<{ readonly status: 'included'; readonly step: number }>
  | Readonly<{ readonly status: 'outside' }>;


export interface ConsumerDocumentManifestEntry {
  readonly id: string;
  readonly kind: ConsumerDocumentKind;
  readonly title: string;
  readonly audience: readonly string[];
  readonly prerequisites: readonly string[];
  readonly summary: string;
  readonly relatedTopicIds: readonly string[];
  readonly uri: string;
  readonly nonCodingPath: ConsumerDocumentNonCodingPath;
  readonly technicalReview: Readonly<{
    readonly status: 'reviewed';
    readonly reviewedRevision: string;
    readonly sources: readonly ReviewSource[];
  }>;
  readonly limitations: readonly string[];
}

export interface ConsumerDocument {
  readonly id: string;
  readonly uri: string;
  readonly mediaType: 'text/markdown';
  readonly content: string;
  readonly authorityReferences: readonly ReviewSource[];
}

export interface ConsumerDocumentationAsset {
  readonly documentId: string;
  readonly locator: string;
  readonly owningArtifact: string;
  readonly archiveMember: string;
  readonly sha256: string;
  readonly bytes: number;
  readonly alternativeText: string;
  readonly caption: string;
}

export interface ConsumerDocumentationArchiveMember {
  readonly owningArtifact: string;
  readonly member: string;
  readonly sha256: string;
  readonly bytes: number;
}

export type ConsumerDocumentationAssetDiagnosticCode =
  | 'DOCS_ASSET_LOCATOR_UNSAFE'
  | 'DOCS_ASSET_INVENTORY_MISSING'
  | 'DOCS_ASSET_INVENTORY_DUPLICATE'
  | 'DOCS_ASSET_INVENTORY_INVALID'
  | 'DOCS_ASSET_ACCESSIBILITY_MISSING'
  | 'DOCS_ASSET_ACCESSIBILITY_MISMATCH'
  | 'DOCS_ASSET_ARCHIVE_MEMBER_MISSING'
  | 'DOCS_ASSET_ARCHIVE_MEMBER_DUPLICATE'
  | 'DOCS_ASSET_ARCHIVE_MEMBER_DRIFT'
  | 'DOCS_ASSET_UNREFERENCED';

export interface ConsumerDocumentationAssetDiagnostic {
  readonly code: ConsumerDocumentationAssetDiagnosticCode;
  readonly documentId: string;
  readonly locator: string;
  readonly message: string;
}

export interface ConsumerDocumentationAssetReference {
  readonly documentId: string;
  readonly locator: string;
  readonly owningArtifact: string;
  readonly archiveMember: string;
}

export interface ConsumerDocumentationAssetValidationInput {
  readonly documents: readonly ConsumerDocument[];
  readonly assets: readonly ConsumerDocumentationAsset[];
}

export interface PackedConsumerDocumentationAssetValidationInput
  extends ConsumerDocumentationAssetValidationInput {
  readonly archiveMembers: readonly ConsumerDocumentationArchiveMember[];
}

export interface ConsumerDocumentationAssetValidation {
  readonly ok: boolean;
  readonly figureCount: number;
  readonly references: readonly ConsumerDocumentationAssetReference[];
  readonly diagnostics: readonly ConsumerDocumentationAssetDiagnostic[];
}

export const CONSUMER_DOCUMENTATION_CLAIM_CLASSES = Object.freeze([
  'package',
  'api',
  'schema-field',
  'command',
  'diagnostic',
  'default',
  'limitation',
] as const);

export type ConsumerDocumentationClaimClass =
  typeof CONSUMER_DOCUMENTATION_CLAIM_CLASSES[number];

export type ConsumerDocumentationClaimDisposition =
  | 'supported'
  | 'limitation'
  | 'omitted';

export interface ConsumerDocumentationClaimReview {
  readonly id: string;
  readonly line: number;
  readonly claimClass: ConsumerDocumentationClaimClass;
  readonly statement: string;
  readonly disposition: ConsumerDocumentationClaimDisposition;
  readonly authorities: readonly ReviewSource[];
  readonly limitation?: string;
}

export interface ConsumerDocumentationExampleIdentifierReview {
  readonly name: string;
  readonly line: number;
  readonly declaredBy: 'example' | 'public-document';
  readonly locator?: string;
}

export interface ConsumerDocumentationExampleReview {
  readonly id: string;
  readonly line: number;
  readonly identifiers: readonly ConsumerDocumentationExampleIdentifierReview[];
}

export interface ConsumerDocumentationDocumentReview {
  readonly documentId: string;
  readonly reviewedRevision: string;
  readonly reviewedDocumentHash: string;
  readonly claims: readonly ConsumerDocumentationClaimReview[];
  readonly examples: readonly ConsumerDocumentationExampleReview[];
}

export interface ConsumerDocumentationReviewReport {
  readonly reviewedRevision: string;
  readonly documents: readonly ConsumerDocumentationDocumentReview[];
}

export type ConsumerDocumentationReviewDiagnosticCode =
  | 'DOCS_CLAIM_REVIEW_MISSING'
  | 'DOCS_CLAIM_REVIEW_STALE'
  | 'DOCS_CLAIM_REVIEW_INVALID'
  | 'DOCS_CLAIM_AUTHORITY_INVALID'
  | 'DOCS_LIMITATION_REVIEW_UNPUBLISHED'
  | 'DOCS_EXAMPLE_IDENTIFIER_UNDECLARED';

export interface ConsumerDocumentationReviewDiagnostic {
  readonly code: ConsumerDocumentationReviewDiagnosticCode;
  readonly documentId: string;
  readonly line: number;
  readonly claimId?: string;
  readonly exampleId?: string;
  readonly identifier?: string;
}

export interface ConsumerDocumentationReviewInput {
  readonly manifest: readonly ConsumerDocumentManifestEntry[];
  readonly bundle: readonly ConsumerDocument[];
  readonly report: ConsumerDocumentationReviewReport;
}

export interface ConsumerDocumentationReviewValidation {
  readonly ok: boolean;
  readonly diagnostics: readonly ConsumerDocumentationReviewDiagnostic[];
}

export interface ConsumerTerminologyDiagnostic {
  readonly documentId: string;
  readonly uri: string;
  readonly line: number;
  readonly message: string;
}

export interface ConsumerTerminologyValidation {
  readonly ok: boolean;
  readonly diagnostics: readonly ConsumerTerminologyDiagnostic[];
}

/** Author-owned input record. Compilation validates and detaches this shape into TopicDocument IR. */
export interface TopicRecord {
  readonly id: string;
  readonly version: string;
  readonly fields: readonly TopicField[];
  readonly authoringVocabulary?: readonly AuthoringVocabularyEntry[];
  readonly relatedDiagnosticCodes: readonly string[];
  readonly relatedTopicIds: readonly string[];
}

export interface DiagnosticCatalogEntry {
  readonly code: string;
  readonly topicId: string;
}

export interface Guidelines {
  readonly topicDocuments: readonly TopicDocument[];
  readonly canonicalHash: string;
  readonly content: string;
}
export const DOCUMENTATION_LOOKUP_KINDS = Object.freeze([
  'shape',
  'token',
  'profile-field',
  'capability',
  'diagnostic',
] as const);

export type DocumentationLookupKind = typeof DOCUMENTATION_LOOKUP_KINDS[number];

export interface DocumentationLookupEntry {
  readonly kind: DocumentationLookupKind;
  readonly key: string;
  readonly topicId: string;
  readonly topicVersion: string;
  readonly fieldPath?: string;
  readonly meaning: string;
  readonly defaultValue?: JsonValue;
  readonly examples?: readonly JsonValue[];
  readonly relatedDiagnosticCodes: readonly string[];
}

export const CANONICAL_PROFILE_EXAMPLE_IDS = Object.freeze([
  'connectivity',
  'inline-content',
  'node-rules',
  'starter-profile',
  'tokens-and-shape',
  'theme',
  'layout',
  'semantic-tokens',
  'node-template',
  'diagnostic-fix',
] as const);

export type CanonicalProfileExampleId = typeof CANONICAL_PROFILE_EXAMPLE_IDS[number];

export interface CanonicalProfileExampleSource {
  readonly topicId: string;
  readonly topicVersion: string;
  readonly fieldPath: string;
  readonly exampleIndex: number;
}

export interface CanonicalProfileExample {
  readonly id: CanonicalProfileExampleId;
  readonly title: string;
  readonly explanation: string;
  readonly topicIds: readonly string[];
  readonly sources: readonly CanonicalProfileExampleSource[];
  /**
   * The composed pre-compile JSON object the example was built from.
   *
   * ⛔ It exists so "validated example" can be a PROOF rather than a claim. `profile` is the
   * compiler's own output type and is not a `DesignerProfile` document; only this object can be
   * checked against `DESIGNER_PROFILE_JSON_SCHEMA`, which is what
   * `__tests__/canonicalProfileExamples.schema.spec.ts` does for all ten ids.
   */
  readonly source: JsonObject;
  /** JSON-Pointer paths into `DESIGNER_PROFILE_JSON_SCHEMA` that govern this example's shape. */
  readonly schemaPaths: readonly string[];
  /** Catalog diagnostic codes this example resolves or guards against. */
  readonly relatedDiagnosticCodes: readonly string[];
  /** Canonical topic ids related to this example's own source topics. */
  readonly relatedTopicIds: readonly string[];
  readonly profile: CompiledDesignerProfile;
  readonly canonicalYaml: string;
}

export interface DocumentationLookupInput {
  readonly kind: DocumentationLookupKind;
  readonly query: string;
}


export const PUBLIC_CHANGE_KINDS = Object.freeze([
  'schema',
  'capability',
  'token',
  'diagnostic',
  'ui',
] as const);

export type PublicChangeKind = typeof PUBLIC_CHANGE_KINDS[number];

export interface PublicChange {
  readonly changeId: string;
  readonly kind: PublicChangeKind;
  readonly affectedTopicIds?: readonly string[];
  readonly docsNotAffected?: Readonly<{
    readonly reason: string;
    readonly reviewedBy: string;
  }>;
}

export type DocumentationReleaseDiagnosticCode =
  | 'DOCS_IMPACT_DECLARATION_REQUIRED'
  | 'DOCS_NO_IMPACT_REVIEW_REQUIRED'
  | 'DOCS_TOPIC_REFERENCE_UNKNOWN'
  | 'DOCS_DIAGNOSTIC_REFERENCE_UNKNOWN'
  | 'DOCS_GUIDELINES_SEMANTIC_DRIFT'
  | 'DOCS_GUIDELINES_HASH_DRIFT'
  | 'DOCS_GUIDELINES_CONTENT_DRIFT'
  | 'DOCS_RELEASE_INPUT_INVALID';

export interface DocumentationReleaseDiagnostic {
  readonly code: DocumentationReleaseDiagnosticCode;
  readonly message: string;
  readonly changeId?: string;
  readonly topicId?: string;
  readonly topicIds?: readonly string[];
}

export interface DocumentationReleaseInput {
  readonly publicChanges: readonly PublicChange[];
  readonly topicDocuments: readonly TopicDocument[];
  readonly generatedGuidelines: Guidelines;
}

export interface DocumentationReleaseValidation {
  readonly ok: boolean;
  readonly diagnostics: readonly DocumentationReleaseDiagnostic[];
}

export type TopicCompilationErrorCode =
  | 'DOCS_TOPIC_RECORD_INVALID'
  | 'DOCS_TOPIC_ID_DUPLICATE'
  | 'DOCS_TOPIC_REQUIRED_MISSING'
  | 'DOCS_TOPIC_VERSION_INVALID'
  | 'DOCS_FIELD_PATH_DUPLICATE'
  | 'DOCS_TOPIC_REFERENCE_UNKNOWN'
  | 'DOCS_DIAGNOSTIC_REFERENCE_UNKNOWN';

export class TopicCompilationError extends TypeError {
  readonly code: TopicCompilationErrorCode;
  readonly path: string;

  constructor(code: TopicCompilationErrorCode, path: string, message: string) {
    super(message);
    this.name = 'TopicCompilationError';
    this.code = code;
    this.path = path;
    Object.freeze(this);
  }
}
