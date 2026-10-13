import { describe, expect, test } from 'vitest';
import { consumerDocumentationBundle, consumerDocumentationManifest } from '../index.js';

describe('consumer package reference navigation', () => {
  test('every linked consumer document can be resolved by its published URI', () => {
    const reference = consumerDocumentationBundle.find(document => document.id === 'package-selection-reference');
    if (!reference) throw new Error('Missing package-selection-reference');
    const manifestUris = new Set(consumerDocumentationManifest.map(entry => entry.uri));
    for (const link of reference.content.matchAll(/\]\((bwd:\/\/[^)\s]+)/gu)) {
      const baseUri = link[1]!.split('#', 1)[0]!;
      expect(manifestUris.has(baseUri), `unresolvable consumer-document link ${link[1]}`).toBe(true);
      expect(consumerDocumentationBundle.some(document => document.uri === baseUri), baseUri).toBe(true);
    }
  });
});
