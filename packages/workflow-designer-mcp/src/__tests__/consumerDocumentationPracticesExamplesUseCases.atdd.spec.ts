import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import {
  canonicalProfileExamples,
  consumerDocumentationBundle,
  consumerDocumentationIndex,
} from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import { workflowDesignerMcpContract } from '../index.js';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from '../knowledgeBase.generated.js';
import { createWorkflowDesignerMcpServer } from '../server.js';
import { buildDesignerAddressableSurface } from '../../../../scripts/lib/designerKnowledgeGraph.mjs';

const INDEX_URI = 'bwd://index';
const GLOSSARY_URI = 'bwd://docs/glossary';

const NEW_DOCUMENTS = Object.freeze([
  {
    id: 'best-practices',
    title: 'Workflow Designer best practices',
    documentClass: 'best-practice',
    addressableCategory: 'Best-practice documents',
    consumerHeading: 'Best-practice documents',
  },
  {
    id: 'examples',
    title: 'Workflow Designer examples',
    documentClass: 'example-document',
    addressableCategory: 'Published consumer documents',
    consumerHeading: 'Example documents',
  },
  {
    id: 'use-cases',
    title: 'Workflow Designer use cases',
    documentClass: 'use-case',
    addressableCategory: 'Use-case documents',
    consumerHeading: 'Use-case documents',
  },
] as const);
type NewDocumentId = (typeof NEW_DOCUMENTS)[number]['id'];
const NEW_URIS: Readonly<Record<string, true>> = Object.freeze({
  'bwd://docs/best-practices': true,
  'bwd://docs/examples': true,
  'bwd://docs/use-cases': true,
});

type CatalogueSpec = Readonly<{
  heading: string;
  columns: readonly string[];
  identifierColumn: string;
  identifierIsCode: boolean;
}>;
const CATALOGUES: Readonly<Record<NewDocumentId, readonly CatalogueSpec[]>> = Object.freeze({
  'best-practices': [{
    heading: '## Practices',
    columns: ['Practice', 'Applies to', 'Defined in', 'Why'],
    identifierColumn: 'Applies to',
    identifierIsCode: true,
  }],
  examples: [{
    heading: '## Validated profile examples',
    columns: ['ID', 'Title', 'Document', 'Topics', 'Prompt recipes'],
    identifierColumn: 'ID',
    identifierIsCode: true,
  }, {
    heading: '## Complete mount examples',
    columns: ['Example', 'Document'],
    identifierColumn: 'Example',
    identifierIsCode: false,
  }],
  'use-cases': [{
    heading: '## Use cases',
    columns: ['Use case', 'Goal', 'Start here', 'Uses', 'Related examples', 'Current limitation'],
    identifierColumn: 'Uses',
    identifierIsCode: true,
  }],
});


// ---------------------------------------------------------------------------------------------
// Markdown helpers (test-local; no production parser is involved)
// ---------------------------------------------------------------------------------------------

const ANY_MARKDOWN_LINK = /\[((?:[^[\]]|\[[^\]]*\])*)\]\(\s*([^\s)]+)(?:\s+"[^"]*")?\s*\)/gu;
const bwdLinks = (text: string): readonly string[] => [...text.matchAll(ANY_MARKDOWN_LINK)]
  .map(match => match[2]!)
  .filter(target => target.startsWith('bwd://'));
const baseUri = (uri: string): string => uri.split('#', 1)[0]!;
const codeSpans = (text: string): readonly string[] => [...text.matchAll(/`([^`\n]+)`/gu)]
  .map(match => match[1]!.trim());
const plainText = (text: string): string => text
  .replace(ANY_MARKDOWN_LINK, '$1')
  .replaceAll('`', '')
  .replace(/\s+/gu, ' ')
  .trim();
const isBlankCell = (text: string): boolean => /^(?:|—|-|–|n\/a|none)$/iu.test(plainText(text));

const splitRow = (line: string): readonly string[] => line
  .trim()
  .replace(/^\|/u, '')
  .replace(/\|$/u, '')
  .split(/(?<!\\)\|/u)
  .map(cell => cell.trim());

type CatalogueRow = Readonly<{ line: number; text: string; cells: Readonly<Record<string, string>> }>;

const catalogueTable = (content: string, spec: CatalogueSpec): readonly CatalogueRow[] => {
  const lines = content.split('\n');
  const headingIndex = lines.findIndex(line => line.trim() === spec.heading);
  if (headingIndex < 0) throw new Error(`Missing catalogue heading "${spec.heading}".`);
  const level = /^#+/u.exec(spec.heading)![0].length;
  const sectionEndOffset = lines.slice(headingIndex + 1)
    .findIndex(line => new RegExp(`^#{1,${level}}\\s`, 'u').test(line));
  const sectionEnd = sectionEndOffset < 0 ? lines.length : headingIndex + 1 + sectionEndOffset;
  const headerIndex = lines.findIndex((line, index) =>
    index > headingIndex && index < sectionEnd && line.trim().startsWith('|'));
  if (headerIndex < 0 || !/^\|(?:\s*:?-+:?\s*\|)+$/u.test(lines[headerIndex + 1]?.trim() ?? '')) {
    throw new Error(`Missing Markdown table beneath "${spec.heading}".`);
  }
  const headers = splitRow(lines[headerIndex]!);
  if (JSON.stringify(headers) !== JSON.stringify(spec.columns)) {
    throw new Error(
      `Table beneath "${spec.heading}" must have columns ${JSON.stringify(spec.columns)}; found ${JSON.stringify(headers)}.`,
    );
  }
  const rows: CatalogueRow[] = [];
  for (let index = headerIndex + 2; index < sectionEnd && lines[index]!.trim().startsWith('|'); index += 1) {
    const values = splitRow(lines[index]!);
    if (values.length !== headers.length) {
      throw new Error(`Row on line ${index + 1} beneath "${spec.heading}" has ${values.length} cells.`);
    }
    rows.push({
      line: index + 1,
      text: lines[index]!,
      cells: Object.fromEntries(headers.map((header, cellIndex) => [header, values[cellIndex]!])),
    });
  }
  if (rows.length === 0) throw new Error(`Table beneath "${spec.heading}" has no rows.`);
  return rows;
};

type FencedBlock = Readonly<{ openLine: number; closeLine: number; info: string; body: string; section: string }>;
const fencedBlocks = (content: string): readonly FencedBlock[] => {
  const lines = content.split('\n');
  const blocks: FencedBlock[] = [];
  let section = '';
  let open: { marker: string; line: number; info: string } | undefined;
  for (const [index, line] of lines.entries()) {
    if (open) {
      const trimmed = line.trim();
      if (trimmed.startsWith(open.marker) && /^(`{3,}|~{3,})$/u.test(trimmed)) {
        blocks.push({
          openLine: open.line,
          closeLine: index + 1,
          info: open.info,
          body: lines.slice(open.line, index).join('\n'),
          section,
        });
        open = undefined;
      }
      continue;
    }
    const fence = /^\s*(`{3,}|~{3,})\s*([^`\s]*)/u.exec(line);
    if (fence) {
      open = { marker: fence[1]!, line: index + 1, info: fence[2] ?? '' };
      continue;
    }
    if (/^##\s/u.test(line)) section = line.trim();
  }
  return blocks;
};

const documentContent = (id: NewDocumentId): string => {
  const document = consumerDocumentationBundle.find(candidate => candidate.id === id);
  if (document === undefined) throw new Error(`Missing consumer document bwd://docs/${id}.`);
  return document.content;
};

/** Links that can define an identifier: not glossary first-use links and not the new documents themselves. */
const definingLinks = (text: string): readonly string[] => bwdLinks(text)
  .map(baseUri)
  .filter(uri => uri !== GLOSSARY_URI && !Object.hasOwn(NEW_URIS, uri));

const indexSection = (text: string, headingPattern: RegExp): string => {
  const lines = text.split('\n');
  const start = lines.findIndex(line => headingPattern.test(line));
  if (start < 0) throw new Error(`bwd://index lacks a section matching ${headingPattern}.`);
  const level = /^#+/u.exec(lines[start]!)![0].length;
  const endOffset = lines.slice(start + 1)
    .findIndex(line => new RegExp(`^#{1,${level}}\\s`, 'u').test(line));
  return lines.slice(start, endOffset < 0 ? lines.length : start + 1 + endOffset).join('\n');
};

const categoryBlock = (section: string, heading: string): Readonly<{ text: string }> => {
  const escaped = heading.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
  const block = indexSection(section, new RegExp(`^### ${escaped} \\(\\d+\\)$`, 'u'));
  return { text: block };
};


const connectClient = async () => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'story-7-12-practices-examples-use-cases', version: '0.0.0' });
  const server = createWorkflowDesignerMcpServer();
  await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
  return { client, server };
};

describe('Story 7.12 best practices, examples, and use cases as documents (ATDD)', () => {

  test('[P0] lists and serves each document through the real handler as one Markdown part equal to the bundle', async () => {
    const { client, server } = await connectClient();
    try {
      const listed = (await client.listResources()).resources;
      for (const { id } of NEW_DOCUMENTS) {
        const uri = `bwd://docs/${id}`;
        expect(listed.filter(resource => resource.uri === uri), uri).toEqual([
          expect.objectContaining({ uri, mimeType: 'text/markdown' }),
        ]);
        const content = documentContent(id);
        expect(WORKFLOW_DESIGNER_KNOWLEDGE_BASE.filter(document => document.uri === uri)
          .map(document => document.text), uri).toEqual([content]);
        expect((await client.readResource({ uri })).contents, uri).toEqual([{
          uri,
          mimeType: 'text/markdown',
          text: content,
        }]);
        expect(Buffer.byteLength(content, 'utf8'), uri).toBeLessThan(1_048_576);
      }

      for (const uri of [
        'bwd://docs/examples#x',
        'bwd://docs/examples?view=1',
        'bwd://docs/Examples',
        'bwd://docs/examples/',
      ]) {
        await expect(client.readResource({ uri }), uri).rejects.toMatchObject({ code: -32602 });
      }
      expect((await client.readResource({ uri: 'bwd://docs/examples' })).contents).toHaveLength(1);
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });

  test('[P0] bwd://index lists each document in its addressable and consumer categories', async () => {
    const { client, server } = await connectClient();
    let indexText = '';
    try {
      const part = (await client.readResource({ uri: INDEX_URI })).contents[0];
      if (part === undefined || !('text' in part)) throw new Error('bwd://index was not returned as text.');
      indexText = part.text;
    } finally {
      await Promise.all([client.close(), server.close()]);
    }

    const surface = indexSection(indexText, /^## Complete addressable surface \(\d+\)$/u);
    const consumer = indexSection(indexText, /^## Consumer documentation \(\d+\)$/u);

    for (const expected of NEW_DOCUMENTS) {
      const locator = `\`bwd://docs/${expected.id}\``;
      expect(categoryBlock(surface, expected.addressableCategory).text, expected.id).toContain(locator);
      expect(categoryBlock(consumer, expected.consumerHeading).text, expected.id).toContain(locator);
    }

  });

  test('[P0] every catalogue row names an identifier and links a resolving defining document', () => {
    const resolvable = new Set(
      buildDesignerAddressableSurface(workflowDesignerMcpContract, consumerDocumentationIndex)
        .map(row => row.uri),
    );
    const knowledgeTextByUri = new Map(WORKFLOW_DESIGNER_KNOWLEDGE_BASE.map(document => [document.uri, document.text]));
    for (const { id } of NEW_DOCUMENTS) {
      const content = documentContent(id);
      const unresolved = bwdLinks(content).filter(uri => !resolvable.has(baseUri(uri)));
      expect(unresolved, `${id} unresolved bwd:// links`).toEqual([]);

      for (const spec of CATALOGUES[id]) {
        for (const row of catalogueTable(content, spec)) {
          const where = `${id} ${spec.heading} line ${row.line}`;
          const identifier = row.cells[spec.identifierColumn]!;
          expect(isBlankCell(identifier), `${where} identifier`).toBe(false);
          if (spec.identifierIsCode) expect(codeSpans(identifier).length, `${where} identifier code`).toBeGreaterThan(0);
          const links = definingLinks(row.text);
          expect(links.length, `${where} defining link`).toBeGreaterThan(0);
          expect(links.filter(uri => !resolvable.has(uri)), `${where} resolving links`).toEqual([]);
          if (spec.identifierIsCode) {
            // Each named identifier is itself linked or appears in a document the row links.
            const selfLinked = new Set([...identifier.matchAll(ANY_MARKDOWN_LINK)]
              .filter(match => match[2]!.startsWith('bwd://'))
              .flatMap(match => codeSpans(match[1]!)));
            const linkedTexts = links.map(uri => knowledgeTextByUri.get(uri) ?? '');
            expect(codeSpans(identifier).filter(code =>
              !selfLinked.has(code) && !linkedTexts.some(text => text.includes(code))), `${where} undefined identifiers`)
              .toEqual([]);
          }
        }
      }
    }
  });


  test('[P0] the Examples retrieval snippet executes successfully through tools/call', async () => {
    const content = documentContent('examples');
    const blocks = fencedBlocks(content);
    const snippet = blocks[0]!;
    const params = JSON.parse(snippet.body) as Readonly<{
      name: string;
      arguments: Readonly<{ exampleId: string }>;
    }>;

    const { client, server } = await connectClient();
    try {
      const response = await client.callTool(params) as CallToolResult;
      expect(response.isError ?? false).toBe(false);
      const part = response.content[0];
      if (part === undefined || part.type !== 'text') throw new Error('bwd_generate_example returned no text.');
      expect(JSON.parse(part.text).data)
        .toEqual(canonicalProfileExamples.find(example => example.id === params.arguments.exampleId));
    } finally {
      await Promise.all([client.close(), server.close()]);
    }
  });

});
