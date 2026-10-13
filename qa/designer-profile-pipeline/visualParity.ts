import { createHash } from 'node:crypto';
import { createServer, type Server } from 'node:http';
import { createRequire } from 'node:module';
import { platform } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { build } from 'esbuild';
import pixelmatch from 'pixelmatch';
import { PNG } from 'pngjs';
import type { Browser, BrowserType } from 'playwright';
import {
  STORY_115_VISUAL_CORPUS_CASES,
  STORY_115_VISUAL_CORPUS_REVISION,
  story115VisualCorpusDescriptor,
  type Story115CorpusCase,
} from '../../packages/workflow-designer-playground/src/__tests__/story115VisualParityCorpus.fixture.js';
import type { PipelineAdapter } from './browser.js';
import type {
  VisualBaselineStore,
  VisualEnvironment as VisualAdmissionEnvironment,
  VisualRasterEvidence,
  VisualReleaseInput,
  VisualReleasePolicy,
} from './policy.mjs';

const ADAPTERS: readonly PipelineAdapter[] = ['vue', 'react', 'vanilla'];
const PROTECTED_MASK_KINDS: Readonly<Record<string, true>> = Object.freeze({
  focus: true,
  validation: true,
  security: true,
  'data-state': true,
  label: true,
  geometry: true,
});
const INITIAL_BASELINE_SET_SHA256 =
  'sha256:8f58c497bce4669ba9e72ee7d9e99245dba710c5242106224edf6bf898e88e24' as const;

export type VisualParityEngine = 'chromium';
type EvidenceStatus = 'measured' | 'failed' | 'unavailable';
type RasterArtifact = Readonly<{ path: string; sha256: `sha256:${string}`; mediaType: 'image/png' }>;
type VisualMask = Readonly<{
  selector: string;
  reason: string;
  unstablePaint: string;
  coveredRegionKinds: readonly string[];
}>;
type VisualComparison = Readonly<{
  adapter: PipelineAdapter;
  corpusCase: Story115CorpusCase;
  status: EvidenceStatus;
  provenance: 'qualification-run' | 'deliberate-visible-regression';
  reason?: string;
  outcome: 'passed' | 'failed';
  evidenceKind: 'raster';
  sceneSha256: `sha256:${string}`;
  baselineSceneSha256: `sha256:${string}`;
  difference: Readonly<{ pixels: number; ratio: number }>;
  artifacts: Readonly<{ baseline: RasterArtifact; actual: RasterArtifact; diff?: RasterArtifact }>;
}>;

export interface VisualParityQualification {
  readonly status: EvidenceStatus;
  readonly reason?: string;
  readonly admission: 'passed' | 'blocked';
  readonly environment: Readonly<Record<string, unknown>> & {
    readonly engine: VisualParityEngine;
    readonly platform: 'linux';
    readonly browserBuild: string;
    readonly pinnedBrowserBuild: string;
    readonly browserBuildSha256?: `sha256:${string}`;
    readonly viewport: { readonly width: 1280; readonly height: 800 };
    readonly deviceScaleFactor: 1;
    readonly fontsSha256: `sha256:${string}`;
    readonly clock: { readonly controlled: boolean; readonly value: string };
    readonly animations: { readonly controlled: boolean; readonly reducedMotion: 'reduce' };
    readonly playwrightVersion?: string;
    readonly linuxEnvironmentSha256?: `sha256:${string}`;
    readonly releaseBomSha256?: `sha256:${string}`;
    readonly corpusSha256?: `sha256:${string}`;
    readonly masks?: readonly VisualMask[];
  };
  readonly comparison: Readonly<{ matcher: 'playwright-png'; threshold: 0.2 }>;
  readonly comparisons: readonly VisualComparison[];
  readonly failures: readonly { adapter: PipelineAdapter; corpusCase: Story115CorpusCase; diff: RasterArtifact }[];
  readonly baselineUpdate?: NonNullable<VisualReleaseInput['baselineUpdate']>;
}

export interface CollectVisualParityOptions {
  readonly root: string;
  readonly outputDirectory: string;
  readonly engine: VisualParityEngine;
  readonly corpusRevision: typeof STORY_115_VISUAL_CORPUS_REVISION;
  readonly deliberateRegression?: Readonly<{
    adapter: PipelineAdapter;
    corpusCase: Story115CorpusCase;
    phase: 'after-mount-before-screenshot';
    selector: string;
    style: Readonly<Record<string, string>>;
  }>;
}

interface VisualBaselineRow {
  readonly adapter: PipelineAdapter;
  readonly corpusCase: Story115CorpusCase;
  readonly path: string;
  readonly sha256: `sha256:${string}`;
  readonly sceneSha256: `sha256:${string}`;
}

interface VisualBaselineManifest {
  readonly schemaVersion: 1;
  readonly status: 'accepted';
  readonly corpusRevision: typeof STORY_115_VISUAL_CORPUS_REVISION;
  readonly corpusSha256: `sha256:${string}`;
  readonly releaseBomSha256: `sha256:${string}`;
  readonly policy: Readonly<{
    matcher: 'playwright-png';
    threshold: 0.2;
    masks: readonly VisualMask[];
  }>;
  readonly governance: Readonly<{
    kind: 'initial-product-baseline' | 'reviewed-update';
    automationMayNotPromoteUpdates: true;
    baselineSetSha256: `sha256:${string}`;
    baselineUpdate?: NonNullable<VisualReleaseInput['baselineUpdate']>;
  }>;
  readonly environment: Readonly<{
    engine: VisualParityEngine;
    browserBuild: string;
    browserBuildSha256: `sha256:${string}`;
    playwrightVersion: string;
    viewport: { width: 1280; height: 800 };
    deviceScaleFactor: 1;
    clock: string;
    reducedMotion: 'reduce';
    animations: 'disabled';
    fontsSha256: `sha256:${string}`;
  }>;
  readonly baselines: readonly VisualBaselineRow[];
}

const message = (cause: unknown): string => cause instanceof Error ? `${cause.name}: ${cause.message}` : String(cause);
const shaIdentity = (bytes: string | Uint8Array): `sha256:${string}` =>
  `sha256:${createHash('sha256').update(bytes).digest('hex')}`;
const isShaIdentity = (value: unknown): value is `sha256:${string}` =>
  typeof value === 'string' && /^sha256:[a-f0-9]{64}$/u.test(value);

const browserAliases = (root: string): Record<string, string> => {
  const aliases: Record<string, string> = {};
  for (const name of ['model', 'profile', 'core', 'vue', 'react', 'vanilla', 'docs']) {
    aliases[`@beehexa/workflow-designer-${name}`] = join(root, 'packages', `workflow-designer-${name}`, 'src/index.ts');
  }
  aliases['@beehexa/workflow-designer-model/internal/scoped-routing'] = join(root, 'packages/workflow-designer-model/src/edgeRouting.ts');
  aliases['@beehexa/workflow-designer-model/internal/edge-readability'] = join(root, 'packages/workflow-designer-model/src/ownedEdgeReadability.ts');
  aliases['@beehexa/workflow-designer-model/internal/initial-layout'] = join(root, 'packages/workflow-designer-model/src/ownedInitialLayout.ts');
  aliases['@beehexa/workflow-designer-model/internal/renderer-point'] = join(root, 'packages/workflow-designer-model/src/ownedRendererPoint.ts');
  aliases['@beehexa/workflow-designer-model/internal/workflow-design'] = join(root, 'packages/workflow-designer-model/src/workflowDesign.ts');
  aliases['@beehexa/workflow-designer-model/internal/renderer-design-commit'] = join(root, 'packages/workflow-designer-model/src/workflowDesignerFacade.ts');
  aliases['@beehexa/workflow-designer-core/internal/renderer-node-geometry'] = join(root, 'packages/workflow-designer-core/src/rendererNodeGeometry.ts');
  aliases['@beehexa/workflow-designer-core/internal/renderer-projection-snapshot'] = join(root, 'packages/workflow-designer-core/src/rendererProjectionSnapshot.ts');
  return aliases;
};


const safeOwnedPath = (base: string, ownedPath: string): string => {
  if (typeof ownedPath !== 'string' || ownedPath === '' || isAbsolute(ownedPath)) {
    throw new Error(`Visual evidence path must be a non-empty relative path: ${String(ownedPath)}`);
  }
  const absolute = resolve(base, ownedPath);
  const child = relative(base, absolute);
  if (child === '..' || child.startsWith(`..${process.platform === 'win32' ? '\\' : '/'}`) || isAbsolute(child)) {
    throw new Error(`Visual evidence path escaped its owned root: ${ownedPath}`);
  }
  return absolute;
};

const loadManifest = async (root: string): Promise<VisualBaselineManifest> => {
  const source: unknown = JSON.parse(await readFile(
    join(root, 'qa/designer-profile-pipeline/visual-baselines/manifest.json'),
    'utf8',
  ));
  if (source === null || typeof source !== 'object'
    || !('schemaVersion' in source) || source.schemaVersion !== 1
    || !('status' in source) || source.status !== 'accepted'
    || !('corpusRevision' in source) || source.corpusRevision !== STORY_115_VISUAL_CORPUS_REVISION
    || !('corpusSha256' in source) || !isShaIdentity(source.corpusSha256)
    || !('releaseBomSha256' in source) || !isShaIdentity(source.releaseBomSha256)
    || !('policy' in source) || source.policy === null || typeof source.policy !== 'object'
    || !('environment' in source) || source.environment === null || typeof source.environment !== 'object'
    || !('governance' in source) || source.governance === null || typeof source.governance !== 'object'
    || !('baselines' in source) || !Array.isArray(source.baselines)) {
    throw new Error('Visual baseline manifest is missing, stale, or malformed');
  }
  // The complete shape is checked immediately below before any field becomes authority.
  const manifest = source as VisualBaselineManifest;
  if (manifest.policy.matcher !== 'playwright-png' || manifest.policy.threshold !== 0.2
    || Object.hasOwn(manifest.policy, 'maxDiffPixels')
    || Object.hasOwn(manifest.policy, 'maxDiffPixelRatio')
    || !Array.isArray(manifest.policy.masks)
    || manifest.policy.masks.some(mask => typeof mask.selector !== 'string' || mask.selector.trim() === ''
      || typeof mask.reason !== 'string' || mask.reason.trim() === ''
      || typeof mask.unstablePaint !== 'string' || mask.unstablePaint.trim() === ''
      || !Array.isArray(mask.coveredRegionKinds) || mask.coveredRegionKinds.length === 0
      || mask.coveredRegionKinds.some((kind: string) => Object.hasOwn(PROTECTED_MASK_KINDS, kind)))
    || manifest.environment.engine !== 'chromium'
    || manifest.environment.viewport?.width !== 1280 || manifest.environment.viewport?.height !== 800
    || manifest.environment.deviceScaleFactor !== 1
    || manifest.environment.reducedMotion !== 'reduce'
    || manifest.environment.animations !== 'disabled'
    || typeof manifest.environment.clock !== 'string'
    || !Number.isFinite(Date.parse(manifest.environment.clock))
    || !isShaIdentity(manifest.environment.browserBuildSha256)
    || !isShaIdentity(manifest.environment.fontsSha256)) {
    throw new Error('Visual baseline environment or comparison policy is malformed');
  }
  const expected = ADAPTERS.flatMap(adapter =>
    STORY_115_VISUAL_CORPUS_CASES.map(corpusCase => `${adapter}/${corpusCase}`)).sort();
  const actual = manifest.baselines.map(row => `${row.adapter}/${row.corpusCase}`).sort();
  const baselineSetSha256 = shaIdentity(JSON.stringify({
    corpusRevision: manifest.corpusRevision,
    corpusSha256: manifest.corpusSha256,
    releaseBomSha256: manifest.releaseBomSha256,
    policy: manifest.policy,
    environment: manifest.environment,
    baselines: manifest.baselines,
  }));
  const governanceValid = (manifest.governance.kind === 'initial-product-baseline'
    && manifest.governance.baselineUpdate === undefined
    && manifest.governance.baselineSetSha256 === INITIAL_BASELINE_SET_SHA256)
    || (manifest.governance.kind === 'reviewed-update'
      && manifest.governance.baselineUpdate !== undefined);
  if (JSON.stringify(actual) !== JSON.stringify(expected)
    || manifest.baselines.some(row => !isShaIdentity(row.sha256) || !isShaIdentity(row.sceneSha256))
    || manifest.governance.automationMayNotPromoteUpdates !== true
    || manifest.governance.baselineSetSha256 !== baselineSetSha256
    || !governanceValid) {
    throw new Error('Visual baseline manifest does not contain one exact governed three-adapter corpus cohort');
  }
  return manifest;
};

/**
 * Collects actual pinned-Chromium PNGs and compares them to the accepted product-owned baseline.
 * Candidate output is never written to or promoted into the baseline store.
 */
export async function collectVisualParityQualification(
  options: CollectVisualParityOptions,
): Promise<VisualParityQualification> {
  const comparisonPolicy = { matcher: 'playwright-png' as const, threshold: 0.2 as const };
  let browser: Browser | undefined;
  let server: Server | undefined;
  let environment: VisualParityQualification['environment'] = {
    engine: options.engine,
    platform: 'linux',
    browserBuild: '',
    pinnedBrowserBuild: '',
    browserBuildSha256: undefined,
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    fontsSha256: shaIdentity('unavailable'),
    clock: { controlled: false, value: '' },
    animations: { controlled: false, reducedMotion: 'reduce' },
  };
  const comparisons: VisualComparison[] = [];
  const failures: Array<{ adapter: PipelineAdapter; corpusCase: Story115CorpusCase; diff: RasterArtifact }> = [];
  try {
    const { root, outputDirectory } = options;
    if (options.corpusRevision !== STORY_115_VISUAL_CORPUS_REVISION) {
      throw new Error('Visual qualification requires the corrected Story 1.15 corpus');
    }
    await mkdir(outputDirectory, { recursive: true });
    const manifest = await loadManifest(root);
    const corpusSha256 = shaIdentity(JSON.stringify(story115VisualCorpusDescriptor));
    const releaseCohort: unknown = JSON.parse(await readFile(
      join(root, 'packages/workflow-designer-vscode/assets/release-cohort.json'),
      'utf8',
    ));
    if (releaseCohort === null || typeof releaseCohort !== 'object'
      || !('bomHash' in releaseCohort) || releaseCohort.bomHash !== manifest.releaseBomSha256
      || manifest.corpusSha256 !== corpusSha256) {
      throw new Error('Visual baseline cohort or corrected corpus identity is stale');
    }
    const linuxBytes = await readFile('/etc/os-release');
    const linuxEnvironmentSha256 = shaIdentity(Buffer.concat([linuxBytes, Buffer.from(`\narch=${process.arch}\n`)]));
    if (platform() !== 'linux') {
      throw new Error('Visual qualification requires Linux');
    }
    const outfile = join(outputDirectory, 'visual-browser-workload.js');
    await build({
      absWorkingDir: root,
      entryPoints: [join(root, 'qa/designer-profile-pipeline/browser.ts')],
      bundle: true,
      platform: 'browser',
      format: 'esm',
      target: 'es2022',
      minify: true,
      outfile,
      alias: browserAliases(root),
      define: { 'process.env.NODE_ENV': '"production"' },
      logLevel: 'silent',
    });
    const rootRequire = createRequire(join(root, 'package.json'));
    let playwrightPath: string;
    try { playwrightPath = rootRequire.resolve('playwright'); }
    catch { playwrightPath = createRequire(rootRequire.resolve('@vscode/test-web')).resolve('playwright'); }
    const playwright: { chromium: BrowserType } = rootRequire(playwrightPath);
    const playwrightPackagePath = createRequire(playwrightPath).resolve('playwright/package.json');
    const playwrightPackage: unknown = JSON.parse(await readFile(playwrightPackagePath, 'utf8'));
    if (playwrightPackage === null || typeof playwrightPackage !== 'object'
      || !('version' in playwrightPackage) || playwrightPackage.version !== manifest.environment.playwrightVersion) {
      throw new Error('Installed Playwright version differs from the accepted visual baseline');
    }
    const launcher = playwright[options.engine];
    const browserBuildSha256 = shaIdentity(await readFile(launcher.executablePath()));
    if (browserBuildSha256 !== manifest.environment.browserBuildSha256) {
      throw new Error(`Installed ${options.engine} executable differs from the accepted visual baseline`);
    }
    browser = await launcher.launch({
      headless: true,
      args: ['--no-sandbox', '--disable-dev-shm-usage'],
    });
    if (browser.version() !== manifest.environment.browserBuild) {
      throw new Error(`Installed ${options.engine} ${browser.version()} differs from pinned ${manifest.environment.browserBuild}`);
    }
    const workloadCss = join(outputDirectory, 'visual-browser-workload.css');
    const html = '<!doctype html><html><head><link rel="stylesheet" href="/visual-browser-workload.css"><style>html,body,#surface{width:1280px;height:800px;margin:0;overflow:hidden}body{font-family:Arial,sans-serif;background:#fff}#surface{position:relative}*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}</style></head><body><main id="surface"></main><script type="module" src="/visual-browser-workload.js"></script></body></html>';
    server = createServer((request, response) => {
      const name = request.url?.split('?')[0];
      if (name === '/' || name === '/index.html') {
        response.setHeader('content-type', 'text/html');
        response.end(html);
        return;
      }
      const source = name === '/visual-browser-workload.js' ? outfile
        : name === '/visual-browser-workload.css' ? workloadCss : undefined;
      if (!source) { response.writeHead(404); response.end(); return; }
      readFile(source).then(bytes => {
        response.setHeader('content-type', source.endsWith('.css') ? 'text/css' : 'text/javascript');
        response.end(bytes);
      }, cause => { response.writeHead(500); response.end(message(cause)); });
    });
    const listening = Promise.withResolvers<void>();
    server.once('error', listening.reject);
    server.listen(0, '127.0.0.1', () => listening.resolve());
    await listening.promise;
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Visual browser workload server has no address');
    const context = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      reducedMotion: 'reduce',
    });
    await context.addInitScript((clock: string) => {
      const OriginalDate = Date;
      const fixed = OriginalDate.parse(clock);
      class ControlledDate extends OriginalDate {
        constructor(value?: string | number) {
          if (value === undefined) super(fixed);
          else super(value);
        }
        static now(): number { return fixed; }
      }
      Object.defineProperty(globalThis, 'Date', { configurable: true, value: ControlledDate });
    }, manifest.environment.clock);
    const page = await context.newPage();
    const browserErrors: string[] = [];
    page.on('pageerror', error => browserErrors.push(message(error)));
    await page.goto(`http://127.0.0.1:${address.port}/`);
    await page.waitForFunction(() => !!window.designerPipelineQa);
    const fontsSha256 = await page.evaluate(async () => {
      await document.fonts.ready;
      const canvas = document.createElement('canvas');
      canvas.width = 640;
      canvas.height = 96;
      const canvasContext = canvas.getContext('2d', { willReadFrequently: true });
      if (!canvasContext) throw new Error('Canvas font fingerprint unavailable');
      canvasContext.fillStyle = '#fff';
      canvasContext.fillRect(0, 0, canvas.width, canvas.height);
      canvasContext.fillStyle = '#000';
      canvasContext.font = '32px Arial, sans-serif';
      canvasContext.fillText('Workflow Designer visual parity Aa09 →', 8, 56);
      const bytes = canvasContext.getImageData(0, 0, canvas.width, canvas.height).data;
      const digest = await crypto.subtle.digest('SHA-256', bytes);
      return `sha256:${[...new Uint8Array(digest)].map(value => value.toString(16).padStart(2, '0')).join('')}`;
    });
    if (!isShaIdentity(fontsSha256) || fontsSha256 !== manifest.environment.fontsSha256) {
      throw new Error('Visual baseline font bundle fingerprint differs from the current runner');
    }
    environment = {
      engine: options.engine,
      platform: 'linux',
      browserBuild: browser.version(),
      pinnedBrowserBuild: manifest.environment.browserBuild,
      browserBuildSha256,
      viewport: { width: 1280, height: 800 },
      deviceScaleFactor: 1,
      fontsSha256,
      clock: { controlled: true, value: manifest.environment.clock },
      animations: { controlled: true, reducedMotion: 'reduce' },
      playwrightVersion: manifest.environment.playwrightVersion,
      linuxEnvironmentSha256,
      releaseBomSha256: manifest.releaseBomSha256,
      corpusSha256,
      masks: manifest.policy.masks,
    };
    for (const adapter of ADAPTERS) {
      for (const corpusCase of STORY_115_VISUAL_CORPUS_CASES) {
        const mounted = await page.evaluate(
          ({ adapter, corpusCase }: { adapter: PipelineAdapter; corpusCase: Story115CorpusCase }) =>
            window.designerPipelineQa.mountVisualCorpus(adapter, corpusCase),
          { adapter, corpusCase },
        );
        const protectedSelector = [
          '[data-hexasync-node-id]', '[data-hexasync-route-id]',
          '.vue-flow__node', '.vue-flow__edge', '.react-flow__node', '.react-flow__edge',
          '[data-visual-slot]', '[aria-label]', '[aria-invalid]', '[data-diagnostic]',
          '[data-security]', '[data-state]', ':focus',
        ].join(',');
        for (const mask of manifest.policy.masks) {
          const invalidMask = await page.locator(mask.selector).evaluateAll(
            (elements, policy: { unstablePaint: string; protectedSelector: string }) => {
              if (elements.length === 0) return 'selector matches no rendered element';
              const protectedElements = [...document.querySelectorAll(policy.protectedSelector)];
              for (const element of elements) {
                if (element.getAttribute('data-visual-parity-unstable-paint') !== policy.unstablePaint) {
                  return 'element lacks the independently declared unstable-paint identity';
                }
                if (element.matches(policy.protectedSelector) || element.querySelector(policy.protectedSelector)) {
                  return 'element is or contains protected visual content';
                }
                const bounds = element.getBoundingClientRect();
                const intersectsProtected = protectedElements.some(protectedElement => {
                  if (protectedElement === element) return true;
                  const protectedBounds = protectedElement.getBoundingClientRect();
                  return bounds.left < protectedBounds.right && bounds.right > protectedBounds.left
                    && bounds.top < protectedBounds.bottom && bounds.bottom > protectedBounds.top;
                });
                if (intersectsProtected) return 'element intersects protected visual content';
              }
              return undefined;
            },
            { unstablePaint: mask.unstablePaint, protectedSelector },
          );
          if (invalidMask) throw new Error(`Visual mask ${mask.selector} is unsafe: ${invalidMask}`);
        }
        const sceneSha256 = shaIdentity(mounted.sceneIdentity);
        const regression = options.deliberateRegression;
        const regressionMatches = regression?.adapter === adapter && regression.corpusCase === corpusCase;
        let previousInlineStyles: readonly {
          property: string; value: string; priority: string; existed: boolean;
        }[] | undefined;
        if (regressionMatches) {
          if (regression.phase !== 'after-mount-before-screenshot') {
            throw new Error('Deliberate visual regression must run after mount and before screenshot');
          }
          previousInlineStyles = await page.locator(regression.selector).evaluate((element, style) => {
            if (!(element instanceof HTMLElement)) throw new Error('Visual regression selector did not resolve to an HTMLElement');
            const existingProperties = [...element.style];
            return Object.entries(style).map(([key, value]) => {
              const property = key.replace(/[A-Z]/gu, character => `-${character.toLowerCase()}`);
              const previous = {
                property,
                value: element.style.getPropertyValue(property),
                priority: element.style.getPropertyPriority(property),
                existed: existingProperties.includes(property),
              };
              element.style.setProperty(property, value);
              return previous;
            });
          }, regression.style);
        }
        const artifactStem = corpusCase.split('/').at(-1)!;
        const actualRelative = join(adapter, `${artifactStem}.actual.png`);
        const actualPath = safeOwnedPath(outputDirectory, actualRelative);
        await mkdir(dirname(actualPath), { recursive: true });
        const masks = manifest.policy.masks.map(mask => page.locator(mask.selector));
        try {
          await page.locator('#surface').screenshot({
            path: actualPath,
            animations: 'disabled',
            caret: 'hide',
            scale: 'css',
            mask: masks,
          });
        } finally {
          if (regressionMatches && previousInlineStyles) {
            await page.locator(regression.selector).evaluate((element, previous) => {
              if (!(element instanceof HTMLElement)) return;
              for (const row of previous) {
                if (row.existed) element.style.setProperty(row.property, row.value, row.priority);
                else element.style.removeProperty(row.property);
              }
            }, previousInlineStyles);
          }
        }
        const baselineRows = manifest.baselines.filter(row => row.adapter === adapter && row.corpusCase === corpusCase);
        if (baselineRows.length !== 1) throw new Error(`Missing or duplicate visual baseline ${adapter}/${corpusCase}`);
        const baselineRow = baselineRows[0]!;
        const baselinePath = safeOwnedPath(root, baselineRow.path);
        const [baselineBytes, actualBytes] = await Promise.all([readFile(baselinePath), readFile(actualPath)]);
        const baselineSha256 = shaIdentity(baselineBytes);
        const actualSha256 = shaIdentity(actualBytes);
        if (baselineSha256 !== baselineRow.sha256) {
          throw new Error(`Retained visual baseline identity is stale for ${adapter}/${corpusCase}`);
        }
        const expected = PNG.sync.read(baselineBytes);
        const actual = PNG.sync.read(actualBytes);
        if (expected.width !== actual.width || expected.height !== actual.height) {
          throw new Error(`Visual raster dimensions differ for ${adapter}/${corpusCase}`);
        }
        const diff = new PNG({ width: expected.width, height: expected.height });
        const pixels = pixelmatch(expected.data, actual.data, diff.data, expected.width, expected.height, {
          threshold: 0.2,
          includeAA: false,
        });
        const ratio = pixels / (expected.width * expected.height);
        const sceneMatches = sceneSha256 === baselineRow.sceneSha256;
        const outcome = pixels === 0 && sceneMatches ? 'passed' : 'failed';
        let diffArtifact: RasterArtifact | undefined;
        if (pixels > 0 || !sceneMatches) {
          const diffRelative = join(adapter, `${artifactStem}.diff.png`);
          const diffPath = safeOwnedPath(outputDirectory, diffRelative);
          const diffBytes = PNG.sync.write(diff);
          await writeFile(diffPath, diffBytes);
          diffArtifact = { path: diffRelative, sha256: shaIdentity(diffBytes), mediaType: 'image/png' };
          failures.push({ adapter, corpusCase, diff: diffArtifact });
        }
        comparisons.push({
          adapter,
          corpusCase,
          provenance: regressionMatches ? 'deliberate-visible-regression' : 'qualification-run',
          status: outcome === 'passed' ? 'measured' : 'failed',
          ...(outcome === 'failed' ? {
            reason: pixels > 0 ? `Raster differs by ${pixels} pixels at threshold 0.2`
              : 'Canonical scene identity differs from the accepted baseline',
          } : {}),
          outcome,
          evidenceKind: 'raster',
          sceneSha256,
          baselineSceneSha256: baselineRow.sceneSha256,
          difference: { pixels, ratio },
          artifacts: {
            baseline: { path: baselineRow.path, sha256: baselineSha256, mediaType: 'image/png' },
            actual: { path: actualRelative, sha256: actualSha256, mediaType: 'image/png' },
            ...(diffArtifact ? { diff: diffArtifact } : {}),
          },
        });
      }
    }
    await context.close();
    if (browserErrors.length > 0) throw new Error(`Visual browser errors: ${browserErrors.join('; ')}`);
    const failed = comparisons.some(row => row.status !== 'measured');
    return {
      status: failed ? 'failed' : 'measured',
      ...(failed ? { reason: 'One or more adapter/corpus raster comparisons failed' } : {}),
      admission: failed ? 'blocked' : 'passed',
      environment,
      comparison: comparisonPolicy,
      comparisons,
      failures,
      ...(manifest.governance.baselineUpdate ? { baselineUpdate: manifest.governance.baselineUpdate } : {}),
    };
  } catch (cause) {
    return {
      status: 'unavailable',
      reason: message(cause),
      admission: 'blocked',
      environment,
      comparison: comparisonPolicy,
      comparisons,
      failures,
    };
  } finally {
    if (browser) await browser.close();
    if (server) {
      const closed = Promise.withResolvers<void>();
      server.close(() => closed.resolve());
      await closed.promise;
    }
  }
}

export interface VisualAdmissionEngineEvidence {
  readonly engine: VisualParityEngine;
  readonly cohort?: VisualReleaseInput['cohort'];
  readonly policy?: VisualReleasePolicy;
  readonly environment?: VisualAdmissionEnvironment;
  readonly baseline?: VisualBaselineStore;
  readonly qualifications: readonly VisualRasterEvidence[];
  readonly baselineUpdate?: NonNullable<VisualReleaseInput['baselineUpdate']>;
  readonly failures: readonly string[];
}

/**
 * Checked, lossless boundary from retained collector rows to release-admission input.
 * Missing or malformed facts remain absent and block admission; this function never invents them.
 */
export function toVisualAdmissionEngineEvidence(
  qualification: VisualParityQualification,
): VisualAdmissionEngineEvidence {
  const engine = qualification.environment.engine;
  if (qualification.status === 'unavailable') {
    const reason = qualification.reason ?? `${engine} visual qualification is unavailable`;
    return {
      engine,
      qualifications: ADAPTERS.flatMap(adapter =>
        STORY_115_VISUAL_CORPUS_CASES.map(corpusCaseId => ({
          engine, adapter, corpusCaseId, status: 'unavailable' as const, reason,
        }))),
      failures: [reason],
    };
  }
  const failures: string[] = [];
  const environment = qualification.environment;
  const cells = qualification.comparisons;
  const expectedCells = ADAPTERS.flatMap(adapter =>
    STORY_115_VISUAL_CORPUS_CASES.map(corpusCase => `${adapter}/${corpusCase}`)).sort();
  const actualCells = cells.map(row => `${row.adapter}/${row.corpusCase}`).sort();
  if (JSON.stringify(actualCells) !== JSON.stringify(expectedCells)) {
    failures.push(`${engine} qualification does not contain one exact row for every adapter/corpus case`);
  }
  if (!isShaIdentity(environment.browserBuildSha256)
    || !isShaIdentity(environment.fontsSha256)
    || !isShaIdentity(environment.linuxEnvironmentSha256)
    || !isShaIdentity(environment.releaseBomSha256)
    || !isShaIdentity(environment.corpusSha256)
    || !environment.clock.controlled
    || !Number.isFinite(Date.parse(environment.clock.value))
    || !environment.animations.controlled
    || !Array.isArray(environment.masks)) {
    failures.push(`${engine} qualification environment cannot be converted to release admission`);
  }
  const artifactsValid = cells.every(row => isShaIdentity(row.artifacts.baseline.sha256)
    && isShaIdentity(row.artifacts.actual.sha256)
    && (!row.artifacts.diff || isShaIdentity(row.artifacts.diff.sha256)));
  if (!artifactsValid) failures.push(`${engine} qualification contains malformed raster identities`);
  if (failures.length > 0 || !environment.browserBuildSha256 || !environment.linuxEnvironmentSha256
    || !environment.releaseBomSha256 || !environment.corpusSha256 || !environment.masks) {
    return { engine, qualifications: [], failures };
  }
  const baselineImage = (artifact: RasterArtifact) => ({
    uri: `visual-baseline://${engine}/${artifact.path}`,
    sha256: artifact.sha256,
  });
  const actualImage = (artifact: RasterArtifact) => ({
    uri: `visual-actual://${engine}/${artifact.path}`,
    sha256: artifact.sha256,
  });
  const diffImage = (artifact: RasterArtifact) => ({
    uri: `visual-diff://${engine}/${artifact.path}`,
    sha256: artifact.sha256,
  });
  const baseline: VisualBaselineStore = {
    engine,
    cohortSha256: environment.releaseBomSha256,
    corpusSha256: environment.corpusSha256,
    cells: cells.map(row => ({
      adapter: row.adapter,
      corpusCaseId: row.corpusCase,
      image: baselineImage(row.artifacts.baseline),
    })),
  };
  const rasterEvidence: VisualRasterEvidence[] = cells.map(row => ({
    adapter: row.adapter,
    corpusCaseId: row.corpusCase,
    engine,
    baselineId: row.artifacts.baseline.sha256,
    status: row.status,
    expectedImage: baselineImage(row.artifacts.baseline),
    actualImage: actualImage(row.artifacts.actual),
    ...(row.artifacts.diff ? { diffImage: diffImage(row.artifacts.diff) } : {}),
    comparison: row.outcome === 'passed' ? 'matched' : 'mismatched',
    provenance: row.provenance,
    ...(row.reason ? { reason: row.reason } : {}),
  }));
  return {
    engine,
    cohort: {
      releaseBomSha256: environment.releaseBomSha256,
      correctedCorpusSha256: environment.corpusSha256,
    },
    policy: {
      adapters: ADAPTERS,
      blockingEngine: 'chromium',
      comparison: { threshold: qualification.comparison.threshold },
      assertions: ['raster-image-diff', 'adapter-corpus-evidence'],
      masks: environment.masks,
    },
    environment: {
      engine,
      browserBuildSha256: environment.browserBuildSha256,
      platform: environment.platform,
      linuxEnvironmentSha256: environment.linuxEnvironmentSha256,
      fontBundleSha256: environment.fontsSha256,
      deviceScaleFactor: environment.deviceScaleFactor,
      viewport: environment.viewport,
      clock: environment.clock.value,
      animations: 'disabled',
      reducedMotion: environment.animations.reducedMotion,
    },
    baseline,
    qualifications: rasterEvidence,
    ...(qualification.baselineUpdate ? { baselineUpdate: qualification.baselineUpdate } : {}),
    failures,
  };
}
