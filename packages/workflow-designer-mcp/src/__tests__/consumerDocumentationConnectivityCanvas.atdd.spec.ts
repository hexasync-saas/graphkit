import {
  DESIGNER_CONNECTIVITY_EDGE_PATHS,
  DESIGNER_CONNECTIVITY_HANDLE_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_FORMS,
  DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS,
  DESIGNER_CONNECTIVITY_STROKES,
  compileDesignerProfile,
} from '@beehexa/workflow-designer-profile';
import { compile, projectDesignerThemeConnectionMarker } from '@beehexa/workflow-designer-core';
import {
  InitialLayoutError,
  computeInitialLayout,
  type InitialLayoutDirection,
  type InitialLayoutRequest,
} from '@beehexa/workflow-designer-model';
import {
  consumerDocumentationBundle,
} from '@beehexa/workflow-designer-docs';
import { describe, expect, test } from 'vitest';

const document = consumerDocumentationBundle.find(entry => entry.id === 'designer-profile-contract');
if (!document) throw new Error('The designer-profile-contract document is missing.');
const appearanceSection = document.content
  .split('\n### Step 5 — Resolve the complete connection appearance\n')[1]?.split('\n## ')[0] ?? '';
const canvasSection = document.content.split('\n## Canvas data and initial layout\n')[1]?.split('\n## ')[0] ?? '';
const appearanceRows = appearanceSection
  .split('| Appearance field | Public constant | Count | Ordered values |\n')[1]
  ?.split('\n\n')[0]
  ?.split('\n')
  .slice(1)
  .filter(Boolean)
  .map(line => line.split('|').slice(1, -1).map(cell => cell.trim().replaceAll('`', ''))) ?? [];

const shape = { geometry: 'rectangle', sizing: { mode: 'fixed', width: 120, height: 60 } } as const;
const profile = (
  canvas: Readonly<Record<string, unknown>>,
  matched = false,
  markerStyle?: Readonly<Record<string, string | number>>,
) => ({
  schemaVersion: 1,
  metadata: { id: 'connectivity-canvas-gate', name: 'Connectivity canvas gate' },
  activeThemeId: markerStyle === undefined ? 'light' : 'marker-test',
  themes: markerStyle === undefined
    ? {}
    : { 'marker-test': { parentId: 'light', styles: { connectionMarker: markerStyle } } },
  tokens: {},
  shapes: { default: shape, unknown: shape },
  nodeRules: [],
  connectivityRules: matched ? [{
    id: 'matched', enabled: true, priority: 1, selector: { sourceShapeId: 'default' },
    appearance: {
      color: '#123456',
      edge: { path: 'bezier', stroke: 'dash-dot' },
      marker: { form: 'diamond', placement: 'both' },
      sourceHandle: { form: 'pill' },
      targetHandle: { form: 'triangle' },
    },
  }] : [],
  canvas,
  sampleWorkflows: [],
});
const compileScene = async (
  canvas: Readonly<Record<string, unknown>>,
  matched = false,
  markerStyle?: Readonly<Record<string, string | number>>,
) => {
  const result = await compile({
    profile: profile(canvas, matched, markerStyle),
    workflow: {
      id: 'canvas-gate', name: 'Canvas gate', entryStepIdentity: 'first',
      steps: [{ id: 'first', next: 'second' }, { id: 'second' }],
    },
    design: { schemaVersion: 1, workflowPath: ['canvas-gate'], nodes: {}, edges: {} },
    registrations: [{
      hostId: 'gate', routeId: 'canvas-gate', protocolVersion: 1,
      adapter: { id: 'gate-adapter', protocolVersion: 1, capabilities: [] },
    }],
  });
  if (!result.ok) throw new Error(result.diagnostics.map(diagnostic => diagnostic.code).join(','));
  return result.scene;
};

const layoutRequest = (direction: InitialLayoutDirection): InitialLayoutRequest => ({
  scene: {
    workflowPath: ['layout'],
    workflows: [{ workflowPath: ['layout'], entryStepIdentity: 'first' }],
    groups: [],
    nodes: [
      { id: 'first', workflowPath: ['layout'], size: { width: 100, height: 50 } },
      { id: 'second', workflowPath: ['layout'], size: { width: 100, height: 50 } },
    ],
    routes: [{
      id: 'route', workflowPath: ['layout'],
      source: { workflowPath: ['layout'], id: 'first' },
      target: { workflowPath: ['layout'], id: 'second' },
    }],
  },
  options: {
    direction, horizontalGap: 20, verticalGap: 10,
    workflowPadding: 0, groupPadding: 0, maxOperations: 10_000,
  },
});

describe('Story 6.14 connectivity appearance and initial canvas layout documentation (ATDD)', () => {
  test('[P1] derives all five ordered appearance vocabularies from public constants', () => {
    const expected = [
      ['edge.path', 'DESIGNER_CONNECTIVITY_EDGE_PATHS', DESIGNER_CONNECTIVITY_EDGE_PATHS],
      ['edge.stroke', 'DESIGNER_CONNECTIVITY_STROKES', DESIGNER_CONNECTIVITY_STROKES],
      ['marker.form', 'DESIGNER_CONNECTIVITY_MARKER_FORMS', DESIGNER_CONNECTIVITY_MARKER_FORMS],
      ['marker.placement', 'DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS', DESIGNER_CONNECTIVITY_MARKER_PLACEMENTS],
      ['sourceHandle.form / targetHandle.form', 'DESIGNER_CONNECTIVITY_HANDLE_FORMS', DESIGNER_CONNECTIVITY_HANDLE_FORMS],
    ] as const;
    expect(appearanceRows).toHaveLength(5);
    expect(appearanceRows.map(([field, constant, count, values]) => [
      field, constant, Number(count), values?.split(', '),
    ])).toEqual(expected.map(([field, constant, values]) => [field, constant, values.length, [...values]]));
    expect(expected.flatMap(([, , values]) => values)).toHaveLength(23);
    const fieldScopedValues = new Set(expected.flatMap(([field, , values]) =>
      values.map(value => `${field}:${value}`)));
    expect(fieldScopedValues.size).toBe(23);
    expect(appearanceSection).toContain('Core carries the rule\'s resolved `color` unchanged');
    expect(appearanceSection).toContain('React, Vue, and Vanilla adapters apply that color');
    expect(appearanceSection).toContain('`strokeWidth` and `opacity`');
    expect(appearanceSection).toContain('`none` draws no marker geometry');
    expect(appearanceSection).toContain('open geometry does not have every fill/stroke channel');
    expect(appearanceSection).toContain('`connectionMarker` style can override marker fill and stroke');
  });

  test('[P1] proves canvas canonicalization and the current Core scene boundary', async () => {
    const source = { z: { second: 2, first: 1 }, a: [{ d: 4, c: 3 }] };
    const compiled = compileDesignerProfile(profile(source));
    expect(Object.keys(compiled.canvas)).toEqual(['a', 'z']);
    expect(Object.keys(compiled.canvas.z as object)).toEqual(['first', 'second']);
    expect(Object.isFrozen(compiled.canvas)).toBe(true);
    expect(Object.isFrozen(compiled.canvas.z)).toBe(true);
    source.z.first = 99;
    expect((compiled.canvas.z as Readonly<Record<string, unknown>>).first).toBe(1);

    const rightCanvas = await compileScene({ direction: 'right', nested: { value: 1 } });
    const downCanvas = await compileScene({ direction: 'down', nested: { value: 2 } });
    expect(rightCanvas).not.toHaveProperty('canvas');
    expect(downCanvas).not.toHaveProperty('canvas');
    expect(downCanvas.nodes.map(node => node.bounds)).toEqual(rightCanvas.nodes.map(node => node.bounds));
    expect(rightCanvas.nodes.map(node => ({ id: node.id, bounds: node.bounds }))).toEqual([
      { id: 'first', bounds: { x: 32, y: 32, width: 120, height: 60 } },
      { id: 'second', bounds: { x: 248, y: 32, width: 120, height: 60 } },
    ]);

    const markerStyle = {
      color: '#aa0000', strokeColor: '#00aa00', strokeWidth: 5, opacity: 0.4,
    };
    const matched = await compileScene({}, true, markerStyle);
    const route = matched.routes[0]!;
    expect(route.connectionAppearance).toEqual({
      color: '#123456',
      edge: { path: 'bezier', stroke: 'dash-dot' },
      marker: { form: 'diamond', placement: 'both' },
      sourceHandle: { form: 'pill' },
      targetHandle: { form: 'triangle' },
    });
    const matchedPorts = matched.nodes.flatMap(node => node.ports);
    expect(matchedPorts.find(port => port.id === route.sourcePortId)?.connectionAppearance)
      .toBe(route.connectionAppearance);
    expect(matchedPorts.find(port => port.id === route.targetPortId)?.connectionAppearance)
      .toBe(route.connectionAppearance);
    expect(projectDesignerThemeConnectionMarker(matched.theme, route)).toEqual({
      fill: '#123456', stroke: '#123456', strokeWidth: 5, opacity: 0.4,
    });
    const unmatched = await compileScene({}, false, markerStyle);
    expect(projectDesignerThemeConnectionMarker(unmatched.theme, unmatched.routes[0]!)).toEqual({
      fill: '#aa0000', stroke: '#00aa00', strokeWidth: 5, opacity: 0.4,
    });
    expect(canvasSection).toContain('bounded canonical JSON object');
    expect(canvasSection).toContain('sorts every captured object\'s keys lexicographically');
    expect(canvasSection).toContain('does not interpret its layout semantics');
    expect(canvasSection).toContain('does not pass the compiled profile\'s `canvas`');
    expect(canvasSection).toContain('React, Vue, and Vanilla');
  });

  test('[P1] exercises both legal layout axes and unsupported-option diagnostics', () => {
    const right = computeInitialLayout(layoutRequest('right'));
    const down = computeInitialLayout(layoutRequest('down'));
    const rightById = Object.fromEntries(right.nodes.map(node => [node.id, node.bounds]));
    const downById = Object.fromEntries(down.nodes.map(node => [node.id, node.bounds]));
    expect(rightById.second!.x).toBeGreaterThan(rightById.first!.x);
    expect(downById.second!.y).toBeGreaterThan(downById.first!.y);
    const restored = computeInitialLayout({
      ...layoutRequest('right'),
      presentation: {
        nodes: [{
          workflowPath: ['layout'], nodeId: 'second', position: { x: 700, y: 800 },
        }],
        edges: [],
        workflows: [],
      },
    });
    expect(restored.nodes.find(node => node.id === 'second')?.localBounds)
      .toMatchObject({ x: 700, y: 800 });
    const relaid = computeInitialLayout({
      ...layoutRequest('right'),
      presentation: {
        nodes: [{
          workflowPath: ['layout'], nodeId: 'second', position: { x: 700, y: 800 },
        }],
        edges: [],
        workflows: [],
      },
      relayout: true,
    });
    expect(relaid.nodes.find(node => node.id === 'second')?.localBounds)
      .not.toMatchObject({ x: 700, y: 800 });
    expect(canvasSection).toContain('baseline layer placement');
    expect(canvasSection).toContain('Saved presentation positions are restored unless');

    let thrown: unknown;
    try {
      computeInitialLayout({
        ...layoutRequest('right'),
        options: { ...layoutRequest('right').options, direction: 'left' as InitialLayoutDirection },
      });
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(InitialLayoutError);
    expect((thrown as InitialLayoutError).diagnostics.map(diagnostic => diagnostic.code))
      .toContain('INVALID_LAYOUT_OPTIONS');
    expect(canvasSection).toContain('`direction: \'right\'`');
    expect(canvasSection).toContain('`horizontalGap: 96`');
    expect(canvasSection).toContain('`verticalGap: 56`');
  });

  ;
});
