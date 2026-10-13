import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type NodeRenderingRegistry = Row & Readonly<{
  resolve: (step: object) => Row;
  listRenderers: () => readonly Row[];
  listShapes: () => readonly Row[];
}>;
type BootstrapNodeRenderingRegistry = (input: Row) => NodeRenderingRegistry;

const api = publicApi as unknown as Row;
const packageRoot = resolve(process.cwd(), 'packages/workflow-designer-model');
const rendererA = () => 'renderer-a';
const rendererB = () => 'renderer-b';
const fallbackRenderer = () => 'fallback-renderer';

const row = (value: unknown): Row => value as Row;
const rows = (value: unknown): readonly Row[] => value as readonly Row[];
const diagnosticProjection = (diagnostics: readonly Row[]): readonly Row[] =>
  diagnostics.map(diagnostic => ({
    code: diagnostic.code,
    path: diagnostic.path,
    value: diagnostic.value,
  }));

const requireBootstrap = (): BootstrapNodeRenderingRegistry => {
  const candidate = api.bootstrapNodeRenderingRegistry;
  expect(candidate, 'public bootstrapNodeRenderingRegistry contract').toBeTypeOf('function');
  if (typeof candidate !== 'function') {
    throw new Error('Missing public bootstrapNodeRenderingRegistry');
  }
  return candidate as unknown as BootstrapNodeRenderingRegistry;
};

const bootstrap = (overrides: Row = {}): NodeRenderingRegistry => requireBootstrap()({
  discriminatorFields: ['type', 'displayType', 'provider'],
  renderers: [
    { discriminator: 'task.alpha', renderer: rendererA, shapeId: 'task' },
    { discriminator: 'task.beta', renderer: rendererB, shapeId: 'decision' },
  ],
  shapes: [],
  fallback: { renderer: fallbackRenderer, shapeId: 'unknown' },
  ...overrides,
});

const resolveNode = (registry: NodeRenderingRegistry, step: object): Row => {
  expect(registry.resolve, 'registry.resolve').toBeTypeOf('function');
  return registry.resolve(step);
};

const captureFailure = (input: Row): readonly Row[] => {
  const bootstrapRegistry = requireBootstrap();
  let thrown: unknown;
  try {
    bootstrapRegistry(input);
  } catch (error) {
    thrown = error;
  }
  expect(thrown, 'bootstrap must reject atomically').toBeInstanceOf(Error);
  const diagnostics = rows(row(thrown).diagnostics);
  expect(diagnostics.length, 'bootstrap diagnostics').toBeGreaterThan(0);
  return diagnostics;
};

const productionFiles = (directory: string): readonly string[] =>
  readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = resolve(directory, entry.name);
    if (entry.isDirectory()) return entry.name === '__tests__' ? [] : productionFiles(path);
    return entry.isFile() && /\.(?:ts|tsx|js|mjs)$/.test(entry.name) ? [path] : [];
  });

const importSpecifiers = (source: string): readonly string[] => [
  ...source.matchAll(
    /(?:\bfrom\s*|\bimport\s*(?:\(\s*)?|\brequire\s*\(\s*)['"]([^'"]+)['"]/g,
  ),
].map(match => match[1]);

describe('Story 2.1 — register node renderers and shapes', () => {
  it('bootstraps an immutable deterministic registry without replacing trusted renderer identities (AC1, AC5)', () => {
    const rendererZ = () => 'renderer-z';
    const rendererAardvark = () => 'renderer-aardvark';
    const registry = bootstrap({
      renderers: [
        { discriminator: 'zeta', renderer: rendererZ, shapeId: 'task' },
        { discriminator: 'alpha', renderer: rendererAardvark, shapeId: 'decision' },
      ],
    });
    const publishedRenderers = registry.listRenderers();
    const publishedShapes = registry.listShapes();

    expect(publishedRenderers.map(entry => entry.discriminator)).toEqual(['alpha', 'zeta']);
    expect(publishedRenderers.map(entry => entry.renderer)).toEqual([
      rendererAardvark,
      rendererZ,
    ]);
    expect(publishedShapes.map(shape => shape.id)).toEqual([
      'decision',
      'end',
      'exception',
      'start',
      'task',
      'unknown',
    ]);
    expect(Object.isFrozen(registry)).toBe(true);
    expect(Object.isFrozen(publishedRenderers)).toBe(true);
    expect(Object.isFrozen(publishedRenderers[0])).toBe(true);
    expect(Object.isFrozen(publishedShapes)).toBe(true);
    expect(Object.isFrozen(rendererZ)).toBe(false);
    expect(Object.isFrozen(rendererAardvark)).toBe(false);
    expect(registry).not.toHaveProperty('register');
  });

  it('rejects invalid or duplicate registrations and unknown shape references atomically with stable diagnostics (AC1, AC4)', () => {
    const invalidInput = {
      discriminatorFields: ['type', '   ', 'type'],
      renderers: [
        { discriminator: ' ', renderer: rendererA, shapeId: 'task' },
        { discriminator: 'duplicate', renderer: rendererA, shapeId: 'task' },
        { discriminator: 'duplicate', renderer: rendererB, shapeId: 'decision' },
        { discriminator: 'orphan-renderer', renderer: rendererA, shapeId: 'absent-shape' },
      ],
      shapes: [
        { id: ' ', kind: 'rectangle' },
        { id: 'duplicate-shape', kind: 'rectangle' },
        { id: 'duplicate-shape', kind: 'ellipse' },
      ],
      fallback: { renderer: fallbackRenderer, shapeId: 'unknown' },
    };

    const first = captureFailure(invalidInput);
    const second = captureFailure(invalidInput);
    expect(second).toEqual(first);
    expect(diagnosticProjection(first)).toEqual([
      { code: 'INVALID_DISCRIMINATOR_FIELD', path: 'discriminatorFields[1]', value: '   ' },
      { code: 'DUPLICATE_DISCRIMINATOR_FIELD', path: 'discriminatorFields[2]', value: 'type' },
      { code: 'INVALID_SHAPE_DESCRIPTOR', path: 'shapes[0]', value: ' ' },
      { code: 'DUPLICATE_SHAPE_ID', path: 'shapes[2].id', value: 'duplicate-shape' },
      { code: 'INVALID_RENDERER_REGISTRATION', path: 'renderers[0]', value: ' ' },
      { code: 'DUPLICATE_RENDERER_DISCRIMINATOR', path: 'renderers[2].discriminator', value: 'duplicate' },
      { code: 'MISSING_SHAPE_REFERENCE', path: 'renderers[3].shapeId', value: 'absent-shape' },
    ]);
    expect(first.every(diagnostic => diagnostic.severity === 'error')).toBe(true);
    expect(first.every(diagnostic => /^[A-Z][A-Z0-9_]+$/.test(String(diagnostic.code))))
      .toBe(true);
    expect(Object.isFrozen(first)).toBe(true);
    expect(first.every(Object.isFrozen)).toBe(true);
  });

  it('rejects missing fallback renderers and unknown fallback shapes with frozen exact diagnostics (AC3, AC4)', () => {
    const missingRenderer = captureFailure({
      discriminatorFields: ['type'],
      renderers: [],
      shapes: [],
      fallback: { shapeId: 'unknown' },
    });
    const undefinedRenderer = captureFailure({
      discriminatorFields: ['type'],
      renderers: [],
      shapes: [],
      fallback: { renderer: undefined, shapeId: 'unknown' },
    });
    const unknownShape = captureFailure({
      discriminatorFields: ['type'],
      renderers: [],
      shapes: [],
      fallback: { renderer: fallbackRenderer, shapeId: 'absent-shape' },
    });

    expect(diagnosticProjection(missingRenderer)).toEqual([
      { code: 'INVALID_FALLBACK', path: 'fallback.renderer', value: undefined },
    ]);
    expect(diagnosticProjection(undefinedRenderer)).toEqual([
      { code: 'INVALID_FALLBACK', path: 'fallback.renderer', value: undefined },
    ]);
    expect(diagnosticProjection(unknownShape)).toEqual([
      { code: 'MISSING_SHAPE_REFERENCE', path: 'fallback.shapeId', value: 'absent-shape' },
    ]);
    expect(Object.isFrozen(missingRenderer)).toBe(true);
    expect(missingRenderer.every(Object.isFrozen)).toBe(true);
    expect(Object.isFrozen(undefinedRenderer)).toBe(true);
    expect(undefinedRenderer.every(Object.isFrozen)).toBe(true);
    expect(Object.isFrozen(unknownShape)).toBe(true);
    expect(unknownShape.every(Object.isFrozen)).toBe(true);
  });

  it('does not invoke or reserve a custom shape whose snapshot fails (AC4, AC5)', () => {
    let accessorReads = 0;
    const invalidShape = { id: 'host.reused' } as Record<string, unknown>;
    Object.defineProperty(invalidShape, 'points', {
      enumerable: true,
      get: () => {
        accessorReads += 1;
        throw new Error('shape accessor must not be read');
      },
    });

    const diagnostics = captureFailure({
      discriminatorFields: ['type'],
      renderers: [],
      shapes: [invalidShape, { id: 'host.reused', kind: 'rectangle' }],
      fallback: { renderer: fallbackRenderer, shapeId: 'unknown' },
    });

    expect(accessorReads).toBe(0);
    expect(diagnosticProjection(diagnostics)).toEqual([
      { code: 'INVALID_SHAPE_DESCRIPTOR', path: 'shapes[0]', value: 'host.reused' },
    ]);
  });

  it('resolves the first registered own non-blank discriminator in host-selected order (AC2)', () => {
    const displayRenderer = () => 'display';
    const providerRenderer = () => 'provider';
    const registry = bootstrap({
      discriminatorFields: ['type', 'displayType', 'provider'],
      renderers: [
        { discriminator: 'display-match', renderer: displayRenderer, shapeId: 'decision' },
        { discriminator: 'provider-match', renderer: providerRenderer, shapeId: 'end' },
      ],
    });
    const workflowRenderer = () => 'workflow-authored-code-must-stay-inert';
    const step = {
      type: 'not-registered',
      displayType: 'display-match',
      provider: 'provider-match',
      renderer: workflowRenderer,
      next: 'opaque-target',
    };
    const before = Reflect.ownKeys(step);

    const result = resolveNode(registry, step);

    expect(result).toEqual(expect.objectContaining({
      status: 'resolved',
      renderer: displayRenderer,
      discriminator: { field: 'displayType', value: 'display-match' },
      shape: expect.objectContaining({ id: 'decision' }),
    }));
    expect(result.renderer).not.toBe(workflowRenderer);
    expect(Reflect.ownKeys(step)).toEqual(before);
    expect(Object.isFrozen(step)).toBe(false);
    expect(Object.isFrozen(result)).toBe(true);
  });

  it('ignores inherited, blank, non-string, and unknown values without touching the source step (AC2, AC5)', () => {
    let inheritedReads = 0;
    let ownAccessorReads = 0;
    const prototype = Object.create(null) as Record<string, unknown>;
    Object.defineProperty(prototype, 'type', {
      enumerable: true,
      get: () => {
        inheritedReads += 1;
        throw new Error('inherited discriminator must not be read');
      },
    });
    const step = Object.assign(Object.create(prototype) as Record<string, unknown>, {
      displayType: '   ',
      provider: 42,
      custom: 'not-registered',
      rendererKey: 'last-match',
      payload: { retained: true },
    });
    const payload = step.payload;
    Object.defineProperty(step, 'accessorField', {
      enumerable: true,
      get: () => {
        ownAccessorReads += 1;
        throw new Error('own discriminator accessor must not be read');
      },
    });
    const ownDescriptors = Object.getOwnPropertyDescriptors(step);
    const lastRenderer = () => 'last';
    const registry = bootstrap({
      discriminatorFields: [
        'type',
        'displayType',
        'provider',
        'accessorField',
        'custom',
        'rendererKey',
      ],
      renderers: [
        { discriminator: 'last-match', renderer: lastRenderer, shapeId: 'task' },
      ],
    });

    const result = resolveNode(registry, step);

    expect(result).toEqual(expect.objectContaining({
      status: 'resolved',
      renderer: lastRenderer,
      discriminator: { field: 'rendererKey', value: 'last-match' },
    }));
    expect(inheritedReads).toBe(0);
    expect(ownAccessorReads).toBe(0);
    expect(step.payload).toBe(payload);
    expect(Object.getOwnPropertyDescriptors(step)).toEqual(ownDescriptors);
    expect(Object.isFrozen(step)).toBe(false);
  });

  it('returns deterministic configured fallback provenance without executing workflow-authored code (AC3, AC5)', () => {
    let workflowCodeCalls = 0;
    let unconfiguredReads = 0;
    const workflowRenderer = () => {
      workflowCodeCalls += 1;
      return 'must-not-run';
    };
    const step: Record<string, unknown> = {
      type: 'unregistered-type',
      provider: 'unregistered-provider',
      renderer: workflowRenderer,
      template: '<script>must remain text</script>',
      url: 'https://untrusted.example/renderer.js',
      import: 'untrusted-package',
    };
    Object.defineProperty(step, 'component', {
      enumerable: true,
      get: () => {
        unconfiguredReads += 1;
        throw new Error('unconfigured workflow value must not be read');
      },
    });
    const registry = bootstrap({ discriminatorFields: ['type', 'provider'], renderers: [] });

    const first = resolveNode(registry, step);
    const second = resolveNode(registry, {
      type: 'unregistered-type',
      provider: 'unregistered-provider',
      renderer: workflowRenderer,
      template: '<script>must remain text</script>',
      url: 'https://untrusted.example/renderer.js',
      import: 'untrusted-package',
    });
    const inspectedCollections = Object.values(first).filter(Array.isArray);

    expect(first).toEqual(expect.objectContaining({
      status: 'fallback',
      renderer: fallbackRenderer,
      shape: expect.objectContaining({ id: 'unknown' }),
    }));
    expect(inspectedCollections).toContainEqual([
      { field: 'type', value: 'unregistered-type' },
      { field: 'provider', value: 'unregistered-provider' },
    ]);
    expect(second).toEqual(first);
    expect(workflowCodeCalls).toBe(0);
    expect(unconfiguredReads).toBe(0);
    expect(Object.isFrozen(first)).toBe(true);
    expect(inspectedCollections.every(Object.isFrozen)).toBe(true);
    expect(inspectedCollections.flat().every(Object.isFrozen)).toBe(true);
  });

  it('resolves every core shape and a copied immutable custom shape without freezing its caller descriptor (AC4, AC5)', () => {
    const coreShapeIds = ['task', 'decision', 'start', 'end', 'exception', 'unknown'] as const;
    const customShape = {
      id: 'host.hexagon',
      kind: 'polygon',
      points: [[0.25, 0], [0.75, 0], [1, 0.5], [0.75, 1], [0.25, 1], [0, 0.5]],
    };
    const renderers = [
      ...coreShapeIds.map(shapeId => ({
        discriminator: `shape.${shapeId}`,
        renderer: rendererA,
        shapeId,
      })),
      { discriminator: 'shape.host.hexagon', renderer: rendererB, shapeId: 'host.hexagon' },
    ];
    const registry = bootstrap({ renderers, shapes: [customShape] });

    const coreShapes = coreShapeIds.map(shapeId =>
      row(resolveNode(registry, { type: `shape.${shapeId}` }).shape));
    const customStep = { type: 'shape.host.hexagon' };
    const customResult = resolveNode(registry, customStep);
    const publishedCustomShape = row(customResult.shape);
    const publishedPoints = publishedCustomShape.points as readonly (readonly number[])[];
    const customDiscriminator = row(customResult.discriminator);

    expect(coreShapes.map(shape => shape.id)).toEqual(coreShapeIds);
    expect(coreShapes.every(Object.isFrozen)).toBe(true);
    expect(publishedCustomShape).toEqual(customShape);
    expect(publishedCustomShape).not.toBe(customShape);
    expect(Object.isFrozen(publishedCustomShape)).toBe(true);
    expect(Object.isFrozen(publishedPoints)).toBe(true);
    expect(Object.isFrozen(publishedPoints[0])).toBe(true);
    expect(publishedPoints).not.toBe(customShape.points);
    expect(publishedPoints[0]).not.toBe(customShape.points[0]);
    expect(Object.isFrozen(customDiscriminator)).toBe(true);
    customStep.type = 'changed-after-resolution';
    expect(customDiscriminator).toEqual({ field: 'type', value: 'shape.host.hexagon' });
    expect(Object.isFrozen(customShape)).toBe(false);
    expect(Object.isFrozen(customShape.points)).toBe(false);
    expect(Object.isFrozen(customShape.points[0])).toBe(false);
  });

  it('keeps the public registry contract dependency-free with package-internal imports (AC5)', () => {
    requireBootstrap();
    const manifest = JSON.parse(readFileSync(resolve(packageRoot, 'package.json'), 'utf8')) as Row;
    const declaredDependencies = [
      manifest.dependencies,
      manifest.optionalDependencies,
      manifest.peerDependencies,
    ].flatMap(section => section === undefined ? [] : Object.keys(row(section)));
    expect(declaredDependencies).toEqual([]);

    const files = productionFiles(resolve(packageRoot, 'src'));
    const sources = files.map(file => ({ file, source: readFileSync(file, 'utf8') }));
    for (const { file, source } of sources) {
      expect(importSpecifiers(source).every(specifier => specifier.startsWith('.')), file).toBe(true);
    }
  });
});
