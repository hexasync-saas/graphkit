/**
 * Types for the plain-ESM projection in `designerKnowledgeGraph.mjs`.
 *
 * ⛔ It exists for ONE consumer: `packages/workflow-designer-mcp/src/__tests__/knowledgeIndex.spec.ts`,
 * which re-derives the committed bundle from the TypeScript contract to prove it is free of drift.
 * Without this declaration that import would be an implicit `any` and `yarn typecheck:packages` would
 * fail — and suppressing it with `@ts-expect-error` would hide the one thing worth checking: that the
 * generator's projection still accepts the contract's shape.
 */
export interface DesignerKnowledgeDocument {
  readonly uri: string;
  readonly slug: string;
  readonly title: string;
  readonly text: string;
  readonly contentHash: string;
  readonly outboundLinks: readonly string[];
}

export interface ConsumerDocumentationIndexEntry {
  readonly id: string;
  readonly documentClass:
    | 'chapter'
    | 'generated-reference'
    | 'package-readme'
    | 'example-document'
    | 'best-practice'
    | 'use-case';
  readonly title: string;
  readonly owningArtifact: string | null;
  readonly locatorKind: 'mcp-uri' | 'artifact-relative';
  readonly locator: string;
}

export declare const DESIGNER_ADDRESSABLE_SURFACE_CATEGORIES: readonly [
  'Index',
  'Published consumer documents',
  'Resources',
  'Tools',
  'Prompts',
  'Canonical topics',
  'Validated examples',
  'Best-practice documents',
  'Use-case documents',
];
export type DesignerAddressableSurfaceCategory =
  typeof DESIGNER_ADDRESSABLE_SURFACE_CATEGORIES[number];
export interface DesignerAddressableSurfaceEntry {
  readonly category: DesignerAddressableSurfaceCategory;
  readonly uri: string;
  readonly mimeType: string;
  readonly identity: string;
  readonly description: string;
  readonly accessPath: string;
}
export declare const buildDesignerAddressableSurface: (
  contract: unknown,
  consumerDocumentationIndex: readonly ConsumerDocumentationIndexEntry[],
) => readonly DesignerAddressableSurfaceEntry[];

export declare const compareUnicodeCodePoints: (left: string, right: string) => number;
export declare const validateDesignerKnowledgeGraph: (
  documents: readonly DesignerKnowledgeDocument[],
) => void;


export declare const buildDesignerKnowledgeDocuments: (input: {
  readonly contract: unknown;
  readonly promptRecipes: unknown;
  readonly renderCanonicalExplanation: (input: { readonly topicId: string }) => string;
  readonly consumerDocumentationBundle?: readonly Readonly<{
    readonly uri: string;
    readonly content: string;
  }>[];
  readonly consumerDocumentationManifest: readonly Readonly<{
    readonly id: string;
    readonly title: string;
    readonly uri: string;
    readonly relatedTopicIds: readonly string[];
    readonly nonCodingPath: Readonly<
      | { readonly status: 'included'; readonly step: number }
      | { readonly status: 'outside' }
    >;
  }>[];
  readonly consumerDocumentationIndex: readonly ConsumerDocumentationIndexEntry[];
}) => readonly DesignerKnowledgeDocument[];

export declare const renderDesignerKnowledgeBundleModule: (
  documents: readonly DesignerKnowledgeDocument[],
) => string;
