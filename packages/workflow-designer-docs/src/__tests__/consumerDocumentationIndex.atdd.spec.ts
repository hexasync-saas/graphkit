import { describe, expect, test } from 'vitest';
import * as documentationApi from '../index.js';
import { assertConsumerDocumentationIndexMatches } from '../consumerDocumentation.js';

type ConsumerDocumentationClass =
  | 'chapter'
  | 'generated-reference'
  | 'package-readme'
  | 'example-document'
  | 'best-practice'
  | 'use-case';
type ConsumerDocumentationLocatorKind = 'mcp-uri' | 'artifact-relative';
type ConsumerDocumentationIndexEntry = Readonly<{
  id: string;
  documentClass: ConsumerDocumentationClass;
  title: string;
  owningArtifact: string | null;
  locatorKind: ConsumerDocumentationLocatorKind;
  locator: string;
}>;
type Story625Api = Readonly<{
  consumerDocumentationIndex?: readonly ConsumerDocumentationIndexEntry[];
  assertConsumerDocumentationIndex?: (
    value: readonly ConsumerDocumentationIndexEntry[],
  ) => void;
}>;

const api = documentationApi as typeof documentationApi & Story625Api;

const requireIndex = (): readonly ConsumerDocumentationIndexEntry[] => {
  expect(
    api.consumerDocumentationIndex,
    'Story 6.25 must publish the docs-owned consumer navigation registry',
  ).toBeDefined();
  return api.consumerDocumentationIndex ?? [];
};

const requireValidator = (): NonNullable<Story625Api['assertConsumerDocumentationIndex']> => {
  expect(
    api.assertConsumerDocumentationIndex,
    'Story 6.25 must expose the registry invariant used by its projection',
  ).toBeTypeOf('function');
  if (!api.assertConsumerDocumentationIndex) {
    throw new Error('Story 6.25 consumer documentation index validation is absent.');
  }
  return api.assertConsumerDocumentationIndex;
};

const cloneIndex = (
  change: (draft: ConsumerDocumentationIndexEntry[]) => void,
): readonly ConsumerDocumentationIndexEntry[] => {
  const draft = requireIndex().map(entry => ({ ...entry }));
  change(draft);
  return draft;
};

const replaceEntry = (
  draft: ConsumerDocumentationIndexEntry[],
  index: number,
  patch: Partial<ConsumerDocumentationIndexEntry>,
): void => {
  const current = draft[index];
  if (!current) throw new Error(`Missing registry fixture row ${index}.`);
  draft[index] = { ...current, ...patch };
};

const escapeRegularExpression = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

const expectRejected = (
  value: readonly ConsumerDocumentationIndexEntry[],
  offendingIdentity: string,
): void => {
  expect(() => requireValidator()(value)).toThrow(
    new RegExp(escapeRegularExpression(offendingIdentity), 'i'),
  );
};

const expectRejectedLocator = (
  value: readonly ConsumerDocumentationIndexEntry[],
  offendingIdentity: string,
  offendingLocator: string,
): void => {
  const identity = escapeRegularExpression(offendingIdentity);
  const locator = escapeRegularExpression(offendingLocator);
  expect(() => requireValidator()(value)).toThrow(
    new RegExp(`${identity}[\\s\\S]*${locator}|${locator}[\\s\\S]*${identity}`, 'i'),
  );
};

describe('Story 6.25 docs-owned consumer documentation index (ATDD)', () => {
  test('[P0] indexes every manifest document in manifest order and classification', () => {
    const manifestRows = documentationApi.consumerDocumentationManifest;
    const indexRows = requireIndex().slice(0, manifestRows.length);

    expect(indexRows.map(({ documentClass: _documentClass, ...row }) => row)).toEqual(manifestRows.map(row => ({
      id: row.id,
      title: row.title,
      owningArtifact: null,
      locatorKind: 'mcp-uri',
      locator: row.uri,
    })));
    expect(indexRows.filter(row => row.documentClass === 'generated-reference').map(row => row.id))
      .toEqual(manifestRows.filter(row => row.kind === 'generated-reference').map(row => row.id));
    expect(indexRows
      .filter(row => row.documentClass !== 'chapter' && row.documentClass !== 'generated-reference')
      .map(row => [row.id, row.documentClass]))
      .toEqual([
        ['best-practices', 'best-practice'],
        ['examples', 'example-document'],
        ['use-cases', 'use-case'],
      ]);
  });

  ;

  ;

  ;

  test('[P1] publishes a recursively frozen registry and accepts its canonical value', () => {
    const rows = requireIndex();
    requireValidator()(rows);

    expect(Object.isFrozen(rows)).toBe(true);
    for (const row of rows) expect(Object.isFrozen(row), row.id).toBe(true);
  });

  test.each([
    ['planning artifact', 'planning-artifacts/prd.md'],
    ['implementation artifact', 'implementation-artifacts/spec-6-25.md'],
    ['spec companion', 'spec-6-25-find-every-consumer-document.md'],
    ['story file', 'story-6-25.md'],
    ['evidence inventory', 'evidence/designer-knowledge-inventory.json'],
    ['technical review provenance', 'technicalReview/sources.json'],
    ['authority provenance', 'authorityReferences/public-source.json'],
    ['absolute checkout path', '/config/workflow-designer/packages/workflow-designer-model/README.md'],
    ['home path', '/home/consumer/workflow-designer/README.md'],
    ['file URL', 'file:///tmp/workflow-designer/README.md'],
    ['Windows machine path', 'C:\\checkout\\workflow-designer\\README.md'],
    ['repository-relative package path', 'packages/workflow-designer-model/README.md'],
  ])('[P0] rejects a %s locator and identifies its row', (_label, locator) => {
    const packageIndex = requireIndex().findIndex(row => row.documentClass === 'package-readme');
    const id = requireIndex()[packageIndex]!.id;
    const mutated = cloneIndex(draft => replaceEntry(draft, packageIndex, { locator }));

    expectRejectedLocator(mutated, id, locator);
  });

  test('[P0] rejects duplicate, omitted, extra, fragmented, and class/locator-mismatched rows', () => {
    const rows = requireIndex();
    const first = rows[0]!;
    const firstPackageIndex = rows.findIndex(row => row.documentClass === 'package-readme');
    const firstPackage = rows[firstPackageIndex]!;

    expectRejected(cloneIndex(draft => draft.push({ ...first })), first.id);
    expectRejected(cloneIndex(draft => draft.splice(0, 1)), first.id);
    expectRejected(cloneIndex(draft => draft.push({
      id: 'unpublished-extra',
      documentClass: 'chapter',
      title: 'Unpublished extra',
      owningArtifact: null,
      locatorKind: 'mcp-uri',
      locator: 'bwd://docs/unpublished-extra',
    })), 'unpublished-extra');
    const fragmentedLocator = `${first.locator}#fragment`;
    expectRejectedLocator(cloneIndex(draft => replaceEntry(draft, 0, {
      locator: fragmentedLocator,
    })), first.id, fragmentedLocator);
    const manifestPairingLocator = 'README.md';
    expectRejectedLocator(cloneIndex(draft => replaceEntry(draft, 0, {
      locatorKind: 'artifact-relative',
      locator: manifestPairingLocator,
    })), first.id, manifestPairingLocator);
    const packagePairingLocator = 'bwd://docs/package-readme';
    expectRejectedLocator(cloneIndex(draft => replaceEntry(draft, firstPackageIndex, {
      locatorKind: 'mcp-uri',
      locator: packagePairingLocator,
    })), firstPackage.id, packagePairingLocator);
    expectRejected(cloneIndex(draft => draft.push({
      ...firstPackage,
      id: `${firstPackage.id}-duplicate`,
    })), firstPackage.owningArtifact!);
  });

  test('[P0] rejects wrong manifest identity, title, class, and locator with the offending entry identified', () => {
    const row = requireIndex()[0]!;

    expectRejected(cloneIndex(draft => replaceEntry(draft, 0, { id: 'wrong-manifest-id' })), 'wrong-manifest-id');
    expectRejected(cloneIndex(draft => replaceEntry(draft, 0, { title: 'Wrong title' })), row.id);
    expectRejected(cloneIndex(draft => replaceEntry(draft, 0, { documentClass: 'use-case' })), row.id);
    const wrongLocator = 'bwd://docs/wrong-uri';
    expectRejectedLocator(
      cloneIndex(draft => replaceEntry(draft, 0, { locator: wrongLocator })),
      row.id,
      wrongLocator,
    );
  });

  test('[P0] rejects a checkout-style owning artifact with the offending package row identified', () => {
    const packageIndex = requireIndex().findIndex(row => row.documentClass === 'package-readme');
    const id = requireIndex()[packageIndex]!.id;
    const mutated = cloneIndex(draft => replaceEntry(draft, packageIndex, {
      owningArtifact: 'packages/workflow-designer-model',
    }));

    expectRejected(mutated, id);
  });

  test('[P1] accepts exact authority-backed future document classes and rejects authority drift', () => {
    const bestPractice: ConsumerDocumentationIndexEntry = {
      id: 'safe-profile-authoring',
      documentClass: 'best-practice',
      title: 'Safe profile authoring',
      owningArtifact: null,
      locatorKind: 'mcp-uri',
      locator: 'bwd://docs/safe-profile-authoring',
    };
    const useCase: ConsumerDocumentationIndexEntry = {
      id: 'approval-workflow',
      documentClass: 'use-case',
      title: 'Approval workflow',
      owningArtifact: null,
      locatorKind: 'mcp-uri',
      locator: 'bwd://docs/approval-workflow',
    };
    const expected = [...requireIndex(), bestPractice, useCase];

    const actual = expected.map(entry => ({ ...entry }));
    expect(() => assertConsumerDocumentationIndexMatches(actual, expected)).not.toThrow();
    const drifted = expected.map(entry => entry.id === useCase.id
      ? { ...entry, title: 'Different use-case title' }
      : entry);
    expect(() => assertConsumerDocumentationIndexMatches(drifted, expected)).toThrow(
      /approval-workflow[\s\S]*bwd:\/\/docs\/approval-workflow[\s\S]*authority/i,
    );
  });
});
