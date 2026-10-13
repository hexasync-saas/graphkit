import type { DesignerThemeStyleProperty, DesignerThemeStyleRegion } from './designerTheme.js';
export type DesignerThemeStyleAdapter = 'vanilla' | 'react' | 'vue';
export type DesignerThemeStyleRegionDisposition =
  | Readonly<{
    region: DesignerThemeStyleRegion;
    disposition: 'projecting';
    targets: Readonly<Record<DesignerThemeStyleAdapter, string>>;
    properties: 'all' | readonly DesignerThemeStyleProperty[];
  }>
  | Readonly<{
    region: DesignerThemeStyleRegion;
    disposition: 'non-projecting';
    reason: string;
    revisitTrigger: string;
  }>;

const projecting = (
  region: DesignerThemeStyleRegion,
  targets: Readonly<Record<DesignerThemeStyleAdapter, string>>,
  properties: 'all' | readonly DesignerThemeStyleProperty[] = 'all',
): DesignerThemeStyleRegionDisposition => Object.freeze({
  region,
  disposition: 'projecting',
  targets: Object.freeze(targets),
  properties: properties === 'all' ? properties : Object.freeze(properties),
});

const nonProjecting = (
  region: DesignerThemeStyleRegion,
  reason: string,
  revisitTrigger: string,
): DesignerThemeStyleRegionDisposition => Object.freeze({
  region, disposition: 'non-projecting', reason, revisitTrigger,
});

/**
 * Product-owned disposition of every published region. Projecting targets are obligations, not
 * evidence that a renderer currently consumes the style. This data does not change projection.
 */
export const DESIGNER_THEME_STYLE_REGION_DISPOSITIONS: readonly DesignerThemeStyleRegionDisposition[] = Object.freeze([
  projecting('canvas', {
    vanilla: '<section data-hexasync-workflow-renderer> inline style via setCanvasStyle',
    react: 'ReactFlow style prop',
    vue: 'VueFlow style prop',
  }),
  projecting('canvasGrid', {
    vanilla: 'Canvas root backgroundImage radial-gradient and backgroundSize',
    react: 'ReactFlow canvas backgroundImage radial-gradient and backgroundSize',
    vue: 'VueFlow canvas backgroundImage radial-gradient and backgroundSize',
  }, ['color', 'borderWidth', 'opacity']),
  nonProjecting('minimap',
    'No minimap is rendered by any adapter; there is no element to carry the style.',
    'A minimap ships in any adapter.'),
  nonProjecting('controls',
    'No zoom/fit controls are rendered by any adapter; there is no element to carry the style.',
    'Zoom/fit controls ship in any adapter.'),
  projecting('node', {
    vanilla: '<article data-hexasync-node-id> inline style via setNodeStyle',
    react: 'React Flow Node.style',
    vue: 'Vue Flow node style',
  }),
  projecting('nodeLeadingIcon', {
    vanilla: '<span data-hexasync-content-slot="leading-icon"> inline style',
    react: 'leading-icon content slot span inline style',
    vue: 'leading-icon content slot span inline style',
  }),
  projecting('nodeEyebrow', {
    vanilla: 'eyebrow content slot span inline style',
    react: 'eyebrow content slot span inline style',
    vue: 'eyebrow content slot span inline style',
  }),
  projecting('nodeTitle', {
    vanilla: 'title content slot span and title fallback span inline style',
    react: 'title content slot span and title fallback span inline style',
    vue: 'title content slot span and title fallback span inline style',
  }),
  projecting('nodeBody', {
    vanilla: 'body content slot span inline style',
    react: 'body content slot span inline style',
    vue: 'body content slot span inline style',
  }),
  projecting('nodeTrailingIcon', {
    vanilla: 'trailing-icon content slot span inline style',
    react: 'trailing-icon content slot span inline style',
    vue: 'trailing-icon content slot span inline style',
  }),
  projecting('nodeBadge', {
    vanilla: 'badges content slot span inline style',
    react: 'badges content slot span inline style',
    vue: 'badges content slot span inline style',
  }),
  projecting('nodePort', {
    vanilla: '<span data-hexasync-port-id> inline style',
    react: 'xyflow Handle style prop',
    vue: 'Handle style prop',
  }),
  projecting('nodeResizeHandle', {
    vanilla: '<button data-hexasync-resize-handle> inline style',
    react: 'NodeResizer handleStyle prop',
    vue: '<span data-hexasync-resize-handle> inline style from data.resizeHandleStyle',
  }),
  projecting('connection', {
    vanilla: 'SVG <path data-hexasync-route-id> inline style',
    react: 'BaseEdge style prop',
    vue: 'BaseEdge style prop',
  }),
  projecting('connectionLabel', {
    vanilla: 'SVG <text data-hexasync-route-label> inline style',
    react: 'EdgeText labelStyle prop',
    vue: 'EdgeText labelStyle prop',
  }),
  projecting('connectionMarker', {
    vanilla: '<marker> children in <defs>, fill and stroke',
    react: 'Hand-drawn marker SVG fill/stroke and markerStart/markerEnd descriptor color',
    vue: 'Hand-drawn marker SVG fill/stroke and markerStart/markerEnd descriptor color',
  }, ['color', 'strokeColor', 'strokeWidth', 'opacity']),
  projecting('selection', {
    vanilla: 'interactionStyle and routeInteractionStyle selection outline inputs',
    react: 'interactionStyle and routeInteractionStyle selection outline inputs',
    vue: 'interactionStyle and routeInteractionStyle selection outline inputs',
  }, ['borderColor', 'borderStyle', 'borderWidth', 'opacity']),
  projecting('focus', {
    vanilla: 'Focused branch of interactionStyle and routeInteractionStyle',
    react: 'Focused branch of interactionStyle and routeInteractionStyle',
    vue: 'Focused branch of interactionStyle and routeInteractionStyle',
  }, ['borderColor', 'borderStyle', 'borderWidth', 'opacity']),
  nonProjecting('diagnosticWarning',
    'No warning-kind decoration is drawn. The only diagnostic marker kind is missing-target, painted as an error.',
    'A second marker kind is added to WorkflowRendererDiagnosticMarker.'),
  projecting('diagnosticError', {
    vanilla: '<g data-hexasync-diagnostic-marker> and its <line>, <circle>, <text>',
    react: 'Diagnostic marker SVG group and its line, circle, text',
    vue: 'Diagnostic marker SVG group and its line, circle, text',
  }),
  nonProjecting('diagnosticConflict',
    'No conflict-kind decoration is drawn. Edge crossings are geometric overlaps, not diagnosed conflicts, and carry no diagnostic identity.',
    'A conflict diagnostic acquires a rendered decoration.'),
]);
