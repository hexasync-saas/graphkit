import { compileTopicDocuments } from './compileTopicDocuments.js';
import type { Guidelines, JsonValue, TopicDocument } from './contracts.js';

const canonicalJson = (value: JsonValue | readonly TopicDocument[]): string => JSON.stringify(value);

const hashUtf8 = (value: string): string => {
  let hash = 0x811c9dc5;
  for (const byte of new TextEncoder().encode(value)) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return `fnv1a32:${hash.toString(16).padStart(8, '0')}`;
};

export const canonicalTopicDocumentJson = (
  documents: readonly TopicDocument[],
): string => canonicalJson(compileTopicDocuments(documents));

const hashNormalizedDocuments = (
  documents: readonly TopicDocument[],
  content: string,
): string => hashUtf8(`${canonicalJson(documents)}\n${content}`);

/**
 * The canonical integrity marker, over the IR **and the published Markdown**.
 *
 * ⛔ It used to hash the normalized IR alone, which made it blind to the half of the artefact
 * readers actually receive: every heading, every fence and every ordering decision in
 * `renderGuidelinesContent` could change the published bytes while the hash stayed identical. That
 * hash is the release-gate marker carried on `bwd://guidelines`, `bwd://catalog/documentation` and
 * `bwd://examples/profiles`, so a client comparing it would have concluded "same documentation"
 * about a document that had been re-rendered end to end. Both inputs are covered now, separated by
 * a byte that cannot occur in the JSON prefix's own framing, so neither can be re-partitioned into
 * the other.
 *
 * The IR stays in the hash rather than being replaced by the Markdown: a semantic change the
 * renderer happens not to project (a field the projection omits today) must still move the marker.
 */
export const canonicalTopicDocumentHash = (
  documents: readonly TopicDocument[],
): string => {
  const normalizedDocuments = compileTopicDocuments(documents);
  return hashNormalizedDocuments(normalizedDocuments, renderGuidelinesContent(normalizedDocuments));
};

const renderJson = (value: JsonValue): string => JSON.stringify(value, null, 2);
const renderMarkdownTableCell = (value: string, code = false): string => {
  const escaped = value
    .replace(/&/gu, '&amp;')
    .replace(/</gu, '&lt;')
    .replace(/>/gu, '&gt;')
    .replace(/\|/gu, '&#124;')
    .replace(/\r\n?|\n/gu, '<br>');
  return code ? `<code>${escaped}</code>` : escaped;
};


/** The published Markdown projection. Pure over already-compiled documents. */
export const renderGuidelinesContent = (
  normalizedDocuments: readonly TopicDocument[],
): string => {
  const lines: string[] = [
    '# Workflow Designer Guidelines',
    '',
    'Generated from canonical typed TopicDocument records. Edit the records, not this projection.',
    '',
  ];

  for (const document of normalizedDocuments) {
    lines.push(
      `## ${document.id}`,
      '',
      `Topic version: \`${document.version}\``,
      '',
      '### Fields',
      '',
    );
    for (const field of document.fields) {
      lines.push(
        `#### \`${field.path}\``,
        '',
        field.meaning,
        '',
        'Default:',
        '',
        '```json',
        renderJson(field.defaultValue),
        '```',
        '',
        'Examples:',
        '',
      );
      for (const example of field.examples) {
        lines.push('```json', renderJson(example), '```', '');
      }
    }
    if (document.authoringVocabulary.length > 0) {
      lines.push(
        `### Authoring vocabulary (${document.authoringVocabulary.length} entries)`,
        '',
        '| Vocabulary | Key | Value type | Description |',
        '| --- | --- | --- | --- |',
      );
      for (const entry of document.authoringVocabulary) {
        lines.push(
          `| ${renderMarkdownTableCell(entry.vocabulary)} `
          + `| ${renderMarkdownTableCell(entry.key, true)} `
          + `| ${renderMarkdownTableCell(entry.valueType)} `
          + `| ${renderMarkdownTableCell(entry.description)} |`,
        );
      }
      lines.push('');
    }
    lines.push('### Related diagnostics', '');
    for (const code of document.relatedDiagnosticCodes) {
      lines.push(`- \`${code}\``);
    }
    lines.push('', '### Related topics', '');
    for (const topicId of document.relatedTopicIds) {
      lines.push(`- \`${topicId}\``);
    }
    lines.push('');
  }

  return `${lines.join('\n')}\n`;
};

export const renderGuidelines = (
  documents: readonly TopicDocument[],
): Guidelines => {
  const normalizedDocuments = compileTopicDocuments(documents);
  const content = renderGuidelinesContent(normalizedDocuments);
  return Object.freeze({
    topicDocuments: normalizedDocuments,
    canonicalHash: hashNormalizedDocuments(normalizedDocuments, content),
    content,
  });
};
