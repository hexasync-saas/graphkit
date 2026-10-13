import { describe, expect, it } from 'vitest';

import * as publicApi from '../index.js';

type Row = Readonly<Record<string, unknown>>;
type MutableRow = Record<string, unknown>;
type Point = Readonly<{ readonly x: number; readonly y: number }>;
type Bounds = Readonly<{
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}>;
type PolygonGeometry = Readonly<{
  readonly kind: 'polygon';
  readonly points: readonly Point[];
}>;
type EllipseGeometry = Readonly<{
  readonly kind: 'ellipse';
  readonly center: Point;
  readonly radiusX: number;
  readonly radiusY: number;
}>;
type ShapeGeometry = PolygonGeometry | EllipseGeometry;
type ResolvedShape = Readonly<{
  readonly id: string;
  readonly kind: string;
  readonly geometry: ShapeGeometry;
  readonly contentSafeArea: Bounds;
  readonly size: Readonly<{ readonly width: number; readonly height: number }>;
  readonly resize?: Readonly<{
    readonly minWidth?: number;
    readonly minHeight?: number;
    readonly maxWidth?: number;
    readonly maxHeight?: number;
    readonly constraint?: 'equal-axis';
  }>;
}>;
type SceneNode = Readonly<{
  readonly id: string;
  readonly bounds: Bounds;
  readonly shape?: ResolvedShape;
}>;
type CompileResult = Readonly<{
  readonly ok: boolean;
  readonly scene?: Readonly<{ readonly nodes: readonly SceneNode[] }>;
  readonly diagnostics: readonly Row[];
}>;
type Compile = (input: Readonly<{
  readonly profile: Row;
  readonly workflow: Row;
  readonly design: Row;
  readonly registrations: readonly Row[];
}>) => Promise<CompileResult>;
type ResolveShape = (
  id: string,
  declaration: Readonly<{ geometry: string; sizing: MutableRow }>,
  requestedSize?: Readonly<{ readonly width: number; readonly height: number }>,
) => ResolvedShape;
type ConstrainShape = (
  shape: ResolvedShape,
  requestedSize: Readonly<{ readonly width: number; readonly height: number }>,
) => Readonly<{ readonly width: number; readonly height: number }>;
type Api = Readonly<{
  readonly compile?: Compile;
  readonly resolveDesignerShape?: ResolveShape;
  readonly constrainWorkflowRendererShapeSize?: ConstrainShape;
}>;

const api = publicApi as unknown as Api;

const requireCompile = (): Compile => {
  expect(api.compile, 'public profile-to-scene compiler').toBeTypeOf('function');
  if (typeof api.compile !== 'function') throw new Error('Missing public profile-to-scene compiler');
  return api.compile;
};
const requireResolveShape = (): ResolveShape => {
  expect(api.resolveDesignerShape, 'public standalone shape resolver').toBeTypeOf('function');
  if (typeof api.resolveDesignerShape !== 'function') throw new Error('Missing public standalone shape resolver');
  return api.resolveDesignerShape;
};
const requireConstrainShape = (): ConstrainShape => {
  expect(api.constrainWorkflowRendererShapeSize, 'public resolved shape size constraint').toBeTypeOf('function');
  if (typeof api.constrainWorkflowRendererShapeSize !== 'function') {
    throw new Error('Missing public resolved shape size constraint');
  }
  return api.constrainWorkflowRendererShapeSize;
};


const shapeProfile = (geometry: string, sizing: MutableRow): MutableRow => ({
  schemaVersion: 1,
  metadata: { id: `shape-${geometry}`, name: `Shape ${geometry}` },
  activeThemeId: 'light',
  themes: {},
  tokens: {},
  shapes: {
    default: { geometry, sizing },
  },
  nodeRules: [],
  connectivityRules: [],
  canvas: {},
  sampleWorkflows: [],
});

const design = (requestedSize?: Readonly<{ width: number; height: number }>): Row => ({
  schemaVersion: 1,
  workflowPath: ['shape-preview'],
  nodes: requestedSize === undefined
    ? {}
    : {
        start: {
          workflowPath: ['shape-preview'],
          nodeId: 'start',
          size: requestedSize,
        },
      },
  edges: {},
});

const compilerInput = (
  profile: Row,
  requestedSize?: Readonly<{ width: number; height: number }>,
) => ({
  profile,
  workflow: {
    id: 'shape-preview',
    name: 'Shape preview',
    steps: [{ id: 'start', rootStep: true, name: 'Start' }],
  },
  design: design(requestedSize),
  registrations: [{
    hostId: 'shape-atdd',
    routeId: 'shape-preview',
    protocolVersion: 1,
    adapter: { id: 'shape-adapter', protocolVersion: 1, capabilities: [] },
  }],
});

const compileShape = async (
  geometry: string,
  sizing: MutableRow,
  requestedSize?: Readonly<{ width: number; height: number }>,
): Promise<CompileResult> => requireCompile()(compilerInput(shapeProfile(geometry, sizing), requestedSize));

const requireNode = (result: CompileResult): SceneNode => {
  expect(result.ok).toBe(true);
  expect(result.diagnostics).toEqual([]);
  expect(result.scene?.nodes).toHaveLength(1);
  const node = result.scene?.nodes[0];
  if (node === undefined) throw new Error('Expected one compiled scene node');
  return node;
};

const requireShape = (result: CompileResult): ResolvedShape => {
  const shape = requireNode(result).shape;
  expect(shape).toBeDefined();
  if (shape === undefined) throw new Error('Expected resolved scene shape');
  return shape;
};

const polygon = (...coordinates: readonly (readonly [number, number])[]): PolygonGeometry => ({
  kind: 'polygon',
  points: coordinates.map(([x, y]) => ({ x, y })),
});

const ellipse = (
  x: number,
  y: number,
  radiusX: number,
  radiusY: number,
): EllipseGeometry => ({
  kind: 'ellipse',
  center: { x, y },
  radiusX,
  radiusY,
});

const rectangleGeometry = (width: number, height: number): PolygonGeometry => polygon(
  [0, 0],
  [width, 0],
  [width, height],
  [0, height],
);

const geometryCases: readonly Readonly<{
  kind: string;
  width: number;
  height: number;
  geometry: ShapeGeometry;
  contentSafeArea: Bounds;
}>[] = [
  {
    kind: 'rectangle',
    width: 200,
    height: 100,
    geometry: rectangleGeometry(200, 100),
    contentSafeArea: { x: 0, y: 0, width: 200, height: 100 },
  },
  {
    kind: 'square',
    width: 100,
    height: 100,
    geometry: rectangleGeometry(100, 100),
    contentSafeArea: { x: 0, y: 0, width: 100, height: 100 },
  },
  {
    kind: 'triangle-up',
    width: 200,
    height: 100,
    geometry: polygon([100, 0], [200, 100], [0, 100]),
    contentSafeArea: { x: 50, y: 50, width: 100, height: 50 },
  },
  {
    kind: 'triangle-right',
    width: 200,
    height: 100,
    geometry: polygon([0, 0], [200, 50], [0, 100]),
    contentSafeArea: { x: 0, y: 25, width: 100, height: 50 },
  },
  {
    kind: 'triangle-down',
    width: 200,
    height: 100,
    geometry: polygon([0, 0], [200, 0], [100, 100]),
    contentSafeArea: { x: 50, y: 0, width: 100, height: 50 },
  },
  {
    kind: 'triangle-left',
    width: 200,
    height: 100,
    geometry: polygon([200, 0], [200, 100], [0, 50]),
    contentSafeArea: { x: 100, y: 25, width: 100, height: 50 },
  },
  {
    kind: 'diamond',
    width: 200,
    height: 100,
    geometry: polygon([100, 0], [200, 50], [100, 100], [0, 50]),
    contentSafeArea: { x: 50, y: 25, width: 100, height: 50 },
  },
  {
    kind: 'ellipse',
    width: 200,
    height: 100,
    geometry: ellipse(100, 50, 100, 50),
    contentSafeArea: { x: 50, y: 25, width: 100, height: 50 },
  },
  {
    kind: 'circle',
    width: 100,
    height: 100,
    geometry: ellipse(50, 50, 50, 50),
    contentSafeArea: { x: 25, y: 25, width: 50, height: 50 },
  },
  {
    kind: 'hexagon',
    width: 200,
    height: 100,
    geometry: polygon([50, 0], [150, 0], [200, 50], [150, 100], [50, 100], [0, 50]),
    contentSafeArea: { x: 50, y: 0, width: 100, height: 100 },
  },
];

const errorProjection = (error: unknown): Row => {
  const candidate = error as Row;
  return {
    name: candidate.name,
    code: candidate.code,
    path: candidate.path,
    message: candidate.message,
  };
};

const captureProfileErrorBeforeWorkflowRead = async (profile: Row): Promise<Row> => {
  const input = compilerInput(profile);
  let workflowReads = 0;
  Object.defineProperty(input.workflow, 'steps', {
    enumerable: true,
    get: () => {
      workflowReads += 1;
      throw new Error('workflow must not be read for an invalid shape profile');
    },
  });

  let thrown: unknown;
  try {
    await requireCompile()(input);
  } catch (error) {
    thrown = error;
  }

  expect(workflowReads).toBe(0);
  expect(thrown).toBeInstanceOf(Error);
  return errorProjection(thrown);
};

describe('Story 1.5 — shared node shapes and dimensions', () => {
  it('[P0] compiles every version-1 shape to exact deterministic frozen detached geometry', async () => { for (const scenario of geometryCases) {
    const sizing = { mode: 'fixed', width: scenario.width, height: scenario.height };
    const source = shapeProfile(scenario.kind, sizing);
    const before = JSON.stringify(source);
    const first = requireShape(await requireCompile()(compilerInput(source)));
    const second = requireShape(await compileShape(scenario.kind, { ...sizing }));
  
    expect(first, scenario.kind).toEqual({
      id: 'default',
      kind: scenario.kind,
      geometry: scenario.geometry,
      contentSafeArea: scenario.contentSafeArea,
      size: { width: scenario.width, height: scenario.height },
    });
    expect(JSON.stringify(second), scenario.kind).toBe(JSON.stringify(first));
    expect(first).not.toBe(second);
    expect(first.geometry).not.toBe(second.geometry);
    expect(first.contentSafeArea).not.toBe(second.contentSafeArea);
    expect(first.size).not.toBe(second.size);
    expect(Object.isFrozen(first)).toBe(true);
    expect(Object.isFrozen(first.geometry)).toBe(true);
    expect(Object.isFrozen(first.contentSafeArea)).toBe(true);
    expect(Object.isFrozen(first.size)).toBe(true);
    if (first.geometry.kind === 'polygon') {
      expect(Object.isFrozen(first.geometry.points)).toBe(true);
      for (const point of first.geometry.points) expect(Object.isFrozen(point)).toBe(true);
    } else {
      expect(Object.isFrozen(first.geometry.center)).toBe(true);
    }
    expect(JSON.stringify(source), scenario.kind).toBe(before);
    expect(Object.isFrozen(source)).toBe(false);
    expect(Object.isFrozen((source.shapes as MutableRow).default)).toBe(false);
  
    sizing.width = 999;
    expect(first.size).toEqual({ width: scenario.width, height: scenario.height });
    expect(first.geometry).toEqual(scenario.geometry);
  } });

  it('[P0] preserves both supported dimension endpoints through complete scene compilation', async () => { for (const dimension of [1, 1_000_000] as const) {
    const result = await compileShape('rectangle', {
      mode: 'fixed',
      width: dimension,
      height: dimension,
    });
    const node = requireNode(result);
    const shape = requireShape(result);
  
    expect(node.bounds).toMatchObject({ width: dimension, height: dimension });
    expect(shape.size).toEqual({ width: dimension, height: dimension });
    expect(shape.geometry).toEqual(rectangleGeometry(dimension, dimension));
    expect(shape.contentSafeArea).toEqual({
      x: 0,
      y: 0,
      width: dimension,
      height: dimension,
    });
    expect(shape.contentSafeArea.width).toBeGreaterThan(0);
    expect(shape.contentSafeArea.height).toBeGreaterThan(0);
  } });

  it('[P0] uses exact fixed dimensions and exposes no resize contract', async () => { const result = await compileShape('rectangle',
  { mode: 'fixed', width: 260, height: 76 },
  { width: 1_000_001, height: 16 },);
  const node = requireNode(result);
  const shape = requireShape(result);
  
  expect(node.bounds).toMatchObject({ width: 260, height: 76 });
  expect(shape).toEqual({
    id: 'default',
    kind: 'rectangle',
    geometry: rectangleGeometry(260, 76),
    contentSafeArea: { x: 0, y: 0, width: 260, height: 76 },
    size: { width: 260, height: 76 },
  });
  expect(shape.resize).toBeUndefined();
  expect(Object.prototype.hasOwnProperty.call(shape, 'resize')).toBe(false); });

  it('[P1] resolves initial size and clamps requested resizable dimensions to inclusive bounds', async () => { const sizing = {
    mode: 'resizable',
    initialWidth: 240,
    initialHeight: 96,
    minWidth: 180,
    minHeight: 72,
    maxWidth: 320,
    maxHeight: 144,
  };
  const resize = { minWidth: 180, minHeight: 72, maxWidth: 320, maxHeight: 144 };
  const cases = [
    { requested: undefined, expected: { width: 240, height: 96 } },
    { requested: { width: 80, height: 200 }, expected: { width: 180, height: 144 } },
    { requested: { width: 500, height: 40 }, expected: { width: 320, height: 72 } },
    { requested: { width: 180, height: 144 }, expected: { width: 180, height: 144 } },
  ] as const;
  
  for (const scenario of cases) {
    const result = await compileShape('rectangle', { ...sizing }, scenario.requested);
    const node = requireNode(result);
    const shape = requireShape(result);
  
    expect(node.bounds).toMatchObject(scenario.expected);
    expect(shape.size).toEqual(scenario.expected);
    expect(shape.geometry).toEqual(rectangleGeometry(scenario.expected.width, scenario.expected.height));
    expect(shape.contentSafeArea).toEqual({ x: 0, y: 0, ...scenario.expected });
    expect(shape.resize).toEqual(resize);
    expect(Object.isFrozen(shape.resize)).toBe(true);
  } });

  it('[P0] rejects invalid geometry and contradictory bounds with exact diagnostics before workflow access', async () => { const cases = [
    {
      profile: shapeProfile('star', { mode: 'fixed', width: 200, height: 100 }),
      expected: {
        name: 'DesignerProfileValidationError',
        code: 'DESIGNER_PROFILE_SHAPE_GEOMETRY_UNSUPPORTED',
        path: '$["shapes"]["default"]["geometry"]',
        message: 'Shape geometry must identify a supported version-1 shape.',
      },
    },
    {
      profile: shapeProfile('rectangle', {
        mode: 'resizable',
        initialWidth: 260,
        initialHeight: 100,
        minWidth: 320,
        minHeight: 120,
        maxWidth: 240,
        maxHeight: 80,
      }),
      expected: {
        name: 'DesignerProfileValidationError',
        code: 'DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY',
        path: '$["shapes"]["default"]["sizing"]',
        message: 'Shape minimum dimensions must not exceed maximum dimensions.',
      },
    },
    {
      profile: shapeProfile('rectangle', {
        mode: 'resizable',
        initialWidth: 260,
        initialHeight: 100,
        minHeight: 120,
        maxHeight: 80,
      }),
      expected: {
        name: 'DesignerProfileValidationError',
        code: 'DESIGNER_PROFILE_SHAPE_BOUNDS_CONTRADICTORY',
        path: '$["shapes"]["default"]["sizing"]',
        message: 'Shape minimum dimensions must not exceed maximum dimensions.',
      },
    },
  ] as const;
  
  for (const scenario of cases) {
    const first = await captureProfileErrorBeforeWorkflowRead(scenario.profile);
    const second = await captureProfileErrorBeforeWorkflowRead(scenario.profile);
    expect(first).toEqual(scenario.expected);
    expect(second).toEqual(scenario.expected);
    expect(JSON.stringify(second)).toBe(JSON.stringify(first));
  } });

  it('[P0] preserves equal axes for square and circle sizing and advertises the constraint', async () => { for (const geometry of ['square', 'circle'] as const) {
    const sizing = {
      mode: 'resizable',
      initialWidth: 100,
      initialHeight: 100,
      minWidth: 80,
      minHeight: 80,
      maxWidth: 160,
      maxHeight: 160,
    };
    const initial = requireShape(await compileShape(geometry, { ...sizing }));
    const requested = requireShape(await compileShape(geometry,
    { ...sizing },
    { width: 90, height: 240 },));
    const widthDominant = requireShape(await compileShape(geometry,
    { ...sizing },
    { width: 240, height: 90 },));
  
    expect(initial.kind).toBe(geometry);
    expect(initial.size).toEqual({ width: 100, height: 100 });
    expect(requested.size).toEqual({ width: 160, height: 160 });
    expect(widthDominant.size).toEqual({ width: 160, height: 160 });
    expect(requested.resize).toEqual({
      minWidth: 80,
      minHeight: 80,
      maxWidth: 160,
      maxHeight: 160,
      constraint: 'equal-axis',
    });
    expect(requested.contentSafeArea.width).toBe(requested.contentSafeArea.height);
  } });

  it('[P0] distinguishes the reserved default shape from catalog declaration order', async () => { const namedBeforeDefault = shapeProfile(
    'rectangle',
    { mode: 'fixed', width: 260, height: 76 },
  );
  namedBeforeDefault.shapes = {
    named: {
      geometry: 'diamond',
      sizing: { mode: 'fixed', width: 400, height: 200 },
    },
    default: {
      geometry: 'circle',
      sizing: { mode: 'fixed', width: 120, height: 120 },
    },
  };
  const selected = requireNode(await requireCompile()(compilerInput(namedBeforeDefault)));
  expect(selected.shape).toEqual(expect.objectContaining({
    id: 'default',
    kind: 'circle',
    size: { width: 120, height: 120 },
  }));
  expect(selected.bounds).toMatchObject({ width: 120, height: 120 });
  
  const namedOnly = shapeProfile(
    'rectangle',
    { mode: 'fixed', width: 260, height: 76 },
  );
  namedOnly.shapes = {
    named: {
      geometry: 'diamond',
      sizing: { mode: 'fixed', width: 400, height: 200 },
    },
  };
  const unselected = requireNode(await requireCompile()(compilerInput(
    namedOnly,
    { width: 222, height: 111 },
  )));
  expect(unselected.shape).toBeUndefined();
  expect(unselected.bounds).toMatchObject({ width: 222, height: 111 }); });

  it('[P0] validates standalone declarations before resolving them', async () => { for (const declaration of [
    {
      geometry: 'star',
      sizing: { mode: 'fixed', width: 100, height: 80 },
    },
    {
      geometry: 'rectangle',
      sizing: { mode: 'fixed', width: 1_000_001, height: 80 },
    },
    {
      geometry: 'circle',
      sizing: { mode: 'resizable', initialWidth: 100, initialHeight: 80 },
    },
  ]) {
    expect(() => requireResolveShape()('default', declaration)).toThrow(
      expect.objectContaining({ name: 'DesignerProfileValidationError' }),
    );
  } });

  it('[P1] applies free-axis and equal-axis resize policies through the shared helper', async () => { const rectangle = requireShape(await compileShape('rectangle', {
    mode: 'resizable',
    initialWidth: 240,
    initialHeight: 96,
    minWidth: 180,
    minHeight: 72,
    maxWidth: 320,
    maxHeight: 144,
  }));
  expect(requireConstrainShape()(rectangle, { width: 80, height: 200 })).toEqual({
    width: 180,
    height: 144,
  });
  expect(requireConstrainShape()(rectangle, { width: 500, height: 40 })).toEqual({
    width: 320,
    height: 72,
  });
  
  const circle = requireShape(await compileShape('circle', {
    mode: 'resizable',
    initialWidth: 100,
    initialHeight: 100,
    minWidth: 80,
    minHeight: 80,
    maxWidth: 160,
    maxHeight: 160,
  }));
  expect(requireConstrainShape()(circle, { width: 240, height: 90 })).toEqual({
    width: 160,
    height: 160,
  });
  for (const requestedSize of [
    { width: Number.NaN, height: 100 },
    { width: 0, height: 100 },
    { width: 1_000_001, height: 100 },
    { width: 100, height: Number.NEGATIVE_INFINITY },
    { width: 100, height: 0 },
    { width: 100, height: 1_000_001 },
  ]) {
    expect(() => requireConstrainShape()(rectangle, requestedSize)).toThrow(
      new TypeError('Requested shape dimensions must be finite numbers from 1 to 1000000.'),
    );
  } });

  it('[P0] rejects invalid requested sizes at the standalone resolver boundary', async () => { const declaration = {
    geometry: 'rectangle',
    sizing: { mode: 'resizable', initialWidth: 100, initialHeight: 80 },
  };
  for (const requestedSize of [
    { width: 0, height: 80 },
    { width: Number.POSITIVE_INFINITY, height: 80 },
    { width: 1_000_001, height: 80 },
    { width: 0.5, height: 80 },
    { width: 100, height: 0 },
    { width: 100, height: Number.POSITIVE_INFINITY },
    { width: 100, height: 1_000_001 },
    { width: 100, height: 0.5 },
  ]) {
    expect(() => requireResolveShape()('default', declaration, requestedSize)).toThrow(
      new TypeError('Requested shape dimensions must be finite numbers from 1 to 1000000.'),
    );
  }
  expect(() => requireResolveShape()(
    'default',
    { geometry: 'rectangle', sizing: { mode: 'fixed', width: 260, height: 76 } },
    { width: 1_000_001, height: 80 },
  )).toThrow(
    new TypeError('Requested shape dimensions must be finite numbers from 1 to 1000000.'),
  ); });

  it('[P0] captures standalone requested sizes only from exact ordinary own data', async () => { const declaration = {
    geometry: 'rectangle',
    sizing: { mode: 'resizable', initialWidth: 100, initialHeight: 80 },
  };
  let accessorReads = 0;
  const accessorRequest: MutableRow = { height: 80 };
  Object.defineProperty(accessorRequest, 'width', {
    enumerable: true,
    get: () => {
      accessorReads += 1;
      return 100;
    },
  });
  
  for (const requestedSize of [
    accessorRequest,
    Object.assign(Object.create({ width: 100 }), { height: 80 }),
    { width: 100, height: 80, depth: 1 },
    [100, 80],
  ]) {
    expect(() => requireResolveShape()(
      'default',
      declaration,
      requestedSize as never,
    )).toThrow(
      new TypeError('Requested shape size must be an exact ordinary own-data {width,height} record.'),
    );
  }
  expect(accessorReads).toBe(0);
  
  const nullPrototypeRequest = Object.assign(Object.create(null), {
    width: 120,
    height: 90,
  }) as Readonly<{ width: number; height: number }>;
  expect(requireResolveShape()('default', declaration, nullPrototypeRequest).size).toEqual({
    width: 120,
    height: 90,
  }); });
});
