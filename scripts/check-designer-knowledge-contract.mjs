#!/usr/bin/env node
/**
 * PURE GATE over the Workflow Designer knowledge surface. Writes nothing, ever.
 *
 * It answers the one question a byte-compare cannot: is the committed catalogue a TRUE description of
 * the server's contract? Byte-equality only proves the generator was re-run; these checks prove the
 * index serves every URI the contract advertises, advertises nothing the contract does not serve, and
 * agrees with the inventory. Check ids mirror the template family's `KAC-*`, prefixed `DKC-` for this
 * surface, so a CI failure names the broken invariant rather than a diff.
 *
 * | id | invariant |
 * | --- | --- |
 * | `DKC-BUNDLE-PRESENT`     | the generated bundle and the inventory both exist and parse |
 * | `DKC-INDEX-FIRST`        | document [0] is `bwd://index` |
 * | `DKC-INDEX-RESOURCE`     | the contract advertises `bwd://index` as a resource |
 * | `DKC-RESOURCE-COVERAGE`  | every addressable category, URI, MIME type, and count matches its authorities |
 * | `DKC-NO-STALE-URI`       | the addressable registry declares no row outside those authorities |
 * | `DKC-SURFACE-COVERAGE`   | every tool, prompt, topic and example id is named in the index text |
 * | `DKC-DOCUMENT-COVERAGE`  | every tool/prompt/topic/example has its own document, exactly once |
 * | `DKC-UNIQUE-URI`         | no document URI is emitted twice |
 * | `DKC-LINKS-RESOLVE`      | the committed graph is unique, closed, rendered-navigation-aware, and reachable |
 * | `DKC-INDEX-LINKS-ALL`    | the index links to every other document |
 * | `DKC-INVENTORY-AGREES`   | inventory document count, index URI, bundle sha256 and URI/content hashes agree |
 * | `DKC-BUNDLE-CONTENT`     | committed URI/contentHash pairs match their embedded text and current graph |
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DESIGNER_KNOWLEDGE_BUNDLE_PATH,
  DESIGNER_KNOWLEDGE_INDEX_URI,
  DESIGNER_KNOWLEDGE_INVENTORY_PATH,
  DESIGNER_KNOWLEDGE_INVENTORY_SCHEMA_VERSION,
} from './lib/designerKnowledgePathContract.mjs';
import {
  DESIGNER_ADDRESSABLE_SURFACE_CATEGORIES,
  buildDesignerAddressableSurface,
  buildDesignerKnowledgeGraph,
  compareUnicodeCodePoints,
  exampleUriOf,
  loadWorkflowDesignerMcpModule,
  promptUriOf,
  toolUriOf,
  topicUriOf,
  validateDesignerKnowledgeGraph,
} from './lib/designerKnowledgeGraph.mjs';

const failures = [];
const fail = (id, message) => failures.push(`[${id}] ${message}`);
const contentHashOf = (text) =>
  `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;

const countOccurrences = (haystack, needle) => {
  let count = 0;
  let from = 0;
  for (;;) {
    const at = haystack.indexOf(needle, from);
    if (at < 0) return count;
    count += 1;
    from = at + needle.length;
  }
};

if (process.argv.length !== 2) {
  console.error('[designer-knowledge-contract] Usage: node scripts/check-designer-knowledge-contract.mjs');
  process.exit(1);
}

const repositoryRoot = process.cwd();
const bundlePath = resolve(repositoryRoot, DESIGNER_KNOWLEDGE_BUNDLE_PATH);
const inventoryPath = resolve(repositoryRoot, DESIGNER_KNOWLEDGE_INVENTORY_PATH);

if (!existsSync(bundlePath)) {
  console.error(
    `[designer-knowledge-contract] [DKC-BUNDLE-PRESENT] missing ${DESIGNER_KNOWLEDGE_BUNDLE_PATH}. `
      + 'Run `yarn knowledge:designer:bundle`.',
  );
  process.exit(1);
}
if (!existsSync(inventoryPath)) {
  console.error(
    `[designer-knowledge-contract] [DKC-BUNDLE-PRESENT] missing ${DESIGNER_KNOWLEDGE_INVENTORY_PATH}. `
      + 'Run `yarn knowledge:designer:survey`.',
  );
  process.exit(1);
}

let inventory;
try {
  inventory = JSON.parse(readFileSync(inventoryPath, 'utf8'));
} catch (error) {
  console.error(
    `[designer-knowledge-contract] [DKC-BUNDLE-PRESENT] unparseable ${DESIGNER_KNOWLEDGE_INVENTORY_PATH}: `
      + `${error instanceof Error ? error.message : error}`,
  );
  process.exit(1);
}

const bundleBytes = readFileSync(bundlePath);
let committedDocuments;
try {
  const bundleText = bundleBytes.toString('utf8');
  const declaration = 'export const WORKFLOW_DESIGNER_KNOWLEDGE_BASE';
  const declarationStart = bundleText.indexOf(declaration);
  const jsonStart = bundleText.indexOf(' = ', declarationStart) + 3;
  const jsonEnd = bundleText.indexOf(' as const;', jsonStart);
  if (declarationStart < 0 || jsonStart < 3 || jsonEnd < 0) {
    throw new SyntaxError('generated knowledge array declaration is absent');
  }
  committedDocuments = JSON.parse(bundleText.slice(jsonStart, jsonEnd));
  if (!Array.isArray(committedDocuments)) {
    throw new TypeError('generated knowledge declaration is not an array');
  }
} catch (error) {
  console.error(
    `[designer-knowledge-contract] [DKC-BUNDLE-PRESENT] unparseable ${DESIGNER_KNOWLEDGE_BUNDLE_PATH}: `
      + `${error instanceof Error ? error.message : error}`,
  );
  process.exit(1);
}

if (inventory.schemaVersion !== DESIGNER_KNOWLEDGE_INVENTORY_SCHEMA_VERSION) {
  fail(
    'DKC-INVENTORY-AGREES',
    `inventory schemaVersion ${inventory.schemaVersion ?? '(none)'} does not match `
      + `${DESIGNER_KNOWLEDGE_INVENTORY_SCHEMA_VERSION}`,
  );
}

const mcpModule = await loadWorkflowDesignerMcpModule(repositoryRoot);
const contract = mcpModule.workflowDesignerMcpContract;
let addressableSurface;
let documents;
try {
  addressableSurface = buildDesignerAddressableSurface(
    contract,
    mcpModule.consumerDocumentationIndex,
  );
  documents = await buildDesignerKnowledgeGraph(repositoryRoot);
} catch (error) {
  fail(
    'DKC-LINKS-RESOLVE',
    error instanceof Error ? error.message : String(error),
  );
  for (const failure of failures) console.error(`[designer-knowledge-contract] ${failure}`);
  process.exit(1);
}
const uris = documents.map((document) => document.uri);
const known = new Set(uris);
const index = documents[0];

if (index === undefined || index.uri !== DESIGNER_KNOWLEDGE_INDEX_URI) {
  fail('DKC-INDEX-FIRST', `document [0] is ${index?.uri ?? '(none)'}, expected ${DESIGNER_KNOWLEDGE_INDEX_URI}`);
}
if (!contract.resources.some((resource) => resource.uri === DESIGNER_KNOWLEDGE_INDEX_URI)) {
  fail('DKC-INDEX-RESOURCE', `the contract does not advertise ${DESIGNER_KNOWLEDGE_INDEX_URI} as a resource`);
}

const indexText = index?.text ?? '';

/**
 * The complete addressable registry, not the navigation tables that follow it.
 *
 * Every category heading, row count, URI and MIME type is independently compared with the same
 * contract and consumer-document authorities that the graph projects. Scoping stops before the
 * artifact-relative navigation section, so a package README can never masquerade as an MCP URI.
 */
const surfaceStart = indexText.indexOf('## Complete addressable surface (');
const surfaceEnd = indexText.indexOf('\n## Non-coding reading path', surfaceStart + 1);
const addressableSection = surfaceStart < 0
  ? ''
  : indexText.slice(surfaceStart, surfaceEnd < 0 ? undefined : surfaceEnd);
if (addressableSection === '') {
  fail(
    'DKC-RESOURCE-COVERAGE',
    'the index text has no complete addressable-surface registry',
  );
}

const completeSurfaceHeadings = [
  ...indexText.matchAll(/^## Complete addressable surface \((\d+)\)$/gm),
];
if (completeSurfaceHeadings.length !== 1
  || Number(completeSurfaceHeadings[0]?.[1]) !== addressableSurface.length) {
  fail(
    'DKC-RESOURCE-COVERAGE',
    `the complete addressable-surface total is ${
      completeSurfaceHeadings.length === 1 ? completeSurfaceHeadings[0]?.[1] : '(missing or duplicate)'
    }; expected ${addressableSurface.length}`,
  );
}


for (const category of DESIGNER_ADDRESSABLE_SURFACE_CATEGORIES) {
  const entries = addressableSurface.filter(entry => entry.category === category);
  const heading = `### ${category} (${entries.length})`;
  if (countOccurrences(addressableSection, heading) !== 1) {
    fail(
      'DKC-RESOURCE-COVERAGE',
      `${category} does not have exactly one ${entries.length}-row heading`,
    );
  }
}
for (const entry of addressableSurface) {
  const rowPrefix = `| \`${entry.uri}\` | \`${entry.mimeType}\` |`;
  const occurrences = countOccurrences(addressableSection, rowPrefix);
  if (occurrences !== 1) {
    fail(
      'DKC-RESOURCE-COVERAGE',
      `${entry.uri} with MIME type ${entry.mimeType} appears ${occurrences} time(s), expected 1`,
    );
  }
}

const expectedAddressableRows = new Set(
  addressableSurface.map(entry => `${entry.uri}\u0000${entry.mimeType}`),
);
const declaredAddressableRows = [
  ...addressableSection.matchAll(/^\| `([^`]+)` \| `([^`]+)` \|/gm),
].map(match => `${match[1]}\u0000${match[2]}`);
for (const declared of declaredAddressableRows) {
  if (!expectedAddressableRows.has(declared)) {
    const [uri, mimeType] = declared.split('\u0000');
    fail(
      'DKC-NO-STALE-URI',
      `the index declares unexpected addressable row ${uri} with MIME type ${mimeType}`,
    );
  }
}
if (declaredAddressableRows.length !== addressableSurface.length) {
  fail(
    'DKC-RESOURCE-COVERAGE',
    `the index declares ${declaredAddressableRows.length} addressable rows, `
      + `expected ${addressableSurface.length}`,
  );
}

const expectedDocumentUris = [
  DESIGNER_KNOWLEDGE_INDEX_URI,
  ...contract.resources.map((resource) => resource.uri),
  ...contract.tools.map((tool) => toolUriOf(tool.name)),
  ...contract.prompts.map((prompt) => promptUriOf(prompt.name)),
  ...contract.canonicalDocumentation.topicDocuments.map((topic) => topicUriOf(topic.id)),
  ...contract.canonicalDocumentation.profileExamples.map((example) => exampleUriOf(example.id)),
];
for (const expected of new Set(expectedDocumentUris)) {
  const occurrences = uris.filter((uri) => uri === expected).length;
  if (occurrences !== 1) {
    fail('DKC-DOCUMENT-COVERAGE', `${expected} has ${occurrences} document(s) in the bundle, expected 1`);
  }
}
for (const uri of known) {
  if (!new Set(expectedDocumentUris).has(uri)) {
    fail('DKC-NO-STALE-URI', `the bundle carries ${uri}, which the contract does not account for`);
  }
}
if (known.size !== uris.length) {
  fail('DKC-UNIQUE-URI', `${uris.length} document(s) but only ${known.size} distinct URI(s)`);
}

for (const name of [
  ...contract.tools.map((tool) => tool.name),
  ...contract.prompts.map((prompt) => prompt.name),
]) {
  if (!indexText.includes(`\`${name}\``)) {
    fail('DKC-SURFACE-COVERAGE', `the index text does not name \`${name}\``);
  }
}
for (const id of [
  ...contract.canonicalDocumentation.topicDocuments.map((topic) => topic.id),
  ...contract.canonicalDocumentation.profileExamples.map((example) => example.id),
]) {
  if (!indexText.includes(`\`${id}\``)) {
    fail('DKC-SURFACE-COVERAGE', `the index text does not name canonical id \`${id}\``);
  }
}

try {
  validateDesignerKnowledgeGraph(committedDocuments);
} catch (error) {
  fail(
    'DKC-LINKS-RESOLVE',
    error instanceof Error ? error.message : String(error),
  );
}
const committedIndex = committedDocuments.find(
  (document) => document.uri === DESIGNER_KNOWLEDGE_INDEX_URI,
);
const committedUris = committedDocuments.map((document) => document.uri);
const indexLinks = new Set(committedIndex?.outboundLinks ?? []);
for (const uri of committedUris) {
  if (uri === DESIGNER_KNOWLEDGE_INDEX_URI) continue;
  if (!indexLinks.has(uri)) fail('DKC-INDEX-LINKS-ALL', `the index does not link to ${uri}`);
}

const currentDocumentByUri = new Map(documents.map((document) => [document.uri, document]));
const committedDocumentByUri = new Map(
  committedDocuments.map((document) => [document.uri, document]),
);
if (committedDocumentByUri.size !== committedDocuments.length) {
  fail(
    'DKC-BUNDLE-CONTENT',
    `${committedDocuments.length} committed document(s) but only `
      + `${committedDocumentByUri.size} distinct URI(s)`,
  );
}
for (const committed of committedDocuments) {
  const uri = typeof committed?.uri === 'string' ? committed.uri : '(missing URI)';
  const expectedEmbeddedHash = typeof committed?.text === 'string'
    ? contentHashOf(committed.text)
    : '(text is not a string)';
  if (committed?.contentHash !== expectedEmbeddedHash) {
    fail(
      'DKC-BUNDLE-CONTENT',
      `${uri} committed contentHash ${committed?.contentHash ?? '(none)'} `
        + `does not match its embedded exact UTF-8 text identity ${expectedEmbeddedHash}`,
    );
  }
  const current = currentDocumentByUri.get(uri);
  if (current === undefined) {
    fail('DKC-BUNDLE-CONTENT', `${uri} is committed but absent from the current graph`);
  } else if (committed.text !== current.text || committed.contentHash !== current.contentHash) {
    fail(
      'DKC-BUNDLE-CONTENT',
      `${uri} committed text/contentHash pair does not match the current graph`,
    );
  }
}
for (const document of documents) {
  if (!committedDocumentByUri.has(document.uri)) {
    fail('DKC-BUNDLE-CONTENT', `${document.uri} is current but absent from the committed bundle`);
  }
}

const inventoryHashByUri = new Map(
  (inventory.artifacts ?? []).map((artifact) => [artifact.uri, artifact.contentHash]),
);
for (const document of documents) {
  const expectedContentHash = contentHashOf(document.text);
  if (document.contentHash !== expectedContentHash) {
    fail(
      'DKC-INVENTORY-AGREES',
      `${document.uri} document contentHash ${document.contentHash ?? '(none)'} `
        + `does not match exact UTF-8 text identity ${expectedContentHash}`,
    );
  }
  const inventoryContentHash = inventoryHashByUri.get(document.uri);
  if (inventoryContentHash !== expectedContentHash) {
    fail(
      'DKC-INVENTORY-AGREES',
      `${document.uri} inventory contentHash ${inventoryContentHash ?? '(none)'} `
        + `does not match exact UTF-8 text identity ${expectedContentHash}`,
    );
  }
}

const bundleSha = createHash('sha256').update(bundleBytes).digest('hex');
if (inventory.bundle?.sha256 !== bundleSha) {
  fail(
    'DKC-INVENTORY-AGREES',
    `inventory bundle sha256 ${inventory.bundle?.sha256 ?? '(none)'} does not match ${bundleSha}`,
  );
}
if (inventory.bundle?.documentCount !== documents.length) {
  fail(
    'DKC-INVENTORY-AGREES',
    `inventory documentCount ${inventory.bundle?.documentCount ?? '(none)'} does not match ${documents.length}`,
  );
}
if (inventory.bundle?.indexUri !== DESIGNER_KNOWLEDGE_INDEX_URI) {
  fail('DKC-INVENTORY-AGREES', `inventory indexUri ${inventory.bundle?.indexUri ?? '(none)'} is not the index URI`);
}
const inventoryUris = (inventory.artifacts ?? [])
  .map((artifact) => artifact.uri)
  .slice()
  .sort(compareUnicodeCodePoints);
const bundleUris = uris.slice().sort(compareUnicodeCodePoints);
if (JSON.stringify(inventoryUris) !== JSON.stringify(bundleUris)) {
  fail('DKC-INVENTORY-AGREES', 'inventory artifact URIs do not match the bundle document URIs');
}

if (failures.length > 0) {
  for (const failure of failures) console.error(`[designer-knowledge-contract] ${failure}`);
  process.exit(1);
}
console.log(
  `[designer-knowledge-contract] OK — ${documents.length} document(s), ${contract.resources.length} resource(s), `
    + `${contract.tools.length} tool(s), ${contract.prompts.length} prompt(s), `
    + `${contract.canonicalDocumentation.topicDocuments.length} topic(s), `
    + `${contract.canonicalDocumentation.profileExamples.length} example(s); no files written.`,
);
