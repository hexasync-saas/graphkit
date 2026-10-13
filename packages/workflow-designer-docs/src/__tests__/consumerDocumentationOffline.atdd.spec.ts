import { createHash } from 'node:crypto';
import { afterAll, afterEach, beforeAll, describe, expect, test, vi } from 'vitest';
import * as documentation from '../index.js';
import {
  createPackedArtifactFixture,
  type PackedArtifactFixture,
} from '../../../../test/fixtures/workflowDesignerDocumentationOffline.mjs';

const DOCS_ARTIFACT = '@beehexa/workflow-designer-docs';
const DOCUMENTATION_ASSET_ROOT = 'assets/documentation';
const DEFAULT_ALTERNATIVE_TEXT = 'Workflow architecture overview';
const DEFAULT_CAPTION = 'Figure 1. Workflow architecture overview.';

type ConsumerDocument = Readonly<{
  id: string;
  uri: string;
  mediaType: 'text/markdown';
  content: string;
  authorityReferences: readonly unknown[];
}>;

type ConsumerDocumentationAsset = Readonly<{
  documentId: string;
  locator: string;
  owningArtifact: string;
  archiveMember: string;
  sha256: string;
  bytes: number;
  alternativeText: string;
  caption: string;
}>;

type ConsumerDocumentationArchiveMember = Readonly<{
  owningArtifact: string;
  member: string;
  sha256: string;
  bytes: number;
}>;

type ConsumerDocumentationAssetDiagnostic = Readonly<{
  code: string;
  documentId: string;
  locator: string;
  message: string;
}>;

type ConsumerDocumentationAssetValidation = Readonly<{
  ok: boolean;
  figureCount: number;
  references: readonly Readonly<{
    documentId: string;
    locator: string;
    owningArtifact: string;
    archiveMember: string;
  }>[];
  diagnostics: readonly ConsumerDocumentationAssetDiagnostic[];
}>;

type AssetValidator = (input: Readonly<{
  documents: readonly ConsumerDocument[];
  assets: readonly ConsumerDocumentationAsset[];
}>) => ConsumerDocumentationAssetValidation;

type PackedAssetValidator = (input: Readonly<{
  documents: readonly ConsumerDocument[];
  assets: readonly ConsumerDocumentationAsset[];
  archiveMembers: readonly ConsumerDocumentationArchiveMember[];
}>) => ConsumerDocumentationAssetValidation;

type Story626DocumentationApi = Readonly<{
  consumerDocumentationAssets?: readonly ConsumerDocumentationAsset[];
  validateConsumerDocumentationAssets?: AssetValidator;
  validatePackedConsumerDocumentationAssets?: PackedAssetValidator;
}>;

type PackedDocumentationApi = Readonly<{
  consumerDocumentationManifest: typeof documentation.consumerDocumentationManifest;
  consumerDocumentationBundle: typeof documentation.consumerDocumentationBundle;
  consumerDocumentationIndex: typeof documentation.consumerDocumentationIndex;
}>;

const story626Api = documentation as typeof documentation & Story626DocumentationApi;
const packageRows = documentation.consumerDocumentationIndex.filter(
  row => row.documentClass === 'package-readme',
);
const packageArtifacts = packageRows.map(row => row.owningArtifact).filter(
  (artifact): artifact is string => artifact !== null,
);

let packed: PackedArtifactFixture;


const requireAssetValidator = (): AssetValidator => {
  if (!story626Api.validateConsumerDocumentationAssets) {
    throw new Error('Story 6.26 source asset validation is absent.');
  }
  return story626Api.validateConsumerDocumentationAssets;
};

const requirePackedAssetValidator = (): PackedAssetValidator => {
  if (!story626Api.validatePackedConsumerDocumentationAssets) {
    throw new Error('Story 6.26 packed archive asset validation is absent.');
  }
  return story626Api.validatePackedConsumerDocumentationAssets;
};

const sha256 = (bytes: Buffer): string =>
  `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

const syntheticDocument = (content: string): ConsumerDocument => Object.freeze({
  id: 'synthetic-offline-figure',
  uri: 'bwd://docs/synthetic-offline-figure',
  mediaType: 'text/markdown',
  content,
  authorityReferences: Object.freeze([]),
});

const syntheticAsset = (
  locator: string,
  overrides: Partial<ConsumerDocumentationAsset> = {},
): ConsumerDocumentationAsset => {
  const bytes = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>\n');
  const pathLocator = locator.split(/[?#]/, 1)[0] ?? locator;
  const decodedLeaf = decodeURIComponent(pathLocator.split('/').at(-1) ?? 'figure.svg');
  return Object.freeze({
    documentId: 'synthetic-offline-figure',
    locator,
    owningArtifact: DOCS_ARTIFACT,
    archiveMember: `package/${DOCUMENTATION_ASSET_ROOT}/${decodedLeaf}`,
    sha256: sha256(bytes),
    bytes: bytes.length,
    alternativeText: DEFAULT_ALTERNATIVE_TEXT,
    caption: DEFAULT_CAPTION,
    ...overrides,
  });
};

const archived = (
  asset: ConsumerDocumentationAsset,
  overrides: Partial<ConsumerDocumentationArchiveMember> = {},
): ConsumerDocumentationArchiveMember => Object.freeze({
  owningArtifact: asset.owningArtifact,
  member: asset.archiveMember,
  sha256: asset.sha256,
  bytes: asset.bytes,
  ...overrides,
});

const validateSourceFixture = (
  content: string,
  assets: readonly ConsumerDocumentationAsset[],
): ConsumerDocumentationAssetValidation => requireAssetValidator()({
  documents: [syntheticDocument(content)],
  assets,
});

const validateFixture = (
  content: string,
  assets: readonly ConsumerDocumentationAsset[],
  archiveMembers: readonly ConsumerDocumentationArchiveMember[],
): ConsumerDocumentationAssetValidation => requirePackedAssetValidator()({
  documents: [syntheticDocument(content)],
  assets,
  archiveMembers,
});

beforeAll(async () => {
  packed = await createPackedArtifactFixture(packageArtifacts);
}, 300_000);

afterAll(async () => {
  await packed?.dispose();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Story 6.26 real packed documentation ownership (ATDD)', () => {
  test('[P0] resolves every packed manifest URI to exactly one document without offline fallbacks', async () => {
    const installed = await packed.readDocumentationApi(DOCS_ARTIFACT) as PackedDocumentationApi;

    const ids = installed.consumerDocumentationManifest.map(row => row.id);
    const uris = installed.consumerDocumentationManifest.map(row => row.uri);
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(uris).size).toBe(uris.length);
    for (const row of installed.consumerDocumentationManifest) {
      const matches = installed.consumerDocumentationBundle.filter(
        document => document.id === row.id && document.uri === row.uri,
      );
      expect(matches, `${row.id} (${row.uri})`).toHaveLength(1);
      expect(matches[0]?.mediaType, row.id).toBe('text/markdown');
    }
  });

  test('[P0] resolves the packed consumer index artifact links to intact UTF-8 archive resources', async () => {
    const installed = await packed.readDocumentationApi(DOCS_ARTIFACT) as PackedDocumentationApi;
    for (const row of installed.consumerDocumentationIndex.filter(entry => entry.locatorKind === 'artifact-relative')) {
      const owner = row.owningArtifact;
      const report = packed.reports.get(owner!);
      expect(report, `${row.id}: ${owner}`).toBeDefined();
      const expectedMember = `package/${row.locator}`;
      const rootReadmes = report?.members.filter(
        member => member.name.toLocaleLowerCase('en-US') === expectedMember.toLocaleLowerCase('en-US'),
      ) ?? [];
      expect(rootReadmes, `${row.id}: ${owner}/${row.locator}`).toEqual([
        expect.objectContaining({ name: expectedMember }),
      ]);
      const bytes = await packed.readMember(owner!, expectedMember);
      expect(bytes.length, `${row.id}: ${owner}/${row.locator}`).toBe(rootReadmes[0]?.size);
      expect(sha256(bytes), `${row.id}: ${owner}/${row.locator}`).toBe(rootReadmes[0]?.sha256);
      expect(Buffer.from(bytes.toString('utf8'), 'utf8'), `${row.id}: ${owner}/${row.locator}`).toEqual(bytes);
    }
  });


});

describe('Story 6.26 docs-owned offline asset validation (ATDD)', () => {
  ;

  test('[P0] accepts a shipped percent-decoded package-relative figure with complete accessibility metadata', () => {
    const locator = `${DOCUMENTATION_ASSET_ROOT}/architecture%20map.svg`;
    const asset = syntheticAsset(locator);
    const content = `![Workflow architecture overview](${locator})\n\n*Figure 1. Workflow architecture overview.*`;
    const first = validateFixture(content, [asset], [archived(asset)]);
    const repeated = validateFixture(content, [asset], [archived(asset)]);

    expect(first).toEqual(expect.objectContaining({ ok: true, figureCount: 1, diagnostics: [] }));
    expect(first.references).toEqual([
      expect.objectContaining({
        documentId: 'synthetic-offline-figure',
        locator,
        owningArtifact: DOCS_ARTIFACT,
        archiveMember: `package/${DOCUMENTATION_ASSET_ROOT}/architecture map.svg`,
      }),
    ]);
    expect(repeated).toEqual(first);
  });

  test.each([
    [
      'Markdown image',
      `![${DEFAULT_ALTERNATIVE_TEXT}](${DOCUMENTATION_ASSET_ROOT}/markdown.svg)\n\n*${DEFAULT_CAPTION}*`,
      `${DOCUMENTATION_ASSET_ROOT}/markdown.svg`,
    ],
    [
      'HTML image with > inside a preceding quoted attribute',
      `<figure><img title="A > B" src="${DOCUMENTATION_ASSET_ROOT}/image.svg" alt="${DEFAULT_ALTERNATIVE_TEXT}"><figcaption>${DEFAULT_CAPTION}</figcaption></figure>`,
      `${DOCUMENTATION_ASSET_ROOT}/image.svg`,
    ],
    [
      'HTML source',
      `<figure><picture><source srcset="${DOCUMENTATION_ASSET_ROOT}/source.svg"><img src="${DOCUMENTATION_ASSET_ROOT}/fallback.svg" alt="${DEFAULT_ALTERNATIVE_TEXT}"></picture><figcaption>${DEFAULT_CAPTION}</figcaption></figure>`,
      `${DOCUMENTATION_ASSET_ROOT}/source.svg`,
    ],
    [
      'CSS URL',
      `<figure><div role="img" aria-label="${DEFAULT_ALTERNATIVE_TEXT}" style="background-image: url('${DOCUMENTATION_ASSET_ROOT}/background.svg')"></div><figcaption>${DEFAULT_CAPTION}</figcaption></figure>`,
      `${DOCUMENTATION_ASSET_ROOT}/background.svg`,
    ],
  ])('[P1] classifies a %s as a packed fetch-bearing reference', (_kind, content, locator) => {
    const assets = content.includes('fallback.svg')
      ? [syntheticAsset(locator), syntheticAsset(`${DOCUMENTATION_ASSET_ROOT}/fallback.svg`)]
      : [syntheticAsset(locator)];
    const report = validateFixture(content, assets, assets.map(asset => archived(asset)));

    expect(report.ok).toBe(true);
    expect(report.references.map(reference => reference.locator)).toContain(locator);
  });

  test('[P0] source construction validation accepts retained assets before archive bytes exist', () => {
    const locator = `${DOCUMENTATION_ASSET_ROOT}/source-boundary.svg`;
    const asset = syntheticAsset(locator);
    const content = `![${DEFAULT_ALTERNATIVE_TEXT}](${locator})\n\n*${DEFAULT_CAPTION}*`;

    expect(validateSourceFixture(content, [asset])).toEqual(expect.objectContaining({
      ok: true,
      figureCount: 1,
      diagnostics: [],
    }));
    expect(validateFixture(content, [asset], []).diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'DOCS_ASSET_ARCHIVE_MEMBER_MISSING', locator }),
    ]));
  });

  test.each([
    '../outside.svg',
    `${DOCUMENTATION_ASSET_ROOT}/%2e%2e/outside.svg`,
    '/assets/documentation/absolute.svg',
    'C:\\checkout\\assets\\documentation\\absolute.svg',
    'https://cdn.example.invalid/remote.svg',
    'http://cdn.example.invalid/insecure.svg',
    '//cdn.example.invalid/protocol-relative.svg',
    'file:///tmp/local.svg',
    'data:image/svg+xml;base64,PHN2Zy8+',
    'blob:https://example.invalid/asset-id',
  ])('[P0] rejects unsafe fetch locator %s and identifies its document and locator', locator => {
    const asset = syntheticAsset(locator);
    const report = validateFixture(`![Unsafe figure](${locator})`, [asset], [archived(asset)]);

    expect(report.ok).toBe(false);
    expect(report.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ documentId: 'synthetic-offline-figure', locator }),
    ]));
  });

  test('[P0] rejects HTML-character-reference traversal and reports the authored locator', () => {
    const locator = `${DOCUMENTATION_ASSET_ROOT}/&#46;&#46;/outside.svg`;
    const asset = syntheticAsset(locator);
    const content = `<figure><img src="${locator}" alt="${DEFAULT_ALTERNATIVE_TEXT}"><figcaption>${DEFAULT_CAPTION}</figcaption></figure>`;
    const report = validateFixture(content, [asset], [archived(asset)]);

    expect(report.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'DOCS_ASSET_LOCATOR_UNSAFE', locator }),
    ]));
  });

  test.each([
    `${DOCUMENTATION_ASSET_ROOT}/suffix.svg#overview`,
    `${DOCUMENTATION_ASSET_ROOT}/suffix.svg?theme=dark`,
  ])('[P0] resolves a safe suffix-bearing locator %s to the shipped path bytes', locator => {
    const asset = syntheticAsset(locator);
    const content = `![${DEFAULT_ALTERNATIVE_TEXT}](${locator})\n\n*${DEFAULT_CAPTION}*`;
    const report = validateFixture(content, [asset], [archived(asset)]);

    expect(report).toEqual(expect.objectContaining({ ok: true, diagnostics: [] }));
    expect(report.references).toEqual([
      expect.objectContaining({
        locator,
        archiveMember: `package/${DOCUMENTATION_ASSET_ROOT}/suffix.svg`,
      }),
    ]);
  });

  test('[P0] parses a complete balanced-parenthesis Markdown destination', () => {
    const locator = `${DOCUMENTATION_ASSET_ROOT}/architecture(v2).svg`;
    const asset = syntheticAsset(locator);
    const content = `![${DEFAULT_ALTERNATIVE_TEXT}](${locator})\n\n*${DEFAULT_CAPTION}*`;

    expect(validateFixture(content, [asset], [archived(asset)])).toEqual(expect.objectContaining({
      ok: true,
      figureCount: 1,
      diagnostics: [],
    }));
  });

  test('[P0] preserves first-definition rendering semantics', () => {
    const remote = 'https://cdn.example.invalid/first.svg';
    const local = `${DOCUMENTATION_ASSET_ROOT}/second.svg`;
    const content = `![${DEFAULT_ALTERNATIVE_TEXT}][figure]\n\n*${DEFAULT_CAPTION}*\n\n[figure]: ${remote}\n[figure]: ${local}`;
    const report = validateSourceFixture(content, []);

    expect(report.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'DOCS_ASSET_LOCATOR_UNSAFE', locator: remote }),
    ]));
    expect(report.diagnostics).not.toEqual(expect.arrayContaining([
      expect.objectContaining({ locator: local }),
    ]));
  });

  test('[P0] resolves shortcut reference images and rejects a missing inventory row', () => {
    const locator = `${DOCUMENTATION_ASSET_ROOT}/shortcut.svg`;
    const content = `![${DEFAULT_ALTERNATIVE_TEXT}]\n\n*${DEFAULT_CAPTION}*\n\n[${DEFAULT_ALTERNATIVE_TEXT}]: ${locator}`;
    const report = validateSourceFixture(content, []);

    expect(report).toEqual(expect.objectContaining({ ok: false, figureCount: 1 }));
    expect(report.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'DOCS_ASSET_INVENTORY_MISSING', locator }),
    ]));
  });

  test('[P0] ignores fetch-like text inside fenced code, inline code, and HTML comments', () => {
    const locator = `${DOCUMENTATION_ASSET_ROOT}/not-rendered.svg`;
    const content = [
      '```md',
      `![Fenced](${locator})`,
      '```',
      `Inline \`![Code](${locator})\` remains literal.`,
      `<!-- ![Comment](${locator}) -->`,
    ].join('\n');

    expect(validateSourceFixture(content, [])).toEqual(expect.objectContaining({
      ok: true,
      figureCount: 0,
      references: [],
      diagnostics: [],
    }));
  });

  test('[P0] rejects missing, duplicate, byte-drifted, and unshipped archive members', () => {
    const locator = `${DOCUMENTATION_ASSET_ROOT}/integrity.svg`;
    const asset = syntheticAsset(locator);
    const content = `![${DEFAULT_ALTERNATIVE_TEXT}](${locator})\n\n*${DEFAULT_CAPTION}*`;
    const missingInventory = validateFixture(content, [], []);
    const unshipped = validateFixture(content, [asset], []);
    const duplicate = validateFixture(content, [asset], [archived(asset), archived(asset)]);
    const drifted = validateFixture(content, [asset], [archived(asset, {
      sha256: `sha256:${'0'.repeat(64)}`,
    })]);

    for (const report of [missingInventory, unshipped, duplicate, drifted]) {
      expect(report.ok).toBe(false);
      expect(report.diagnostics).toEqual(expect.arrayContaining([
        expect.objectContaining({ documentId: 'synthetic-offline-figure', locator }),
      ]));
    }
  });

  test.each([
    ['alternative text', { alternativeText: '   ' }],
    ['caption', { caption: '\n\t' }],
  ])('[P0] rejects blank inventory %s and identifies the document and locator', (_field, patch) => {
    const locator = `${DOCUMENTATION_ASSET_ROOT}/accessible.svg`;
    const asset = syntheticAsset(locator, patch);
    const content = `![${DEFAULT_ALTERNATIVE_TEXT}](${locator})\n\n*${DEFAULT_CAPTION}*`;
    const report = validateFixture(content, [asset], [archived(asset)]);

    expect(report.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({
        code: 'DOCS_ASSET_ACCESSIBILITY_MISMATCH',
        documentId: 'synthetic-offline-figure',
        locator,
      }),
    ]));
  });

  test('[P0] rejects blank rendered accessibility text and detached inventory disagreement', () => {
    const blankLocator = `${DOCUMENTATION_ASSET_ROOT}/blank-rendered.svg`;
    const mismatchLocator = `${DOCUMENTATION_ASSET_ROOT}/mismatch.svg`;
    const blankAsset = syntheticAsset(blankLocator);
    const mismatchAsset = syntheticAsset(mismatchLocator);
    const blank = validateFixture(`![](${blankLocator})\n\n*   *`, [blankAsset], [archived(blankAsset)]);
    const mismatch = validateFixture(
      `![Different rendered alternative](${mismatchLocator})\n\n*Different rendered caption.*`,
      [mismatchAsset],
      [archived(mismatchAsset)],
    );

    expect(blank.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'DOCS_ASSET_ACCESSIBILITY_MISSING', locator: blankLocator }),
    ]));
    expect(mismatch.diagnostics).toEqual(expect.arrayContaining([
      expect.objectContaining({ code: 'DOCS_ASSET_ACCESSIBILITY_MISMATCH', locator: mismatchLocator }),
    ]));
  });

  test('[P0] leaves ordinary HTTPS and bwd links informational and never fetches them', () => {
    const fetchAttempt = vi.fn(() => {
      throw new Error('The offline validator attempted a network fetch.');
    });
    vi.stubGlobal('fetch', fetchAttempt);
    const report = validateSourceFixture(
      '[Public guide](https://docs.example.invalid/guide) and [local topic](bwd://docs/quickstart).',
      [],
    );

    expect(report).toEqual(expect.objectContaining({
      ok: true,
      figureCount: 0,
      references: [],
      diagnostics: [],
    }));
    expect(fetchAttempt).not.toHaveBeenCalled();
  });
});
