import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  utimesSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import {
  DESIGNER_PROFILE_JSON_SCHEMA,
} from '@beehexa/workflow-designer-profile';
import * as documentation from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';
import {
  expectedDocumentationCatalogBody,
  expectedDocumentationFragmentBody,
  expectedDocumentationFragments,
} from './documentationCatalogExpectation.js';
import {
  workflowDesignerMcpContract,
  WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES,
} from '../index.js';
import { WORKFLOW_DESIGNER_KNOWLEDGE_BASE } from '../knowledgeBase.generated.js';
import { createWorkflowDesignerMcpServer } from '../server.js';
// The generator's own projection, shared with the build scripts (typed by its `.d.mts` sibling).
import * as designerKnowledgeGraph from '../../../../scripts/lib/designerKnowledgeGraph.mjs';
import {
  buildDesignerAddressableSurface,
  buildDesignerKnowledgeDocuments,
  compareUnicodeCodePoints,
  renderDesignerKnowledgeBundleModule,
  type DesignerKnowledgeDocument,
} from '../../../../scripts/lib/designerKnowledgeGraph.mjs';

const {
  canonicalDiagnosticCatalog,
  canonicalDiagnosticCatalogVersion,
  canonicalGuidelines,
  canonicalProfileExamples,
  consumerDocumentationBundle,
  consumerDocumentationManifest,
  renderCanonicalExplanation,
} = documentation;

const INDEX_URI = 'bwd://index';


const KNOWLEDGE_BUNDLE_RELATIVE_PATH =
  'packages/workflow-designer-mcp/src/knowledgeBase.generated.ts';
const KNOWLEDGE_INVENTORY_RELATIVE_PATH =
  'packages/workflow-designer-mcp/evidence/designer-knowledge-inventory.json';
const bundleGeneratorPath = fileURLToPath(
  new URL('../../../../tools/bundle-designer-knowledge.mjs', import.meta.url),
);
const surveyGeneratorPath = fileURLToPath(
  new URL('../../../../scripts/build-designer-knowledge-survey.mjs', import.meta.url),
);
const contractCheckPath = fileURLToPath(
  new URL('../../../../scripts/check-designer-knowledge-contract.mjs', import.meta.url),
);

type Story72KnowledgeDocument = DesignerKnowledgeDocument & Readonly<{
  contentHash?: string;
}>;
type Story74GraphValidator = (
  documents: readonly DesignerKnowledgeDocument[],
) => void;

const story74GraphValidator = (
  designerKnowledgeGraph as typeof designerKnowledgeGraph & Readonly<{
    validateDesignerKnowledgeGraph?: Story74GraphValidator;
  }>
).validateDesignerKnowledgeGraph;

const requireStory74GraphValidator = (): Story74GraphValidator => {
  expect(
    story74GraphValidator,
    'Story 7.4 must export one shared validateDesignerKnowledgeGraph authority',
  ).toBeTypeOf('function');
  if (story74GraphValidator === undefined) {
    throw new TypeError('validateDesignerKnowledgeGraph is not exported.');
  }
  return story74GraphValidator;
};

const story74GraphFailure = (
  documents: readonly DesignerKnowledgeDocument[],
): string => {
  try {
    requireStory74GraphValidator()(documents);
  } catch (error) {
    if (error instanceof Error) return error.message;
    throw error;
  }
  throw new Error('Expected the Story 7.4 graph validator to reject the fixture.');
};

const story74Document = (
  uri: string,
  options: Readonly<{
    text?: string;
    outboundLinks?: readonly string[];
  }> = {},
): DesignerKnowledgeDocument => {
  const text = options.text ?? `# ${uri}\n`;
  return {
    uri,
    slug: uri.replace(/^bwd:\/\//u, '').replaceAll('/', '-'),
    title: uri,
    text,
    contentHash: sha256IdentityOfUtf8(text),
    outboundLinks: options.outboundLinks ?? [],
  };
};
type Story72Inventory = Readonly<{
  schemaVersion?: number;
  bundle?: Readonly<{ sha256?: string }>;
  artifacts?: readonly Readonly<{ uri?: string; contentHash?: string }>[];
}>;

const story72KnowledgeInput = (
  overrides: Partial<Story625KnowledgeInput> = {},
): Story625KnowledgeInput => ({
  contract: workflowDesignerMcpContract,
  promptRecipes: WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES,
  renderCanonicalExplanation,
  consumerDocumentationBundle,
  consumerDocumentationManifest,
  consumerDocumentationIndex: requireConsumerIndex(),
  ...overrides,
} as Story625KnowledgeInput);

const story72Documents = (
  overrides: Partial<Story625KnowledgeInput> = {},
): readonly Story72KnowledgeDocument[] =>
  buildDesignerKnowledgeDocuments(story72KnowledgeInput(overrides)) as readonly Story72KnowledgeDocument[];

const sha256IdentityOfUtf8 = (text: string): string =>
  `sha256:${createHash('sha256').update(Buffer.from(text, 'utf8')).digest('hex')}`;

const story74BundleDocuments = (
  bundleText: string,
): readonly DesignerKnowledgeDocument[] => {
  const declarationStart = bundleText.indexOf(
    'export const WORKFLOW_DESIGNER_KNOWLEDGE_BASE',
  );
  const jsonStart = bundleText.indexOf(' = ', declarationStart) + 3;
  const jsonEnd = bundleText.indexOf(' as const;', jsonStart);
  if (declarationStart < 0 || jsonStart < 3 || jsonEnd < 0) {
    throw new SyntaxError('Generated knowledge array declaration is absent.');
  }
  return JSON.parse(bundleText.slice(jsonStart, jsonEnd)) as readonly DesignerKnowledgeDocument[];
};

const story74WriteFixtureBundle = (
  bundle: string,
  inventoryPathname: string,
  documents: readonly DesignerKnowledgeDocument[],
): Readonly<{ bundleBytes: Buffer; inventoryBytes: Buffer }> => {
  const bundleBytes = Buffer.from(renderDesignerKnowledgeBundleModule(documents), 'utf8');
  const inventory = JSON.parse(readFileSync(inventoryPathname, 'utf8')) as {
    bundle: { sha256: string };
  };
  inventory.bundle.sha256 = createHash('sha256').update(bundleBytes).digest('hex');
  const inventoryBytes = Buffer.from(`${JSON.stringify(inventory, null, 2)}\n`, 'utf8');
  writeFileSync(bundle, bundleBytes);
  writeFileSync(inventoryPathname, inventoryBytes);
  return { bundleBytes, inventoryBytes };
};

const cliFixtureModule = (
  permuted: boolean,
  contract: typeof workflowDesignerMcpContract = workflowDesignerMcpContract,
): string => {
  const fixture = JSON.stringify({
    workflowDesignerMcpContract: contract,
    promptRecipes: WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES,
    consumerDocumentationBundle,
    consumerDocumentationManifest,
    consumerDocumentationIndex: requireConsumerIndex(),
    canonicalExplanations: Object.fromEntries(
      contract.canonicalDocumentation.topicDocuments.map(topic => [
        topic.id,
        renderCanonicalExplanation({ topicId: topic.id }),
      ]),
    ),
  });
  const exports = `
export const WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES = actual.promptRecipes;
export const consumerDocumentationBundle = actual.consumerDocumentationBundle;
export const consumerDocumentationManifest = actual.consumerDocumentationManifest;
export const consumerDocumentationIndex = actual.consumerDocumentationIndex;
export const renderCanonicalExplanation = ({ topicId }) => {
  const text = actual.canonicalExplanations[topicId];
  if (text === undefined) throw new Error(\`Unknown fixture topic: \${topicId}\`);
  return text;
};
`;
  if (!permuted) {
    return `const actual = ${fixture};
export const workflowDesignerMcpContract = actual.workflowDesignerMcpContract;
${exports}`;
  }
  return `
const source = ${fixture};
const reversed = values => [...values].reverse();
const permuteJson = (value, schema, parentKey) => {
  if (Array.isArray(value)) {
    const items = value.map(item => permuteJson(item, schema, undefined));
    return schema && (parentKey === 'required' || parentKey === 'enum')
      ? reversed(items)
      : items;
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(reversed(Object.entries(value)).map(([key, item]) => [
      key,
      permuteJson(item, schema, key),
    ]));
  }
  return value;
};
const actual = {
  ...source,
  workflowDesignerMcpContract: {
    ...source.workflowDesignerMcpContract,
    resources: reversed(source.workflowDesignerMcpContract.resources),
    tools: reversed(source.workflowDesignerMcpContract.tools).map(tool => ({
      ...tool,
      inputSchema: permuteJson(tool.inputSchema, true, undefined),
    })),
    prompts: reversed(source.workflowDesignerMcpContract.prompts).map(prompt => ({
      ...prompt,
      ...(prompt.arguments === undefined ? {} : { arguments: reversed(prompt.arguments) }),
    })),
    canonicalDocumentation: {
      ...source.workflowDesignerMcpContract.canonicalDocumentation,
      topicDocuments: reversed(source.workflowDesignerMcpContract.canonicalDocumentation.topicDocuments)
        .map(topic => ({ ...topic, relatedTopicIds: reversed(topic.relatedTopicIds) })),
      profileExamples: reversed(source.workflowDesignerMcpContract.canonicalDocumentation.profileExamples)
        .map(example => ({
          ...example,
          topicIds: reversed(example.topicIds),
          relatedDiagnosticCodes: reversed(example.relatedDiagnosticCodes),
          schemaPaths: reversed(example.schemaPaths),
          source: permuteJson(example.source, false, undefined),
        })),
      lookupEntries: reversed(
        source.workflowDesignerMcpContract.canonicalDocumentation.lookupEntries,
      ),
    },
  },
  promptRecipes: Object.fromEntries(
    reversed(Object.entries(source.promptRecipes)).map(([name, recipe]) => [
      name,
      { ...recipe, exampleIds: reversed(recipe.exampleIds), topicIds: reversed(recipe.topicIds) },
    ]),
  ),
  consumerDocumentationBundle: reversed(source.consumerDocumentationBundle),
  consumerDocumentationManifest: reversed(source.consumerDocumentationManifest).map(entry => ({
    ...entry,
    relatedTopicIds: reversed(entry.relatedTopicIds),
  })),
  consumerDocumentationIndex: reversed(source.consumerDocumentationIndex),
};
export const workflowDesignerMcpContract = actual.workflowDesignerMcpContract;
${exports}`;
};

const makeKnowledgeCliFixture = (permuted: boolean): Readonly<{
  root: string;
  distEntry: string;
  bundle: string;
  inventory: string;
}> => {
  const root = mkdtempSync(join(tmpdir(), permuted
    ? 'designer-knowledge-permuted-host-'
    : 'designer-knowledge-baseline-host-'));
  const distEntry = resolve(root, 'packages/workflow-designer-mcp/dist/index.js');
  const bundle = resolve(root, KNOWLEDGE_BUNDLE_RELATIVE_PATH);
  const inventory = resolve(root, KNOWLEDGE_INVENTORY_RELATIVE_PATH);
  for (const path of [distEntry, bundle, inventory]) mkdirSync(dirname(path), { recursive: true });
  writeFileSync(resolve(root, 'package.json'), '{"type":"module"}\n');
  writeFileSync(distEntry, cliFixtureModule(permuted));
  return { root, distEntry, bundle, inventory };
};

const runKnowledgeCli = (
  root: string,
  script: string,
  args: readonly string[] = [],
  environment: Readonly<Record<string, string>> = {},
) => spawnSync(process.execPath, [script, ...args], {
  cwd: root,
  encoding: 'utf8',
  env: { ...process.env, ...environment },
  timeout: 30_000,
});

type ConsumerDocumentationIndexEntry = Readonly<{
  id: string;
  documentClass:
    | 'chapter'
    | 'generated-reference'
    | 'package-readme'
    | 'example-document'
    | 'best-practice'
    | 'use-case';
  title: string;
  owningArtifact: string | null;
  locatorKind: 'mcp-uri' | 'artifact-relative';
  locator: string;
}>;
type Story625DocumentationApi = Readonly<{
  consumerDocumentationIndex?: readonly ConsumerDocumentationIndexEntry[];
}>;
type Story625KnowledgeInput = Parameters<typeof buildDesignerKnowledgeDocuments>[0] & Readonly<{
  consumerDocumentationIndex: readonly ConsumerDocumentationIndexEntry[];
}>;
type Story629ManifestEntry = (typeof consumerDocumentationManifest)[number] & Readonly<{
  nonCodingPath?: Readonly<
    { status: 'included'; step: number }
    | { status: 'outside' }
  >;
}>;

const story625Api = documentation as typeof documentation & Story625DocumentationApi;
const requireConsumerIndex = (): readonly ConsumerDocumentationIndexEntry[] => {
  expect(
    story625Api.consumerDocumentationIndex,
    'Story 6.25 must publish the docs-owned consumer navigation registry',
  ).toBeDefined();
  return story625Api.consumerDocumentationIndex ?? [];
};
const buildKnowledgeDocuments = (
  consumerDocumentationIndex = requireConsumerIndex(),
) => buildDesignerKnowledgeDocuments({
  contract: workflowDesignerMcpContract,
  promptRecipes: WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES,
  renderCanonicalExplanation,
  consumerDocumentationBundle,
  consumerDocumentationManifest,
  consumerDocumentationIndex,
} as Story625KnowledgeInput);
const consumerDocumentationSection = (indexText: string): string => {
  const start = indexText.search(/^## Consumer documentation \(\d+\)$/m);
  if (start < 0) throw new Error('Story 6.25 consumer documentation projection is absent from bwd://index.');
  const rest = indexText.slice(start);
  const nextSection = rest.slice(1).search(/^## /m);
  return nextSection < 0 ? rest : rest.slice(0, nextSection + 1);
};
const nonCodingReadingPathSection = (indexText: string): string => {
  const start = indexText.search(/^## Non-coding reading path\b.*$/m);
  if (start < 0) throw new Error('Story 6.29 non-coding reading path is absent from bwd://index.');
  const rest = indexText.slice(start);
  const nextSection = rest.slice(1).search(/^## /m);
  return nextSection < 0 ? rest : rest.slice(0, nextSection + 1);
};


const escapedConsumerCell = (value: string): string => value
  .replaceAll('&', '&amp;')
  .replaceAll('\\', '&#92;')
  .replaceAll('|', '&#124;')
  .replaceAll('`', '&#96;')
  .replace(/\r\n|\r|\n/g, '<br>');
const expectedConsumerRow = (row: ConsumerDocumentationIndexEntry): string => [
  `| \`${escapedConsumerCell(row.id)}\``,
  escapedConsumerCell(row.title),
  row.owningArtifact === null ? '—' : `\`${escapedConsumerCell(row.owningArtifact)}\``,
  `\`${escapedConsumerCell(row.locatorKind)}\``,
  `\`${escapedConsumerCell(row.locator)}\` |`,
].join(' | ');

const ADDRESSABLE_SURFACE_CATEGORIES = [
  'Index',
  'Published consumer documents',
  'Resources',
  'Tools',
  'Prompts',
  'Canonical topics',
  'Validated examples',
  'Best-practice documents',
  'Use-case documents',
] as const;
type AddressableSurfaceCategory = (typeof ADDRESSABLE_SURFACE_CATEGORIES)[number];
type AddressableSurfaceRow = Readonly<{
  category: AddressableSurfaceCategory;
  uri: string;
  mimeType: string;
  accessPath: string;
}>;
type ParsedAddressableCategory = Readonly<{
  claimedCount: number | undefined;
  rows: readonly AddressableSurfaceRow[];
}>;
type ParsedAddressableSurface = Readonly<{
  claimedTotal: number | undefined;
  categories: Readonly<Record<AddressableSurfaceCategory, ParsedAddressableCategory>>;
}>;


const addressableRowsFromAuthorities = (
  contract: typeof workflowDesignerMcpContract = workflowDesignerMcpContract,
  consumerIndex: readonly ConsumerDocumentationIndexEntry[] = requireConsumerIndex(),
): readonly AddressableSurfaceRow[] => {
  const resourceByUri = new Map(contract.resources.map(resource => [resource.uri, resource]));
  const mcpConsumerEntries = consumerIndex.filter(entry => entry.locatorKind === 'mcp-uri');
  const classifiedConsumerUris = new Set(mcpConsumerEntries.map(entry => entry.locator));
  const rows: AddressableSurfaceRow[] = [];
  const add = (category: AddressableSurfaceCategory, uri: string, mimeType: string): void => {
    rows.push({ category, uri, mimeType, accessPath: 'resources/read' });
  };
  const indexResource = resourceByUri.get(INDEX_URI);
  if (indexResource === undefined) throw new Error(`${INDEX_URI} is absent from the MCP resource contract.`);
  add('Index', INDEX_URI, indexResource.mimeType);
  for (const entry of mcpConsumerEntries) {
    const resource = resourceByUri.get(entry.locator);
    if (resource === undefined) {
      throw new Error(`Published consumer document ${entry.id} has no MCP resource ${entry.locator}.`);
    }
    const category = entry.documentClass === 'best-practice'
      ? 'Best-practice documents'
      : entry.documentClass === 'use-case'
        ? 'Use-case documents'
        : 'Published consumer documents';
    add(category, entry.locator, resource.mimeType);
  }
  for (const resource of contract.resources) {
    if (resource.uri !== INDEX_URI && !classifiedConsumerUris.has(resource.uri)) {
      add('Resources', resource.uri, resource.mimeType);
    }
  }
  for (const tool of contract.tools) add('Tools', `bwd://tool/${tool.name}`, 'text/markdown');
  for (const prompt of contract.prompts) add('Prompts', `bwd://prompt/${prompt.name}`, 'text/markdown');
  for (const topic of contract.canonicalDocumentation.topicDocuments) {
    add('Canonical topics', `bwd://topic/${topic.id}`, 'text/markdown');
  }
  for (const example of contract.canonicalDocumentation.profileExamples) {
    add('Validated examples', `bwd://example/${example.id}`, 'text/markdown');
  }
  return ADDRESSABLE_SURFACE_CATEGORIES.flatMap(category => rows
    .filter(row => row.category === category)
    .sort((left, right) => compareUnicodeCodePoints(left.uri, right.uri)));
};

const markdownCells = (line: string): readonly string[] => line
  .trim()
  .replace(/^\||\|$/gu, '')
  .split('|')
  .map(cell => cell.trim());
const unquoteMarkdownCode = (value: string): string => {
  const match = value.match(/^`([^`]*)`$/u);
  return match?.[1] ?? value;
};
const canonicalJsonSchemaValue = (value: unknown, parentKey?: string): unknown => {
  if (Array.isArray(value)) {
    const items = value.map(item => canonicalJsonSchemaValue(item));
    return parentKey === 'required' || parentKey === 'enum'
      ? items.sort((left, right) =>
        compareUnicodeCodePoints(JSON.stringify(left), JSON.stringify(right)))
      : items;
  }
  if (value !== null && typeof value === 'object') {
    const record = value as Readonly<Record<string, unknown>>;
    return Object.fromEntries(Object.keys(record)
      .sort(compareUnicodeCodePoints)
      .map(key => [key, canonicalJsonSchemaValue(record[key], key)]));
  }
  return value;
};
const parseAddressableSurface = (
  indexText: string,
): ParsedAddressableSurface => {
  const lines = indexText.split('\n');
  const surfaceHeadingPattern = /^## Complete addressable surface \((\d+)\)$/u;
  const surfaceHeadingIndex = lines.findIndex(line => surfaceHeadingPattern.test(line));
  const claimedTotal = surfaceHeadingIndex < 0
    ? undefined
    : Number(lines[surfaceHeadingIndex]!.match(surfaceHeadingPattern)?.[1]);
  const nextTopLevelHeadingOffset = surfaceHeadingIndex < 0
    ? -1
    : lines.slice(surfaceHeadingIndex + 1).findIndex(line => /^## /u.test(line));
  const surfaceEnd = nextTopLevelHeadingOffset < 0
    ? lines.length
    : surfaceHeadingIndex + 1 + nextTopLevelHeadingOffset;
  const surfaceLines = surfaceHeadingIndex < 0
    ? []
    : lines.slice(surfaceHeadingIndex + 1, surfaceEnd);
  const categories = Object.fromEntries(ADDRESSABLE_SURFACE_CATEGORIES.map(category => {
    const escapedCategory = category.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&');
    const headingPattern = new RegExp(`^### ${escapedCategory} \\((\\d+)\\)$`, 'u');
    const headingIndex = surfaceLines.findIndex(line => headingPattern.test(line));
    if (headingIndex < 0) return [category, { claimedCount: undefined, rows: [] }];
    const claimedCount = Number(surfaceLines[headingIndex]!.match(headingPattern)?.[1]);
    const nextHeadingOffset = surfaceLines.slice(headingIndex + 1)
      .findIndex(line => /^### /u.test(line));
    const blockEnd = nextHeadingOffset < 0
      ? surfaceLines.length
      : headingIndex + 1 + nextHeadingOffset;
    const block = surfaceLines.slice(headingIndex + 1, blockEnd);
    const headerIndex = block.findIndex(line => {
      if (!line.startsWith('|')) return false;
      const normalized = markdownCells(line).map(cell => cell.replace(/[\s_-]/gu, '').toLowerCase());
      return normalized.includes('uri') && normalized.includes('mimetype');
    });
    if (headerIndex < 0) return [category, { claimedCount, rows: [] }];
    const headers = markdownCells(block[headerIndex]!)
      .map(cell => cell.replace(/[\s_-]/gu, '').toLowerCase());
    const uriIndex = headers.indexOf('uri');
    const mimeTypeIndex = headers.indexOf('mimetype');
    const accessPathIndex = headers.indexOf('accesspath');
    const parsedRows: AddressableSurfaceRow[] = [];
    for (const line of block.slice(headerIndex + 2)) {
      if (!line.startsWith('|')) break;
      const cells = markdownCells(line);
      parsedRows.push({
        category,
        uri: unquoteMarkdownCode(cells[uriIndex] ?? ''),
        mimeType: unquoteMarkdownCode(cells[mimeTypeIndex] ?? ''),
        accessPath: unquoteMarkdownCode(cells[accessPathIndex] ?? ''),
      });
    }
    return [category, { claimedCount, rows: parsedRows }];
  })) as Readonly<Record<AddressableSurfaceCategory, ParsedAddressableCategory>>;
  return { claimedTotal, categories };
};

const connectClient = async (): Promise<Client> => {
  const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'knowledge-index-spec', version: '0.0.0' });
  await Promise.all([
    createWorkflowDesignerMcpServer().connect(serverTransport),
    client.connect(clientTransport),
  ]);
  return client;
};


describe('bwd://index is the designer MCP catalogue', () => {
  test('the contract advertises bwd://index and every consumer document as sorted resources', async () => {
    const uris = workflowDesignerMcpContract.resources.map(resource => resource.uri);
    expect(uris).toContain(INDEX_URI);

    const client = await connectClient();
    try {
      const listed = await client.listResources();
      expect(listed.resources.map(resource => resource.uri)).toEqual(uris);
      const index = listed.resources.find(resource => resource.uri === INDEX_URI);
      expect(index?.mimeType).toBe('text/markdown');
    } finally {
      await client.close();
    }
  });

  test('document [0] is bwd://index', () => {
    expect(WORKFLOW_DESIGNER_KNOWLEDGE_BASE[0]?.uri).toBe(INDEX_URI);
    expect(WORKFLOW_DESIGNER_KNOWLEDGE_BASE.filter(document => document.uri === INDEX_URI)).toHaveLength(1);
  });

  test('resources/read of bwd://index returns the generated catalogue text as Markdown', async () => {
    const client = await connectClient();
    try {
      const read = await client.readResource({ uri: INDEX_URI });
      expect(read.contents).toHaveLength(1);
      const content = read.contents[0] as Readonly<{ uri: string; mimeType?: string; text?: string }>;
      expect(content.uri).toBe(INDEX_URI);
      expect(content.mimeType).toBe('text/markdown');
      expect(content.text).toBe(WORKFLOW_DESIGNER_KNOWLEDGE_BASE[0]?.text);
    } finally {
      await client.close();
    }
  });


  test('the index text names every tool, every resource URI, every prompt and every canonical id', () => {
    const text = WORKFLOW_DESIGNER_KNOWLEDGE_BASE[0]?.text ?? '';
    // Derived from the contract, never hard-coded: a surface added to the contract is a surface this
    // assertion starts demanding, which is the whole point of deriving it.
    for (const resource of workflowDesignerMcpContract.resources) {
      expect(text, `index must name resource ${resource.uri}`).toContain(`\`${resource.uri}\``);
    }
    for (const tool of workflowDesignerMcpContract.tools) {
      expect(text, `index must name tool ${tool.name}`).toContain(`\`${tool.name}\``);
    }
    for (const prompt of workflowDesignerMcpContract.prompts) {
      expect(text, `index must name prompt ${prompt.name}`).toContain(`\`${prompt.name}\``);
    }
    for (const topic of workflowDesignerMcpContract.canonicalDocumentation.topicDocuments) {
      expect(text, `index must name topic ${topic.id}`).toContain(`\`${topic.id}\``);
    }
    for (const example of workflowDesignerMcpContract.canonicalDocumentation.profileExamples) {
      expect(text, `index must name example ${example.id}`).toContain(`\`${example.id}\``);
    }
    const surface = parseAddressableSurface(text);
    const resourceRows = [
      ...surface.categories.Index.rows,
      ...surface.categories['Published consumer documents'].rows,
      ...surface.categories.Resources.rows,
      ...surface.categories['Best-practice documents'].rows,
      ...surface.categories['Use-case documents'].rows,
    ];
    expect(resourceRows).toHaveLength(workflowDesignerMcpContract.resources.length);
    expect(surface.categories.Tools.claimedCount).toBe(workflowDesignerMcpContract.tools.length);
    expect(surface.categories.Prompts.claimedCount).toBe(workflowDesignerMcpContract.prompts.length);
  });

  test('every document has its own URI and every outboundLink resolves to a document in the bundle', () => {
    const known = new Set(WORKFLOW_DESIGNER_KNOWLEDGE_BASE.map(document => document.uri));
    expect(known.size).toBe(WORKFLOW_DESIGNER_KNOWLEDGE_BASE.length);
    for (const document of WORKFLOW_DESIGNER_KNOWLEDGE_BASE) {
      for (const link of document.outboundLinks) {
        expect(known.has(link), `${document.uri} links to unresolvable ${link}`).toBe(true);
      }
    }
    const indexLinks = new Set(WORKFLOW_DESIGNER_KNOWLEDGE_BASE[0]?.outboundLinks ?? []);
    for (const uri of known) {
      if (uri === INDEX_URI) continue;
      expect(indexLinks.has(uri), `index does not link to ${uri}`).toBe(true);
    }
    const documentsByUri = new Map(
      WORKFLOW_DESIGNER_KNOWLEDGE_BASE.map(document => [document.uri, document]),
    );
    for (const entry of consumerDocumentationManifest) {
      const reciprocalDocument = entry.id === 'troubleshooting'
        ? 'bwd://docs/diagnostics-reference'
        : entry.id === 'diagnostics-reference'
          ? 'bwd://docs/troubleshooting'
          : undefined;
      const expectedLinks = reciprocalDocument === undefined
        ? [INDEX_URI, ...entry.relatedTopicIds.map(topicId => `bwd://topic/${topicId}`)]
        : [INDEX_URI, reciprocalDocument, 'bwd://guidelines'];
      expect(documentsByUri.get(entry.uri)?.outboundLinks)
        .toEqual(expectedLinks.sort(compareUnicodeCodePoints));
    }
  });

  test('every contract surface has exactly one document', () => {
    const expected = [
      INDEX_URI,
      ...workflowDesignerMcpContract.resources.map(resource => resource.uri),
      ...workflowDesignerMcpContract.tools.map(tool => `bwd://tool/${tool.name}`),
      ...workflowDesignerMcpContract.prompts.map(prompt => `bwd://prompt/${prompt.name}`),
      ...workflowDesignerMcpContract.canonicalDocumentation.topicDocuments
        .map(topic => `bwd://topic/${topic.id}`),
      ...workflowDesignerMcpContract.canonicalDocumentation.profileExamples
        .map(example => `bwd://example/${example.id}`),
    ];
    const uris = WORKFLOW_DESIGNER_KNOWLEDGE_BASE.map(document => document.uri);
    for (const uri of new Set(expected)) {
      expect(uris.filter(candidate => candidate === uri), `documents for ${uri}`).toHaveLength(1);
    }
    expect(uris.slice().sort(compareUnicodeCodePoints))
      .toEqual([...new Set(expected)].slice().sort(compareUnicodeCodePoints));
  });

  ;

  test('a topic document carries the real rendered canonical explanation', () => {
    const topic = workflowDesignerMcpContract.canonicalDocumentation.topicDocuments[0];
    expect(topic).toBeDefined();
    const document = WORKFLOW_DESIGNER_KNOWLEDGE_BASE
      .find(candidate => candidate.uri === `bwd://topic/${topic?.id}`);
    expect(document?.text).toBe(renderCanonicalExplanation({ topicId: topic!.id }));
  });
});

describe('Story 6.25 consumer documentation projection (ATDD)', () => {
  test('[P0] returns the exact generated bwd://index bytes through the real resources/read path', async () => {
    const projectedDocuments = buildKnowledgeDocuments();
    const projectedIndex = projectedDocuments.find(document => document.uri === INDEX_URI);
    expect(projectedIndex).toBeDefined();
    expect(projectedDocuments[0]?.uri).toBe(INDEX_URI);
    expect(WORKFLOW_DESIGNER_KNOWLEDGE_BASE[0]?.text).toBe(projectedIndex?.text);

    const client = await connectClient();
    try {
      const read = await client.readResource({ uri: INDEX_URI });
      expect(read.contents).toEqual([{
        uri: INDEX_URI,
        mimeType: 'text/markdown',
        text: projectedIndex?.text,
      }]);
    } finally {
      await client.close();
    }
  });

  test('[P0] renders every row in canonical class and code-point order with exact derived counts', () => {
    const rows = requireConsumerIndex();
    const text = consumerDocumentationSection(WORKFLOW_DESIGNER_KNOWLEDGE_BASE[0]?.text ?? '');
    const classOrder: readonly ConsumerDocumentationIndexEntry['documentClass'][] = [
      'chapter',
      'generated-reference',
      'package-readme',
      'example-document',
      'best-practice',
      'use-case',
    ];
    const canonicalRows = classOrder.flatMap(documentClass => rows
      .filter(row => row.documentClass === documentClass)
      .sort((left, right) => compareUnicodeCodePoints(left.id, right.id)));

    expect(rows).toHaveLength(canonicalRows.length);
    expect(text).toMatch(new RegExp(`^## Consumer documentation \\(${rows.length}\\)$`, 'm'));
    expect(text).toMatch(new RegExp(`^### Chapters \\(${rows.filter(row => row.documentClass === 'chapter').length}\\)$`, 'm'));
    expect(text).toMatch(new RegExp(`^### Generated references \\(${rows.filter(row => row.documentClass === 'generated-reference').length}\\)$`, 'm'));
    expect(text).toMatch(new RegExp(`^### Package READMEs \\(${rows.filter(row => row.documentClass === 'package-readme').length}\\)$`, 'm'));
    expect(text).toMatch(new RegExp(`^### Example documents \\(${rows.filter(row => row.documentClass === 'example-document').length}\\)$`, 'm'));
    const bestPracticeRows = rows.filter(row => row.documentClass === 'best-practice');
    const useCaseRows = rows.filter(row => row.documentClass === 'use-case');
    expect(bestPracticeRows.map(row => row.locator)).toEqual(['bwd://docs/best-practices']);
    expect(useCaseRows.map(row => row.locator)).toEqual(['bwd://docs/use-cases']);
    expect(text).toMatch(new RegExp(`^### Best-practice documents \\(${bestPracticeRows.length}\\)$`, 'm'));
    expect(text).toMatch(new RegExp(`^### Use-case documents \\(${useCaseRows.length}\\)$`, 'm'));

    const renderedRows = text.split('\n').filter(line => line.startsWith('| `'));
    expect(renderedRows).toHaveLength(canonicalRows.length);
    expect(renderedRows).toEqual(canonicalRows.map(expectedConsumerRow));
  });

  test('[P1] renders counted zero states when a best-practice or use-case class is empty', () => {
    const withoutClasses = requireConsumerIndex()
      .filter(row => row.documentClass !== 'best-practice' && row.documentClass !== 'use-case');
    const indexText = buildKnowledgeDocuments(withoutClasses)[0]?.text ?? '';
    const consumer = consumerDocumentationSection(indexText);

    expect(consumer).toMatch(/^### Best-practice documents \(0\)$/m);
    expect(consumer).toMatch(/^### Use-case documents \(0\)$/m);
  });

  test('[P1] escapes hostile valid titles into one intact five-column table row', () => {
    const rows = requireConsumerIndex();
    const hostileTitle = 'Hostile | slash \\ tick ` first line\nsecond line';
    const changedRows = rows.map((row, index) => index === 0
      ? { ...row, title: hostileTitle }
      : row);
    const text = consumerDocumentationSection(
      buildKnowledgeDocuments(changedRows)[0]?.text ?? '',
    );
    const expectedRow = expectedConsumerRow(changedRows[0]!);

    expect(text.split('\n').filter(line => line === expectedRow)).toEqual([expectedRow]);
    expect(expectedRow).toContain('Hostile &#124; slash &#92; tick &#96; first line<br>second line');
  });


  test('[P1] generation is byte-identical for unchanged input and changes the bundle hash for a registry change', () => {
    const rows = requireConsumerIndex();
    const first = renderDesignerKnowledgeBundleModule(buildKnowledgeDocuments(rows));
    const repeated = renderDesignerKnowledgeBundleModule(buildKnowledgeDocuments(rows));
    expect(repeated).toBe(first);

    const changedTitle = `${rows[0]!.title} — changed registry`;
    const changedRows = rows.map((row, index) => index === 0
      ? { ...row, title: changedTitle }
      : row);
    const changedDocuments = buildKnowledgeDocuments(changedRows);
    const changed = renderDesignerKnowledgeBundleModule(changedDocuments);
    expect(consumerDocumentationSection(changedDocuments[0]?.text ?? '')).toContain(changedTitle);
    expect(createHash('sha256').update(changed).digest('hex')).not.toBe(
      createHash('sha256').update(first).digest('hex'),
    );
  });

  ;

  test('[P0] preserves Story 6.24 troubleshooting identity and navigation', () => {
    const troubleshooting = WORKFLOW_DESIGNER_KNOWLEDGE_BASE
      .find(document => document.uri === 'bwd://docs/troubleshooting');
    expect(troubleshooting).toBeDefined();
    expect(troubleshooting!.outboundLinks).toEqual([
      INDEX_URI,
      'bwd://docs/diagnostics-reference',
      'bwd://guidelines',
    ].sort(compareUnicodeCodePoints));
    expect(requireConsumerIndex().find(row => row.id === 'troubleshooting')).toEqual({
      id: 'troubleshooting',
      documentClass: 'chapter',
      title: 'Troubleshooting',
      owningArtifact: null,
      locatorKind: 'mcp-uri',
      locator: 'bwd://docs/troubleshooting',
    });
  });
});

describe('Story 6.29 non-coding path projection (ATDD)', () => {
  test('[P0] projects the four ordered steps and explicitly marks all other manifest documents outside', async () => {
    const pathIds = [
      'overview',
      'install-and-distribution',
      'playground',
      'designer-profile-contract',
    ] as const;
    const manifest = consumerDocumentationManifest as readonly Story629ManifestEntry[];
    const projectedIndex = buildKnowledgeDocuments()[0]?.text ?? '';
    const section = nonCodingReadingPathSection(projectedIndex);

    expect(section).toMatch(/^## Non-coding reading path\b.*\b4\b.*$/m);
    const renderedPathIds = section
      .split('\n')
      .map(line => pathIds.find(id => line.includes(`\`${id}\``)))
      .filter((id): id is (typeof pathIds)[number] => id !== undefined);
    expect(renderedPathIds).toEqual(pathIds);
    for (const [index, id] of pathIds.entries()) {
      const line = section.split('\n').find(candidate => candidate.includes(`\`${id}\``));
      expect(line, `non-coding path row ${id}`).toBeDefined();
      expect(line).toContain(`\`bwd://docs/${id}\``);
      expect(line).toMatch(new RegExp(`(?:^|\\|)\\s*${index + 1}\\s*(?:\\||$)`, 'u'));
      expect(line).not.toMatch(/\boutside\b/iu);
    }

    const outside = manifest.filter(entry => entry.nonCodingPath?.status === 'outside');
    expect(outside).toHaveLength(manifest.length - pathIds.length);
    for (const entry of outside) {
      const rows = section.split('\n').filter(line => line.includes(`\`${entry.id}\``));
      expect(rows, `one non-coding classification row for ${entry.id}`).toHaveLength(1);
      expect(rows[0]).toContain(`\`${entry.uri}\``);
      expect(rows[0]).toMatch(/\boutside\b/iu);
    }

    const client = await connectClient();
    try {
      const read = await client.readResource({ uri: INDEX_URI });
      const delivered = read.contents[0] as Readonly<{ text?: string }>;
      expect(nonCodingReadingPathSection(delivered.text ?? '')).toBe(section);
    } finally {
      await client.close();
    }
  });

  test('[P0] preserves every unique delivery identity', () => {
    const ids = consumerDocumentationManifest.map(entry => entry.id);
    const uris = consumerDocumentationManifest.map(entry => entry.uri);
    const resourceUris = workflowDesignerMcpContract.resources.map(resource => resource.uri);
    const knowledgeUris = WORKFLOW_DESIGNER_KNOWLEDGE_BASE.map(document => document.uri);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(uris).size).toBe(uris.length);
    expect(new Set(resourceUris).size).toBe(resourceUris.length);
    expect(new Set(knowledgeUris).size).toBe(knowledgeUris.length);
  });
});

describe('Story 7.2 deterministic authored knowledge serialization (ATDD)', () => {
  test('[P0] orders strings by Unicode code points across the BMP/astral boundary', () => {
    const bmpPrivateUse = '\uE000';
    const astralLinearB = '\u{10000}';

    expect([astralLinearB, bmpPrivateUse].sort(compareUnicodeCodePoints))
      .toEqual([bmpPrivateUse, astralLinearB]);
    expect([astralLinearB, bmpPrivateUse].sort())
      .toEqual([astralLinearB, bmpPrivateUse]);
  });

  test('[P0] hashes each generated and shipped document’s exact UTF-8 text', () => {
    const documents = story72Documents();
    const committedDocuments =
      WORKFLOW_DESIGNER_KNOWLEDGE_BASE as readonly Story72KnowledgeDocument[];
    for (const document of documents) {
      const exactTextIdentity = sha256IdentityOfUtf8(document.text);

      expect(document.contentHash, document.uri).toMatch(/^sha256:[0-9a-f]{64}$/u);
      expect(document.contentHash, document.uri).toBe(exactTextIdentity);
    }
    for (const document of committedDocuments) {
      expect(document.contentHash, document.uri).toBe(sha256IdentityOfUtf8(document.text));
    }

  });

  test('[P0] a Unicode text edit changes only that document identity and the bundle identity', () => {
    const baseline = story72Documents();
    const target = consumerDocumentationBundle[0]!;
    const editedText = `${target.content}\nExact UTF-8 probe: café — 東京 — 🙂\r\n`;
    const editedConsumerBundle = consumerDocumentationBundle.map(document =>
      document.uri === target.uri ? { ...document, content: editedText } : document);
    const edited = story72Documents({ consumerDocumentationBundle: editedConsumerBundle });
    const repeated = story72Documents({ consumerDocumentationBundle: editedConsumerBundle });
    const baselineByUri = new Map(baseline.map(document => [document.uri, document]));

    expect(edited.find(document => document.uri === target.uri)?.text).toBe(editedText);
    expect(edited.find(document => document.uri === target.uri)?.contentHash)
      .toBe(sha256IdentityOfUtf8(editedText));
    expect(
      edited
        .filter(document =>
          document.contentHash !== baselineByUri.get(document.uri)?.contentHash)
        .map(document => document.uri),
    ).toEqual([target.uri]);
    for (const document of edited.filter(candidate => candidate.uri !== target.uri)) {
      expect(document.text, document.uri).toBe(baselineByUri.get(document.uri)?.text);
      expect(document.contentHash, document.uri)
        .toBe(baselineByUri.get(document.uri)?.contentHash);
    }

    const baselineBytes = renderDesignerKnowledgeBundleModule(baseline);
    const editedBytes = renderDesignerKnowledgeBundleModule(edited);
    const repeatedBytes = renderDesignerKnowledgeBundleModule(repeated);
    expect(editedBytes).toBe(repeatedBytes);
    expect(createHash('sha256').update(editedBytes).digest('hex'))
      .not.toBe(createHash('sha256').update(baselineBytes).digest('hex'));
  });

  test('[P0] reordered legal inputs and different host values produce byte-identical module and inventory', () => {
    const baseline = makeKnowledgeCliFixture(false);
    const permuted = makeKnowledgeCliFixture(true);
    const baselineEnvironment = {
      HOME: '/machine-alpha/home',
      HOSTNAME: 'machine-alpha.invalid',
      LANG: 'zz_ALPHA.UTF-8',
      LC_ALL: 'zz_ALPHA.UTF-8',
      TZ: 'Pacific/Kiritimati',
      USER: 'machine-alpha-user',
    };
    const permutedEnvironment = {
      HOME: '/machine-beta/home',
      HOSTNAME: 'machine-beta.invalid',
      LANG: 'zz_BETA.UTF-8',
      LC_ALL: 'zz_BETA.UTF-8',
      TZ: 'America/Adak',
      USER: 'machine-beta-user',
    };

    try {
      const baselineBundle = runKnowledgeCli(
        baseline.root,
        bundleGeneratorPath,
        [],
        baselineEnvironment,
      );
      const baselineSurvey = runKnowledgeCli(
        baseline.root,
        surveyGeneratorPath,
        [],
        baselineEnvironment,
      );
      const permutedBundle = runKnowledgeCli(
        permuted.root,
        bundleGeneratorPath,
        [],
        permutedEnvironment,
      );
      const permutedSurvey = runKnowledgeCli(
        permuted.root,
        surveyGeneratorPath,
        [],
        permutedEnvironment,
      );

      expect(baselineBundle.status, baselineBundle.stderr).toBe(0);
      expect(baselineSurvey.status, baselineSurvey.stderr).toBe(0);
      expect(permutedBundle.status, permutedBundle.stderr).toBe(0);
      expect(permutedSurvey.status, permutedSurvey.stderr).toBe(0);

      const baselineModuleBytes = readFileSync(baseline.bundle);
      const baselineInventoryBytes = readFileSync(baseline.inventory);
      expect(readFileSync(permuted.bundle)).toEqual(baselineModuleBytes);
      expect(readFileSync(permuted.inventory)).toEqual(baselineInventoryBytes);

      const secondBaselineBundle = runKnowledgeCli(
        baseline.root,
        bundleGeneratorPath,
        [],
        baselineEnvironment,
      );
      const secondBaselineSurvey = runKnowledgeCli(
        baseline.root,
        surveyGeneratorPath,
        [],
        baselineEnvironment,
      );
      const secondPermutedBundle = runKnowledgeCli(
        permuted.root,
        bundleGeneratorPath,
        [],
        permutedEnvironment,
      );
      const secondPermutedSurvey = runKnowledgeCli(
        permuted.root,
        surveyGeneratorPath,
        [],
        permutedEnvironment,
      );
      expect(secondBaselineBundle.status, secondBaselineBundle.stderr).toBe(0);
      expect(secondBaselineSurvey.status, secondBaselineSurvey.stderr).toBe(0);
      expect(secondPermutedBundle.status, secondPermutedBundle.stderr).toBe(0);
      expect(secondPermutedSurvey.status, secondPermutedSurvey.stderr).toBe(0);
      expect(readFileSync(baseline.bundle)).toEqual(baselineModuleBytes);
      expect(readFileSync(baseline.inventory)).toEqual(baselineInventoryBytes);
      expect(readFileSync(permuted.bundle)).toEqual(baselineModuleBytes);
      expect(readFileSync(permuted.inventory)).toEqual(baselineInventoryBytes);

      const serialized = `${baselineModuleBytes.toString('utf8')}\n${
        baselineInventoryBytes.toString('utf8')
      }`;
      for (const forbidden of [
        baseline.root,
        permuted.root,
        ...Object.values(baselineEnvironment),
        ...Object.values(permutedEnvironment),
      ]) {
        expect(serialized, forbidden).not.toContain(forbidden);
      }
      expect(baselineInventoryBytes.toString('utf8'))
        .not.toMatch(/"(?:generatedAt|generatedOn|timestamp|locale|timezone|absolutePath)"\s*:/u);
    } finally {
      rmSync(baseline.root, { recursive: true, force: true });
      rmSync(permuted.root, { recursive: true, force: true });
    }
  });

  test('[P0] an inventory hash disagreement fails closed, names its URI, and writes nothing', () => {
    const fixture = makeKnowledgeCliFixture(false);
    const preservedTimestamp = new Date('2001-02-03T04:05:06.000Z');

    try {
      const generatedBundle = runKnowledgeCli(fixture.root, bundleGeneratorPath);
      const generatedInventory = runKnowledgeCli(fixture.root, surveyGeneratorPath);
      expect(generatedBundle.status, generatedBundle.stderr).toBe(0);
      expect(generatedInventory.status, generatedInventory.stderr).toBe(0);

      const inventory = JSON.parse(readFileSync(fixture.inventory, 'utf8')) as {
        artifacts: Array<{ uri: string; contentHash?: string }>;
      };
      const mismatchedUri = inventory.artifacts[0]!.uri;
      inventory.artifacts[0]!.contentHash = `sha256:${'f'.repeat(64)}`;
      const mismatchedInventory = Buffer.from(`${JSON.stringify(inventory, null, 2)}\n`, 'utf8');
      writeFileSync(fixture.inventory, mismatchedInventory);
      utimesSync(fixture.inventory, preservedTimestamp, preservedTimestamp);
      const mismatchedMtime = statSync(fixture.inventory).mtimeMs;
      const bundleBeforeCheck = readFileSync(fixture.bundle);
      const bundleMtimeBeforeCheck = statSync(fixture.bundle).mtimeMs;

      const checked = runKnowledgeCli(fixture.root, contractCheckPath);
      expect(checked.status).toBe(1);
      expect(checked.stderr).toContain(mismatchedUri);
      expect(readFileSync(fixture.inventory)).toEqual(mismatchedInventory);
      expect(statSync(fixture.inventory).mtimeMs).toBe(mismatchedMtime);
      expect(readFileSync(fixture.bundle)).toEqual(bundleBeforeCheck);
      expect(statSync(fixture.bundle).mtimeMs).toBe(bundleMtimeBeforeCheck);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  test('[P0] a forged committed content hash fails even when the inventory bundle digest is adjusted', () => {
    const fixture = makeKnowledgeCliFixture(false);
    const preservedTimestamp = new Date('2001-02-03T04:05:06.000Z');

    try {
      const generatedBundle = runKnowledgeCli(fixture.root, bundleGeneratorPath);
      const generatedInventory = runKnowledgeCli(fixture.root, surveyGeneratorPath);
      expect(generatedBundle.status, generatedBundle.stderr).toBe(0);
      expect(generatedInventory.status, generatedInventory.stderr).toBe(0);

      const currentBundleText = readFileSync(fixture.bundle, 'utf8');
      const forgedHash = `sha256:${'f'.repeat(64)}`;
      const forgedBundle = Buffer.from(
        currentBundleText.replace(
          /("contentHash":\s*")sha256:[0-9a-f]{64}(")/u,
          `$1${forgedHash}$2`,
        ),
        'utf8',
      );
      expect(forgedBundle.toString('utf8')).not.toBe(currentBundleText);
      const inventory = JSON.parse(readFileSync(fixture.inventory, 'utf8')) as {
        bundle: { sha256: string };
      };
      inventory.bundle.sha256 = createHash('sha256').update(forgedBundle).digest('hex');
      const adjustedInventory = Buffer.from(`${JSON.stringify(inventory, null, 2)}\n`, 'utf8');
      writeFileSync(fixture.bundle, forgedBundle);
      writeFileSync(fixture.inventory, adjustedInventory);
      utimesSync(fixture.bundle, preservedTimestamp, preservedTimestamp);
      utimesSync(fixture.inventory, preservedTimestamp, preservedTimestamp);
      const bundleMtime = statSync(fixture.bundle).mtimeMs;
      const inventoryMtime = statSync(fixture.inventory).mtimeMs;

      const checked = runKnowledgeCli(fixture.root, contractCheckPath);
      expect(checked.status).toBe(1);
      expect(checked.stderr).toContain('bwd://index');
      expect(checked.stderr).toContain('committed contentHash');
      expect(readFileSync(fixture.bundle)).toEqual(forgedBundle);
      expect(readFileSync(fixture.inventory)).toEqual(adjustedInventory);
      expect(statSync(fixture.bundle).mtimeMs).toBe(bundleMtime);
      expect(statSync(fixture.inventory).mtimeMs).toBe(inventoryMtime);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  test('[P0] an inventory schemaVersion mismatch fails closed and writes nothing', () => {
    const fixture = makeKnowledgeCliFixture(false);
    const preservedTimestamp = new Date('2001-02-03T04:05:06.000Z');

    try {
      const generatedBundle = runKnowledgeCli(fixture.root, bundleGeneratorPath);
      const generatedInventory = runKnowledgeCli(fixture.root, surveyGeneratorPath);
      expect(generatedBundle.status, generatedBundle.stderr).toBe(0);
      expect(generatedInventory.status, generatedInventory.stderr).toBe(0);

      const bundleBeforeCheck = readFileSync(fixture.bundle);
      const inventory = JSON.parse(readFileSync(fixture.inventory, 'utf8')) as {
        schemaVersion: number;
      };
      inventory.schemaVersion = 1;
      const mismatchedInventory = Buffer.from(`${JSON.stringify(inventory, null, 2)}\n`, 'utf8');
      writeFileSync(fixture.inventory, mismatchedInventory);
      utimesSync(fixture.bundle, preservedTimestamp, preservedTimestamp);
      utimesSync(fixture.inventory, preservedTimestamp, preservedTimestamp);
      const bundleMtime = statSync(fixture.bundle).mtimeMs;
      const inventoryMtime = statSync(fixture.inventory).mtimeMs;

      const checked = runKnowledgeCli(fixture.root, contractCheckPath);
      expect(checked.status).toBe(1);
      expect(checked.stderr).toContain('inventory schemaVersion 1 does not match 2');
      expect(readFileSync(fixture.bundle)).toEqual(bundleBeforeCheck);
      expect(readFileSync(fixture.inventory)).toEqual(mismatchedInventory);
      expect(statSync(fixture.bundle).mtimeMs).toBe(bundleMtime);
      expect(statSync(fixture.inventory).mtimeMs).toBe(inventoryMtime);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  test('[P0] survey write and check both refuse a stale bundle without touching either artifact', () => {
    const fixture = makeKnowledgeCliFixture(false);
    const preservedTimestamp = new Date('2001-02-03T04:05:06.000Z');

    try {
      const generatedBundle = runKnowledgeCli(fixture.root, bundleGeneratorPath);
      const generatedInventory = runKnowledgeCli(fixture.root, surveyGeneratorPath);
      expect(generatedBundle.status, generatedBundle.stderr).toBe(0);
      expect(generatedInventory.status, generatedInventory.stderr).toBe(0);

      const staleBundle = Buffer.from('stale contradictory bundle bytes\n', 'utf8');
      const inventoryBeforeRefusal = readFileSync(fixture.inventory);
      writeFileSync(fixture.bundle, staleBundle);
      utimesSync(fixture.bundle, preservedTimestamp, preservedTimestamp);
      utimesSync(fixture.inventory, preservedTimestamp, preservedTimestamp);
      const bundleMtime = statSync(fixture.bundle).mtimeMs;
      const inventoryMtime = statSync(fixture.inventory).mtimeMs;

      const refusedWrite = runKnowledgeCli(fixture.root, surveyGeneratorPath);
      const refusedCheck = runKnowledgeCli(fixture.root, surveyGeneratorPath, ['--check']);
      expect(refusedWrite.status).toBe(1);
      expect(refusedWrite.stderr).toContain(
        `[designer-knowledge-survey] BUNDLE DRIFT — ${KNOWLEDGE_BUNDLE_RELATIVE_PATH}`,
      );
      expect(refusedCheck.status).toBe(1);
      expect(refusedCheck.stderr).toContain(
        `[designer-knowledge-survey] BUNDLE DRIFT — ${KNOWLEDGE_BUNDLE_RELATIVE_PATH}`,
      );
      expect(readFileSync(fixture.bundle)).toEqual(staleBundle);
      expect(readFileSync(fixture.inventory)).toEqual(inventoryBeforeRefusal);
      expect(statSync(fixture.bundle).mtimeMs).toBe(bundleMtime);
      expect(statSync(fixture.inventory).mtimeMs).toBe(inventoryMtime);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  test('[P0] stale module and inventory checks name drift and preserve every stale byte', () => {
    const fixture = makeKnowledgeCliFixture(false);
    const preservedTimestamp = new Date('2001-02-03T04:05:06.000Z');

    try {
      const generatedBundle = runKnowledgeCli(fixture.root, bundleGeneratorPath);
      const generatedInventory = runKnowledgeCli(fixture.root, surveyGeneratorPath);
      expect(generatedBundle.status, generatedBundle.stderr).toBe(0);
      expect(generatedInventory.status, generatedInventory.stderr).toBe(0);

      const currentBundle = readFileSync(fixture.bundle);
      const staleBundle = Buffer.from('stale module bytes\n', 'utf8');
      writeFileSync(fixture.bundle, staleBundle);
      utimesSync(fixture.bundle, preservedTimestamp, preservedTimestamp);
      const staleBundleMtime = statSync(fixture.bundle).mtimeMs;

      const bundleCheck = runKnowledgeCli(fixture.root, bundleGeneratorPath, ['--check']);
      expect(bundleCheck.status).toBe(1);
      expect(bundleCheck.stderr).toContain(
        `designer knowledge bundle drift: ${KNOWLEDGE_BUNDLE_RELATIVE_PATH}`,
      );
      expect(readFileSync(fixture.bundle)).toEqual(staleBundle);
      expect(statSync(fixture.bundle).mtimeMs).toBe(staleBundleMtime);

      writeFileSync(fixture.bundle, currentBundle);
      utimesSync(fixture.bundle, preservedTimestamp, preservedTimestamp);
      const restoredBundleMtime = statSync(fixture.bundle).mtimeMs;
      const staleInventory = Buffer.from('{"stale":"inventory bytes"}\n', 'utf8');
      writeFileSync(fixture.inventory, staleInventory);
      utimesSync(fixture.inventory, preservedTimestamp, preservedTimestamp);
      const staleInventoryMtime = statSync(fixture.inventory).mtimeMs;

      const inventoryCheck = runKnowledgeCli(fixture.root, surveyGeneratorPath, ['--check']);
      expect(inventoryCheck.status).toBe(1);
      expect(inventoryCheck.stderr).toContain(
        `[designer-knowledge-survey] DRIFT — ${KNOWLEDGE_INVENTORY_RELATIVE_PATH}`,
      );
      expect(readFileSync(fixture.inventory)).toEqual(staleInventory);
      expect(statSync(fixture.inventory).mtimeMs).toBe(staleInventoryMtime);
      expect(readFileSync(fixture.bundle)).toEqual(currentBundle);
      expect(statSync(fixture.bundle).mtimeMs).toBe(restoredBundleMtime);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });
});

describe('Story 7.3 complete addressable surface discovery (ATDD)', () => {
  test('[P0] renders every authoritative URI exactly once with its effective MIME type and honest category count', () => {
    const documents = buildKnowledgeDocuments();
    const indexText = documents[0]?.text ?? '';
    const parsed = parseAddressableSurface(indexText);
    const expectedRows = addressableRowsFromAuthorities();
    const actualRows = ADDRESSABLE_SURFACE_CATEGORIES
      .flatMap(category => parsed.categories[category].rows);

    for (const category of ADDRESSABLE_SURFACE_CATEGORIES) {
      const expectedCategoryRows = expectedRows.filter(row => row.category === category);
      const actualCategory = parsed.categories[category];
      expect(actualCategory.claimedCount, `${category} displayed count`)
        .toBe(expectedCategoryRows.length);
      expect(actualCategory.claimedCount, `${category} count must equal rendered rows`)
        .toBe(actualCategory.rows.length);
      expect(actualCategory.rows, `${category} registry rows`).toEqual(expectedCategoryRows);
      expect(actualCategory.rows.map(row => row.uri), `${category} code-point order`).toEqual(
        actualCategory.rows.map(row => row.uri).sort(compareUnicodeCodePoints),
      );
    }

    expect(parsed.claimedTotal, 'complete surface displayed total').toBe(expectedRows.length);
    expect(parsed.claimedTotal, 'complete surface total must equal rendered rows')
      .toBe(actualRows.length);

    expect(actualRows).toEqual(expectedRows);
    expect(new Set(actualRows.map(row => row.uri)).size).toBe(actualRows.length);
    expect(actualRows.map(row => row.uri).sort(compareUnicodeCodePoints)).toEqual(
      documents.map(document => document.uri).sort(compareUnicodeCodePoints),
    );
    for (const row of actualRows) {
      expect(row.accessPath, `${row.uri} document delivery path`).toBe('resources/read');
    }
    expect(parsed.categories['Best-practice documents']).toEqual({
      claimedCount: 1,
      rows: [{
        category: 'Best-practice documents',
        uri: 'bwd://docs/best-practices',
        mimeType: 'text/markdown',
        accessPath: 'resources/read',
      }],
    });
    expect(parsed.categories['Use-case documents']).toEqual({
      claimedCount: 1,
      rows: [{
        category: 'Use-case documents',
        uri: 'bwd://docs/use-cases',
        mimeType: 'text/markdown',
        accessPath: 'resources/read',
      }],
    });

    const consumerNavigation = consumerDocumentationSection(indexText);
    const packageReadmes = requireConsumerIndex()
      .filter(row => row.documentClass === 'package-readme');
    for (const readme of packageReadmes) {
      expect(readme.locatorKind, readme.id).toBe('artifact-relative');
      expect(readme.locator, readme.id).toBe('README.md');
      expect(consumerNavigation, readme.id).toContain(expectedConsumerRow(readme));
      expect(actualRows.some(row => row.uri === readme.locator), readme.id).toBe(false);
    }
  });

  test('[P0] lists every fetch target and points every tool row at its exact input-schema document', () => {
    const documents = buildKnowledgeDocuments();
    const indexDocument = documents[0]!;
    const parsed = parseAddressableSurface(indexDocument.text);
    const registryRows = ADDRESSABLE_SURFACE_CATEGORIES
      .flatMap(category => parsed.categories[category].rows);
    const registryUris = new Set(registryRows.map(row => row.uri));
    const fetchTargets = new Set(indexDocument.text
      .split(/\n\s*\n/gu)
      .filter(paragraph => /\b(?:fetch|read|retrieve|served?|searchable|resources\/read)\b/iu
        .test(paragraph))
      .flatMap(paragraph => [...paragraph.matchAll(/`(bwd:\/\/[^`]+)`/gu)]
        .map(match => match[1]!)));

    expect(fetchTargets.size).toBeGreaterThan(0);
    for (const target of fetchTargets) {
      expect(registryUris.has(target), `fetch instruction targets unlisted ${target}`).toBe(true);
    }


    const toolRows = parsed.categories.Tools.rows;
    expect(toolRows).toHaveLength(workflowDesignerMcpContract.tools.length);
    for (const tool of workflowDesignerMcpContract.tools) {
      const uri = `bwd://tool/${tool.name}`;
      expect(toolRows.filter(row => row.uri === uri), uri).toEqual([{
        category: 'Tools',
        uri,
        mimeType: 'text/markdown',
        accessPath: 'resources/read',
      }]);
      expect(indexDocument.outboundLinks, uri).toContain(uri);
      const toolDocument = documents.find(document => document.uri === uri);
      const schemaMatch = toolDocument?.text.match(
        /## Input schema\s+```json\n([\s\S]*?)\n```/u,
      );
      expect(schemaMatch, `${uri} input-schema document`).not.toBeNull();
      if (schemaMatch === null || schemaMatch === undefined) {
        throw new Error(`${uri} has no JSON input-schema document.`);
      }
      expect(canonicalJsonSchemaValue(JSON.parse(schemaMatch[1]!)), uri)
        .toEqual(canonicalJsonSchemaValue(tool.inputSchema));
    }
  });

  test('[P0] derives added and removed authorities into rows, counts, links, bundle bytes, and stale-output drift', () => {
    const addedTool = {
      name: 'zz_story_7_3_surface_probe',
      description: 'Legal fixture tool for complete-surface derivation.',
      inputSchema: {
        type: 'object',
        properties: { value: { type: 'string' } },
        required: ['value'],
        additionalProperties: false,
      },
    } as const;
    const addedContract = {
      ...workflowDesignerMcpContract,
      tools: [...workflowDesignerMcpContract.tools, addedTool],
    };
    const removedExample = workflowDesignerMcpContract.canonicalDocumentation.profileExamples[0]!;
    const removedContract = {
      ...workflowDesignerMcpContract,
      canonicalDocumentation: {
        ...workflowDesignerMcpContract.canonicalDocumentation,
        profileExamples:
          workflowDesignerMcpContract.canonicalDocumentation.profileExamples.slice(1),
      },
    };
    const removedPromptRecipes = Object.fromEntries(
      Object.entries(WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES).map(([name, recipe]) => [
        name,
        {
          ...recipe,
          exampleIds: recipe.exampleIds.filter(id => id !== removedExample.id),
        },
      ]),
    );
    // Authored consumer documents link every validated example, so removing one also unlinks it there.
    const removedExampleLink = new RegExp(`\\[([^\\]]*)\\]\\(bwd://example/${removedExample.id}\\)`, 'gu');
    const removedConsumerBundle = consumerDocumentationBundle.map(document => ({
      ...document,
      content: document.content.replace(removedExampleLink, '$1'),
    }));
    const baselineDocuments = story72Documents();
    const addedDocuments = story72Documents({ contract: addedContract });
    const removedDocuments = story72Documents({
      contract: removedContract,
      promptRecipes: removedPromptRecipes,
      consumerDocumentationBundle: removedConsumerBundle,
    });
    const addedSurface = parseAddressableSurface(addedDocuments[0]?.text ?? '');
    const removedSurface = parseAddressableSurface(removedDocuments[0]?.text ?? '');
    const addedRows = ADDRESSABLE_SURFACE_CATEGORIES
      .flatMap(category => addedSurface.categories[category].rows);
    const removedRows = ADDRESSABLE_SURFACE_CATEGORIES
      .flatMap(category => removedSurface.categories[category].rows);
    const addedUri = `bwd://tool/${addedTool.name}`;
    const removedUri = `bwd://example/${removedExample.id}`;

    expect(addedRows).toEqual(addressableRowsFromAuthorities(addedContract));
    expect(addedSurface.claimedTotal).toBe(addedRows.length);
    expect(addedSurface.claimedTotal).toBe(baselineDocuments.length + 1);
    expect(addedSurface.categories.Tools.claimedCount)
      .toBe(workflowDesignerMcpContract.tools.length + 1);
    expect(addedRows.filter(row => row.uri === addedUri)).toHaveLength(1);
    expect(addedDocuments.map(document => document.uri)).toContain(addedUri);
    expect(addedDocuments[0]?.outboundLinks).toContain(addedUri);

    expect(removedRows).toEqual(addressableRowsFromAuthorities(removedContract));
    expect(removedSurface.claimedTotal).toBe(removedRows.length);
    expect(removedSurface.claimedTotal).toBe(baselineDocuments.length - 1);
    expect(removedSurface.categories['Validated examples'].claimedCount)
      .toBe(workflowDesignerMcpContract.canonicalDocumentation.profileExamples.length - 1);
    expect(removedRows.some(row => row.uri === removedUri)).toBe(false);
    expect(removedDocuments.map(document => document.uri)).not.toContain(removedUri);
    expect(removedDocuments[0]?.outboundLinks).not.toContain(removedUri);
    expect(Object.values(removedPromptRecipes)
      .some(recipe => recipe.exampleIds.includes(removedExample.id))).toBe(false);
    const removedPromptExampleLines = removedDocuments
      .filter(document => document.uri.startsWith('bwd://prompt/'))
      .flatMap(document => document.text.split('\n'))
      .filter(line => line.startsWith('Examples:'));
    expect(removedPromptExampleLines
      .some(line => line.includes(`\`${removedExample.id}\``))).toBe(false);

    const baselineBytes = renderDesignerKnowledgeBundleModule(baselineDocuments);
    const addedBytes = renderDesignerKnowledgeBundleModule(addedDocuments);
    const removedBytes = renderDesignerKnowledgeBundleModule(removedDocuments);
    expect(addedBytes).not.toBe(baselineBytes);
    expect(removedBytes).not.toBe(baselineBytes);

    const fixture = makeKnowledgeCliFixture(false);
    try {
      const baselineBundleWrite = runKnowledgeCli(fixture.root, bundleGeneratorPath);
      const baselineSurveyWrite = runKnowledgeCli(fixture.root, surveyGeneratorPath);
      expect(baselineBundleWrite.status, baselineBundleWrite.stderr).toBe(0);
      expect(baselineSurveyWrite.status, baselineSurveyWrite.stderr).toBe(0);
      const committedFixtureBundle = readFileSync(fixture.bundle);
      const committedFixtureInventory = readFileSync(fixture.inventory);

      writeFileSync(fixture.distEntry, cliFixtureModule(false, addedContract));
      const staleBundleCheck = runKnowledgeCli(
        fixture.root,
        bundleGeneratorPath,
        ['--check'],
      );
      const staleSurveyCheck = runKnowledgeCli(
        fixture.root,
        surveyGeneratorPath,
        ['--check'],
      );
      expect(staleBundleCheck.status).toBe(1);
      expect(staleSurveyCheck.status).toBe(1);
      expect(readFileSync(fixture.bundle)).toEqual(committedFixtureBundle);
      expect(readFileSync(fixture.inventory)).toEqual(committedFixtureInventory);

      const regeneratedBundle = runKnowledgeCli(fixture.root, bundleGeneratorPath);
      expect(regeneratedBundle.status, regeneratedBundle.stderr).toBe(0);
      expect(readFileSync(fixture.bundle, 'utf8')).toBe(addedBytes);
      const staleInventoryCheck = runKnowledgeCli(
        fixture.root,
        surveyGeneratorPath,
        ['--check'],
      );
      expect(staleInventoryCheck.status).toBe(1);
      expect(readFileSync(fixture.inventory)).toEqual(committedFixtureInventory);

      const regeneratedSurvey = runKnowledgeCli(fixture.root, surveyGeneratorPath);
      const convergedBundle = runKnowledgeCli(
        fixture.root,
        bundleGeneratorPath,
        ['--check'],
      );
      const convergedSurvey = runKnowledgeCli(
        fixture.root,
        surveyGeneratorPath,
        ['--check'],
      );
      const convergedContract = runKnowledgeCli(fixture.root, contractCheckPath);
      expect(regeneratedSurvey.status, regeneratedSurvey.stderr).toBe(0);
      expect(convergedBundle.status, convergedBundle.stderr).toBe(0);
      expect(convergedSurvey.status, convergedSurvey.stderr).toBe(0);
      expect(convergedContract.status, convergedContract.stderr).toBe(0);
      const regeneratedInventory = JSON.parse(
        readFileSync(fixture.inventory, 'utf8'),
      ) as Story72Inventory;
      expect(regeneratedInventory.artifacts?.some(artifact => artifact.uri === addedUri))
        .toBe(true);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  test('[P0] serves the complete registry through one real Markdown resources/read content part', async () => {
    const expectedRows = addressableRowsFromAuthorities();
    const client = await connectClient();
    try {
      const read = await client.readResource({ uri: INDEX_URI });
      expect(read.contents).toHaveLength(1);
      const content = read.contents[0] as Readonly<{
        uri: string;
        mimeType?: string;
        text?: string;
      }>;
      expect(content.uri).toBe(INDEX_URI);
      expect(content.mimeType).toBe('text/markdown');
      const parsed = parseAddressableSurface(content.text ?? '');
      const rows = ADDRESSABLE_SURFACE_CATEGORIES
        .flatMap(category => parsed.categories[category].rows);
      expect(parsed.claimedTotal).toBe(expectedRows.length);
      expect(parsed.claimedTotal).toBe(rows.length);
      expect(rows).toEqual(expectedRows);
    } finally {
      await client.close();
    }
  });
});

describe('Story 7.4 closed MCP document link graph (ATDD)', () => {
  test('[P0] accepts the complete generated graph from its sole fragmentless index root', () => {
    const documents = story72Documents();
    const validate = requireStory74GraphValidator();

    expect(documents.filter(document => document.uri === INDEX_URI)).toHaveLength(1);
    expect(new Set(documents.map(document => document.uri)).size).toBe(documents.length);
    expect(() => validate(documents)).not.toThrow();
  });

  test.each([
    [
      'missing index root',
      [story74Document('bwd://only-document', {
        outboundLinks: ['bwd://only-document'],
      })],
      INDEX_URI,
    ],
    [
      'duplicate index root',
      [
        story74Document(INDEX_URI),
        story74Document(INDEX_URI),
      ],
      INDEX_URI,
    ],
    [
      'duplicate non-root URI',
      [
        story74Document(INDEX_URI, { outboundLinks: ['bwd://duplicate'] }),
        story74Document('bwd://duplicate', { outboundLinks: [INDEX_URI] }),
        story74Document('bwd://duplicate', { outboundLinks: [INDEX_URI] }),
      ],
      'bwd://duplicate',
    ],
  ] as const)('[P0] rejects %s and identifies its conflicting URI', (_label, documents, offendingUri) => {
    expect(story74GraphFailure(documents)).toContain(offendingUri);
  });

  test('[P0] rejects a reachable document whose identity is not a fragmentless bwd URI', () => {
    const externalUri = 'hexasync://external-document';
    const documents = [
      story74Document(INDEX_URI, { outboundLinks: [externalUri] }),
      story74Document(externalUri, { outboundLinks: [INDEX_URI] }),
    ];

    expect(story74GraphFailure(documents)).toBe(
      `Workflow Designer knowledge document URI must be a fragmentless bwd:// URI: ${externalUri}.`,
    );
  });

  test('[P0] reports code-point-first duplicates and orphans across input permutations', () => {
    const duplicateA = story74Document('bwd://duplicate-a', { outboundLinks: [INDEX_URI] });
    const duplicateZ = story74Document('bwd://duplicate-z', { outboundLinks: [INDEX_URI] });
    const duplicateRoot = story74Document(INDEX_URI, {
      outboundLinks: ['bwd://duplicate-z', 'bwd://duplicate-a'],
    });
    const duplicateFirst = story74GraphFailure([
      duplicateZ, duplicateA, duplicateRoot, duplicateZ, duplicateA,
    ]);
    const duplicatePermuted = story74GraphFailure([
      duplicateA, duplicateZ, duplicateA, duplicateZ, duplicateRoot,
    ]);
    expect(duplicatePermuted).toBe(duplicateFirst);
    expect(duplicateFirst).toBe(
      'Workflow Designer knowledge graph contains duplicate document URI bwd://duplicate-a.',
    );

    const reachable = story74Document('bwd://reachable', { outboundLinks: [INDEX_URI] });
    const orphanA = story74Document('bwd://orphan-a', { outboundLinks: [INDEX_URI] });
    const orphanZ = story74Document('bwd://orphan-z', { outboundLinks: [INDEX_URI] });
    const orphanRoot = story74Document(INDEX_URI, { outboundLinks: [reachable.uri] });
    const orphanFirst = story74GraphFailure([orphanZ, reachable, orphanRoot, orphanA]);
    const orphanPermuted = story74GraphFailure([orphanA, orphanRoot, orphanZ, reachable]);
    expect(orphanPermuted).toBe(orphanFirst);
    expect(orphanFirst).toBe(
      `Workflow Designer knowledge document ${orphanA.uri} is unreachable from ${INDEX_URI}.`,
    );
  });

  test('[P0] normalizes known fragments, terminates cycles, ignores Markdown literals, and rejects an orphan', () => {
    const closedCycle = [
      story74Document(INDEX_URI, { outboundLinks: ['bwd://alpha'] }),
      story74Document('bwd://alpha', {
        text: [
          '# Alpha',
          '',
          '[Index section](bwd://index#complete-addressable-surface)',
          '',
          '`bwd://ignored-code-span`',
          '',
          '```markdown',
          '[Not navigation](bwd://ignored-fenced-link)',
          '```',
          '',
          'Bare bwd://ignored-plain-text is not a Markdown link.',
          '',
        ].join('\n'),
        outboundLinks: ['bwd://beta#details'],
      }),
      story74Document('bwd://beta', { outboundLinks: ['bwd://alpha'] }),
    ];
    expect(() => requireStory74GraphValidator()(closedCycle)).not.toThrow();

    const orphaned = [
      story74Document(INDEX_URI, { outboundLinks: ['bwd://reachable'] }),
      story74Document('bwd://reachable', { outboundLinks: [INDEX_URI] }),
      story74Document('bwd://orphan', { outboundLinks: [INDEX_URI] }),
    ];
    const message = story74GraphFailure(orphaned);
    expect(message).toContain(INDEX_URI);
    expect(message).toContain('bwd://orphan');
  });

  test('[P0] rejects a broken declared edge with its source and full fragment-bearing target', () => {
    const source = 'bwd://source-declared';
    const target = 'bwd://missing-declared#required-part';
    const documents = [
      story74Document(INDEX_URI, { outboundLinks: [source] }),
      story74Document(source, { outboundLinks: [INDEX_URI, target] }),
    ];

    const message = story74GraphFailure(documents);
    expect(message).toContain(source);
    expect(message).toContain(target);
  });

  test('[P0] generation rejects a broken rendered Markdown edge but ignores literal lookalikes', () => {
    const sourceDocument = consumerDocumentationBundle[0]!;
    const target = 'bwd://missing-rendered#required-part';
    const changedBundle = consumerDocumentationBundle.map(document =>
      document.uri === sourceDocument.uri
        ? {
            ...document,
            content: [
              document.content,
              `[Broken destination](${target})`,
              '',
              '`bwd://aaa-ignored-code-span`',
              '',
              '```markdown',
              '[Not navigation](bwd://aaa-ignored-fenced-link)',
              '```',
              '',
            ].join('\n'),
          }
        : document);

    let message: string;
    try {
      story72Documents({ consumerDocumentationBundle: changedBundle });
      throw new Error('Expected generation to reject a rendered dangling link.');
    } catch (error) {
      if (!(error instanceof Error)) throw error;
      message = error.message;
    }
    expect(message).toContain(sourceDocument.uri);
    expect(message).toContain(target);
    expect(message).not.toContain('bwd://aaa-ignored');
  });

  test('[P0] treats raw HTML href and src destinations as fragment-normalized graph edges', () => {
    const source = 'bwd://html-source';
    const asset = 'bwd://html-asset';
    const documents = [
      story74Document(INDEX_URI, { outboundLinks: [source] }),
      story74Document(source, {
        text: [
          '# HTML source',
          '',
          '<a href="bwd://index#catalogue">Index</a>',
          '',
          '<img src="bwd://html-asset#preview" alt="Preview">',
          '',
        ].join('\n'),
      }),
      story74Document(asset, { outboundLinks: [INDEX_URI] }),
    ];

    expect(() => requireStory74GraphValidator()(documents)).not.toThrow();
  });

  test.each([
    [
      'Markdown destination',
      '[Broken](bwd&#58;//missing-markdown#required-part)',
      'bwd://missing-markdown#required-part',
    ],
    [
      'raw HTML href',
      '<a href="bwd&#58;//missing-html-href#required-part">Broken</a>',
      'bwd://missing-html-href#required-part',
    ],
    [
      'raw HTML src',
      '<img src="bwd&#58;//missing-html-src#required-part" alt="Broken">',
      'bwd://missing-html-src#required-part',
    ],
  ] as const)(
    '[P0] decodes and closes an entity-encoded %s',
    (_label, renderedLink, target) => {
      const source = 'bwd://encoded-source';
      const message = story74GraphFailure([
        story74Document(INDEX_URI, { outboundLinks: [source] }),
        story74Document(source, { text: `# Source\n\n${renderedLink}\n` }),
      ]);

      expect(message).toContain(source);
      expect(message).toContain(target);
    },
  );

  test('[P0] reports the same code-point-first source and full target after graph permutations', () => {
    const target = 'bwd://missing-a#full-target';
    const first = [
      story74Document(INDEX_URI, {
        outboundLinks: ['bwd://source-z', 'bwd://source-a'],
      }),
      story74Document('bwd://source-z', {
        outboundLinks: ['bwd://missing-z#full-target', INDEX_URI],
      }),
      story74Document('bwd://source-a', {
        outboundLinks: ['bwd://missing-z-from-a#full-target', target, INDEX_URI],
      }),
    ];
    const permuted = [
      story74Document('bwd://source-a', {
        outboundLinks: [INDEX_URI, target, 'bwd://missing-z-from-a#full-target'],
      }),
      story74Document(INDEX_URI, {
        outboundLinks: ['bwd://source-a', 'bwd://source-z'],
      }),
      story74Document('bwd://source-z', {
        outboundLinks: [INDEX_URI, 'bwd://missing-z#full-target'],
      }),
    ];

    const firstMessage = story74GraphFailure(first);
    const permutedMessage = story74GraphFailure(permuted);
    expect(permutedMessage).toBe(firstMessage);
    expect(firstMessage).toContain('bwd://source-a');
    expect(firstMessage).toContain(target);
  });

  test('[P0] the no-write gate reports a committed-only dangling edge with its check id', () => {
    const fixture = makeKnowledgeCliFixture(false);
    const target = 'bwd://missing-committed#required-part';
    const preservedTimestamp = new Date('2001-02-03T04:05:06.000Z');

    try {
      expect(runKnowledgeCli(fixture.root, bundleGeneratorPath).status).toBe(0);
      expect(runKnowledgeCli(fixture.root, surveyGeneratorPath).status).toBe(0);
      const documents = story74BundleDocuments(readFileSync(fixture.bundle, 'utf8'));
      const source = documents.find(document => document.uri !== INDEX_URI)!;
      const mutated = documents.map(document => document.uri === source.uri
        ? { ...document, outboundLinks: [...document.outboundLinks, target] }
        : document);
      const written = story74WriteFixtureBundle(fixture.bundle, fixture.inventory, mutated);
      utimesSync(fixture.bundle, preservedTimestamp, preservedTimestamp);
      utimesSync(fixture.inventory, preservedTimestamp, preservedTimestamp);
      const bundleMtime = statSync(fixture.bundle).mtimeMs;
      const inventoryMtime = statSync(fixture.inventory).mtimeMs;

      const checked = runKnowledgeCli(fixture.root, contractCheckPath);
      expect(checked.status).toBe(1);
      expect(checked.stderr).toContain('[DKC-LINKS-RESOLVE]');
      expect(checked.stderr).toContain(source.uri);
      expect(checked.stderr).toContain(target);
      expect(readFileSync(fixture.bundle)).toEqual(written.bundleBytes);
      expect(readFileSync(fixture.inventory)).toEqual(written.inventoryBytes);
      expect(statSync(fixture.bundle).mtimeMs).toBe(bundleMtime);
      expect(statSync(fixture.inventory).mtimeMs).toBe(inventoryMtime);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  test('[P0] source-graph validation failures retain the contract-gate check id', () => {
    const fixture = makeKnowledgeCliFixture(false);
    const source = consumerDocumentationBundle[0]!.uri;
    const target = 'bwd://missing-source-graph#required-part';

    try {
      expect(runKnowledgeCli(fixture.root, bundleGeneratorPath).status).toBe(0);
      expect(runKnowledgeCli(fixture.root, surveyGeneratorPath).status).toBe(0);
      const bundleBefore = readFileSync(fixture.bundle);
      const inventoryBefore = readFileSync(fixture.inventory);
      const fixtureModule = readFileSync(fixture.distEntry, 'utf8');
      const brokenLink = JSON.stringify(`\n[Broken source destination](${target})\n`);
      writeFileSync(
        fixture.distEntry,
        `${fixtureModule}\nactual.consumerDocumentationBundle[0].content += ${brokenLink};\n`,
      );

      const checked = runKnowledgeCli(fixture.root, contractCheckPath);
      expect(checked.status).toBe(1);
      expect(checked.stderr).toContain('[DKC-LINKS-RESOLVE]');
      expect(checked.stderr).toContain(source);
      expect(checked.stderr).toContain(target);
      expect(readFileSync(fixture.bundle)).toEqual(bundleBefore);
      expect(readFileSync(fixture.inventory)).toEqual(inventoryBefore);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  test('[P0] direct-index coverage audits committed documents rather than fresh projection', () => {
    const fixture = makeKnowledgeCliFixture(false);

    try {
      expect(runKnowledgeCli(fixture.root, bundleGeneratorPath).status).toBe(0);
      expect(runKnowledgeCli(fixture.root, surveyGeneratorPath).status).toBe(0);
      const documents = story74BundleDocuments(readFileSync(fixture.bundle, 'utf8'));
      const index = documents.find(document => document.uri === INDEX_URI)!;
      const target = index.outboundLinks.find(candidate => documents.some(document =>
        document.uri !== INDEX_URI
        && document.uri !== candidate
        && document.outboundLinks.some(link => link.split('#', 1)[0] === candidate)))!;
      expect(target).toBeDefined();
      const mutated = documents.map(document => document.uri === INDEX_URI
        ? { ...document, outboundLinks: document.outboundLinks.filter(link => link !== target) }
        : document);
      story74WriteFixtureBundle(fixture.bundle, fixture.inventory, mutated);

      const checked = runKnowledgeCli(fixture.root, contractCheckPath);
      expect(checked.status).toBe(1);
      expect(checked.stderr).toContain('[DKC-INDEX-LINKS-ALL]');
      expect(checked.stderr).toContain(target);
    } finally {
      rmSync(fixture.root, { recursive: true, force: true });
    }
  });

  test('[P0] serves the complete source-derived index surface with exact route boundaries', async () => {
    const surface = buildDesignerAddressableSurface(workflowDesignerMcpContract, requireConsumerIndex());
    const documentsByUri = new Map(
      WORKFLOW_DESIGNER_KNOWLEDGE_BASE.map(document => [document.uri, document]),
    );
    expect(Object.fromEntries(ADDRESSABLE_SURFACE_CATEGORIES.map(category => [
      category, surface.filter(row => row.category === category).length,
    ]))).toEqual({
      Index: 1, 'Published consumer documents': 20, Resources: 5, Tools: 11, Prompts: 8,
      'Canonical topics': 9, 'Validated examples': 10,
      'Best-practice documents': 1, 'Use-case documents': 1,
    });
    expect(surface).toHaveLength(66);
    expect(new Set(surface.map(row => row.uri)).size).toBe(66);
    expect(documentsByUri.size).toBe(66);
    expect(new Set(documentsByUri.get(INDEX_URI)?.outboundLinks)).toEqual(
      new Set(surface.filter(row => row.uri !== INDEX_URI).map(row => row.uri)),
    );

    const canonicalBodies: Readonly<Record<string, string>> = {
      'bwd://catalog/diagnostics': JSON.stringify({
        schemaVersion: 1, diagnosticCatalogVersion: canonicalDiagnosticCatalogVersion,
        diagnostics: canonicalDiagnosticCatalog,
      }),
      'bwd://catalog/documentation': expectedDocumentationCatalogBody(),
      'bwd://examples/profiles': JSON.stringify({
        schemaVersion: 1, canonicalHash: canonicalGuidelines.canonicalHash,
        examples: canonicalProfileExamples, promptRecipes: WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES,
      }),
      'bwd://guidelines': canonicalGuidelines.content,
      'bwd://schema/designer-profile': JSON.stringify(DESIGNER_PROFILE_JSON_SCHEMA),
    };
    const expectedBody = (uri: string): string => {
      const body = canonicalBodies[uri] ?? documentsByUri.get(uri)?.text;
      if (body === undefined) throw new Error(`Missing body authority for ${uri}.`);
      return body;
    };

    const client = await connectClient();
    try {
      const listed = await client.listResources();
      expect(listed.resources).toHaveLength(28);
      expect(listed.resources.map(({ uri, mimeType }) => ({ uri, mimeType })))
        .toEqual(workflowDesignerMcpContract.resources.map(({ uri, mimeType }) => ({ uri, mimeType })));
      const returnedBytes: Array<Readonly<{ uri: string; bytes: number }>> = [];
      const missingRoutes: string[] = [];
      for (const row of surface) {
        try {
          const read = await client.readResource({ uri: row.uri });
          expect(read.contents, row.uri).toEqual([{
            uri: row.uri, mimeType: row.mimeType,
            // Candidate cohort semantics are exercised by the installed version-contract smoke.
            text: row.uri === 'bwd://status/version' ? expect.any(String) : expectedBody(row.uri),
          }]);
          const content = read.contents[0]!;
          if (!('text' in content)) throw new Error(`${row.uri} was not textual.`);
          returnedBytes.push({ uri: row.uri, bytes: Buffer.byteLength(content.text, 'utf8') });
        } catch (error) {
          if (
            typeof error === 'object' && error !== null
            && 'code' in error && error.code === -32602
            && 'message' in error && typeof error.message === 'string'
            && error.message.endsWith(`Unknown resource URI: ${row.uri}.`)
          ) {
            missingRoutes.push(row.uri);
            continue;
          }
          throw error;
        }
      }
      expect(missingRoutes, 'every indexed URI must be served').toEqual([]);
      expect(returnedBytes).toHaveLength(surface.length);
      for (const document of WORKFLOW_DESIGNER_KNOWLEDGE_BASE) {
        expect(Buffer.byteLength(document.text, 'utf8'), document.uri).toBeLessThan(1_048_576);
      }
      // NFR31: every indexed read stays below the 1 MiB SLO boundary, including the catalog index.
      for (const response of returnedBytes) {
        expect(response.bytes, response.uri).toBeLessThan(1_048_576);
      }

      // The catalog index is traversable: every row's fragment is served as one JSON part whose
      // entries are exactly the canonical entries for that identity, each below the SLO boundary.
      expect((await client.listResourceTemplates()).resourceTemplates)
        .toEqual(workflowDesignerMcpContract.resourceTemplates);
      const catalog = JSON.parse(expectedBody('bwd://catalog/documentation')) as Readonly<{
        entryCount: number;
        entries: readonly Readonly<{ uri: string }>[];
      }>;
      const fragments = expectedDocumentationFragments();
      expect(catalog.entries.map(row => row.uri)).toEqual([...fragments.keys()]);
      let servedEntries = 0;
      for (const row of catalog.entries) {
        const read = await client.readResource({ uri: row.uri });
        expect(read.contents, row.uri).toEqual([{
          uri: row.uri, mimeType: 'application/json', text: expectedDocumentationFragmentBody(row.uri),
        }]);
        const content = read.contents[0]!;
        if (!('text' in content)) throw new Error(`${row.uri} was not textual.`);
        expect(Buffer.byteLength(content.text, 'utf8'), row.uri).toBeLessThan(1_048_576);
        const fragment: unknown = JSON.parse(content.text);
        if (typeof fragment !== 'object' || fragment === null || !('entries' in fragment)
          || !Array.isArray(fragment.entries)) {
          throw new Error(`${row.uri} lacks its entries array.`);
        }
        servedEntries += fragment.entries.length;
      }
      expect(servedEntries).toBe(catalog.entryCount);
      await expect(client.readResource({ uri: 'bwd://catalog/documentation/onboarding/shape/missing' }))
        .rejects.toMatchObject({ code: -32602 });
      expect(surface.filter(row => row.mimeType === 'text/markdown')).toHaveLength(61);
      expect(surface.filter(row => row.mimeType === 'application/json')).toHaveLength(4);
      expect(surface.filter(row => row.mimeType === 'application/schema+json')).toHaveLength(1);
      const syntheticCategories: Partial<Record<AddressableSurfaceCategory, true>> = {
        Tools: true,
        Prompts: true,
        'Canonical topics': true,
        'Validated examples': true,
      };
      const synthetic = surface.filter(row => syntheticCategories[row.category] === true);
      expect(synthetic).toHaveLength(38);
      const listedUris = new Set(listed.resources.map(resource => resource.uri));
      expect(synthetic.map(row => row.uri).filter(uri => listedUris.has(uri))).toEqual([]);
      expect((await client.listTools()).tools).toEqual(workflowDesignerMcpContract.tools);
      expect((await client.listPrompts()).prompts).toEqual(workflowDesignerMcpContract.prompts);
      expect((await client.listResources()).resources).toEqual(listed.resources);

      for (const uri of [
        'bwd://unknown', `${INDEX_URI}#surface`, `${INDEX_URI}?view=complete`,
        `${INDEX_URI}/`, 'bwd://Index', 'bwd://%69ndex',
      ]) {
        try {
          await client.readResource({ uri });
          throw new Error(`Expected ${uri} to be rejected.`);
        } catch (error) {
          expect(error).toMatchObject({ code: -32602, message: expect.any(String) });
          if (
            typeof error !== 'object' || error === null
            || !('message' in error) || typeof error.message !== 'string'
          ) {
            throw error;
          }
          expect(error.message).toMatch(
            new RegExp(`Unknown resource URI: ${uri.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')}\\.$`, 'u'),
          );
        }
      }
      expect(await client.readResource({ uri: INDEX_URI })).toEqual({
        contents: [{ uri: INDEX_URI, mimeType: 'text/markdown', text: expectedBody(INDEX_URI) }],
      });
    } finally {
      await client.close();
    }
  });
});
