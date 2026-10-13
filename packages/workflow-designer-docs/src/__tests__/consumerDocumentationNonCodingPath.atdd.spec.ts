import { describe, expect, test } from 'vitest';
import * as documentation from '../index.js';
import * as documentationImplementation from '../consumerDocumentation.js';

type NonCodingPathMembership =
  | Readonly<{ status: 'included'; step: number }>
  | Readonly<{ status: 'outside' }>;
type Story629ManifestEntry = (typeof documentation.consumerDocumentationManifest)[number] & Readonly<{
  nonCodingPath?: NonCodingPathMembership;
}>;
type Story629Implementation = Readonly<{
  assertConsumerDocumentationNonCodingPath?: (entries: readonly Story629ManifestEntry[]) => void;
}>;

const manifest = documentation.consumerDocumentationManifest as readonly Story629ManifestEntry[];
const implementation = documentationImplementation as typeof documentationImplementation & Story629Implementation;


const requirePathValidator = (): NonNullable<Story629Implementation['assertConsumerDocumentationNonCodingPath']> => {
  expect(
    implementation.assertConsumerDocumentationNonCodingPath,
    'Story 6.29 must validate the manifest-owned exhaustive path classification',
  ).toBeTypeOf('function');
  if (implementation.assertConsumerDocumentationNonCodingPath === undefined) {
    throw new Error('Story 6.29 non-coding path validator is absent.');
  }
  return implementation.assertConsumerDocumentationNonCodingPath;
};

const mutateEntry = (
  id: string,
  mutate: (entry: Record<string, unknown>) => void,
): readonly Story629ManifestEntry[] => manifest.map(entry => {
  const copy = structuredClone(entry) as unknown as Record<string, unknown>;
  if (entry.id === id) mutate(copy);
  return copy as unknown as Story629ManifestEntry;
});

const expectRejectedFor = (entries: readonly Story629ManifestEntry[], id: string): void => {
  expect(() => requirePathValidator()(entries)).toThrow(new RegExp(id, 'i'));
};


describe('Story 6.29 manifest-owned non-coding reading path (ATDD)', () => {

  test('[P0] rejects duplicate and gapped steps, an unknown member, and a missing classification with its entry identity', () => {
    expectRejectedFor(mutateEntry('install-and-distribution', entry => {
      entry.nonCodingPath = { status: 'included', step: 1 };
    }), 'install-and-distribution');
    expectRejectedFor(mutateEntry('designer-profile-contract', entry => {
      entry.nonCodingPath = { status: 'included', step: 5 };
    }), 'designer-profile-contract');
    expectRejectedFor(mutateEntry('overview', entry => {
      entry.id = 'unknown-reading-path-document';
    }), 'unknown-reading-path-document');
    expectRejectedFor(mutateEntry('overview', entry => {
      delete entry.nonCodingPath;
    }), 'overview');
  });
});

