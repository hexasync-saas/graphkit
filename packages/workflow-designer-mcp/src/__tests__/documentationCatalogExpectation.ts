import { canonicalDocumentationIndex, canonicalGuidelines } from '@beehexa/workflow-designer-docs';
import {
  WORKFLOW_DESIGNER_DOCUMENTATION_ENTRY_URI_TEMPLATE,
  workflowDesignerDocumentationEntryUri,
} from '../index.js';

type Entry = (typeof canonicalDocumentationIndex)[number];

/**
 * Independent re-derivation of the NFR31 documentation catalog partition from the docs authority:
 * one fragment per `{topicId, kind, key}` holding every entry filed under it, in authority order.
 */
export const expectedDocumentationFragments = (): ReadonlyMap<string, readonly Entry[]> => {
  const fragments = new Map<string, Entry[]>();
  for (const entry of canonicalDocumentationIndex) {
    const uri = workflowDesignerDocumentationEntryUri(entry);
    fragments.set(uri, [...(fragments.get(uri) ?? []), entry]);
  }
  return fragments;
};

export const expectedDocumentationCatalogBody = (): string => JSON.stringify({
  schemaVersion: 2,
  canonicalHash: canonicalGuidelines.canonicalHash,
  entryCount: canonicalDocumentationIndex.length,
  identityCount: expectedDocumentationFragments().size,
  entryUriTemplate: WORKFLOW_DESIGNER_DOCUMENTATION_ENTRY_URI_TEMPLATE,
  entries: [...expectedDocumentationFragments()].map(([uri, entries]) => ({
    topicId: entries[0]!.topicId,
    kind: entries[0]!.kind,
    key: entries[0]!.key,
    fieldPaths: entries.flatMap(entry => entry.fieldPath == null ? [] : [entry.fieldPath]),
    uri,
  })),
});

export const expectedDocumentationFragmentBody = (uri: string): string | undefined => {
  const entries = expectedDocumentationFragments().get(uri);
  return entries === undefined
    ? undefined
    : JSON.stringify({
      schemaVersion: 1,
      canonicalHash: canonicalGuidelines.canonicalHash,
      topicId: entries[0]!.topicId,
      kind: entries[0]!.kind,
      key: entries[0]!.key,
      entries,
    });
};
