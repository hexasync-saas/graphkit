/**
 * Bundle the Workflow Designer MCP surface into a TS module the server serves as `bwd://index`.
 *
 * Embedded rather than read from disk at run time, for the same reason as the template family's
 * `tools/bundle-knowledge-base.mjs`: the server runs from `dist/mcp/dist/index.js` inside a packaged
 * VSIX and from an `npx` tarball, where no docs directory is guaranteed to exist.
 *
 * ⛔ Generate-then-byte-compare, exactly as the sibling: no flag writes, `--check` re-derives and
 * compares bytes, prints `designer knowledge bundle drift:` and exits 1. A generated artifact without a
 * `--check` twin in the build is an artifact that goes stale on the first merge that forgets it.
 */
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  DESIGNER_KNOWLEDGE_BUNDLE_PATH,
} from '../scripts/lib/designerKnowledgePathContract.mjs';
import {
  buildDesignerKnowledgeGraph,
  renderDesignerKnowledgeBundleModule,
} from '../scripts/lib/designerKnowledgeGraph.mjs';

const repositoryRoot = process.cwd();
const check = process.argv.includes('--check');
const documents = await buildDesignerKnowledgeGraph(repositoryRoot);

const body = renderDesignerKnowledgeBundleModule(documents);
const outputPath = resolve(repositoryRoot, DESIGNER_KNOWLEDGE_BUNDLE_PATH);
if (check) {
  const current = existsSync(outputPath) ? readFileSync(outputPath, 'utf8') : '';
  if (current !== body) {
    console.error(`designer knowledge bundle drift: ${DESIGNER_KNOWLEDGE_BUNDLE_PATH}`);
    console.error('Run `yarn knowledge:designer:bundle` and commit the result.');
    process.exit(1);
  }
  console.error(`verified ${documents.length} documents -> ${DESIGNER_KNOWLEDGE_BUNDLE_PATH}`);
} else {
  writeFileSync(outputPath, body);
  console.error(`bundled ${documents.length} documents -> ${DESIGNER_KNOWLEDGE_BUNDLE_PATH}`);
}
