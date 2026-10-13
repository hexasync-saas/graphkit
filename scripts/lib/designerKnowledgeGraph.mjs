/**
 * Derive the Workflow Designer Knowledge Base documents from the SERVER'S OWN CONTRACT.
 *
 * ⛔ Nothing here is hand-written content. Every document is projected from
 * `workflowDesignerMcpContract` in the BUILT `packages/workflow-designer-mcp/dist/index.js` — the same
 * object `tools/list`, `resources/list` and `prompts/list` answer from — so a tool, resource, prompt,
 * topic or example that is added to the contract and not to the index is a DRIFT FAILURE rather than a
 * silently unlisted surface. This mirrors `scripts/lib/canonicalKnowledgeGraph.mjs` for the template
 * family, which projects the same way from `knowledge-base/**`.
 *
 * ⛔ DETERMINISM IS THE WHOLE POINT. No timestamps, no absolute paths, no `process.env`, no package
 * version (a release bump must not look like index drift), and every list is sorted by a stable key.
 * The drift gate is a byte-compare; a single non-deterministic byte turns it into a coin flip.
 *
 * ⛔ Document [0] is `bwd://index`, the self-describing catalogue. It is the one URI an agent has to
 * know; everything else is reachable from its `outboundLinks`.
 */
import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { marked } from 'marked';
import { decodeHTMLStrict } from 'entities';
import { JSDOM } from 'jsdom';
import {
  DESIGNER_KNOWLEDGE_INDEX_URI,
  DESIGNER_MCP_BUILD_COMMAND,
  DESIGNER_MCP_DIST_ENTRY,
} from './designerKnowledgePathContract.mjs';

export const compareUnicodeCodePoints = (left, right) => {
  let leftIndex = 0;
  let rightIndex = 0;
  while (leftIndex < left.length && rightIndex < right.length) {
    const leftPoint = left.codePointAt(leftIndex);
    const rightPoint = right.codePointAt(rightIndex);
    if (leftPoint !== rightPoint) return leftPoint < rightPoint ? -1 : 1;
    leftIndex += leftPoint > 0xffff ? 2 : 1;
    rightIndex += rightPoint > 0xffff ? 2 : 1;
  }
  return leftIndex < left.length ? 1 : rightIndex < right.length ? -1 : 0;
};
const byKey = (key) => (left, right) =>
  compareUnicodeCodePoints(String(left[key]), String(right[key]));
const canonicalStringSet = (values) =>
  [...new Set(values)].sort(compareUnicodeCodePoints);

const fragmentlessDocumentUri = (target) => {
  const fragment = target.indexOf('#');
  return fragment < 0 ? target : target.slice(0, fragment);
};

/**
 * Parse rendered navigation with the same Markdown and HTML authorities used by the public knowledge
 * graph. Literal code and bare URI text never become tokens. Decode destination entities before
 * classifying their scheme so encoded navigation cannot bypass closure.
 */
const renderedDesignerKnowledgeLinks = (text) => {
  const links = [];
  const addDestination = (value) => {
    const target = decodeHTMLStrict(value);
    if (target.startsWith('bwd://')) links.push(target);
  };
  marked.walkTokens(marked.lexer(text, { gfm: true }), (token) => {
    if (token.type === 'link' || token.type === 'image') {
      addDestination(token.href);
      return;
    }
    if (token.type !== 'html') return;

    const pending = [...JSDOM.fragment(token.raw).childNodes];
    while (pending.length > 0) {
      const node = pending.pop();
      if (node.nodeType !== 1) continue;
      for (const attribute of node.attributes) {
        const name = attribute.localName.toLowerCase().split(':').at(-1);
        if (name === 'href' || name === 'src') addDestination(attribute.value);
      }
      pending.push(...node.childNodes);
      if (node.localName === 'template') pending.push(...node.content.childNodes);
    }
  });
  return canonicalStringSet(links);
};

/**
 * One fail-closed graph audit for generation, the read-only contract gate, and focused mutation tests.
 * Diagnostics are selected in Unicode code-point order so input and edge permutations cannot change
 * the reported source or full (fragment-bearing) target.
 */
export const validateDesignerKnowledgeGraph = (documents) => {
  const rootCount = documents.filter(({ uri }) => uri === DESIGNER_KNOWLEDGE_INDEX_URI).length;
  if (rootCount !== 1) {
    throw new TypeError(
      `Workflow Designer knowledge graph must contain exactly one fragmentless `
      + `${DESIGNER_KNOWLEDGE_INDEX_URI}; found ${rootCount}.`,
    );
  }

  const invalidDocumentUri = documents
    .map(({ uri }) => uri)
    .filter((uri) => !uri.startsWith('bwd://') || uri.includes('#'))
    .sort(compareUnicodeCodePoints)[0];
  if (invalidDocumentUri !== undefined) {
    throw new TypeError(
      `Workflow Designer knowledge document URI must be a fragmentless bwd:// URI: `
      + `${invalidDocumentUri}.`,
    );
  }

  const sortedUris = documents.map(({ uri }) => uri).sort(compareUnicodeCodePoints);
  const duplicateUri = sortedUris.find((uri, index) => index > 0 && uri === sortedUris[index - 1]);
  if (duplicateUri !== undefined) {
    throw new TypeError(
      `Workflow Designer knowledge graph contains duplicate document URI ${duplicateUri}.`,
    );
  }

  const documentByUri = new Map(documents.map((document) => [document.uri, document]));
  const edgesBySource = new Map();
  for (const document of [...documents].sort(byKey('uri'))) {
    const targets = canonicalStringSet([
      ...document.outboundLinks,
      ...renderedDesignerKnowledgeLinks(document.text),
    ]);
    edgesBySource.set(document.uri, targets.map((target) => ({
      full: target,
      documentUri: fragmentlessDocumentUri(target),
    })));
  }

  for (const [source, edges] of edgesBySource) {
    const missing = edges.find(({ documentUri }) => !documentByUri.has(documentUri));
    if (missing !== undefined) {
      throw new TypeError(
        `Workflow Designer knowledge document ${source} links to missing document ${missing.full}.`,
      );
    }
  }

  const reached = new Set([DESIGNER_KNOWLEDGE_INDEX_URI]);
  const pending = [DESIGNER_KNOWLEDGE_INDEX_URI];
  while (pending.length > 0) {
    const source = pending.pop();
    for (const { documentUri } of edgesBySource.get(source)) {
      if (reached.has(documentUri)) continue;
      reached.add(documentUri);
      pending.push(documentUri);
    }
  }

  const orphan = sortedUris.find((uri) => !reached.has(uri));
  if (orphan !== undefined) {
    throw new TypeError(
      `Workflow Designer knowledge document ${orphan} is unreachable from `
      + `${DESIGNER_KNOWLEDGE_INDEX_URI}.`,
    );
  }
};

const canonicalizeJson = (value, jsonSchema, parentKey) => {
  if (Array.isArray(value)) {
    const items = value.map((item) => canonicalizeJson(item, jsonSchema, undefined));
    if (jsonSchema && (parentKey === 'required' || parentKey === 'enum')) {
      items.sort((left, right) =>
        compareUnicodeCodePoints(JSON.stringify(left), JSON.stringify(right)));
    }
    return items;
  }
  if (value !== null && typeof value === 'object') {
    return Object.fromEntries(
      Object.keys(value)
        .sort(compareUnicodeCodePoints)
        .map((key) => [key, canonicalizeJson(value[key], jsonSchema, key)]),
    );
  }
  return value;
};

const contentHashOf = (text) =>
  `sha256:${createHash('sha256').update(text, 'utf8').digest('hex')}`;

/**
 * Load the contract from `dist/`, or REFUSE.
 *
 * A partial bundle emitted from a missing build would be committed, byte-compared against itself and
 * pass forever, so an absent `dist/` fails loudly and names the command instead.
 */
export const loadWorkflowDesignerMcpModule = async (repositoryRoot) => {
  const distPath = resolve(repositoryRoot, DESIGNER_MCP_DIST_ENTRY);
  if (!existsSync(distPath)) {
    throw new Error(
      `[designer-knowledge] Missing ${DESIGNER_MCP_DIST_ENTRY}. Run \`${DESIGNER_MCP_BUILD_COMMAND}\` first.`,
    );
  }
  const module = await import(pathToFileURL(distPath).href);
  if (module.workflowDesignerMcpContract === undefined) {
    throw new Error(
      `[designer-knowledge] ${DESIGNER_MCP_DIST_ENTRY} does not export workflowDesignerMcpContract.`,
    );
  }
  if (module.WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES === undefined) {
    throw new Error(
      `[designer-knowledge] ${DESIGNER_MCP_DIST_ENTRY} does not export WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES.`,
    );
  }
  return module;
};

export const loadWorkflowDesignerMcpContract = async (repositoryRoot) =>
  (await loadWorkflowDesignerMcpModule(repositoryRoot)).workflowDesignerMcpContract;

/**
 * Load the canonical renderer, so a topic document carries the REAL rendered Markdown a client gets
 * from `bwd_explain` rather than a second paraphrase of it.
 */
const loadCanonicalRenderer = async () => {
  const docs = await import('@beehexa/workflow-designer-docs');
  if (typeof docs.renderCanonicalExplanation !== 'function') {
    throw new Error(
      '[designer-knowledge] @beehexa/workflow-designer-docs does not export renderCanonicalExplanation.',
    );
  }
  return docs.renderCanonicalExplanation;
};

const slugOf = (uri) => uri.replace(/^bwd:\/\//, '').replace(/[^a-z0-9]+/gi, '-').toLowerCase();

const resourceUriOf = (resource) => resource.uri;
export const toolUriOf = (name) => `bwd://tool/${name}`;
export const promptUriOf = (name) => `bwd://prompt/${name}`;
export const topicUriOf = (id) => `bwd://topic/${id}`;
export const exampleUriOf = (id) => `bwd://example/${id}`;

export const DESIGNER_ADDRESSABLE_SURFACE_CATEGORIES = Object.freeze([
  'Index',
  'Published consumer documents',
  'Resources',
  'Tools',
  'Prompts',
  'Canonical topics',
  'Validated examples',
  'Best-practice documents',
  'Use-case documents',
]);

/**
 * Join every authority that contributes an addressable document into one canonical registry.
 *
 * Consumer-document rows classify contract resources; artifact-relative package navigation never
 * enters this registry. The result is category-ordered, URI-ordered, and rejects an authority shape
 * that would publish one URI twice or classify a document without a matching MCP resource.
 */
export const buildDesignerAddressableSurface = (contract, consumerDocumentationIndex) => {
  const resourcesByUri = new Map();
  for (const resource of contract.resources) {
    if (resourcesByUri.has(resource.uri)) {
      throw new TypeError(`Duplicate Workflow Designer MCP resource URI ${resource.uri}.`);
    }
    resourcesByUri.set(resource.uri, resource);
  }

  const entriesByCategory = new Map(
    DESIGNER_ADDRESSABLE_SURFACE_CATEGORIES.map(category => [category, []]),
  );
  const seenUris = new Set();
  const add = (category, uri, mimeType, identity, description, accessPath) => {
    const categoryEntries = entriesByCategory.get(category);
    if (categoryEntries === undefined) {
      throw new TypeError(`Unknown Workflow Designer addressable category ${category}.`);
    }
    if (seenUris.has(uri)) {
      throw new TypeError(`Duplicate Workflow Designer addressable URI ${uri}.`);
    }
    seenUris.add(uri);
    categoryEntries.push(Object.freeze({
      category,
      uri,
      mimeType,
      identity,
      description,
      accessPath,
    }));
  };

  const indexResource = resourcesByUri.get(DESIGNER_KNOWLEDGE_INDEX_URI);
  if (indexResource === undefined) {
    throw new TypeError(
      `${DESIGNER_KNOWLEDGE_INDEX_URI} is absent from the Workflow Designer MCP resource contract.`,
    );
  }
  add(
    'Index',
    indexResource.uri,
    indexResource.mimeType,
    indexResource.name,
    indexResource.description,
    'resources/read',
  );

  const classifiedConsumerUris = new Set();
  for (const entry of consumerDocumentationIndex) {
    if (entry.locatorKind !== 'mcp-uri') continue;
    const resource = resourcesByUri.get(entry.locator);
    if (resource === undefined) {
      throw new TypeError(
        `Published consumer document ${entry.id} has no MCP resource ${entry.locator}.`,
      );
    }
    const category = entry.documentClass === 'best-practice'
      ? 'Best-practice documents'
      : entry.documentClass === 'use-case'
        ? 'Use-case documents'
        : 'Published consumer documents';
    add(
      category,
      entry.locator,
      resource.mimeType,
      entry.id,
      entry.title,
      'resources/read',
    );
    classifiedConsumerUris.add(entry.locator);
  }

  for (const resource of contract.resources) {
    if (resource.uri === DESIGNER_KNOWLEDGE_INDEX_URI
      || classifiedConsumerUris.has(resource.uri)) continue;
    add(
      'Resources',
      resource.uri,
      resource.mimeType,
      resource.name,
      resource.description,
      'resources/read',
    );
  }
  for (const tool of contract.tools) {
    add(
      'Tools',
      toolUriOf(tool.name),
      'text/markdown',
      tool.name,
      tool.description,
      'resources/read',
    );
  }
  for (const prompt of contract.prompts) {
    add(
      'Prompts',
      promptUriOf(prompt.name),
      'text/markdown',
      prompt.name,
      prompt.description,
      'resources/read',
    );
  }
  for (const topic of contract.canonicalDocumentation.topicDocuments) {
    add(
      'Canonical topics',
      topicUriOf(topic.id),
      'text/markdown',
      topic.id,
      `Topic version ${topic.version}; ${topic.fields.length} fields.`,
      'resources/read',
    );
  }
  for (const example of contract.canonicalDocumentation.profileExamples) {
    add(
      'Validated examples',
      exampleUriOf(example.id),
      'text/markdown',
      example.id,
      example.title,
      'resources/read',
    );
  }

  return Object.freeze(DESIGNER_ADDRESSABLE_SURFACE_CATEGORIES.flatMap(category =>
    entriesByCategory.get(category).sort(byKey('uri'))));
};

const renderTable = (header, rows) => [
  `| ${header.join(' | ')} |`,
  `| ${header.map(() => '---').join(' | ')} |`,
  ...rows.map((row) => `| ${row.join(' | ')} |`),
];

const CONSUMER_DOCUMENTATION_SECTIONS = Object.freeze([
  Object.freeze({ documentClass: 'chapter', heading: 'Chapters' }),
  Object.freeze({ documentClass: 'generated-reference', heading: 'Generated references' }),
  Object.freeze({ documentClass: 'package-readme', heading: 'Package READMEs' }),
  Object.freeze({ documentClass: 'example-document', heading: 'Example documents' }),
  Object.freeze({ documentClass: 'best-practice', heading: 'Best-practice documents' }),
  Object.freeze({ documentClass: 'use-case', heading: 'Use-case documents' }),
]);

const escapeConsumerDocumentationTableCell = (value) => String(value)
  .replaceAll('&', '&amp;')
  .replaceAll('\\', '&#92;')
  .replaceAll('|', '&#124;')
  .replaceAll('`', '&#96;')
  .replace(/\r\n|\r|\n/g, '<br>');

const consumerDocumentationCodeCell = (value) =>
  `\`${escapeConsumerDocumentationTableCell(value)}\``;

const renderConsumerDocumentationSection = (entries) => {
  const lines = [`## Consumer documentation (${entries.length})`, ''];
  for (const section of CONSUMER_DOCUMENTATION_SECTIONS) {
    const rows = entries
      .filter(entry => entry.documentClass === section.documentClass)
      .sort(byKey('id'));
    lines.push(`### ${section.heading} (${rows.length})`, '');
    if (rows.length === 0) {
      lines.push(`Standalone ${section.heading.toLowerCase()}: none are currently published.`, '');
      continue;
    }
    lines.push(
      ...renderTable(
        ['id', 'title', 'owning artifact', 'locator kind', 'locator'],
        rows.map(entry => [
          consumerDocumentationCodeCell(entry.id),
          escapeConsumerDocumentationTableCell(entry.title),
          entry.owningArtifact === null
            ? '—'
            : consumerDocumentationCodeCell(entry.owningArtifact),
          consumerDocumentationCodeCell(entry.locatorKind),
          consumerDocumentationCodeCell(entry.locator),
        ]),
      ),
      '',
    );
  }
  return lines;
};

const renderNonCodingReadingPathSection = (entries) => {
  const included = entries
    .filter((entry) => entry.nonCodingPath.status === 'included')
    .sort((left, right) => left.nonCodingPath.step - right.nonCodingPath.step);
  const outside = entries
    .filter((entry) => entry.nonCodingPath.status === 'outside')
    .sort(byKey('id'));
  return [
    `## Non-coding reading path (${included.length} steps)`,
    '',
    'Follow the numbered documents in order. Documents marked outside remain available as optional technical reference.',
    '',
    ...renderTable(
      ['step', 'status', 'id', 'title', 'uri'],
      [...included, ...outside].map((entry) => [
        entry.nonCodingPath.status === 'included'
          ? String(entry.nonCodingPath.step)
          : '—',
        entry.nonCodingPath.status,
        consumerDocumentationCodeCell(entry.id),
        escapeConsumerDocumentationTableCell(entry.title),
        consumerDocumentationCodeCell(entry.uri),
      ]),
    ),
    '',
  ];
};

const renderAddressableSurface = (entries, contractResourceCount) => {
  const countOf = (category) =>
    entries.filter(entry => entry.category === category).length;
  const counted = (count, singular, plural) => `${count} ${count === 1 ? singular : plural}`;
  const index = countOf('Index');
  const published = countOf('Published consumer documents');
  const remaining = countOf('Resources');
  const bestPractice = countOf('Best-practice documents');
  const useCase = countOf('Use-case documents');
  if (index + published + remaining + bestPractice + useCase !== contractResourceCount) {
    throw new TypeError(
      `The ${contractResourceCount} contract resources do not equal ${index} + ${published} + `
        + `${remaining} + ${bestPractice} + ${useCase} addressable resource partitions.`,
    );
  }
  const lines = [
    `## Complete addressable surface (${entries.length})`,
    '',
    'Each row identifies one MCP resource or one stable generated-document identity. The MIME type',
    'describes that indexed document. Read every exact URI with `resources/read`; the access path',
    'records that document-delivery operation while tools and prompts retain their separate',
    'execution and retrieval operations.',
    '',
    `The MCP resource contract closes as ${counted(contractResourceCount, 'resource', 'resources')} = `
      + `${counted(index, 'index', 'indexes')} +`,
    `${counted(published, 'published consumer document', 'published consumer documents')} + `
      + `${counted(remaining, 'remaining resource', 'remaining resources')} + `
      + `${counted(bestPractice, 'best-practice document', 'best-practice documents')} + `
      + `${counted(useCase, 'use-case document', 'use-case documents')}.`,
    '',
  ];
  for (const category of DESIGNER_ADDRESSABLE_SURFACE_CATEGORIES) {
    const rows = entries.filter(entry => entry.category === category);
    lines.push(`### ${category} (${rows.length})`, '');
    if (rows.length === 0) {
      lines.push(`${category}: none are currently published.`, '');
      continue;
    }
    if (category === 'Tools') {
      lines.push(
        'Each tool URI is the stable identity of its full input-schema document. Read that document',
        'with `resources/read`; use `tools/list` for the advertised schema and `tools/call` to run the',
        'tool.',
        '',
      );
    }
    if (category === 'Prompts') {
      lines.push(
        'Read each prompt document with `resources/read`; use `prompts/list` for advertised arguments',
        'and `prompts/get` to retrieve the operational prompt messages.',
        '',
      );
    }
    if (category === 'Validated examples') {
      lines.push(
        'Read each validated example document with `resources/read`; use `tools/call` with',
        '`bwd_generate_example` to generate the separate JSON-text example envelope.',
        '',
      );
    }
    lines.push(
      ...renderTable(
        ['uri', 'mimeType', 'access path', 'identity', 'description'],
        rows.map(entry => [
          consumerDocumentationCodeCell(entry.uri),
          consumerDocumentationCodeCell(entry.mimeType),
          consumerDocumentationCodeCell(entry.accessPath),
          consumerDocumentationCodeCell(entry.identity),
          escapeConsumerDocumentationTableCell(entry.description),
        ]),
      ),
      '',
    );
  }
  return lines;
};

const renderIndexText = (
  contract,
  consumerDocumentationManifest,
  consumerDocumentationIndex,
  addressableSurface,
) => {
  const lookupKinds = canonicalStringSet(
    contract.canonicalDocumentation.lookupEntries.map((entry) => entry.kind),
  );
  const lines = [
    '# Workflow Designer MCP — complete resource index',
    '',
    `Server \`${contract.server.machineId}\` (${contract.server.displayName}), MCP protocol `
      + `\`${contract.server.protocolVersion}\`.`,
    '',
    `This document is served at \`${DESIGNER_KNOWLEDGE_INDEX_URI}\` and is document [0] of the generated`,
    'Workflow Designer Knowledge Base. Read it once and you have the whole addressable surface: every',
    'published consumer document, resource, tool, prompt, canonical topic, validated example,',
    'best-practice document, and use-case document, with its stable URI and MIME type. You do not need',
    'to know any other URI in advance.',
    '',
    ...renderAddressableSurface(addressableSurface, contract.resources.length),
    ...renderNonCodingReadingPathSection(consumerDocumentationManifest),
    ...renderConsumerDocumentationSection(consumerDocumentationIndex),
    '## Documentation lookup',
    '',
    `${contract.canonicalDocumentation.lookupEntries.length} canonical lookup entries, searchable with`,
    `\`bwd_lookup\` over kinds ${lookupKinds.map((kind) => `\`${kind}\``).join(', ')}. Read`,
    '`bwd://catalog/documentation` for the navigation index: each row names one `{topicId, kind, key}`',
    'lookup identity and the URI of its fragment, which `resources/read` serves as one JSON part.',
    '`entryCount` counts canonical entries; `identityCount` counts rows, because one identity can hold',
    'several entries filed under different field paths.',
    ...(contract.resourceTemplates.length === 0 ? [] : [
      `Fragment URIs follow the ${contract.resourceTemplates.length} resource template(s) advertised by`,
      '`resources/templates/list`; read the catalog index for each concrete fragment URI.',
    ]),
    '',
    `Diagnostic catalog version: \`${contract.canonicalDocumentation.diagnosticCatalogVersion}\`.`,
    `Canonical documentation hash: \`${contract.canonicalDocumentation.canonicalHash}\`.`,
    '',
  ];
  return `${lines.join('\n')}\n`;
};

const renderJson = (value, options = {}) => [
  '```json',
  JSON.stringify(canonicalizeJson(value, options.jsonSchema === true, undefined), null, 2),
  '```',
];

const renderResourceText = (resource) => `${[
  `# Resource \`${resource.uri}\``,
  '',
  resource.name,
  '',
  resource.description,
  '',
  `Media type: \`${resource.mimeType}\`.`,
  '',
  `Read it with an MCP \`resources/read\` request for \`${resource.uri}\`.`,
  '',
  `Catalogue: \`${DESIGNER_KNOWLEDGE_INDEX_URI}\`.`,
  '',
].join('\n')}\n`;

const renderToolText = (tool) => `${[
  `# Tool \`${tool.name}\``,
  '',
  tool.description,
  '',
  '## Input schema',
  '',
  ...renderJson(tool.inputSchema, { jsonSchema: true }),
  '',
  `Call it with an MCP \`tools/call\` request naming \`${tool.name}\`.`,
  '',
  `Catalogue: \`${DESIGNER_KNOWLEDGE_INDEX_URI}\`.`,
  '',
].join('\n')}\n`;

const renderPromptText = (prompt, recipe) => `${[
  `# Prompt \`${prompt.name}\``,
  '',
  prompt.description,
  '',
  '## Arguments',
  '',
  ...(prompt.arguments === undefined || prompt.arguments.length === 0
    ? ['None.']
    : renderTable(
      ['name', 'required', 'description'],
      [...prompt.arguments].sort(byKey('name')).map((argument) => [
        `\`${argument.name}\``,
        argument.required === true ? 'yes' : 'no',
        argument.description,
      ]),
    )),
  '',
  '## Canonical sources',
  '',
  `Examples: ${recipe === undefined || recipe.exampleIds.length === 0
    ? 'none'
    : canonicalStringSet(recipe.exampleIds).map((id) => `\`${id}\``).join(', ')}.`,
  `Topics: ${recipe === undefined || recipe.topicIds.length === 0
    ? 'none'
    : canonicalStringSet(recipe.topicIds).map((id) => `\`${id}\``).join(', ')}.`,
  '',
  `Fetch it with an MCP \`prompts/get\` request naming \`${prompt.name}\`.`,
  '',
  `Catalogue: \`${DESIGNER_KNOWLEDGE_INDEX_URI}\`.`,
  '',
].join('\n')}\n`;

const renderExampleText = (example) => `${[
  `# Example \`${example.id}\` — ${example.title}`,
  '',
  example.explanation,
  '',
  `Canonical topics: ${canonicalStringSet(example.topicIds).map((id) => `\`${id}\``).join(', ')}.`,
  `Related diagnostics: ${example.relatedDiagnosticCodes.length === 0
    ? 'none'
    : canonicalStringSet(example.relatedDiagnosticCodes).map((code) => `\`${code}\``).join(', ')}.`,
  '',
  '## Governing schema paths',
  '',
  ...canonicalStringSet(example.schemaPaths).map((path) => `- \`${path}\``),
  '',
  '## Validated Designer Profile source',
  '',
  ...renderJson(example.source),
  '',
  `Retrieve it with \`bwd_generate_example\` using \`exampleId: "${example.id}"\`.`,
  '',
  `Catalogue: \`${DESIGNER_KNOWLEDGE_INDEX_URI}\`.`,
  '',
].join('\n')}\n`;

/**
 * Build the whole document graph.
 *
 * Shape is the sibling's exactly — `{uri, slug, title, text, outboundLinks}` — so one reader works on
 * both knowledge bases. `privateReference` is deliberately never emitted: the designer surface has no
 * private root behind it, and an always-absent optional field would be noise in every document.
 */
export const buildDesignerKnowledgeGraph = async (repositoryRoot) => {
  const module = await loadWorkflowDesignerMcpModule(repositoryRoot);
  return buildDesignerKnowledgeDocuments({
    contract: module.workflowDesignerMcpContract,
    promptRecipes: module.WORKFLOW_DESIGNER_MCP_PROMPT_RECIPES,
    renderCanonicalExplanation: typeof module.renderCanonicalExplanation === 'function'
      ? module.renderCanonicalExplanation
      : await loadCanonicalRenderer(),
    consumerDocumentationBundle: module.consumerDocumentationBundle,
    consumerDocumentationManifest: module.consumerDocumentationManifest,
    consumerDocumentationIndex: module.consumerDocumentationIndex,
  });
};

/**
 * The PURE projection, with the contract injected.
 *
 * ⛔ It exists so the in-repository drift spec can re-derive the bundle from the TYPESCRIPT SOURCE it
 * imports, with no `dist/` and no subprocess. A drift gate that only runs when somebody remembers to
 * run a script is a gate that catches staleness after it has already shipped.
 */
export const buildDesignerKnowledgeDocuments = ({
  contract,
  promptRecipes,
  renderCanonicalExplanation,
  consumerDocumentationBundle = [],
  consumerDocumentationManifest,
  consumerDocumentationIndex,
}) => {
  const consumerDocumentsByUri = new Map(
    consumerDocumentationBundle.map((document) => [document.uri, document]),
  );
  const consumerManifestByUri = new Map(
    consumerDocumentationManifest.map((entry) => [entry.uri, entry]),
  );
  const recipes = promptRecipes;

  const topics = [...contract.canonicalDocumentation.topicDocuments].sort(byKey('id'));
  const examples = [...contract.canonicalDocumentation.profileExamples].sort(byKey('id'));
  const topicIds = new Set(topics.map((topic) => topic.id));
  const exampleIds = new Set(examples.map((example) => example.id));
  const addressableSurface = buildDesignerAddressableSurface(
    contract,
    consumerDocumentationIndex,
  );


  const indexDocument = {
    uri: DESIGNER_KNOWLEDGE_INDEX_URI,
    slug: 'index',
    title: 'Workflow Designer MCP — complete resource index',
    text: renderIndexText(
      contract,
      consumerDocumentationManifest,
      consumerDocumentationIndex,
      addressableSurface,
    ),
    outboundLinks: [],
  };

  const rest = [];
  for (const resource of [...contract.resources].sort(byKey('uri'))) {
    if (resource.uri === DESIGNER_KNOWLEDGE_INDEX_URI) continue;
    const consumerDocument = consumerDocumentsByUri.get(resource.uri);
    const consumerEntry = consumerManifestByUri.get(resource.uri);
    const links = [DESIGNER_KNOWLEDGE_INDEX_URI];
    const relatedTopicIds = consumerEntry?.relatedTopicIds ?? [];
    const usesCanonicalTopicBase = resource.uri === 'bwd://docs/troubleshooting'
      || resource.uri === 'bwd://docs/diagnostics-reference';
    if (usesCanonicalTopicBase && relatedTopicIds.some((topicId) => topicIds.has(topicId))) {
      links.push('bwd://guidelines');
    } else {
      for (const topicId of canonicalStringSet(relatedTopicIds)) {
        if (topicIds.has(topicId)) links.push(topicUriOf(topicId));
      }
    }
    if (resource.uri === 'bwd://docs/troubleshooting'
      && consumerDocumentsByUri.has('bwd://docs/diagnostics-reference')) {
      links.splice(1, 0, 'bwd://docs/diagnostics-reference');
    }
    if (resource.uri === 'bwd://docs/diagnostics-reference'
      && consumerDocumentsByUri.has('bwd://docs/troubleshooting')) {
      links.splice(1, 0, 'bwd://docs/troubleshooting');
    }
    rest.push({
      uri: resourceUriOf(resource),
      slug: slugOf(resource.uri),
      title: resource.name,
      text: consumerDocument?.content ?? renderResourceText(resource),
      outboundLinks: canonicalStringSet(links),
    });
  }
  for (const tool of [...contract.tools].sort(byKey('name'))) {
    rest.push({
      uri: toolUriOf(tool.name),
      slug: slugOf(toolUriOf(tool.name)),
      title: `Tool ${tool.name}`,
      text: renderToolText(tool),
      outboundLinks: [DESIGNER_KNOWLEDGE_INDEX_URI],
    });
  }
  for (const prompt of [...contract.prompts].sort(byKey('name'))) {
    const recipe = recipes?.[prompt.name];
    const links = [DESIGNER_KNOWLEDGE_INDEX_URI];
    for (const id of canonicalStringSet(recipe?.exampleIds ?? [])) {
      if (exampleIds.has(id)) links.push(exampleUriOf(id));
    }
    for (const id of canonicalStringSet(recipe?.topicIds ?? [])) {
      if (topicIds.has(id)) links.push(topicUriOf(id));
    }
    rest.push({
      uri: promptUriOf(prompt.name),
      slug: slugOf(promptUriOf(prompt.name)),
      title: `Prompt ${prompt.name}`,
      text: renderPromptText(prompt, recipe),
      outboundLinks: canonicalStringSet(links),
    });
  }
  for (const topic of topics) {
    const links = [DESIGNER_KNOWLEDGE_INDEX_URI];
    for (const id of canonicalStringSet(topic.relatedTopicIds)) {
      if (topicIds.has(id) && id !== topic.id) links.push(topicUriOf(id));
    }
    rest.push({
      uri: topicUriOf(topic.id),
      slug: slugOf(topicUriOf(topic.id)),
      title: `Workflow Designer topic ${topic.id}`,
      text: renderCanonicalExplanation({ topicId: topic.id }),
      outboundLinks: canonicalStringSet(links),
    });
  }
  for (const example of examples) {
    const links = [DESIGNER_KNOWLEDGE_INDEX_URI];
    for (const id of canonicalStringSet(example.topicIds)) {
      if (topicIds.has(id)) links.push(topicUriOf(id));
    }
    rest.push({
      uri: exampleUriOf(example.id),
      slug: slugOf(exampleUriOf(example.id)),
      title: `Example ${example.id} — ${example.title}`,
      text: renderExampleText(example),
      outboundLinks: canonicalStringSet(links),
    });
  }

  rest.sort(byKey('uri'));
  const generatedUris = [DESIGNER_KNOWLEDGE_INDEX_URI, ...rest.map(document => document.uri)]
    .sort(compareUnicodeCodePoints);
  const registeredUris = addressableSurface.map(entry => entry.uri).sort(compareUnicodeCodePoints);
  if (generatedUris.length !== registeredUris.length
    || generatedUris.some((uri, index) => uri !== registeredUris[index])) {
    throw new TypeError(
      'Workflow Designer addressable registry and generated document graph do not have the same URIs.',
    );
  }
  indexDocument.outboundLinks = addressableSurface
    .filter(entry => entry.uri !== DESIGNER_KNOWLEDGE_INDEX_URI)
    .map(entry => entry.uri);
  const documents = [indexDocument, ...rest];
  for (const document of documents) {
    document.outboundLinks = canonicalStringSet(document.outboundLinks);
    document.contentHash = contentHashOf(document.text);
  }
  validateDesignerKnowledgeGraph(documents);
  return documents;
};

/**
 * The exact bytes `tools/bundle-designer-knowledge.mjs` writes.
 *
 * ⛔ ONE renderer, read by the generator AND by the drift spec. A second copy of this template is how a
 * byte-compare quietly starts comparing two different formats.
 */
export const renderDesignerKnowledgeBundleModule = (documents) =>
  `/** GENERATED by tools/bundle-designer-knowledge.mjs — do not edit. */
export interface KnowledgeDocument {
  readonly uri: string;
  readonly slug: string;
  readonly title: string;
  readonly text: string;
  readonly contentHash: string;
  readonly outboundLinks: readonly string[];
  readonly privateReference?: string;
}

export const WORKFLOW_DESIGNER_KNOWLEDGE_BASE: readonly KnowledgeDocument[] = ${
    JSON.stringify(documents, null, 2)
  } as const;
`;
