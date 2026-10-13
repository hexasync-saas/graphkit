import {
  consumerDocumentationBundle,
  validateConsumerTerminology,
} from '../index.js';
import { expect, test } from 'vitest';

test('rejects an injected term variant with its document and one-based line', () => {
  const canonical = consumerDocumentationBundle.find(document =>
    document.id !== 'glossary' && /\[(`?)semantic token\1\]\(bwd:\/\/docs\/glossary#semantic-token\s+"/i.test(document.content));
  if (!canonical) throw new Error('Missing semantic token glossary usage.');
  const variantContent = canonical.content.replace(
    /\[(`?)semantic token\1\](\(bwd:\/\/docs\/glossary#semantic-token\s+"[^"]+"\))/i,
    '[$1semantic-token$1]$2',
  );
  const variantIndex = variantContent.indexOf('semantic-token');
  const mutated = consumerDocumentationBundle.map(document =>
    document.id === canonical.id ? { ...document, content: variantContent } : document);
  const result = validateConsumerTerminology(mutated);

  expect(result.ok).toBe(false);
  expect(result.diagnostics).toContainEqual(expect.objectContaining({
    documentId: canonical.id,
    uri: canonical.uri,
    line: variantContent.slice(0, variantIndex).split('\n').length,
  }));
});
