#!/usr/bin/env node
/**
 * The Workflow Designer analogue of `scripts/build-knowledge-artifact-survey.mjs`.
 *
 * It writes ONE inventory artifact describing the designer knowledge surface — `schemaVersion`,
 * `sourceSets`, `artifacts`, `components` — so `scripts/check-designer-knowledge-contract.mjs` can OWN
 * that surface the way `documentation-artifact-inventory.json` owns the template documentation. Without
 * it the only description of the surface is the bundle itself, and an artifact cannot be its own gate.
 *
 * ⛔ Generate-then-byte-compare: `--check` re-derives and compares bytes, prints `DRIFT —` and exits 1.
 * ⛔ Deterministic: repository-relative paths only, no timestamps, no package version, stable sort.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DESIGNER_KNOWLEDGE_BUNDLE_PATH,
  DESIGNER_KNOWLEDGE_INDEX_URI,
  DESIGNER_KNOWLEDGE_INVENTORY_PATH,
  DESIGNER_KNOWLEDGE_INVENTORY_SCHEMA_VERSION,
} from './lib/designerKnowledgePathContract.mjs';
import {
  buildDesignerKnowledgeGraph,
  compareUnicodeCodePoints,
  renderDesignerKnowledgeBundleModule,
} from './lib/designerKnowledgeGraph.mjs';

const GENERATOR = 'scripts/build-designer-knowledge-survey.mjs';
const BUNDLE_GENERATOR = 'tools/bundle-designer-knowledge.mjs';

/**
 * Which addressing kind a document belongs to, and which upstream it was projected FROM.
 *
 * `component` is the addressing kind (what a client asks for); `sourceSet` is the authority the content
 * came out of. Keeping them separate is what lets the contract gate say "the contract serves 7
 * resources" without also claiming the canonical docs package owns them.
 */
export const classifyDesignerKnowledgeDocument = (uri) => {
  if (uri === DESIGNER_KNOWLEDGE_INDEX_URI) {
    return { component: 'catalogue', sourceSet: 'designer-mcp-contract' };
  }
  if (uri.startsWith('bwd://tool/')) return { component: 'tools', sourceSet: 'designer-mcp-contract' };
  if (uri.startsWith('bwd://prompt/')) return { component: 'prompts', sourceSet: 'designer-mcp-contract' };
  if (uri.startsWith('bwd://topic/')) {
    return { component: 'topics', sourceSet: 'canonical-documentation' };
  }
  if (uri.startsWith('bwd://example/')) {
    return { component: 'examples', sourceSet: 'canonical-documentation' };
  }
  return { component: 'resources', sourceSet: 'designer-mcp-contract' };
};


export const createDesignerKnowledgeSurvey = (documents, bundleBytes) => {
  const artifacts = documents
    .map((document) => {
      const { component, sourceSet } = classifyDesignerKnowledgeDocument(document.uri);
      return {
        uri: document.uri,
        slug: document.slug,
        title: document.title,
        component,
        sourceSet,
        textBytes: Buffer.byteLength(document.text, 'utf8'),
        contentHash: `sha256:${createHash('sha256').update(document.text, 'utf8').digest('hex')}`,
        outboundLinks: [...document.outboundLinks].sort(compareUnicodeCodePoints),
        generator: BUNDLE_GENERATOR,
      };
    })
    .sort((left, right) => compareUnicodeCodePoints(left.uri, right.uri));

  const groupBy = (key) => {
    const ids = [...new Set(artifacts.map((artifact) => artifact[key]))]
      .sort(compareUnicodeCodePoints);
    return ids.map((id) => ({
      id,
      artifactCount: artifacts.filter((artifact) => artifact[key] === id).length,
      artifactUris: artifacts.filter((artifact) => artifact[key] === id).map((artifact) => artifact.uri),
    }));
  };

  return {
    schemaVersion: DESIGNER_KNOWLEDGE_INVENTORY_SCHEMA_VERSION,
    generatedBy: GENERATOR,
    bundle: {
      path: DESIGNER_KNOWLEDGE_BUNDLE_PATH,
      generator: BUNDLE_GENERATOR,
      documentCount: documents.length,
      indexUri: DESIGNER_KNOWLEDGE_INDEX_URI,
      sha256: createHash('sha256').update(bundleBytes).digest('hex'),
    },
    sourceSets: groupBy('sourceSet').map(({ id, artifactCount }) => ({ id, artifactCount })),
    artifacts,
    components: groupBy('component').map(({ id, artifactCount, artifactUris }) => ({
      id,
      artifactCount,
      artifactUris,
    })),
  };
};

export const serializeDesignerKnowledgeSurvey = (survey) => `${JSON.stringify(survey, null, 2)}\n`;

const main = async () => {
  const args = process.argv.slice(2);
  const check = args.includes('--check');
  const unexpected = args.filter((arg) => arg !== '--check');
  if (unexpected.length > 0) {
    console.error('[designer-knowledge-survey] Usage: node scripts/build-designer-knowledge-survey.mjs [--check]');
    process.exit(1);
  }
  const repositoryRoot = process.cwd();
  const bundlePath = resolve(repositoryRoot, DESIGNER_KNOWLEDGE_BUNDLE_PATH);
  if (!existsSync(bundlePath)) {
    console.error(
      `[designer-knowledge-survey] Missing ${DESIGNER_KNOWLEDGE_BUNDLE_PATH}. Run \`yarn knowledge:designer:bundle\`.`,
    );
    process.exit(1);
  }
  const documents = await buildDesignerKnowledgeGraph(repositoryRoot);
  const bundleBytes = readFileSync(bundlePath);
  const expectedBundleBytes = Buffer.from(
    renderDesignerKnowledgeBundleModule(documents),
    'utf8',
  );
  if (!bundleBytes.equals(expectedBundleBytes)) {
    console.error(
      `[designer-knowledge-survey] BUNDLE DRIFT — ${DESIGNER_KNOWLEDGE_BUNDLE_PATH} does not match `
        + 'the current knowledge graph. Run `yarn knowledge:designer:bundle` before the survey.',
    );
    process.exit(1);
  }
  const next = serializeDesignerKnowledgeSurvey(
    createDesignerKnowledgeSurvey(documents, bundleBytes),
  );
  const inventoryPath = resolve(repositoryRoot, DESIGNER_KNOWLEDGE_INVENTORY_PATH);
  if (check) {
    const current = existsSync(inventoryPath) ? readFileSync(inventoryPath, 'utf8') : '';
    if (current !== next) {
      console.error(
        `[designer-knowledge-survey] DRIFT — ${DESIGNER_KNOWLEDGE_INVENTORY_PATH} is stale. `
          + 'Run `yarn knowledge:designer:survey`.',
      );
      process.exit(1);
    }
    console.log(
      `[designer-knowledge-survey] OK — ${documents.length} artifact(s), in sync; no files written.`,
    );
  } else {
    writeFileSync(inventoryPath, next);
    console.log(
      `[designer-knowledge-survey] wrote ${DESIGNER_KNOWLEDGE_INVENTORY_PATH} — ${documents.length} artifact(s).`,
    );
  }
};

await main();
