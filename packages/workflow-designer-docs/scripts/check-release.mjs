import { execFileSync } from 'node:child_process';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { readHostCommandCodes } from './lib/hostCommandCodes.mjs';
import { selectRetainedDiagnosticHistory } from './lib/diagnosticHistoryBase.mjs';
import { checkDesignerApiStability } from '../../../scripts/lib/designerApiStability.mjs';
import {
  DESIGNER_DIAGNOSTIC_CATALOG,
  DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
  DESIGNER_PROFILE_JSON_SCHEMA,
} from '@beehexa/workflow-designer-profile';
import {
  assertAuthoringVocabularyProjection,
  assertDiagnosticCatalogEvolution,
  canonicalGuidelines,
  canonicalTopicDocuments,
  consumerAuthoringVocabulary,
  consumerDocumentationBundle,
  consumerDocumentationAssets,
  createAuthoringVocabulary,
  createDiagnosticReferenceRepresentation,
  projectDesignerProfileSchemaVocabulary,
  renderVocabularyReferenceContent,
  renderDiagnosticReferenceContent,
  validateDocumentationRelease,
  validateConsumerDocumentationAssets,
} from '../dist/index.js';

const packageRoot = fileURLToPath(new URL('../', import.meta.url));
const repositoryRoot = new URL('../../../', import.meta.url);
const repositoryRootPath = fileURLToPath(repositoryRoot);
checkDesignerApiStability(repositoryRootPath);
execFileSync(process.execPath, [fileURLToPath(new URL('./check-version-statements.mjs', import.meta.url))], {
  cwd: packageRoot, stdio: 'inherit',
});
const generatedPath = new URL('../release/canonical-guidelines.json', import.meta.url);
const impactPath = new URL('../release/public-change-impact.json', import.meta.url);
const diagnosticHistoryPath =
  new URL('../release/diagnostic-catalog-history.json', import.meta.url);
const diagnosticHistoryRepositoryPath =
  'packages/workflow-designer-docs/release/diagnostic-catalog-history.json';
const expectedGenerated = `${JSON.stringify(canonicalGuidelines, null, 2)}\n`;

/**
 * The two Markdown references this generator emits alongside the Guidelines JSON.
 *
 * ⛔ GENERATED FROM THE CONSTANTS, FOR THE SAME REASON THE GUIDELINES ARE. The five authoring
 * vocabularies and the diagnostic catalogue were code-only: an author could not enumerate
 * them without reading `designerTheme.ts`, `designerNodeRule.ts`, `rendererScene.ts` and
 * `designerDiagnosticCatalog.ts`. Writing them down by hand would have produced a reference that
 * was wrong one commit later, so they are projected from the constants and byte-compared under
 * `--check`, exactly like `canonical-guidelines.json`.
 */
const referencePaths = Object.freeze({
  vocabularies: 'release/vocabulary-reference.md',
  diagnostics: 'release/diagnostic-reference.md',
});

const git = args => execFileSync('git', args, {
  cwd: repositoryRootPath,
  encoding: 'utf8',
  stdio: ['ignore', 'pipe', 'ignore'],
  maxBuffer: 10 * 1024 * 1024,
}).trim();

const readRetainedDiagnosticHistory = proposedHistory => {
  const explicitBase = process.env.WORKFLOW_DESIGNER_DIAGNOSTIC_HISTORY_BASE;
  const githubBaseSha = process.env.GITHUB_BASE_SHA;
  const githubBase = process.env.GITHUB_BASE_REF;
  const candidates = explicitBase === undefined
    ? [
      ...(githubBaseSha === undefined ? [] : [githubBaseSha]),
      ...(githubBase === undefined ? [] : [`origin/${githubBase}`]),
      'origin/main',
    ]
    : [explicitBase];
  const currentRevision = git(['rev-parse', 'HEAD']);
  return selectRetainedDiagnosticHistory({
    candidates,
    currentVersion: DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
    proposedHistory,
    inspectBase: candidate => {
      if (candidate.trim().length === 0) return { status: 'unusable' };
      let revision;
      try {
        revision = git(['rev-parse', '--verify', `${candidate}^{commit}`]);
      } catch {
        return { status: 'unusable' };
      }
      if (revision === currentRevision) return { status: 'unusable' };
      try {
        git(['merge-base', '--is-ancestor', revision, currentRevision]);
      } catch {
        return { status: 'unusable' };
      }
      try {
        git(['cat-file', '-e', `${revision}:${diagnosticHistoryRepositoryPath}`]);
      } catch {
        return { status: 'missing' };
      }
      return {
        status: 'found',
        text: git(['show', `${revision}:${diagnosticHistoryRepositoryPath}`]),
      };
    },
  });
};

/**
 * The content slot vocabulary, read from the BUILT core entry.
 *
 * ⛔ A SOURCE READ, NOT A DEPENDENCY. `@beehexa/workflow-designer-core` sits above this package in
 * the one-way package graph and pulls in the JSONata runtime; adding it to this package's runtime
 * dependencies to print eight strings would put a worker-thread evaluator into every consumer's
 * install. The release-cohort generator reads the built playground entry by URL for exactly this
 * reason, and this follows it.
 */
const coreEntry = new URL('packages/workflow-designer-core/dist/index.js', repositoryRoot);
let CONTENT_SLOT_ORDER;
let CONTENT_RESOLUTION_PRECEDENCE;
try {
  ({ CONTENT_SLOT_ORDER, CONTENT_RESOLUTION_PRECEDENCE } = await import(coreEntry.href));
} catch (error) {
  console.error(
    `${fileURLToPath(coreEntry)} could not be imported — run \`yarn workspace `
    + '@beehexa/workflow-designer-core build\` first.',
    error,
  );
  process.exitCode = 1;
  process.exit();
}

const hostCommandCodes = await readHostCommandCodes(repositoryRoot);

const authoritativeVocabulary = createAuthoringVocabulary({
  contentSlots: CONTENT_SLOT_ORDER,
  contentResolutionPrecedence: CONTENT_RESOLUTION_PRECEDENCE,
});
const expectedProfileVocabulary = authoritativeVocabulary.entries.filter(
  entry => entry.vocabulary !== 'content-slot',
);
const guidelineVocabulary = canonicalTopicDocuments.flatMap(
  document => document.authoringVocabulary,
);
assertAuthoringVocabularyProjection(
  authoritativeVocabulary.entries,
  guidelineVocabulary,
  'Guidelines',
);
assertAuthoringVocabularyProjection(
  authoritativeVocabulary.entries,
  consumerAuthoringVocabulary.entries,
  'consumer reference',
);
assertAuthoringVocabularyProjection(
  expectedProfileVocabulary,
  projectDesignerProfileSchemaVocabulary(DESIGNER_PROFILE_JSON_SCHEMA, 'canonical schema'),
  'canonical schema',
);

const installedSchemaPath = new URL(
  '../../workflow-designer-intellisense/assets/intellisense/designer-profile.schema.json',
  import.meta.url,
);
let installedSchema;
try {
  installedSchema = JSON.parse(await readFile(installedSchemaPath, 'utf8'));
} catch (error) {
  throw new Error(
    `Installed IntelliSense schema could not be read for semantic vocabulary parity: `
    + `${fileURLToPath(installedSchemaPath)} (${error?.message ?? error})`,
  );
}
assertAuthoringVocabularyProjection(
  expectedProfileVocabulary,
  projectDesignerProfileSchemaVocabulary(installedSchema, 'installed IntelliSense schema'),
  'installed IntelliSense schema',
);

const rawReferences = Object.freeze({
  [referencePaths.vocabularies]: renderVocabularyReferenceContent({
    contentSlots: CONTENT_SLOT_ORDER,
    contentResolutionPrecedence: CONTENT_RESOLUTION_PRECEDENCE,
  }),
  [referencePaths.diagnostics]: renderDiagnosticReferenceContent(
    createDiagnosticReferenceRepresentation({
      hostCommandCodes,
      topicDocuments: canonicalTopicDocuments,
    }),
  ),
});

const consumerReferenceById = new Map(
  consumerDocumentationBundle.map(document => [document.id, document.content]),
);
const consumerVocabulary = consumerReferenceById.get('authoring-vocabulary-reference');
const consumerDiagnostics = consumerReferenceById.get('diagnostics-reference');
const stripGlossaryLinks = content => content.replace(
  /\[([^\]]+)\]\(bwd:\/\/docs\/glossary#[a-z0-9-]+\s+"[^"]+"\)/g,
  '$1',
);
if (consumerVocabulary === undefined
  || consumerDiagnostics === undefined
  || stripGlossaryLinks(consumerVocabulary) !== rawReferences[referencePaths.vocabularies]
  || consumerDiagnostics !== rawReferences[referencePaths.diagnostics]) {
  console.error('Consumer generated-reference documents are stale against their release projections.');
  process.exitCode = 1;
  process.exit();
}
const expectedReferences = rawReferences;

if (process.argv.includes('--write')) {
  await writeFile(generatedPath, expectedGenerated, 'utf8');
  await Promise.all(Object.entries(expectedReferences).map(([relativePath, content]) =>
    writeFile(new URL(`../${relativePath}`, import.meta.url), content, 'utf8')));
}

let generatedText;
let impactText;
try {
  [generatedText, impactText] = await Promise.all([
    readFile(generatedPath, 'utf8'),
    readFile(impactPath, 'utf8'),
  ]);
} catch (error) {
  console.error(`Documentation release evidence is missing under ${packageRoot}.`, error);
  process.exitCode = 1;
  process.exit();
}

if (generatedText !== expectedGenerated) {
  console.error('Generated canonical Guidelines are stale. Run the docs release writer and review the artifact change.');
  console.error('  artifact: release/canonical-guidelines.json');
  console.error('  regenerate: yarn docs:release:write');
  process.exitCode = 1;
  process.exit();
}

for (const [relativePath, expected] of Object.entries(expectedReferences)) {
  let current;
  try {
    current = await readFile(new URL(`../${relativePath}`, import.meta.url), 'utf8');
  } catch {
    current = '';
  }
  if (current !== expected) {
    console.error(`Generated documentation reference is stale: ${relativePath}`);
    console.error(`  artifact: ${relativePath}`);
    console.error('  regenerate: yarn docs:release:write');
    process.exitCode = 1;
    process.exit();
  }
}

let generatedGuidelines;
let impact;
let diagnosticHistory;
try {
  [generatedGuidelines, impact, diagnosticHistory] = await Promise.all([
    Promise.resolve(JSON.parse(generatedText)),
    Promise.resolve(JSON.parse(impactText)),
    readFile(diagnosticHistoryPath, 'utf8').then(text => JSON.parse(text)),
  ]);
} catch (error) {
  console.error('Documentation release evidence must be valid JSON.', error);
  process.exitCode = 1;
  process.exit();
}
try {
  assertDiagnosticCatalogEvolution({
    retainedHistory: readRetainedDiagnosticHistory(diagnosticHistory),
    proposedHistory: diagnosticHistory,
    currentVersion: DESIGNER_DIAGNOSTIC_CATALOG_VERSION,
    currentCatalogue: DESIGNER_DIAGNOSTIC_CATALOG,
  });
} catch (error) {
  console.error('Diagnostic catalogue history/evolution validation failed.', error);
  process.exitCode = 1;
  process.exit();
}

const validation = validateDocumentationRelease({
  topicDocuments: canonicalGuidelines.topicDocuments,
  generatedGuidelines,
  publicChanges: impact?.publicChanges,
});
if (!validation.ok) {
  console.error('Documentation release validation failed.');
  console.error(JSON.stringify(validation.diagnostics, null, 2));
  process.exitCode = 1;
  process.exit();
}

const offlineAssets = validateConsumerDocumentationAssets({
  documents: consumerDocumentationBundle,
  assets: consumerDocumentationAssets,
});
if (!offlineAssets.ok) {
  console.error('Documentation offline asset validation failed.');
  console.error(JSON.stringify(offlineAssets.diagnostics, null, 2));
  process.exitCode = 1;
  process.exit();
}

console.log(`Documentation release validated: ${generatedGuidelines.canonicalHash}`);
console.log(`Documentation references validated: ${Object.keys(expectedReferences).join(', ')}`);
console.log(`Documentation offline assets validated: ${offlineAssets.figureCount} retained figures`);
