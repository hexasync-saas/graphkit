/// <reference lib="dom" />
import { compile, defineWorkflowDesign, type WorkflowDefinition, type WorkflowRendererScene } from '@beehexa/workflow-designer-core';
import { profileFor, workflow, type Styles } from './nodeContentRegions113.fixture.js';

const registration = [{ hostId: 'diagnostic-114', routeId: 'diagnostic-114', protocolVersion: 1,
  adapter: { id: 'diagnostic-114', protocolVersion: 1, capabilities: [] } }];

export const diagnosticScene = async (styles?: Styles, crossing = false) => {
  // The valid first→second route is required by the shared real-framework mount fixture.
  const source = crossing ? {
    id: workflow.id, name: 'Diagnostic and proper crossing acceptance', steps: [
      { id: 'first', rootStep: true, name: 'Decision', next: { if: '{{ approved }}', then: 'second', else: 'other-target' } },
      { id: 'crossing-source', name: 'Crossing source', next: 'other-target' },
      { id: 'second', name: 'Approved' },
      { id: 'other-target', name: 'Rejected', next: 'absent' },
    ],
  } as unknown as WorkflowDefinition : {
    ...workflow, steps: [
      { id: 'first', rootStep: true, name: 'First', next: 'second' },
      { id: 'second', name: 'Second', next: 'absent' },
    ],
  } as unknown as WorkflowDefinition;
  const baseDesign = defineWorkflowDesign({ schemaVersion: 1, workflowPath: [workflow.id], nodes: {}, edges: {} });
  let design = baseDesign;
  const input = { profile: profileFor(styles), workflow: source, design: baseDesign, registrations: registration };
  let result = await compile(input);
  if (!result.ok) throw new Error(`Diagnostic fixture compilation failed: ${JSON.stringify(result.diagnostics)}`);
  if (crossing) {
    // Existing endpointAwareConnectionStyling proper-crossing input: route-derived IDs and alternating waypoints.
    const edges = Object.fromEntries(result.scene.routes.map((route, index) => [route.id, {
      workflowPath: route.workflowPath, edgeId: route.id,
      waypoints: index % 2 === 0
        ? [{ x: 400, y: 100 }, { x: 400, y: 400 }]
        : [{ x: 200, y: 250 }, { x: 600, y: 250 }],
    }]));
    design = defineWorkflowDesign({ ...baseDesign, edges });
    result = await compile({ ...input, design });
    if (!result.ok) throw new Error(`Crossing fixture compilation failed: ${JSON.stringify(result.diagnostics)}`);
    if (!result.scene.routes.some(route => route.crossings.length > 0)) throw new Error('Compiler did not produce a proper crossing');
  }
  if (result.scene.diagnosticMarkers.length !== 1 || result.scene.diagnosticMarkers[0]?.kind !== 'missing-target') {
    throw new Error('Compiler did not produce exactly one real missing-target marker');
  }
  return { scene: { ...result.scene, selection: { nodes: [], routes: [] } }, workflow: source, design };
};

export const markerParts = (host: HTMLElement, scene: WorkflowRendererScene) => {
  const marker = scene.diagnosticMarkers[0]!;
  const root = Array.from(host.querySelectorAll<SVGElement>('[data-hexasync-diagnostic-marker="missing-target"]'))
    .find(element => element.getAttribute('data-diagnostic-id') === marker.diagnosticId);
  if (!root) throw new Error('Missing real rendered diagnostic marker');
  const line = root.querySelector<SVGLineElement>('line');
  const circle = root.querySelector<SVGCircleElement>('circle');
  const text = root.querySelector<SVGTextElement>('text');
  if (!line || !circle || !text) throw new Error('Missing actual diagnostic SVG children');
  return { root, line, circle, text, marker };
};

// jsdom omits native SVG initial values; never manufacture those values as rendering evidence.
export const svgValue = (element: SVGElement, property: 'stroke' | 'fill' | 'stroke-width'): string =>
  getComputedStyle(element).getPropertyValue(property)
  || element.style.getPropertyValue(property) || element.getAttribute(property) || '';
