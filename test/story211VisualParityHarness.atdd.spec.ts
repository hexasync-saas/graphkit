import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import * as phases from '../qa/designer-profile-pipeline/visualParity.js';

const root = fileURLToPath(new URL('../', import.meta.url));
const adapters = ['vue', 'react', 'vanilla'] as const;
const corpusCases = [
  'story-1.15/projecting-node-regions',
  'story-1.15/projecting-connection-regions',
] as const;
const pngSignature = Uint8Array.from([137, 80, 78, 71, 13, 10, 26, 10]);

type Adapter = typeof adapters[number];
type CorpusCase = typeof corpusCases[number];
type EvidenceStatus = 'measured' | 'unavailable' | 'failed';

interface RasterArtifact {
  readonly path: string;
  readonly sha256: `sha256:${string}`;
  readonly mediaType: 'image/png';
}

interface VisualComparison {
  readonly adapter: Adapter;
  readonly corpusCase: CorpusCase;
  readonly status: EvidenceStatus;
  readonly provenance: 'qualification-run' | 'deliberate-visible-regression';
  readonly reason?: string;
  readonly outcome: 'passed' | 'failed';
  readonly evidenceKind: 'raster';
  readonly sceneSha256: `sha256:${string}`;
  readonly baselineSceneSha256: `sha256:${string}`;
  readonly difference: { readonly pixels: number; readonly ratio: number };
  readonly artifacts: {
    readonly baseline: RasterArtifact;
    readonly actual: RasterArtifact;
    readonly diff?: RasterArtifact;
  };
}

interface VisualQualification {
  readonly status: EvidenceStatus;
  readonly reason?: string;
  readonly admission: 'passed' | 'blocked';
  readonly environment: {
    readonly engine: 'chromium';
    readonly platform: 'linux';
    readonly linuxEnvironmentSha256: `sha256:${string}`;
    readonly browserBuild: string;
    readonly pinnedBrowserBuild: string;
    readonly viewport: { readonly width: 1280; readonly height: 800 };
    readonly deviceScaleFactor: 1;
    readonly fontsSha256: `sha256:${string}`;
    readonly clock: { readonly controlled: boolean; readonly value: string };
    readonly animations: { readonly controlled: boolean; readonly reducedMotion: 'reduce' };
  };
  readonly comparison: Readonly<Record<string, unknown>> & {
    readonly matcher: 'playwright-png';
    readonly threshold: number;
  };
  readonly comparisons: readonly VisualComparison[];
  readonly failures: readonly {
    readonly adapter: Adapter;
    readonly corpusCase: CorpusCase;
    readonly diff: RasterArtifact;
  }[];
}

interface CollectVisualParityOptions {
  readonly root: string;
  readonly outputDirectory: string;
  readonly engine: 'chromium';
  readonly corpusRevision: 'story-1.15-corrected-all-regions';
  readonly deliberateRegression?: {
    readonly adapter: Adapter;
    readonly corpusCase: CorpusCase;
    readonly phase: 'after-mount-before-screenshot';
    readonly selector: '#surface';
    readonly style: { readonly opacity: '0.25' };
  };
}

type VisualCollector = (options: CollectVisualParityOptions) => Promise<VisualQualification>;
type VisualBoundaryConverter = (qualification: VisualQualification) => {
  readonly qualifications: readonly {
    readonly adapter: Adapter;
    readonly corpusCaseId: CorpusCase;
    readonly provenance?: 'qualification-run' | 'deliberate-visible-regression';
  }[];
};

const requireVisualCollector = (): VisualCollector => {
  const candidate = (phases as unknown as Readonly<Record<string, unknown>>)
    .collectVisualParityQualification;
  expect(
    candidate,
    'Story 2.11 requires phases.collectVisualParityQualification to return measured/unavailable/failed real-browser evidence.',
  ).toBeTypeOf('function');
  return candidate as VisualCollector;
};

const requireVisualBoundaryConverter = (): VisualBoundaryConverter => {
  const candidate = (phases as unknown as Readonly<Record<string, unknown>>)
    .toVisualAdmissionEngineEvidence;
  expect(candidate, 'Story 2.11 requires a checked collector-to-admission boundary.').toBeTypeOf('function');
  return candidate as VisualBoundaryConverter;
};

const evidencePath = (base: string, artifact: RasterArtifact): string => {
  expect(isAbsolute(artifact.path), 'Raster evidence paths must be portable and relative.').toBe(false);
  const absolute = resolve(base, artifact.path);
  const child = relative(base, absolute);
  expect(
    child === '..' || child.startsWith('..') || isAbsolute(child),
    `Raster evidence escaped its owned root: ${artifact.path}`,
  ).toBe(false);
  return absolute;
};

const expectPng = async (base: string, artifact: RasterArtifact): Promise<void> => {
  expect(artifact.mediaType).toBe('image/png');
  const bytes = await readFile(evidencePath(base, artifact));
  expect([...bytes.subarray(0, pngSignature.length)]).toEqual([...pngSignature]);
  expect(`sha256:${createHash('sha256').update(bytes).digest('hex')}`).toBe(artifact.sha256);
};

const expectPinnedEnvironment = (qualification: VisualQualification): void => {
  expect(qualification.environment).toMatchObject({
    engine: 'chromium',
    platform: 'linux',
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1,
    clock: { controlled: true },
    animations: { controlled: true, reducedMotion: 'reduce' },
  });
  expect(qualification.environment.browserBuild).not.toBe('');
  expect(qualification.environment.browserBuild).toBe(qualification.environment.pinnedBrowserBuild);
  expect(qualification.environment.fontsSha256).toMatch(/^sha256:[0-9a-f]{64}$/);
  expect(qualification.environment.linuxEnvironmentSha256).toMatch(/^sha256:[0-9a-f]{64}$/);
  expect(qualification.comparison).toMatchObject({ matcher: 'playwright-png', threshold: 0.2 });
  expect('maxDiffPixels' in qualification.comparison).toBe(false);
  expect('maxDiffPixelRatio' in qualification.comparison).toBe(false);
};

const expectedPairs = (): string[] => adapters.flatMap(adapter =>
  corpusCases.map(corpusCase => `${adapter}/${corpusCase}`)).sort();

describe('Story 2.11 pinned visual parity real-browser qualification (ATDD)', () => {
  it('[P0] qualifies the corrected Story 1.15 raster corpus in all three real Chromium adapters', async () => {
    const outputDirectory = await mkdtemp(join(tmpdir(), 'story-2-11-visual-clean-'));
    try {
      const qualification = await requireVisualCollector()({
        root,
        outputDirectory,
        engine: 'chromium',
        corpusRevision: 'story-1.15-corrected-all-regions',
      });

      expect(qualification.status, qualification.reason).toBe('measured');
      expect(qualification.admission).toBe('passed');
      expectPinnedEnvironment(qualification);
      expect(qualification.comparisons.map(({ adapter, corpusCase }) =>
        `${adapter}/${corpusCase}`).sort()).toEqual(expectedPairs());

      for (const row of qualification.comparisons) {
        expect(row.status, `${row.adapter}/${row.corpusCase}: ${row.reason ?? 'no reason recorded'}`)
          .toBe('measured');
        expect(row.provenance).toBe('qualification-run');
        expect(row.outcome).toBe('passed');
        expect(row.evidenceKind).toBe('raster');
        await expectPng(root, row.artifacts.baseline);
        await expectPng(outputDirectory, row.artifacts.actual);
      }
    } finally {
      await rm(outputDirectory, { recursive: true, force: true });
    }
  });

  it('[P0] blocks a browser-only visible mutation with named adapter, corpus case, and PNG diff evidence', async () => {
    const outputDirectory = await mkdtemp(join(tmpdir(), 'story-2-11-visual-regression-'));
    const target = {
      adapter: 'react',
      corpusCase: 'story-1.15/projecting-node-regions',
      phase: 'after-mount-before-screenshot',
      selector: '#surface',
      style: { opacity: '0.25' },
    } as const;
    try {
      const qualification = await requireVisualCollector()({
        root,
        outputDirectory,
        engine: 'chromium',
        corpusRevision: 'story-1.15-corrected-all-regions',
        deliberateRegression: target,
      });

      expect(qualification.status, qualification.reason).toBe('failed');
      expect(qualification.admission).toBe('blocked');
      expectPinnedEnvironment(qualification);
      const row = qualification.comparisons.find(candidate =>
        candidate.adapter === target.adapter && candidate.corpusCase === target.corpusCase);
      expect(row, 'The failure must identify the mutated adapter and corpus case.').toBeDefined();
      expect(row!.status, row!.reason).toBe('failed');
      expect(row!.outcome).toBe('failed');
      expect(row!.provenance).toBe('deliberate-visible-regression');
      expect(row!.evidenceKind).toBe('raster');
      expect(row!.sceneSha256).toBe(row!.baselineSceneSha256);
      expect(row!.artifacts.actual.sha256).not.toBe(row!.artifacts.baseline.sha256);
      expect(row!.difference.pixels).toBeGreaterThan(0);
      expect(row!.difference.ratio).toBeGreaterThan(0);
      expect(row!.artifacts.diff, 'A blocking regression must retain an image diff.').toBeDefined();
      await expectPng(root, row!.artifacts.baseline);
      await expectPng(outputDirectory, row!.artifacts.actual);
      await expectPng(outputDirectory, row!.artifacts.diff!);

      const failure = qualification.failures.find(candidate =>
        candidate.adapter === target.adapter && candidate.corpusCase === target.corpusCase);
      expect(failure, 'Release evidence must name the failing adapter and corpus case.').toBeDefined();
      expect(failure!.diff).toEqual(row!.artifacts.diff);
      const admissionRow = requireVisualBoundaryConverter()(qualification).qualifications.find(candidate =>
        candidate.adapter === target.adapter && candidate.corpusCaseId === target.corpusCase);
      expect(admissionRow?.provenance).toBe('deliberate-visible-regression');
      for (const unaffected of qualification.comparisons.filter(candidate =>
        candidate.adapter !== target.adapter || candidate.corpusCase !== target.corpusCase)) {
        expect(unaffected.status, `${unaffected.adapter}/${unaffected.corpusCase}: mutation leaked past its target`)
          .toBe('measured');
      }
    } finally {
      await rm(outputDirectory, { recursive: true, force: true });
    }
  });
});
