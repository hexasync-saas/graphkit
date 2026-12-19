import { formatWorkflowShortcut } from './shortcut-label.js';
import { workflowSourceToneColor } from './source-tone.js';
import { markWorkflowCanvasCapture } from './scene-canvas-capability.js';
import { captureNativeLine, capturedPathHit, excludesTranslatedLineHit, isHitProbeRecord, markHitProbe, type CapturedNativeLine } from './captured-line-clip.js';
import { placeFlatColumnInExtents, placeFlatRowInExtents, translateFlatBoxes } from './layout-flat-extent.js';
import { guardedPropose } from './layout-lease-internal.js';
import { isWorkflowControlLabel, matchesWorkflowControl, closestWorkflowControl, registerWorkflowNodeWrapper, unregisterWorkflowNodeWrapper, registerWorkflowEdgeHit, unregisterWorkflowEdgeHit, registerWorkflowEdgeResolver, unregisterWorkflowEdgeResolver } from './interactive-roles.js';
import { centeredViewportOffset } from './viewport-offset.js';
import { searchCanvasGraphNodes, findCanvasNodeDetail, findCanvasNodeText } from './canvas-search-text.js';
import { copyValue } from './graph-value.js';
import { observeReducedMotionClass, prefersReducedMotion } from './motion-context.js';
import { workflowAutoPanVelocity } from './auto-pan-velocity.js';
import { createWorkflowSelectionBoundsIndex } from './selection-bounds-index.js';
import { workflowContrastStyles } from './contrast-styles.js';
import { mergeWorkflowInitialPositions, planWorkflowGroupFlipLayout, type WorkflowGroupFlipLayoutPlan } from './group-flip-layout.js';
import { hasWorkflowExportOverlayContent } from './export-content.js';
import { workflowExportBackground } from './export-background.js';
import { createWorkflowLayoutController, type WorkflowLayoutOutcome } from './layout-controller.js';
import { hasTopologyChange, mayChangeTopology, findGroupFlips, createAutoRelayout } from './workflow-auto-relayout.js';
import { createWorkflowLayeredLayout } from './layout-layered.js';
import { hintedEdges, layoutHint, type WorkflowLayoutHint } from './layout-hint.js';
import { createWorkflowGridLayout } from './layout-grid.js';
import { workflowNodeExecutionPresentation } from './node-execution.js';
import { createWorkflowGroupHeader } from './group-header.js';
import { createWorkflowResponsivePanelSurface } from './responsive-panel-surface.js';
import { awaitWorkflowCullingStage } from './culling-stage.js';
import { createWorkflowDockIcons, type WorkflowDockIcons } from './dock-icons.js';
import { createWorkflowDefaultIcon } from './default-icons.js';
import { workflowDefaultEdgeInk, workflowDefaultLookCss } from './default-look.js';
import { createWorkflowFullscreen, type WorkflowFullscreen } from './fullscreen.js';
import { createWorkflowCulledEdges, type WorkflowCulledEdgePart } from './viewport-culling-edges.js';
import { createWorkflowCullingIndex, captureWorkflowCullingExport, type WorkflowCullingBounds, type WorkflowCullingExportCapability } from './viewport-culling.js';
import { createWorkflowCulledElements } from './viewport-culling-dom.js';
import type { WorkflowCustomCullingCapability } from './viewport-culling-custom.js';
import { captureWorkflowCustomRenderer } from './custom-renderer-export.js';
import { hasWorkflowOpenShadow } from './open-shadow-detection.js';
import { mountWorkflowViewerActions, type WorkflowViewerAction, type WorkflowViewerActionTexts, type WorkflowDockRendererFactory } from './viewer-actions.js';
import { changeWorkflowParent, type WorkflowReparentResult } from './graph-reparent.js';
import { createWorkflowOverlayRenderer, type WorkflowOverlayRendererFactory } from './overlay-renderer.js';
import type { WorkflowLayoutPreviewGeometry } from './layout-transition.js';
import { bindWorkflowNodeToolbar, type WorkflowNodeToolbarBindingOptions } from './node-toolbar-binding.js';
import { resolveWorkflowStacking, type WorkflowZIndexMode } from './stacking.js';
import { createWorkflowStackingProjection } from './stacking-projection.js';
import { createWorkflowControlOcclusion, type WorkflowClippedControl } from './control-occlusion.js';
import type { WorkflowControlExternalOccluder, WorkflowUnresolvedControlOccluder } from './control-external-occluder.js';
import { createWorkflowControlsOverlay } from './controls-overlay.js';
import { createWorkflowDetailPanel, type WorkflowDetailPanel, type WorkflowDetailPanelOptions } from './detail-panel.js';
import { createWorkflowCanvasStatus, type WorkflowCanvasStatus, type WorkflowCanvasStatusTexts, type WorkflowCanvasStatusView } from './canvas-states.js';
import { createWorkflowShortcutsDialog, type WorkflowShortcutsDialog, type WorkflowShortcutsOptions } from './shortcuts-dialog.js';
import { createWorkflowTraceControl, type WorkflowTraceControl, type WorkflowTraceControlOptions, type WorkflowTraceControlTexts } from './trace-control.js';
import { createWorkflowFlowLifecycle, type WorkflowFlowSnapshot, type WorkflowFlowResetPlan, type WorkflowFlowResetOutcome, type WorkflowFlowResetConfiguration } from './flow-lifecycle.js';
import { createWorkflowFind, type WorkflowFind, type WorkflowFindOptions, type WorkflowFindOptionFactory, type WorkflowFindTexts } from './find-control.js';
import { createWorkflowZoomMenu, type WorkflowZoomMenu, type WorkflowZoomMenuOptions, type WorkflowZoomMenuTexts } from './zoom-menu.js';
import { getWorkflowVisualNodesBounds, isWorkflowVisualNodeIntersecting, type WorkflowVisualNodeGeometry } from './graph-inspection.js';
import { getWorkflowInternalNode, getWorkflowNodesBounds, getWorkflowIntersectingNodes, getNodesInside as getNodesInsideViewport, isWorkflowNodeIntersecting, getConnectedEdges, getIncomers, getOutgoers, getNodeConnections, getViewportForBounds, type WorkflowViewportPadding, type NodeConnectionFilter, type InspectionConnection, type WorkflowGeometryNodeRef, type InspectionRect, type WorkflowIdentifiedInternalNode } from './graph-inspection.js';
import { applyWorkflowControlsPolicy, resolveWorkflowControlsPolicy, type WorkflowControlsPolicy } from './controls-policy.js';
import { planWorkflowViewportFit } from './viewport-fit.js';
import { planWorkflowNodeNavigation, type WorkflowNavigationMemory } from './keyboard-navigation.js';
import { applyWorkflowChildRect, resolveWorkflowHierarchy, type WorkflowCoordinateExtent, type WorkflowHierarchyRect } from './hierarchy.js';
import { createCustomRouteResolver, sampleGeometry, shapeBands, shapeOutline, type NodeShape, type Point, type Side, type Route, type Rect } from './routing/index.js';
import { routeEdgesFromSnapshot } from './routing/route-edges.js';
import { createWorkflowRouteCache } from './routing/route-cache.js';
import { resolveWorkflowRoutingGeometry, type WorkflowRoutingMeasurement, type WorkflowRoutingBox } from './routing-geometry.js';
import type { WorkflowViewport } from './persistence.js';
import { createGraphState, equivalentSelection, type GraphState, type GraphStateOptions, type GraphChange } from './graph-state.js';
import { traceNodes, traceNodesFromSafeSnapshot, type NodeTrace, type TraceOptions } from './graph-query.js';
import { classifyJumpsFromSnapshot, createJumpHistory, decideJumps, mainArrows, groupJumpLinks, jumpViewport, revealedJumpLinks } from './jump-links.js';
import { createJumpControls, type JumpControls, type JumpControlOptions, type JumpControlTexts } from './jump-controls.js';
import { createWorkflowMinimap, type MinimapOptions, type WorkflowMinimap } from './minimap.js';
import { createWorkflowLegend, type LegendEdge, type LegendKind, type WorkflowLegend, type LegendTexts } from './legend.js';
import { createBrowserPngRasterizer, exportWorkflowPng, type PngExportOptions } from './export-png.js';
import { resolveWorkflowMarker } from './edge-marker.js';
import { cloneWorkflowMarkerDefinitions } from './edge-marker-export.js';
import { captureWorkflowSceneWithScaleFactory, type WorkflowSceneCaptureOptions } from './scene-snapshot.js';
import { createWorkflowLifecycle, type WorkflowLifecycle, type WorkflowDiagnostic } from './lifecycle.js';
import { createWorkflowMeasurementLedger } from './measurement-ledger.js';
import { createWorkflowOverflowDirtySet } from './overflow-dirty-set.js';
import type { WorkflowProgressiveGeometrySnapshot, WorkflowProgressiveGeometryCapability } from './progressive-geometry.js';
import { createWorkflowProgressiveCoordinator } from './progressive-coordinator.js';
import { createWorkflowProgressiveClock } from './progressive-mount.js';
import { createWorkflowProgressiveObserver } from './progressive-observer.js';
import { updateWorkflowLifecycleMeasurements } from './lifecycle-internal.js';
import { createWorkflowLifecycleEvents, type WorkflowLifecycleHookEvent } from './lifecycle-events.js';
import type { WorkflowRendererContext, WorkflowRendererHandle, WorkflowRendererRegistry } from './renderer-registry.js';
import { createWorkflowHandleIndex, getWorkflowHandleCapacityAdvisory, measureWorkflowHandle, workflowHandleAnchor, type WorkflowHandleType, type WorkflowHandleBounds, type WorkflowHandleCapacityAdvisory } from './handles.js';
import { createWorkflowConnectionSession, type WorkflowConnectionSessionEvent, type WorkflowConnectionSessionState, type WorkflowConnectionCommit, type WorkflowReconnect } from './connection-session.js';
import { observeWorkflowConnection } from './connection-observer.js';
import { createWorkflowDebugObserver, type WorkflowDebugEvent } from './canvas-debug.js';
import { observeWorkflowConnectionGeometry } from './connection-geometry-observer.js';
import type { WorkflowConnection, WorkflowConnectionHandle } from './connection.js';
import { createWorkflowResizeSession, type WorkflowResizeConstraints, type WorkflowResizeDirection, type WorkflowResizeEvent, type WorkflowResizeRect, type WorkflowResizeState, type WorkflowResizeHandle } from './resize-session.js';
import { alignWorkflowRects, findWorkflowAlignment, type WorkflowAlignment, type WorkflowAlignMode } from './alignment.js';
import { readWorkflowNodeCardHeight, workflowNodeCardBatches } from './node-card-batch.js';
import { createWorkflowNodeCardRenderer, resolveWorkflowNodeCardTone, type WorkflowNodeCardIconFactory, type WorkflowNodeCardLook } from './node-card.js';
import { workflowNodeCardWrapCss } from './node-card-wrap-style.js';
import { createWorkflowNodeOverflowAdvisory, type WorkflowNodeOverflowResult, type WorkflowContentRect } from './node-content-overflow.js';
import { createWorkflowSelectionGesturePublisher, type WorkflowSelectionGestureEvent } from './selection-events.js';
import { createWorkflowSourceSelectionPolicy } from './source-selection.js';
import { createWorkflowSelectionEdgeIndex } from './selection-edge-index.js';
import { createWorkflowControlOccluderIndex } from './control-occluder-index.js';
import type { SourceNodeChange, SourceEdgeChange, SourceChangesDispatchResult } from './source-changes.js';
import { createWorkflowCanvasEvents, snapshotWorkflowEventData, type WorkflowCanvasPointerEvent, type WorkflowCanvasPointerEventType } from './canvas-events.js';
import { createWorkflowIncidentEdgeReader } from './incident-edge-reader.js';
import { buildWorkflowEdgeGeometry, createWorkflowBuiltinRouteResolver, workflowFailureMarkPosition, normalizeWorkflowEdgeSemantics, resolveWorkflowEdgePresentation, type WorkflowBuiltinEdgeType, type WorkflowEdgeExecution, type WorkflowEdgeSemantics, type WorkflowEdgePresentation, type WorkflowEdgePresentationOptions, type WorkflowVueEdgeGeometryOptions } from './edge-presentation.js';
import { createWorkflowCanvasBackground, resolveWorkflowCanvasComposition, mergeWorkflowCanvasComposition, applyWorkflowCanvasPlacement, type WorkflowCanvasCompositionOptions, type WorkflowCanvasBackgroundOptions, type WorkflowBackgroundRenderers } from './canvas-composition.js';
import { createViewportController, type ViewportEvent, type ViewportPolicy, type ViewportPolicyUpdate, type ViewportProposalContext } from './viewport-controller.js';
import { snapWorkflowCoordinate } from './coordinate-snap.js';
import { createWorkflowViewportTransition, type WorkflowViewportTransitionOptions } from './viewport-transition.js';
import { bindWorkflowCanvasKeymap, workflowCanvasActiveElement, workflowFocusedCanvas, workflowShortcutMatches, type WorkflowKeyAction, type WorkflowKeymap, type WorkflowKeymapBinding } from './canvas-keymap.js';
import { createWorkflowInteractionState, type WorkflowInteractionFlags, type WorkflowInteractionState } from './interaction-state.js';
import { createWorkflowGestureKeys, resolveWorkflowGesturePolicy, chooseWorkflowPaneGesture, workflowGestureEventExcluded, type WorkflowGesturePolicyOptions } from './gesture-policy.js';

/** A small, framework-independent graph surface. Positions are in canvas pixels. */
export type WorkflowNodeStyleValue = string | number | null | undefined | readonly WorkflowNodeStyleValue[];
export type WorkflowNodeStyle = string | Readonly<Record<string, WorkflowNodeStyleValue>> | readonly (WorkflowNodeStyle | null | false | undefined)[] | null | false;
export type WorkflowDOMListener = EventListener | readonly EventListener[];
export type WorkflowNodeDOMAttributes = Readonly<Record<string, string | number | boolean | null | undefined | WorkflowDOMListener>>;
export type WorkflowEdgeDOMAttributes = WorkflowNodeDOMAttributes;
const reservedNodeAttributes = new Set(['id', 'style', 'class', 'classname', 'draggable', 'role', 'tabindex', 'aria-label', 'aria-selected', 'aria-disabled', 'aria-describedby', 'data-node-id', 'data-previewed', 'data-traced']);
const reservedNodeEvents = new Set(['click', 'dblclick', 'contextmenu', 'mouseenter', 'mousemove', 'mouseleave', 'keydown', 'focus']);
const reservedEdgeAttributes = new Set([...reservedNodeAttributes, 'data-edge-id', 'data-edge-hit', 'data-edge-label', 'data-renderer-edge', 'data-renderer-edge-label']);
const reservedEdgeEvents = new Set(['click', 'dblclick', 'contextmenu', 'mouseenter', 'mousemove', 'mouseleave', 'keydown']);
interface WorkflowHostListener { event: string; listener: WorkflowDOMListener; options: AddEventListenerOptions; invoker?: EventListener }
function parseHostAttributes(attributes: WorkflowNodeDOMAttributes | undefined, kind: 'node' | 'edge') {
  if (attributes != null && (typeof attributes !== 'object' || Array.isArray(attributes))) throw new TypeError(`Invalid ${kind} DOM attributes.`);
  const reservedAttributes = kind === 'node' ? reservedNodeAttributes : reservedEdgeAttributes;
  const reservedEvents = kind === 'node' ? reservedNodeEvents : reservedEdgeEvents;
  const values = new Map<string, string>(); const listeners = new Map<string, WorkflowHostListener>();
  for (const [name, value] of Object.entries(attributes ?? {})) {
    if (/^on/i.test(name)) {
      let base = name; const options: AddEventListenerOptions = {}; let match: RegExpMatchArray | null;
      while (!['onGotPointerCapture', 'onLostPointerCapture', 'onOnce', 'onCapture', 'onPassive'].includes(base) && (match = base.match(/(Once|Capture|Passive)$/))) {
        const modifier = match[1]!.toLowerCase() as 'once' | 'capture' | 'passive'; options[modifier] = true; base = base.slice(0, -match[1]!.length);
      }
      const explicit = base.startsWith('on:'); const event = explicit ? base.slice(3) : base.slice(2).toLowerCase();
      const validName = explicit ? /^on:[A-Za-z][A-Za-z0-9_.:-]*$/.test(base) : /^on[A-Z][a-zA-Z]*$/.test(base);
      const validListener = typeof value === 'function' || (Array.isArray(value) && value.every(item => typeof item === 'function'));
      if (!validName || reservedEvents.has(event.toLowerCase()) || (value != null && !validListener)) throw new TypeError(`Unsupported ${kind} DOM event: ${name}`);
      if (validListener) listeners.set(name, { event, listener: value as WorkflowDOMListener, options });
    } else {
      const key = name.toLowerCase();
      if (!/^[a-z][a-z0-9_.-]*$/.test(name) || reservedAttributes.has(key) || key.startsWith('data-workflow-') || (value != null && !['string', 'number', 'boolean'].includes(typeof value))) throw new TypeError(`Unsupported ${kind} DOM attribute: ${name}`);
      if (value != null && (value !== false || key.startsWith('aria-') || key.startsWith('data-'))) values.set(key, String(value));
    }
  }
  return { values, listeners };
}
/** Host styling for resize visuals; pointer targets remain canvas-owned. */
export interface WorkflowResizeAppearance {
  color?: string;
  handleClassName?: string;
  lineClassName?: string;
  handleStyle?: WorkflowNodeStyle;
  lineStyle?: WorkflowNodeStyle;
  /** Per-control class and style, keyed by handle position or `line-<side>`; applied after the variant-wide values. */
  positions?: Partial<Record<WorkflowResizeControlPosition, { className?: string; style?: WorkflowNodeStyle }>>;
}
/** One individual resize control: a corner/side handle, or a `line-<side>` edge line. */
export type WorkflowResizeControlPosition = WorkflowResizeHandle | 'line-n' | 'line-e' | 'line-s' | 'line-w';
/** Context of a host-rendered resize control (Vue Flow ResizeControl default slot). Frozen; a fresh object per call. */
export interface WorkflowResizeControlRenderContext {
  readonly nodeId: string;
  /** The individual control, the same key as `resizeAppearance.positions`: a handle position or `line-<side>`. */
  readonly control: WorkflowResizeControlPosition;
  readonly variant: 'handle' | 'line';
  /** The physical side or corner this control resizes (`line-n` → `n`); not mirrored for RTL. */
  readonly direction: WorkflowResizeHandle;
  /** False while `resizeControls` excludes this control; it is then hidden but stays mounted. */
  readonly enabled: boolean;
  /** The node's current flow size. */
  readonly width: number;
  readonly height: number;
}
/** Optional lifecycle of host content in one resize control. `update` runs only when width, height or `enabled` changed. */
export interface WorkflowResizeControlRenderInstance {
  update?(context: WorkflowResizeControlRenderContext): void;
  dispose?(): void;
}
/**
 * Renders host content into one resize control (8 handles and 4 lines per resizable node), like
 * `WorkflowDockRendererFactory`: the canvas owns `container` (its creation, style, placement and removal) and the
 * consumer owns its children. `container` lets pointer events through, so a drag on the content still resizes, and
 * it sits above the default glyph, which keeps its `resizeAppearance` decoration.
 *
 * Styling contract: while host content is mounted (not failed), the control carries `data-resize-content`. To replace
 * the default glyph entirely, hide it with
 * `[data-resize-content] > [data-resize-glyph] { visibility: hidden }` (its `resizeAppearance` decorations go with it),
 * or keep the decorations and drop only the default square with
 * `[data-resize-content] > [data-resize-glyph] { background: transparent !important; border-color: transparent !important }`.
 * A failed control loses the attribute, so the default glyph returns.
 *
 * Interactive content: a child that sets `pointer-events: auto` receives input. A `pointerdown` that reaches the
 * control still starts a resize, which takes pointer capture, so the content's own click does not follow. Content
 * that must keep a press (a button, a menu) calls `stopPropagation()` (or `preventDefault()`) on its `pointerdown`,
 * the same rule as node-card controls and handle content. Keyboard resize and the control's accessible name are
 * unchanged; give interactive content its own accessible name.
 */
export type WorkflowResizeControlRendererFactory = (container: HTMLElement, context: WorkflowResizeControlRenderContext) => WorkflowResizeControlRenderInstance | void;
/**
 * A resize control renderer failure, in the shape of `WorkflowRendererError`. Mount and update failures leave the
 * control `failed`: its container is emptied, it gets no further calls and the canvas carries on; a dispose
 * failure is reported and the rest of the cleanup still runs.
 */
export interface WorkflowResizeControlError {
  readonly kind: 'resize-control';
  readonly type: WorkflowResizeControlPosition;
  readonly id: string;
  readonly phase: 'mount' | 'update' | 'dispose';
  readonly error: unknown;
  readonly failed: boolean;
}
export interface WorkflowCanvasNode {
  id: string;
  label: string;
  type?: string;
  position: { x: number; y: number };
  width?: number;
  height?: number;
  /** Dimensions used until the browser measures the node. */
  initialWidth?: number;
  initialHeight?: number;
  /** Nonnegative integer stage used by the default layered layout. */
  layer?: number;
  selected?: boolean;
  focusable?: boolean;
  ariaLabel?: string | null;
  /** Host-supplied node wrapper role; the default is option. */
  ariaRole?: string;
  /** Additional wrapper attributes and non-canvas DOM event listeners. */
  domAttributes?: WorkflowNodeDOMAttributes;
  /** Host-owned CSS applied to the node wrapper; geometry-affecting properties remain host responsibility. */
  style?: WorkflowNodeStyle;
  zIndex?: number;
  selectable?: boolean;
  /** Set false to exclude this node from graph deletion requests. */
  deletable?: boolean;
  draggable?: boolean;
  /** CSS selector identifying the node area from which a drag may start. */
  dragHandle?: string;
  resizable?: boolean;
  /** Override selection-based resize controls visibility; requires resizable. */
  resizeVisible?: boolean;
  /** Keep the resize glyph at its base screen size when zooming out; defaults to true. */
  resizeAutoScale?: boolean;
  resizeAppearance?: WorkflowResizeAppearance;
  /** Visible resize positions; omitted lists retain the default positions. */
  resizeControls?: { handles?: readonly WorkflowResizeHandle[]; lines?: readonly ('n' | 'e' | 's' | 'w')[] };
  resizeConstraints?: WorkflowResizeConstraints;
  /** Optional axis per individual resize button or side line. */
  resizeAxes?: { handles?: Partial<Record<WorkflowResizeHandle, 'horizontal' | 'vertical'>>; lines?: Partial<Record<'n' | 'e' | 's' | 'w', 'horizontal' | 'vertical'>> };
  parentId?: string;
  origin?: readonly [number, number];
  extent?: 'parent' | WorkflowCoordinateExtent | null;
  expandParent?: boolean;
  group?: { expanded: boolean; collapsible?: boolean };
  hidden?: boolean;
  connectable?: boolean;
  /** Allow a connection to end on the node body using its first compatible handle. */
  connectOnBody?: boolean;
  /** Default built-in source handle side; used when no handles are supplied. */
  sourcePosition?: Side;
  /** Default built-in target handle side; used when no handles are supplied. */
  targetPosition?: Side;
  handles?: readonly WorkflowCanvasHandle[];
  shape?: NodeShape;
  data?: unknown;
  /** Optional rich default card; an explicitly registered node renderer takes precedence. */
  cardLook?: WorkflowNodeCardLook;
}

const implicitHandleCache = new Map<string, readonly WorkflowCanvasHandle[]>();
const noCanvasHandles: readonly WorkflowCanvasHandle[] = Object.freeze([]);
/** Explicit handle arrays remain authoritative, including an intentionally empty array. */
function resolveCanvasNodeHandles(node: WorkflowCanvasNode | undefined, sourceDefaults: boolean): readonly WorkflowCanvasHandle[] {
  if (!node) return noCanvasHandles;
  if (node.handles) return node.handles;
  if (node.type && !['default', 'input', 'output'].includes(node.type)) return noCanvasHandles;
  const source = node.type === 'output' ? undefined : node.sourcePosition ?? (sourceDefaults ? 'bottom' : undefined);
  const target = node.type === 'input' ? undefined : node.targetPosition ?? (sourceDefaults ? 'top' : undefined);
  if (!source && !target) return noCanvasHandles;
  const key = `${source ?? ''}/${target ?? ''}`;
  let handles = implicitHandleCache.get(key);
  if (!handles) {
    handles = Object.freeze([
      ...(source ? [Object.freeze({ id: null, kind: 'source' as const, side: source })] : []),
      ...(target ? [Object.freeze({ id: null, kind: 'target' as const, side: target })] : []),
    ]);
    implicitHandleCache.set(key, handles);
  }
  return handles;
}

export interface WorkflowEdgeMarker { readonly type: 'arrow' | 'arrowclosed'; readonly color?: string | null; readonly width?: number; readonly height?: number; readonly strokeWidth?: number; readonly markerUnits?: 'strokeWidth' | 'userSpaceOnUse'; readonly orient?: string }

export interface WorkflowAutoPanSetting { enabled: boolean; speed: number }
export type WorkflowAutoPanAcceleration = 'legacy' | 'vue-flow';
export interface WorkflowAutoPanPolicy { node: WorkflowAutoPanSetting & { acceleration: WorkflowAutoPanAcceleration }; selection: WorkflowAutoPanSetting; connection: WorkflowAutoPanSetting & { acceleration: WorkflowAutoPanAcceleration } }
export type WorkflowAutoPanPolicyUpdate = { [K in keyof WorkflowAutoPanPolicy]?: Partial<WorkflowAutoPanPolicy[K]> };

export interface WorkflowCanvasEdge {
  id: string;
  type?: string;
  source: string;
  target: string;
  sourcePort?: Side;
  targetPort?: Side;
  sourceHandle?: string | null;
  targetHandle?: string | null;
  /** False keeps this edge visible and routable without using it to place nodes. */
  layout?: boolean;
  jump?: boolean;
  variant?: 'default' | 'failure';
  tone?: string;
  possible?: boolean;
  context?: boolean;
  execution?: WorkflowEdgeExecution;
  active?: boolean;
  hidden?: boolean;
  reconnectable?: boolean | 'source' | 'target';
  editable?: boolean;
  selected?: boolean;
  focusable?: boolean;
  ariaLabel?: string | null;
  zIndex?: number;
  /** Additional attributes and non-canvas listeners on the edge SVG group. */
  domAttributes?: WorkflowEdgeDOMAttributes;
  selectable?: boolean;
  controlPoints?: readonly Point[];
  label?: string;
  /** Optional registered edge-label renderer; the built-in path remains in place. */
  labelType?: string;
  interactionWidth?: number;
  labelShowBg?: boolean;
  labelStyle?: Readonly<Record<string, string | number | null | undefined>>;
  labelBgStyle?: Readonly<Record<string, string | number | null | undefined>>;
  /** Horizontal and vertical padding of the label background; the default look is `[8, 2]`. */
  labelBgPadding?: readonly [number, number];
  /** Corner radius of the label background; without one, the default look draws a pill (half the height). */
  labelBgBorderRadius?: number;
  pathOptions?: Omit<WorkflowVueEdgeGeometryOptions, 'compatibility'>;
  data?: unknown;
  deletable?: boolean;
  markerStart?: WorkflowEdgeMarker | string | null;
  markerEnd?: WorkflowEdgeMarker | string | null;
  /** CSS properties applied to the edge path; semantic interaction states retain precedence. */
  style?: Readonly<Record<string, string | number | null | undefined>>;
  animated?: boolean;
}

export type WorkflowDefaultEdgeOptions = Partial<Pick<WorkflowCanvasEdge, 'type' | 'variant' | 'layout' | 'tone' | 'possible' | 'context' | 'execution' | 'active' | 'jump' | 'selectable' | 'reconnectable' | 'label' | 'labelType' | 'data' | 'deletable' | 'markerStart' | 'markerEnd' | 'hidden' | 'style' | 'animated' | 'selected' | 'interactionWidth' | 'labelShowBg' | 'labelStyle' | 'labelBgStyle' | 'labelBgPadding' | 'labelBgBorderRadius' | 'pathOptions' | 'domAttributes'>>;

export interface WorkflowNavigationGestureOptions {
  vueFlowGestures?: boolean;
  zoomOnScroll?: boolean;
  zoomOnPinch?: boolean;
  panOnScroll?: boolean;
  panOnScrollSpeed?: number;
  panOnScrollMode?: 'free' | 'vertical' | 'horizontal';
  zoomOnDoubleClick?: boolean;
  preventScrolling?: boolean;
}

export interface WorkflowCanvasGraph {
  nodes: readonly WorkflowCanvasNode[];
  edges: readonly WorkflowCanvasEdge[];
}

export interface WorkflowCanvasAccessibilityOptions {
  nodesFocusable?: boolean;
  edgesFocusable?: boolean;
  disableKeyboardA11y?: boolean;
  /** Center an entirely offscreen node on keyboard-visible focus. Defaults to true. */
  autoPanOnNodeFocus?: boolean;
  /** Opt in to Vue Flow-style arrow movement; Beehexa navigation remains the default. */
  keyboardMode?: 'beehexa' | 'vue-flow';
  /** Add the optional source-style interaction toggle to the existing controls. */
  showInteractiveControl?: boolean;
  ariaLabelConfig?: Partial<Record<'node.a11yDescription.default' | 'node.a11yDescription.keyboardDisabled' | 'edge.a11yDescription.default' | 'handle.ariaLabel' | 'controls.ariaLabel' | 'controls.zoomIn.ariaLabel' | 'controls.zoomOut.ariaLabel' | 'controls.fitView.ariaLabel' | 'controls.interactive.ariaLabel' | 'minimap.ariaLabel', string>> & { 'node.a11yDescription.ariaLiveMessage'?: (position: { direction: string; x: number; y: number }) => string };
}

/** Keyboard commands that a host may use to open external UI. */
export interface WorkflowCanvasLayoutApplied { readonly first: boolean; readonly fallback: boolean; readonly anchor: string | null }

export type WorkflowCanvasCommand = { action: 'find' | 'help' | 'legend' } | { action: 'open'; nodeId: string };

/** Host attests full visual bounds and provides an isolated full-scene export stage. */
export interface WorkflowCanvasCullingCapability extends WorkflowCullingExportCapability {
  nodeBounds(node: Readonly<WorkflowCanvasNode>, element: HTMLElement): WorkflowCullingBounds | null;
  /** Host-certified custom node suspension, accessible proxy and export serializer. */
  customNode?(node: Readonly<WorkflowCanvasNode>, element: HTMLElement): WorkflowCustomCullingCapability | null;
  /** Host-certified suspension and serialization for an SVG edge or label renderer. */
  customEdge?(edge: Readonly<WorkflowCanvasEdge>, part: 'edge' | 'label', element: SVGElement): WorkflowCustomCullingCapability<SVGElement> | null;
  /** The stage preserves connected custom icons, handles, shadows and canvas pixels. */
  canStageCustomScene?(): boolean;
  /** Bounds must include stroke/hit area, markers, labels and every supplied edge control. */
  edgeBounds?(edge: Readonly<WorkflowCanvasEdge>, geometry: Readonly<Route['geometry']>, parts: readonly WorkflowCulledEdgePart[]): WorkflowCullingBounds | null;
  /** Notify synchronously when any style, resource or external geometry may change. */
  subscribeInvalidation(listener: () => void): () => void;
  stage(context: { root: HTMLElement; scene: HTMLElement; detached: readonly { id: string; element: HTMLElement }[]; connectedCustom?: readonly { id: string; element: HTMLElement }[]; detachedEdges: readonly { id: string; parts: readonly { name: string; element: SVGElement }[] }[]; signal: AbortSignal }): Promise<{ scene: HTMLElement; dispose(): void }>;
  /** Called once when safe culling is unavailable and all content remains connected. */
  onFallback?(): void;
}

export type WorkflowCanvasOptions = Omit<GraphStateOptions<WorkflowCanvasNode, WorkflowCanvasEdge>, 'validate'> & {
  /** Workflow group parents by default; opt into ordinary Vue Flow parent nodes. */
  parentPolicy?: 'workflow' | 'any-node';
  /** Opt into Vue Flow default/input/output handles when no explicit handles are supplied. */
  defaultHandles?: 'vue-flow';
  /** Opt in with a host-owned, revisioned full-geometry capability. */
  progressive?: { geometry: WorkflowProgressiveGeometryCapability<WorkflowCanvasNode, WorkflowCanvasEdge>; priorityIds?: readonly string[]; /** Maximum time to wait for host geometry, default 1000 ms. */ captureTimeoutMs?: number };
  /** Opt-in DOM culling; nodes stay connected when the host cannot provide safe staging. */
  onlyRenderVisibleElements?: boolean;
  culling?: WorkflowCanvasCullingCapability;
  /** Set false to draw every edge, including blocked routes. Defaults to true. */
  jumps?: boolean; autoRelayout?: boolean;
  /** Parent-relative saved positions; group values address their header point. Read for each built-in layout. */
  initialPositions?: ReadonlyMap<string, Readonly<Point>> | null | PromiseLike<ReadonlyMap<string, Readonly<Point>> | null | undefined> | (() => ReadonlyMap<string, Readonly<Point>> | null | undefined | PromiseLike<ReadonlyMap<string, Readonly<Point>> | null | undefined>);
  /** Select edges to omit from layered placement when jumps are enabled. */
  hint?: WorkflowLayoutHint;
  /** Trace selected nodes on click, focus and keyboard navigation; defaults to true (source parity). Set false to opt out. */
  traceOnSelect?: boolean;
  /** Clear a pinned trace on pane click; defaults to the effective traceOnSelect. */
  clearTraceOnPaneClick?: boolean;
  /** Opt into source-style selection input notifications and managed application. */
  sourceSelection?: { managed?: { nodes?: boolean; edges?: boolean }; onNodesChange?: (changes: readonly SourceNodeChange<WorkflowCanvasNode>[]) => void; onEdgesChange?: (changes: readonly SourceEdgeChange<WorkflowCanvasEdge>[]) => void };
  jumpThreshold?: number;
  /** Number of directly visible outgoing jump chips; all remaining links stay in overflow. */
  jumpMaxChips?: number;
  /** Hold routes and jump decisions until every visible node has nonzero measured dimensions. */
  routing?: { requireMeasured?: boolean; measureNodeGeometry?: (node: Readonly<WorkflowCanvasNode>, geometry: Readonly<WorkflowRoutingBox>) => WorkflowRoutingMeasurement | undefined; onPrecisionAdvisory?: (event: { nodeId: string; message: string }) => void };
  zIndexMode?: WorkflowZIndexMode;
  elevateNodesOnSelect?: boolean;
  elevateEdgesOnSelect?: boolean;
  /** Default reconnection capability; an edge or default edge option can override it. */
  edgesReconnectable?: boolean;
  /** Radius of the reconnect control in flow coordinates; defaults to the existing 6. */
  reconnectRadius?: number;
  /** Opt into source-style endpoint and side-based control placement. */
  reconnectAnchorMode?: 'legacy' | 'vue-flow';
  /** Vue Flow presentation makes anchors transparent and requires a connection event subscriber. */
  reconnectPresentation?: 'legacy' | 'vue-flow';
  snapGrid?: readonly [number, number];
  /** Choose which node anchors a multi-node snap; default preserves the dragged-node behavior. */
  multiDragSnapReference?: 'dragged' | 'selection';
  /** Default origin for nodes that do not provide an individual origin. */
  nodeOrigin?: readonly [number, number];
  /** Absolute flow-space bounds applied to node geometry. */
  nodeExtent?: readonly [readonly [number, number], readonly [number, number]];
  /** Defaults to enabled when snapGrid is supplied, otherwise disabled. */
  snapToGrid?: boolean;
  gesture?: WorkflowGesturePolicyOptions;
  /** Edge auto-pan while drawing a box selection; enabled by default. Speed is screen pixels per frame. */
  selectionAutoPan?: { enabled?: boolean; speed?: number };
  /** Node-drag edge auto-pan; defaults preserve the original 8px-per-frame behavior. */
  nodeAutoPan?: { enabled?: boolean; speed?: number; acceleration?: WorkflowAutoPanAcceleration };
  /** Optional alignment guides and snapping during pointer movement. Tolerance is in screen pixels. */
  alignment?: { tolerance?: number; snap?: boolean };
  /** Host navigation policy. Wheel defaults to zoom; `none` leaves scrolling to the page. */
  navigation?: WorkflowNavigationGestureOptions & { entryNode?: string; topInset?: number; traceBarHeight?: number; minZoom?: number; maxZoom?: number; wheel?: 'zoom' | 'pan' | 'none'; controlled?: boolean; /** Animate jump and Back in uncontrolled canvases without a request callback. Controlled or request-driven hosts receive an immediate final proposal. */ jumpAnimation?: boolean; request?: (viewport: Readonly<WorkflowViewport>, context: ViewportProposalContext) => 'accept' | 'reject' | 'defer'; translateExtent?: { minX: number; minY: number; maxX: number; maxY: number } };
  edgePresentation?: WorkflowEdgePresentationOptions;
  /** Host-supplied legend entries; input records are snapshotted. */
  legendKinds?: readonly LegendKind[];
  edgeGeometry?: WorkflowVueEdgeGeometryOptions;
  /** Presentation and gesture defaults; stored host edges are never rewritten. */
  defaultEdgeOptions?: WorkflowDefaultEdgeOptions;
  /** Optional color for ordinary markers; semantic highlights retain their own colors. */
  defaultMarkerColor?: string;
  shortcutsScope?: HTMLElement;
  composition?: WorkflowCanvasCompositionOptions;
  /** Decorative, framework-neutral renderers for built-in dock icons. */
  dockIcons?: WorkflowDockIcons;
  /** Optional source-style control visibility and orientation; existing defaults are retained. */
  controlsPolicy?: Partial<WorkflowControlsPolicy> & { sourceDefaults?: boolean };
  controlsFitViewOptions?: WorkflowControlsFitViewOptions;
  /** Reports a control activation after its action is requested; it does not imply a controlled proposal committed. */
  onControlAction?: (event: WorkflowCanvasControlAction) => void;
  /** Host-owned SVG background slot renderers; kept outside graph and composition data. */
  backgroundRenderers?: WorkflowBackgroundRenderers;
  texts?: WorkflowCanvasTexts;
  /** Optionally trace from a node selected in the find panel. */
  minimap?: Partial<Omit<MinimapOptions, 'onViewportChange'>>;
  viewerActions?: { dockRenderer?: WorkflowDockRendererFactory; controlSlots?: boolean; relayout?: (context?: { signal: AbortSignal }) => void | Promise<void>; layoutTransaction?: (operation: () => WorkflowLayoutOutcome) => WorkflowLayoutOutcome; onLayoutOutcome?: (outcome: WorkflowLayoutOutcome) => void; fullscreen?: (enter: boolean) => void | Promise<void>; fullscreenTarget?: HTMLElement | null; exportButton?: boolean; exportOptions?: WorkflowCanvasPngOptions; onExportReport?: PngExportOptions['onReport']; onExport?: (blob: Blob) => void | Promise<void>; onError?: (error: unknown, action: WorkflowViewerAction) => void; fullscreenActive?: boolean; layoutPending?: boolean };
  findTrace?: TraceOptions;
  /** Host-owned custom content for Find results. */
  findRenderOption?: WorkflowFindOptionFactory<WorkflowCanvasNode>;
  /** Host-owned reveal for a hidden find result; committed requires the node to become visible. */
  findReveal?: (node: Readonly<WorkflowCanvasNode>) => 'committed' | 'proposed' | 'cancelled' | Promise<'committed' | 'proposed' | 'cancelled'>;
  panel?: Omit<WorkflowDetailPanelOptions<WorkflowCanvasNode>, 'initialNode'> & { initialNodeId?: string | null; /** Same-document host-managed portal for the non-top-layer mobile fallback; the host owns theme and stacking. */ fallbackHost?: HTMLElement };
  status?: { initial: Omit<WorkflowCanvasStatus, 'nodeCount'>; onRetry(): void | Promise<void>; onError(error: unknown): void };
  keymap?: WorkflowKeymap;
  interaction?: Partial<WorkflowInteractionFlags>;
  accessibility?: WorkflowCanvasAccessibilityOptions;
  /** Explicit host-owned debug sink; no console or payload is used by default. */
  debug?: { sink(event: WorkflowDebugEvent, payload?: unknown): void; enabled?: boolean; includePayload?: boolean; includeHighFrequency?: boolean; sanitize?: (event: WorkflowDebugEvent, payload: unknown) => unknown };
  onShortcut?: (action: WorkflowKeyAction, event: KeyboardEvent) => boolean;
  /** Optionally handle a single node dropped over an existing edge as one host-owned transaction. */
  onNodeDropOnEdge?: (drop: { nodeId: string; edgeId: string; before: WorkflowCanvasGraph; afterMove: WorkflowCanvasGraph }) => 'committed' | 'proposed' | 'cancelled';
  shouldResize?: (rect: Readonly<WorkflowResizeRect>, state: Readonly<WorkflowResizeState>, direction: WorkflowResizeDirection, nativeEvent?: Event) => boolean | void;
  onDiagnostic?: (diagnostic: WorkflowDiagnostic) => void;
  /** Optional advisory signals; missing geometry remains pending until visibility is known. */
  diagnostics?: { missingRendererTypes?: boolean; visibleZeroViewport?: boolean };
  /** Advisory for every rendered built-in card: whether its content fits the rendered outline, whatever sets the size (model, style or host CSS). Truncated (clipped or ellipsized) content reports `overflow`. The host owns all resize decisions. */
  onNodeContentOverflow?: (result: WorkflowNodeOverflowResult) => void;
  /** Decorative icon renderer for built-in rich cards; custom node renderers retain precedence. */
  cardIconRenderer?: WorkflowNodeCardIconFactory;
  /** Optional host palette for custom card tones. */
  cardTones?: Readonly<Record<string, { background: string; color: string }>>;
  renderers?: WorkflowRendererRegistry<WorkflowCanvasRendererContext>;
  /** Optional host content in every resize control (Vue Flow ResizeControl default slot); see `WorkflowResizeControlRendererFactory`. */
  renderResizeControl?: WorkflowResizeControlRendererFactory;
  /** Receives resize control renderer failures; without it they are reported as lifecycle error `RESIZE_CONTROL_RENDERER_FAILED`. */
  onResizeControlError?: (failure: WorkflowResizeControlError) => void;
  connection?: { /** Opt into Vue Flow-style document touch lifecycle; defaults to legacy pointer handling. */ touchBehavior?: 'legacy' | 'vue-flow'; reconnectReplaceId?: boolean; lineClass?: string; lineStyle?: WorkflowCanvasEdge['style']; lineContainerStyle?: WorkflowCanvasEdge['style']; lineType?: WorkflowBuiltinEdgeType; lineMarkerStart?: WorkflowCanvasEdge['markerStart']; lineMarkerEnd?: WorkflowCanvasEdge['markerEnd']; lineRenderer?: (container: SVGGElement, context: Readonly<WorkflowConnectionLineContext>) => { update(context: Readonly<WorkflowConnectionLineContext>): void; dispose(): void }; line?: (context: Readonly<WorkflowConnectionLineContext>) => string; mode?: 'strict' | 'loose'; radius?: number; radiusUnits?: 'screen' | 'flow'; dragThreshold?: number; connectOnClick?: boolean; autoPan?: boolean; autoPanSpeed?: number; autoPanAcceleration?: WorkflowAutoPanAcceleration; validate?: (connection: Readonly<WorkflowConnection>) => boolean; onCapacityAdvisory?: (advisory: Readonly<WorkflowHandleCapacityAdvisory>) => void; createEdgeId?: (connection: Readonly<WorkflowConnection>) => string; onCommit?: (connection: Readonly<WorkflowConnection>, reconnect?: Readonly<WorkflowReconnect>) => WorkflowConnectionCommit | undefined };
};

/** Accessible names and tooltips for group toggles. */
export interface WorkflowGroupTexts { expand(name: string): string; collapse(name: string): string }
export interface WorkflowCanvasTexts { accessibility?: { selectionGroup?: string; handle?: (kind: 'source' | 'target', id: string | null | undefined) => string; edgeName?: (edge: Readonly<WorkflowCanvasEdge>, defaultName: string) => string; nodeRelations?: (label: string, incoming: readonly string[], outgoing: readonly string[]) => string; moveControlPoint?: (index: number, edgeId: string) => string; reconnect?: (endpoint: 'source' | 'target', edgeId: string) => string; resize?: (label: string, direction: string) => string; resizeDescription?: (label: string, direction: string, axis?: 'horizontal' | 'vertical') => string; traceIncluded?: string; traceOutside?: string }; edgeGeometry?: { intersectsObstacle?: string }; group?: Partial<WorkflowGroupTexts>; edgeAnimation?: { pause?: string; resume?: string }; minimap?: string; legend?: Partial<LegendTexts>; jumps?: Partial<JumpControlTexts>; find?: Partial<WorkflowFindTexts>; trace?: Partial<WorkflowTraceControlTexts>; zoomMenu?: Partial<WorkflowZoomMenuTexts>; shortcuts?: WorkflowShortcutsOptions['texts']; status?: Partial<WorkflowCanvasStatusTexts>; panel?: { title?: string; close?: string }; viewerActions?: Partial<WorkflowViewerActionTexts> }

export interface WorkflowEdgeGeometryEvent { readonly type: 'start' | 'progress' | 'end' | 'cancel'; readonly edgeId: string; readonly controlPoints: readonly Point[]; readonly outcome?: 'committed' | 'proposed' | 'cancelled' }

export interface WorkflowGroupToggleEvent { readonly id: string; readonly expanded: boolean; readonly requestId: number }

export interface WorkflowSelectionContextMenuEvent { readonly instance: symbol; readonly nativeEvent: MouseEvent | KeyboardEvent; readonly nodes: readonly WorkflowCanvasNode[] }

export type WorkflowNodeDragEventType = 'nodeDragStart' | 'nodeDrag' | 'nodeDragStop';
export interface WorkflowNodeDragEvent { readonly type: WorkflowNodeDragEventType; readonly instance: symbol; readonly nativeEvent: Event | null; readonly node: WorkflowCanvasNode; readonly nodes: readonly WorkflowCanvasNode[]; readonly outcome?: 'committed' | 'proposed' | 'cancelled' }

export interface WorkflowMoveEvent { readonly type: 'start' | 'progress' | 'end' | 'cancel'; readonly positions: ReadonlyArray<{ readonly id: string; readonly position: Readonly<{ x: number; y: number }> }> }

export interface WorkflowCanvasFitViewOptions { readonly nodes?: readonly { readonly id: string }[]; readonly includeHiddenNodes?: boolean; /** Include the current conservative bounds of all computed edge routes in the visible graph. */ readonly includeComputedEdgeRoutes?: boolean; readonly padding?: WorkflowViewportPadding; readonly minZoom?: number; readonly maxZoom?: number }
export interface WorkflowControlsFitViewOptions extends WorkflowCanvasFitViewOptions { readonly duration?: number; readonly ease?: (progress: number) => number; readonly interpolate?: 'smooth' | 'linear'; readonly settle?: boolean }
export type WorkflowCanvasControlAction = { type: 'zoomIn' | 'zoomOut' | 'fitView' } | { type: 'interactionChange'; enabled: boolean };

export interface WorkflowCanvasFitViewAsyncOptions extends WorkflowCanvasFitViewOptions, Omit<WorkflowViewportTransitionOptions, 'pane'> { readonly timeoutMs?: number; readonly signal?: AbortSignal; readonly settle?: boolean }

export interface WorkflowConnectionLineContext {
  readonly from: Readonly<{ x: number; y: number }>; readonly to: Readonly<{ x: number; y: number }>; readonly valid: boolean | null;
  /** Detached graph snapshots and measured handle boxes; absent target means the pointer is not over a handle. */
  readonly fromNode?: Readonly<WorkflowCanvasNode>; readonly toNode?: Readonly<WorkflowCanvasNode> | null;
  readonly fromHandle?: Readonly<WorkflowHandleBounds>; readonly toHandle?: Readonly<WorkflowHandleBounds> | null;
  readonly fromPosition?: Side; readonly toPosition?: Side;
  /** The source-style handle centers; target is null until a handle is measured. */
  readonly fromHandleCenter?: Readonly<Point>; readonly toHandleCenter?: Readonly<Point> | null;
  readonly connectionStatus?: 'valid' | 'invalid' | null;
  readonly lineType?: WorkflowBuiltinEdgeType; readonly lineStyle?: WorkflowCanvasEdge['style']; readonly markerStart?: string | null; readonly markerEnd?: string | null;
}

export interface WorkflowCanvasHandle { id: string | null; kind: WorkflowHandleType; side: Side; type?: string; position?: { x: number; y: number }; connectable?: boolean; canStart?: boolean; canEnd?: boolean; validate?: (connection: Readonly<WorkflowConnection>) => boolean; capacityAdvisory?: 'single' | number }
export type WorkflowCanvasRendererContext = WorkflowRendererContext<WorkflowCanvasNode | WorkflowCanvasEdge | WorkflowCanvasHandle, { x: number; y: number; width: number; height: number; path?: string; source?: Readonly<Point>; target?: Readonly<Point>; sourceSide?: Side; targetSide?: Side }, { selectNode(id: string): void; requestMeasurement(): void; /** Set an edge renderer's hit/focus SVG path in scene coordinates; null restores the routed path. */ setEdgeInteractionPath?(path: string | null): boolean; createConnectionObserver?(): ReturnType<typeof observeWorkflowConnection>; createConnectionGeometryObserver?(): ReturnType<typeof observeWorkflowConnectionGeometry<WorkflowCanvasNode>> }> & { /** True only for the directly dragged node; transient and never written to graph data. */ readonly dragging?: boolean; /** Element-level deletion permission; host hooks can still cancel deletion. */ readonly deletable?: boolean; /** Effective node interaction permissions after applying canvas-wide defaults. */ readonly interaction?: Readonly<{ draggable: boolean; connectable: boolean; selectable: boolean }>; /** Effective edge permissions, independent of listener availability. */ readonly edgeInteraction?: Readonly<{ selectable: boolean; reconnectable: boolean | 'source' | 'target' }>; /** Resolved URLs for explicitly supplied edge markers. */ readonly markers?: Readonly<{ start?: string; end?: string }>; /** Computed node stacking level before DOM rank projection. */ readonly stackingLevel?: number; /** Effective workflow semantics and token-based presentation for custom edges. */ readonly edgeSemantics?: Readonly<WorkflowEdgeSemantics>; readonly edgePresentation?: Readonly<Omit<WorkflowEdgePresentation, 'accessibleName'>>; /** Effective handle permissions after node and canvas policy. */ readonly handleInteraction?: Readonly<{ connectable: boolean; canStart: boolean; canEnd: boolean }>; /** Transient connection gesture state for this handle. */ readonly handleConnection?: Readonly<{ connectingFrom: boolean; connectingTo: boolean; valid: boolean | null; indicator: boolean }> };

export type WorkflowCanvasPngOptions = Omit<PngExportOptions, 'rasterize'> & Pick<WorkflowSceneCaptureOptions, 'resolveImage' | 'resolveImageSnapshot' | 'resolveCanvasSnapshot' | 'resolveMediaSnapshot' | 'resolveMarkerBounds' | 'resolveGeneratedText' | 'resolvePseudoTransform' | 'resolvePseudoBounds' | 'resolveAncestorInkBounds' | 'resolveTextShadowBounds' | 'fontCss' | 'fontFallback'> & { rasterize?: PngExportOptions['rasterize'];
  /** Host-supplied detached, self-contained SVG definitions for explicit marker IDs. */
  resolveMarkerDefinitions?: (ids: readonly string[], context: { document: Document; signal?: AbortSignal }) => Promise<SVGDefsElement> | SVGDefsElement;
  /** Resting opacity in [0, 1] for a custom edge dimmed by trace; called only when no semantic opacity overrides it. */
  resolveCustomEdgeOpacity?: (id: string, context: { signal: AbortSignal }) => number;
  /** Resting node styles supplied by the host for the detached export scene. */
  resolveNodeExportStyle?: (id: string, context: { signal: AbortSignal }) => { opacity?: number; boxShadow?: string } | undefined;
};

export interface WorkflowCanvasGroupFlipMeasurement {
  readonly plan: WorkflowGroupFlipLayoutPlan;
  /** Header sizes captured at lease creation when requested, for source-style frame growth. */
  readonly frameHeaders?: ReadonlyMap<string, Readonly<{ width: number; height: number }>>;
  /** Offset relative to node.position at the frame size supplied by the layout adapter. */
  headerOffset(node: Readonly<WorkflowCanvasNode>, size: Readonly<{ width: number; height: number }>): { x: number; y: number };
  isCurrent(): boolean;
  dispose(): void;
}

export interface WorkflowCanvas {
  readonly graphState: GraphState<WorkflowCanvasNode, WorkflowCanvasEdge>;
  /** Provenance of canvas-owned measured-dimension commits. */
  readonly measurementSource: symbol;
  readonly lifecycle: WorkflowLifecycle;
  readonly interaction: WorkflowInteractionState;
  destroy(): void;
  setGraph(graph: WorkflowCanvasGraph): void;
  /** Capture current group headers before accepting an expansion change. */
  prepareGroupFlipLayout(next: WorkflowCanvasGraph, flippedIds: readonly string[], options?: { measureHeader?: (node: Readonly<WorkflowCanvasNode>, size: Readonly<{ width: number; height: number }>) => Readonly<Point>; captureFrameHeaders?: boolean; measureFrameHeader?: (node: Readonly<WorkflowCanvasNode>) => Readonly<{ width: number; height: number }>; isCurrent?: () => boolean }): WorkflowCanvasGroupFlipMeasurement;
  getSnapshot(): WorkflowCanvasGraph;
  toObject(): WorkflowFlowSnapshot<WorkflowCanvasNode, WorkflowCanvasEdge>;
  resetFlow(request: (plan: WorkflowFlowResetPlan<WorkflowCanvasNode, WorkflowCanvasEdge>) => WorkflowFlowResetOutcome): WorkflowFlowResetOutcome;
  resetFlow<C>(request: (plan: WorkflowFlowResetPlan<WorkflowCanvasNode, WorkflowCanvasEdge, C>) => WorkflowFlowResetOutcome, configuration: WorkflowFlowResetConfiguration<C>): WorkflowFlowResetOutcome;
  getSelectedNodes(): WorkflowCanvasNode[];
  getSelectedEdges(): WorkflowCanvasEdge[];
  /** Committed graph records visible through hierarchy and hidden options, independent of viewport culling. */
  getVisibleNodes(): WorkflowCanvasNode[];
  getVisibleEdges(): WorkflowCanvasEdge[];
  selectNodesSource(ids: readonly string[], multiSelectionActive?: boolean): SourceChangesDispatchResult;
  selectEdgesSource(ids: readonly string[], multiSelectionActive?: boolean): SourceChangesDispatchResult;
  /** Queries operate on the full committed graph, including hidden and dangling records. */
  getConnectedEdges(nodes: readonly { id: string }[]): readonly WorkflowCanvasEdge[];
  getIncomers(node: { id: string }): readonly WorkflowCanvasNode[];
  getOutgoers(node: { id: string }): readonly WorkflowCanvasNode[];
  getNodeConnections(filter: NodeConnectionFilter): readonly InspectionConnection[];
  getConnectionState(): WorkflowConnectionSessionState | null;
  createConnectionObserver(): ReturnType<typeof observeWorkflowConnection>;
  createConnectionGeometryObserver(): ReturnType<typeof observeWorkflowConnectionGeometry<WorkflowCanvasNode>>;
  changeParent(id: string, parentId?: string): WorkflowReparentResult;
  createOverlayRenderer<C = unknown>(options?: { passThrough?: boolean }): ReturnType<typeof createWorkflowOverlayRenderer<C>>;
  /** Temporary layout geometry; graph state is not changed by preview frames. */
  beginLayoutPreview(onCancel: () => void): { update(frame: readonly WorkflowLayoutPreviewGeometry[]): void; clear(): void };
  bindNodeToolbar(ids: string | readonly string[], factory: WorkflowOverlayRendererFactory<readonly Readonly<WorkflowCanvasNode>[]>, options?: WorkflowNodeToolbarBindingOptions): ReturnType<typeof bindWorkflowNodeToolbar>;
  getEdgeStackingLevel(id: string): number | undefined;
  getNodeStackingLevel(id: string): number | undefined;
  /** Current flow-space rectangle, including hierarchy and drag previews. */
  getNodeAbsoluteBounds(id: string): InspectionRect | undefined;
  /** Actual host-provided rotated visual AABB, separate from Vue-compatible graph bounds. */
  getNodeVisualBounds(id: string): InspectionRect | undefined;
  isNodeVisualIntersecting(id: string, area: InspectionRect, partially?: boolean): boolean;
  /** Nodes whose rotated routing clearance is conservative rather than exact. */
  getConservativeRoutingNodes(): readonly string[];
  onNodeGeometryChange(listener: () => void): () => void;
  /** Host-provided exact hit outlines are in flow coordinates; unresolved entries never block controls. */
  setControlOccluders(occluders: readonly WorkflowControlExternalOccluder[]): void;
  getUnresolvedControlOccluders(): WorkflowUnresolvedControlOccluder[];
  getNodesBounds(items: readonly WorkflowGeometryNodeRef[]): InspectionRect;
  getNodesInside(pane: InspectionRect, options?: { partially?: boolean; excludeNonSelectable?: boolean; mode?: import('./graph-inspection.js').WorkflowIntersectionMode }): WorkflowIdentifiedInternalNode<WorkflowCanvasNode>[];
  getIntersectingNodes(input: WorkflowGeometryNodeRef | InspectionRect, partially?: boolean, mode?: import('./graph-inspection.js').WorkflowIntersectionMode): WorkflowIdentifiedInternalNode<WorkflowCanvasNode>[];
  isNodeIntersecting(input: WorkflowGeometryNodeRef | InspectionRect, area: InspectionRect, partially?: boolean, mode?: import('./graph-inspection.js').WorkflowIntersectionMode): boolean;
  setGesturePolicy(options: WorkflowGesturePolicyOptions): void;
  setConnectionLineAppearance(options: { lineClass?: string; lineStyle?: WorkflowCanvasEdge['style']; lineContainerStyle?: WorkflowCanvasEdge['style']; lineType?: WorkflowBuiltinEdgeType | null; lineMarkerStart?: WorkflowCanvasEdge['markerStart']; lineMarkerEnd?: WorkflowCanvasEdge['markerEnd'] }): void;
  setReconnectPolicy(options: { edgesReconnectable?: boolean; reconnectRadius?: number; reconnectAnchorMode?: 'legacy' | 'vue-flow'; reconnectPresentation?: 'legacy' | 'vue-flow' }): void;
  setNavigationGestures(options: WorkflowNavigationGestureOptions): void;
  setDefaultEdgeOptions(options?: WorkflowDefaultEdgeOptions): void;
  setDefaultMarkerColor(color?: string): void;
  setEdgeAnimationPaused(paused: boolean): void;
  setMinimapOptions(options: Partial<Omit<MinimapOptions, 'onViewportChange'>>): void;
  /** Remeasure selected edge labels after host-driven font or stylesheet changes. Omit IDs for all labels. */
  refreshEdgeLabelMeasurements(ids?: readonly string[]): void;
  getEdgeRoute(id: string): Readonly<Route> | undefined;
  onRoutesChange(listener: (routes: Map<string, Readonly<Route>>) => void): () => void;
  getInternalNode(id: string): WorkflowIdentifiedInternalNode<WorkflowCanvasNode> | undefined;
  getNodeBounds(id: string): { x: number; y: number; width: number; height: number } | undefined;
  updateNodeInternals(id: string | readonly string[]): void;
  updateNodeDimensions(updates: readonly { id: string; nodeElement: HTMLElement; forceUpdate?: boolean }[]): void;
  isViewportInitialized(): boolean;
  getViewport(): WorkflowViewport;
  getAutoPanPolicy(): WorkflowAutoPanPolicy;
  setAutoPanPolicy(policy: WorkflowAutoPanPolicyUpdate): void;
  getViewportPolicy(): ViewportPolicy;
  setViewportPolicy(policy: ViewportPolicyUpdate): void;
  setViewport(viewport: WorkflowViewport, options?: { proposalId?: string }): void;
  animateViewport(viewport: WorkflowViewport, options?: Omit<WorkflowViewportTransitionOptions, 'pane'>): Promise<'committed' | 'proposed' | 'cancelled'>;
  setViewportAsync(viewport: Partial<WorkflowViewport>, options?: Omit<WorkflowViewportTransitionOptions, 'pane'>): Promise<'committed' | 'proposed' | 'cancelled'>;
  panByAsync(delta: Point, options?: Omit<WorkflowViewportTransitionOptions, 'pane'>): Promise<'committed' | 'proposed' | 'cancelled'>;
  zoomToAsync(zoom: number, options?: Omit<WorkflowViewportTransitionOptions, 'pane'>): Promise<'committed' | 'proposed' | 'cancelled'>;
  zoomIn(options?: Omit<WorkflowViewportTransitionOptions, 'pane'>): Promise<'committed' | 'proposed' | 'cancelled'>;
  zoomOut(options?: Omit<WorkflowViewportTransitionOptions, 'pane'>): Promise<'committed' | 'proposed' | 'cancelled'>;
  setCenterAsync(point: Point, options?: Omit<WorkflowViewportTransitionOptions, 'pane'> & { zoom?: number }): Promise<'committed' | 'proposed' | 'cancelled'>;
  fitBoundsAsync(bounds: InspectionRect, options?: Omit<WorkflowViewportTransitionOptions, 'pane'> & { padding?: WorkflowViewportPadding }): Promise<'committed' | 'proposed' | 'cancelled'>;
  panBy(delta: Point): void;
  zoomTo(zoom: number): void;
  setCenter(point: Point, options?: { zoom?: number }): boolean;
  fitBounds(bounds: { x: number; y: number; width: number; height: number }, options?: { padding?: number }): boolean;
  setKeymap(keys: WorkflowKeymap): void;
  setBackground(options: WorkflowCanvasBackgroundOptions): void;
  setBackgroundRenderers(renderers: WorkflowBackgroundRenderers): void;
  setComposition(options: WorkflowCanvasCompositionOptions): void;
  setControlsPolicy(options: Partial<WorkflowControlsPolicy> & { sourceDefaults?: boolean }): void;
  setControlsFitViewOptions(options?: WorkflowControlsFitViewOptions): void;
  getNodeGeometryPolicy(): { nodeOrigin: readonly [number, number]; nodeExtent?: readonly [readonly [number, number], readonly [number, number]]; parentPolicy?: 'workflow' | 'any-node' };
  /** Refresh inherited motion policy after relocation into an unobservable closed shadow tree. */
  refreshMotionContext(): void;
  /** Page and system accessibility preference, evaluated at the time of the call. */
  isReducedMotion(): boolean;
  onReducedMotionChange(listener: (reduced: boolean) => void): () => void;
  setNodeGeometryPolicy(options: { nodeOrigin?: readonly [number, number]; nodeExtent?: readonly [readonly [number, number], readonly [number, number]] | null }): void;
  setAccessibility(options: WorkflowCanvasAccessibilityOptions): void;
  setDebugEnabled(enabled: boolean): void;
  setTexts(texts: WorkflowCanvasTexts): void;
  setLegendKinds(kinds: readonly LegendKind[]): void;
  screenToFlowPosition(point: Point, options?: { snapToGrid?: boolean; snapGrid?: readonly [number, number] }): Point;
  flowToScreenPosition(point: Point): Point;
  fitView(options?: WorkflowCanvasFitViewOptions): boolean;
  fitViewAsync(options?: WorkflowCanvasFitViewAsyncOptions): Promise<'committed' | 'proposed' | 'cancelled'>;
  cancelFitView(): void;
  /**
   * Exports the scene as PNG. If a route frame is pending, export waits for the first route-frame end that leaves no
   * route pending and captures that consistent state (at most one route frame newer than the call), even during
   * continuous zoom. Rejects with `signal.reason` on abort, with the route failure if a route frame throws, and with
   * the existing errors when the graph changes during capture or the canvas is destroyed. A host that changes a
   * routing input synchronously inside every route frame keeps export pending until abort or destroy.
   */
  exportPng(options?: WorkflowCanvasPngOptions): Promise<Blob>;
  setJumpsEnabled(enabled: boolean): void;
  setJumpThreshold(distance: number): void;
  setJumpMaxChips(count: number): void;
  addEdgeControlPoint(id: string, point: Point, index?: number): 'committed' | 'proposed' | 'cancelled';
  removeEdgeControlPoint(id: string, index: number): 'committed' | 'proposed' | 'cancelled';
  alignSelected(mode: WorkflowAlignMode): 'committed' | 'proposed' | 'cancelled';
  requestGroupToggle(id: string): number | undefined;
  applyGroupLayout(requestId: number, graph: WorkflowCanvasGraph): boolean;
  openPanel(id: string | null): boolean;
  syncPanel(id: string | null): boolean;
  setViewerState(state: { fullscreenActive?: boolean; layoutPending?: boolean }): void;
  setDockRenderer(factory: WorkflowDockRendererFactory | null): void;
  setDockIcons(icons: WorkflowDockIcons): void;
  setStatus(state: Omit<WorkflowCanvasStatus, 'nodeCount'>): void;
  setHelpOpen(open: boolean): boolean;
  setFindOpen(open: boolean): boolean;
  setFindRenderOption(factory: WorkflowFindOptionFactory<WorkflowCanvasNode> | null): void;
  search(query: string): WorkflowCanvasNode[];
  previewNode(id: string | null): boolean;
  focusNode(id: string, options?: { trace?: TraceOptions }): boolean;
  trace(id: string, options?: TraceOptions): NodeTrace | null;
  clearTrace(): void;
  on(type: WorkflowLifecycleHookEvent<WorkflowCanvasNode, WorkflowCanvas>['type'], listener: (event: WorkflowLifecycleHookEvent<WorkflowCanvasNode, WorkflowCanvas>) => void): () => void;
  /** Measured desktop panel inset; zero for a closed panel or mobile drawer. */
  getPanelInset(): number;
  on(type: 'panelInset', listener: (width: number) => void): () => void;
  on(type: 'layoutApplied', listener: (event: WorkflowCanvasLayoutApplied) => void): () => void;
  on(type: 'command', listener: (command: WorkflowCanvasCommand) => void): () => void;
  on(type: 'change', listener: (graph: WorkflowCanvasGraph) => void): () => void;
  on(type: 'selectionChange', listener: (nodeId: string | null) => void): () => void;
  on(type: 'selectionChangeNodes', listener: (nodes: WorkflowCanvasNode[]) => void): () => void;
  on(type: 'selectionChangeEdges', listener: (edges: WorkflowCanvasEdge[]) => void): () => void;
  on(type: 'selectionContextMenu', listener: (event: WorkflowSelectionContextMenuEvent) => void): () => void;
  on(type: 'selectionGesture', listener: (event: WorkflowSelectionGestureEvent<WorkflowCanvasNode, WorkflowCanvasEdge>) => void): () => void;
  on(type: 'move', listener: (event: WorkflowMoveEvent) => void): () => void;
  on(type: WorkflowNodeDragEventType, listener: (event: WorkflowNodeDragEvent) => void): () => void;
  on(type: 'resize', listener: (event: WorkflowResizeEvent) => void): () => void;
  on(type: 'groupToggle', listener: (event: WorkflowGroupToggleEvent) => void): () => void;
  on(type: 'edgeGeometry', listener: (event: WorkflowEdgeGeometryEvent) => void): () => void;
  on(type: 'viewportChange', listener: (viewport: WorkflowViewport) => void): () => void;
  on(type: 'viewport', listener: (event: ViewportEvent) => void): () => void;
  on(type: 'connection', listener: (event: WorkflowConnectionSessionEvent) => void): () => void;
  on(type: WorkflowCanvasPointerEventType, listener: (event: WorkflowCanvasPointerEvent<WorkflowCanvasNode, WorkflowCanvasEdge>) => void): () => void;
}

const svgNamespace = 'http://www.w3.org/2000/svg';
let canvasSequence = 0;

function validateEdgeStyle(style: WorkflowCanvasEdge['style'], allowAngleBrackets = false): void {
  if (style === undefined) return;
  if (!style || typeof style !== 'object' || Array.isArray(style)) throw new TypeError('Invalid edge style.');
  for (const [key, value] of Object.entries(style)) {
    if (!/^(?:--[a-zA-Z0-9_-]+|-?[a-zA-Z][a-zA-Z0-9-]*)$/.test(key)) throw new TypeError('Invalid edge style property.');
    if (value == null) continue;
    if (typeof value === 'number') { if (!Number.isFinite(value)) throw new TypeError('Invalid edge style.'); continue; }
    if (typeof value !== 'string' || (allowAngleBrackets ? /[\u0000-\u001f\u007f]/ : /[<>\u0000-\u001f\u007f]/).test(value)) throw new TypeError('Invalid edge style.');
    let quote = ''; let escaped = false; const stack: string[] = [];
    for (const character of value) {
      if (escaped) { escaped = false; continue; }
      if (character === '\\') { escaped = true; continue; }
      if (quote) { if (character === quote) quote = ''; continue; }
      if (character === '\"' || character === "'") { quote = character; continue; }
      if (character === '(' || character === '[' || character === '{') stack.push(character);
      else if (character === ')' || character === ']' || character === '}') { const expected = character === ')' ? '(' : character === ']' ? '[' : '{'; if (stack.pop() !== expected) throw new TypeError('Invalid edge style.'); }
    }
    if (quote || escaped || stack.length) throw new TypeError('Invalid edge style.');
  }
}

/** Flatten Vue-style declarations in order without retaining or mutating host objects. */
type NodeStyleDeclaration = { value: string | null; priority: string };
type NodeStyleEntry = { declarations: NodeStyleDeclaration[]; fallback: boolean };
function applyNodeStyleEntry(style: CSSStyleDeclaration, property: string, entry: NodeStyleEntry): void {
  for (const declaration of entry.declarations) { if (declaration.value !== null) style.setProperty(property, declaration.value, declaration.priority); else if (entry.fallback) style.removeProperty(property); }
}
function normalizeNodeStyle(value: WorkflowNodeStyle | null | false | undefined): Map<string, NodeStyleEntry> {
  const result = new Map<string, NodeStyleEntry>();
  const active = new Set<readonly unknown[]>();
  const stack: { value: unknown; exit?: boolean }[] = [{ value }];
  const propertyName = (key: string) => key.startsWith('--') ? key : key.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
  const put = (key: string, raw: unknown) => {
    validateEdgeStyle({ [key]: null }, true);
    const declarations: NodeStyleDeclaration[] = []; const pending: { value: unknown; exit?: boolean }[] = [{ value: raw }]; const parents = new Set<readonly unknown[]>();
    while (pending.length) {
      const next = pending.pop()!, item = next.value;
      if (Array.isArray(item)) { if (next.exit) { parents.delete(item); continue; } if (parents.has(item)) throw new TypeError('Cyclic node style value.'); parents.add(item); pending.push({ value: item, exit: true }); for (let index = item.length - 1; index >= 0; index--) pending.push({ value: item[index] }); continue; }
      if (item != null && typeof item !== 'string' && typeof item !== 'number') throw new TypeError('Invalid node style value.');
      if (typeof item === 'number' && !Number.isFinite(item)) throw new TypeError('Invalid node style value.');
      const text = item == null ? null : String(item); if (text !== null) validateEdgeStyle({ [key]: text.replace(/[\t\r\n]/g, ' ') }, true);
      const important = text?.match(/\s*!important\s*$/i); declarations.push({ value: important ? text!.slice(0, important.index).trimEnd() : text, priority: important ? 'important' : '' });
    }
    result.set(propertyName(key), { declarations, fallback: Array.isArray(raw) });
  };
  const parse = (css: string) => {
    let part = ''; let quote = ''; let escaped = false; let comment = false; let depth = 0;
    const commit = () => { const colon = part.indexOf(':'); if (colon >= 0) { const key = part.slice(0, colon).trim(), declaration = part.slice(colon + 1).trim(); if (!(typeof value === 'string' && result.get(propertyName(key))?.declarations.at(-1)?.priority === 'important' && !/\s*!important\s*$/i.test(declaration))) put(key, declaration); } part = ''; };
    for (let index = 0; index < css.length; index++) {
      const char = css[index]!, next = css[index + 1];
      if (comment) { if (char === '*' && next === '/') { comment = false; index++; } continue; }
      if (escaped) { part += char; escaped = false; continue; }
      if (char === '\\') { part += char; escaped = true; continue; }
      if (quote) { part += char; if (char === quote) quote = ''; continue; }
      if (char === '"' || char === "'") { quote = char; part += char; continue; }
      if (char === '/' && next === '*') { comment = true; index++; continue; }
      if (char === '(' || char === '[' || char === '{') depth++;
      else if (char === ')' || char === ']' || char === '}') depth--;
      if (char === ';' && depth === 0) commit(); else part += char;
    }
    if (quote || comment || escaped || depth !== 0) throw new TypeError('Invalid node style string.');
    commit();
  };
  while (stack.length) {
    const entry = stack.pop()!; const item = entry.value;
    if (Array.isArray(item)) {
      if (entry.exit) { active.delete(item); continue; }
      if (active.has(item)) throw new TypeError('Cyclic node style array.');
      active.add(item); stack.push({ value: item, exit: true });
      for (let index = item.length - 1; index >= 0; index--) stack.push({ value: item[index] });
    } else if (item == null || item === false) continue;
    else if (typeof item === 'string') parse(item);
    else if (typeof item === 'object') {
      for (const [key, raw] of Object.entries(item)) put(key, raw);
    } else throw new TypeError('Invalid node style.');
  }
  return result;
}

function validateEdgeMarker(marker: WorkflowEdgeMarker | string | null | undefined): void {
  if (marker == null) return;
  resolveWorkflowMarker(marker);
}

function validateEdgeVisualOptions(edge: Partial<WorkflowCanvasEdge>): void {
  parseHostAttributes(edge.domAttributes, 'edge');
  if (edge.layout !== undefined && typeof edge.layout !== 'boolean') throw new TypeError('Invalid edge layout option.');
  if (edge.reconnectable !== undefined && ![true, false, 'source', 'target'].includes(edge.reconnectable)) throw new TypeError('Invalid edge reconnectability.');
  validateEdgeStyle(edge.labelStyle); validateEdgeStyle(edge.labelBgStyle);
  if (edge.labelType !== undefined && (typeof edge.labelType !== 'string' || !edge.labelType.trim())) throw new TypeError('Invalid edge label type.');
  if (edge.interactionWidth !== undefined && (!Number.isFinite(edge.interactionWidth) || edge.interactionWidth < 0)) throw new TypeError('Invalid edge interaction width.');
  if (edge.labelShowBg !== undefined && typeof edge.labelShowBg !== 'boolean') throw new TypeError('Invalid edge label background.');
  if (edge.labelBgBorderRadius !== undefined && (!Number.isFinite(edge.labelBgBorderRadius) || edge.labelBgBorderRadius < 0)) throw new TypeError('Invalid edge label radius.');
  if (edge.labelBgPadding !== undefined && (!Array.isArray(edge.labelBgPadding) || edge.labelBgPadding.length !== 2 || edge.labelBgPadding.some(value => !Number.isFinite(value) || value < 0))) throw new TypeError('Invalid edge label padding.');
  if (edge.pathOptions !== undefined && (!edge.pathOptions || typeof edge.pathOptions !== 'object' || Array.isArray(edge.pathOptions) || Object.values(edge.pathOptions).some(value => value !== undefined && !Number.isFinite(value)))) throw new TypeError('Invalid edge path options.');
}

/** Mount a graph into the supplied host. The caller owns the host and its other children. */
export function createWorkflowCanvas(host: HTMLElement, initialGraph: WorkflowCanvasGraph, options: WorkflowCanvasOptions = {}): WorkflowCanvas {
  if (options.parentPolicy !== undefined && options.parentPolicy !== 'workflow' && options.parentPolicy !== 'any-node') throw new TypeError('Invalid hierarchy parent policy.');
  const hierarchyOptions = { parentPolicy: options.parentPolicy ?? 'workflow' } as const;
  const snapshotOrigin = (origin: readonly [number, number]): readonly [number, number] => { if (!Array.isArray(origin) || origin.length !== 2 || !origin.every(Number.isFinite)) throw new TypeError('Invalid node origin.'); return [origin[0], origin[1]]; };
  const snapshotExtent = (extent: readonly [readonly [number, number], readonly [number, number]] | undefined): readonly [readonly [number, number], readonly [number, number]] | undefined => {
    if (extent !== undefined && (!Array.isArray(extent) || extent.length !== 2 || extent.some(point => !Array.isArray(point) || point.length !== 2 || point.some(value => typeof value !== 'number' || Number.isNaN(value))) || extent[0][0] > extent[1][0] || extent[0][1] > extent[1][1] || extent[0].some(value => value === Infinity) || extent[1].some(value => value === -Infinity))) throw new TypeError('Invalid node extent.');
    return extent ? [[extent[0][0], extent[0][1]], [extent[1][0], extent[1][1]]] : undefined;
  };
  let defaultNodeOrigin = snapshotOrigin(options.nodeOrigin ?? [0, 0]);
  let nodeExtent = snapshotExtent(options.nodeExtent); let nodeGeometryPolicyVersion = 0;
  const snapshotControlFit = (value?: WorkflowControlsFitViewOptions): WorkflowControlsFitViewOptions | undefined => {
    if (value === undefined) return undefined;
    if (!value || typeof value !== 'object' || Array.isArray(value) || (value.includeHiddenNodes !== undefined && typeof value.includeHiddenNodes !== 'boolean') || (value.includeComputedEdgeRoutes !== undefined && typeof value.includeComputedEdgeRoutes !== 'boolean') || (value.nodes !== undefined && (!Array.isArray(value.nodes) || value.nodes.some(node => !node || typeof node.id !== 'string' || !node.id))) || [value.minZoom, value.maxZoom].some(zoom => zoom !== undefined && (!Number.isFinite(zoom) || zoom <= 0)) || (value.minZoom !== undefined && value.maxZoom !== undefined && value.minZoom > value.maxZoom)) throw new TypeError('Invalid controls fit view options.');
    if ((value.settle !== undefined && typeof value.settle !== 'boolean') || (value.duration !== undefined && (!Number.isFinite(value.duration) || value.duration < 0)) || (value.ease !== undefined && typeof value.ease !== 'function') || (value.interpolate !== undefined && value.interpolate !== 'smooth' && value.interpolate !== 'linear')) throw new TypeError('Invalid controls fit transition options.');
    const padding = value.padding;
    const validPadding = (part: unknown) => typeof part === 'number' ? Number.isFinite(part) && part >= 0 : typeof part === 'string' && /^(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?(?:px|%)$/.test(part) && Number.isFinite(parseFloat(part));
    if (padding !== undefined && (typeof padding === 'object' ? !padding || Array.isArray(padding) || Object.entries(padding).some(([key, part]) => !['top', 'right', 'bottom', 'left', 'x', 'y'].includes(key) || (part !== undefined && !validPadding(part))) : !validPadding(padding))) throw new TypeError('Invalid controls fit view padding.');
    return { ...value, ...(value.nodes ? { nodes: value.nodes.map(node => ({ id: node.id })) } : {}), ...(padding && typeof padding === 'object' ? { padding: { ...padding } } : {}) };
  };
  if (options.onControlAction !== undefined && typeof options.onControlAction !== 'function') throw new TypeError('Invalid control action listener.');
  let controlsFitViewOptions = snapshotControlFit(options.controlsFitViewOptions);
  const validateControlsPolicy = (value: Partial<WorkflowControlsPolicy> & { sourceDefaults?: boolean }) => {
    if (!value || typeof value !== 'object' || Array.isArray(value) || (value.sourceDefaults !== undefined && typeof value.sourceDefaults !== 'boolean')) throw new TypeError('Invalid controls policy.');
    const { sourceDefaults, ...rest } = value; resolveWorkflowControlsPolicy(rest, sourceDefaults ?? false);
  };
  if (options.viewerActions?.controlSlots !== undefined && typeof options.viewerActions.controlSlots !== 'boolean') throw new TypeError('Invalid control slots option.');
  validateControlsPolicy(options.controlsPolicy ?? {});
  let controlsPolicyOptions = { ...options.controlsPolicy };
  if (options.sourceSelection !== undefined && (!options.sourceSelection || typeof options.sourceSelection !== 'object' || Array.isArray(options.sourceSelection) || (options.sourceSelection.onNodesChange !== undefined && typeof options.sourceSelection.onNodesChange !== 'function') || (options.sourceSelection.onEdgesChange !== undefined && typeof options.sourceSelection.onEdgesChange !== 'function') || (options.sourceSelection.managed !== undefined && (!options.sourceSelection.managed || typeof options.sourceSelection.managed !== 'object' || Array.isArray(options.sourceSelection.managed) || [options.sourceSelection.managed.nodes,options.sourceSelection.managed.edges].some(value=>value!==undefined&&typeof value!=='boolean'))))) throw new TypeError('Invalid source selection options.');
  const validateConnectionLineAppearance = (appearance: { lineClass?: string; lineStyle?: WorkflowCanvasEdge['style']; lineContainerStyle?: WorkflowCanvasEdge['style']; lineType?: WorkflowBuiltinEdgeType | null; lineMarkerStart?: WorkflowCanvasEdge['markerStart']; lineMarkerEnd?: WorkflowCanvasEdge['markerEnd'] }) => {
    if (!appearance || typeof appearance !== 'object' || Array.isArray(appearance) || (appearance.lineClass !== undefined && (typeof appearance.lineClass !== 'string' || /[\u0000-\u001f\u007f]/.test(appearance.lineClass)))) throw new TypeError('Invalid connection line appearance.');
    validateEdgeStyle(appearance.lineStyle); validateEdgeStyle(appearance.lineContainerStyle);
    if (appearance.lineStyle && Object.keys(appearance.lineStyle).some(key => key.toLowerCase() === 'display')) throw new TypeError('Connection line display is controlled by its lifecycle.');
    if (appearance.lineType != null && !['straight','bezier','simplebezier','step','smoothstep'].includes(appearance.lineType)) throw new TypeError('Invalid connection line type.');
    validateEdgeMarker(appearance.lineMarkerStart); validateEdgeMarker(appearance.lineMarkerEnd);
  };
  validateConnectionLineAppearance(options.connection ?? {});
  const validateReconnectPolicy = (policy: { edgesReconnectable?: boolean; reconnectRadius?: number; reconnectAnchorMode?: 'legacy' | 'vue-flow'; reconnectPresentation?: 'legacy' | 'vue-flow' }) => {
    if (!policy || typeof policy !== 'object' || Array.isArray(policy) || (policy.edgesReconnectable !== undefined && typeof policy.edgesReconnectable !== 'boolean') || (policy.reconnectRadius !== undefined && (!Number.isFinite(policy.reconnectRadius) || policy.reconnectRadius < 0)) || (policy.reconnectAnchorMode !== undefined && !['legacy','vue-flow'].includes(policy.reconnectAnchorMode)) || (policy.reconnectPresentation !== undefined && !['legacy','vue-flow'].includes(policy.reconnectPresentation))) throw new TypeError('Invalid reconnect policy.');
  };
  validateReconnectPolicy(options);
  let edgesReconnectable = options.edgesReconnectable ?? true;
  let reconnectRadius = options.reconnectRadius ?? 6;
  /** Keeps a default reconnect grip clear of the port's handle, in graph units. */
  const reconnectGripDistance = 20;
  let reconnectAnchorMode = options.reconnectAnchorMode ?? 'legacy';
  let reconnectPresentation = options.reconnectPresentation ?? 'legacy';
  validateEdgeStyle(options.defaultEdgeOptions?.style);
  validateEdgeVisualOptions(options.defaultEdgeOptions ?? {});
  if (options.edgeGeometry && (options.edgeGeometry.compatibility !== 'vue-flow' || [options.edgeGeometry.curvature, options.edgeGeometry.offset, options.edgeGeometry.borderRadius, options.edgeGeometry.stepPosition].some(value => value !== undefined && !Number.isFinite(value)))) throw new TypeError('Invalid edge geometry options.');
  validateEdgeMarker(options.defaultEdgeOptions?.markerStart); validateEdgeMarker(options.defaultEdgeOptions?.markerEnd);
  if (options.defaultMarkerColor !== undefined && (typeof options.defaultMarkerColor !== 'string' || !options.defaultMarkerColor.trim())) throw new TypeError('Invalid default marker color.');
  if (options.defaultEdgeOptions !== undefined && (!options.defaultEdgeOptions || typeof options.defaultEdgeOptions !== 'object' || Array.isArray(options.defaultEdgeOptions))) throw new TypeError('Invalid default edge options.');
  if (options.snapToGrid !== undefined && typeof options.snapToGrid !== 'boolean') throw new TypeError('Invalid snap setting.');
  if (options.multiDragSnapReference !== undefined && options.multiDragSnapReference !== 'dragged' && options.multiDragSnapReference !== 'selection') throw new TypeError('Invalid multi-drag snap reference.');
  if (options.snapGrid !== undefined && (!Array.isArray(options.snapGrid) || options.snapGrid.length !== 2 || !options.snapGrid.every(value => Number.isFinite(value) && value > 0))) throw new TypeError('Invalid snap grid.');
  const canvasSnapGrid: readonly [number, number] | undefined = options.snapGrid ? [options.snapGrid[0], options.snapGrid[1]] : undefined;
  const canvasSnapToGrid = options.snapToGrid ?? !!canvasSnapGrid;
  if (options.alignment && (!Number.isFinite(options.alignment.tolerance ?? 5) || (options.alignment.tolerance ?? 5) < 0)) throw new TypeError('Invalid alignment tolerance.');
  if (options.selectionAutoPan !== undefined && (!options.selectionAutoPan || typeof options.selectionAutoPan !== 'object' || (options.selectionAutoPan.enabled !== undefined && typeof options.selectionAutoPan.enabled !== 'boolean') || (options.selectionAutoPan.speed !== undefined && (!Number.isFinite(options.selectionAutoPan.speed) || options.selectionAutoPan.speed < 0)))) throw new TypeError('Invalid selection auto-pan options.');
  if (options.nodeAutoPan !== undefined && (!options.nodeAutoPan || typeof options.nodeAutoPan !== 'object' || (options.nodeAutoPan.enabled !== undefined && typeof options.nodeAutoPan.enabled !== 'boolean') || (options.nodeAutoPan.speed !== undefined && (!Number.isFinite(options.nodeAutoPan.speed) || options.nodeAutoPan.speed < 0)))) throw new TypeError('Invalid node auto-pan options.');
  if (options.nodeAutoPan?.acceleration !== undefined && !['legacy','vue-flow'].includes(options.nodeAutoPan.acceleration)) throw new TypeError('Invalid node auto-pan acceleration.');
  if (options.connection?.touchBehavior !== undefined && !['legacy', 'vue-flow'].includes(options.connection.touchBehavior)) throw new TypeError('Invalid connection touch behavior.');
  if (options.connection?.autoPanAcceleration !== undefined && !['legacy','vue-flow'].includes(options.connection.autoPanAcceleration)) throw new TypeError('Invalid connection auto-pan acceleration.');
  let autoPanPolicy: WorkflowAutoPanPolicy = {
    node: { enabled: options.nodeAutoPan?.enabled ?? true, speed: options.nodeAutoPan?.speed ?? 8, acceleration: options.nodeAutoPan?.acceleration ?? 'legacy' },
    selection: { enabled: options.selectionAutoPan?.enabled ?? true, speed: options.selectionAutoPan?.speed ?? 15 },
    connection: { enabled: options.connection?.autoPan ?? true, speed: options.connection?.autoPanSpeed ?? 8, acceleration: options.connection?.autoPanAcceleration ?? 'legacy' },
  };
  let autoPanPolicyVersion = 0;
  if (options.findRenderOption !== undefined && typeof options.findRenderOption !== 'function') throw new TypeError('Invalid find option renderer.');
  if (options.cardIconRenderer !== undefined && typeof options.cardIconRenderer !== 'function') throw new TypeError('Invalid card icon renderer.');
  if (options.renderResizeControl !== undefined && typeof options.renderResizeControl !== 'function') throw new TypeError('Invalid resize control renderer.');
  if (options.onResizeControlError !== undefined && typeof options.onResizeControlError !== 'function') throw new TypeError('Invalid resize control error listener.');
  if (options.progressive !== undefined && (!options.progressive || typeof options.progressive.geometry?.capture !== 'function' || typeof options.progressive.geometry?.isCurrent !== 'function' || (options.progressive.priorityIds !== undefined && (!Array.isArray(options.progressive.priorityIds) || options.progressive.priorityIds.some(id => typeof id !== 'string'))) || (options.progressive.captureTimeoutMs !== undefined && (!Number.isFinite(options.progressive.captureTimeoutMs) || options.progressive.captureTimeoutMs < 0)))) throw new TypeError('Invalid progressive geometry capability.');
  if (options.cardTones !== undefined && (!options.cardTones || typeof options.cardTones !== 'object' || Array.isArray(options.cardTones) || Object.values(options.cardTones).some(tone => !tone || typeof tone !== 'object' || typeof tone.background !== 'string' || typeof tone.color !== 'string'))) throw new TypeError('Invalid card tone palette.');
  if (options.findReveal !== undefined && typeof options.findReveal !== 'function') throw new TypeError('Invalid find reveal callback.');
  if (options.routing !== undefined && (!options.routing || typeof options.routing !== 'object' || Array.isArray(options.routing) || (options.routing.requireMeasured !== undefined && typeof options.routing.requireMeasured !== 'boolean') || (options.routing.measureNodeGeometry !== undefined && typeof options.routing.measureNodeGeometry !== 'function') || (options.routing.onPrecisionAdvisory !== undefined && typeof options.routing.onPrecisionAdvisory !== 'function'))) throw new TypeError('Invalid routing options.');
  if (options.jumpMaxChips !== undefined && typeof options.jumpMaxChips !== 'number') throw new TypeError('Invalid jump chip count.');
  if (options.jumpThreshold !== undefined && (!Number.isFinite(options.jumpThreshold) || options.jumpThreshold < 0)) throw new TypeError('Invalid jump threshold.');
  if (options.hint !== undefined && typeof options.hint !== 'function') throw new TypeError('Invalid layout hint.');
  let gestureOptions: WorkflowGesturePolicyOptions = { selectionKey: 'Shift', multiSelectionKey: ['Control', 'Meta'], paneDragThreshold: 3, nodeDragThreshold: 3, ...options.gesture };
  let gesturePolicy = resolveWorkflowGesturePolicy(gestureOptions);
  let minimumZoom = options.navigation?.minZoom ?? Number.MIN_VALUE;
  let maximumZoom = options.navigation?.maxZoom ?? 2;
  let hasZoomPolicy = options.navigation?.minZoom !== undefined || options.navigation?.maxZoom !== undefined;
  if (!Number.isFinite(minimumZoom) || !Number.isFinite(maximumZoom) || minimumZoom <= 0 || maximumZoom < minimumZoom) throw new TypeError('Invalid navigation zoom bounds.');
  if (options.navigation?.wheel && !['zoom', 'pan', 'none'].includes(options.navigation.wheel)) throw new TypeError('Invalid wheel behavior.');
  const resolveNavigationGestures = (value: WorkflowNavigationGestureOptions) => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid navigation gestures.');
    for (const key of ['vueFlowGestures', 'zoomOnScroll', 'zoomOnPinch', 'panOnScroll', 'zoomOnDoubleClick', 'preventScrolling'] as const) {
      if (value[key] !== undefined && typeof value[key] !== 'boolean') throw new TypeError('Invalid navigation gestures.');
    }
    if (value.panOnScrollSpeed !== undefined && (!Number.isFinite(value.panOnScrollSpeed) || value.panOnScrollSpeed < 0)) throw new TypeError('Invalid pan speed.');
    if (value.panOnScrollMode !== undefined && !['free', 'vertical', 'horizontal'].includes(value.panOnScrollMode)) throw new TypeError('Invalid pan mode.');
    const source = value.vueFlowGestures ?? false; const wheel = options.navigation?.wheel ?? 'zoom';
    return {
      zoomOnScroll: value.zoomOnScroll ?? (source || wheel === 'zoom'),
      zoomOnPinch: value.zoomOnPinch ?? true,
      panOnScroll: value.panOnScroll ?? (!source && wheel === 'pan'),
      panOnScrollSpeed: value.panOnScrollSpeed ?? (source ? .5 : 1),
      panOnScrollMode: value.panOnScrollMode ?? 'free',
      zoomOnDoubleClick: value.zoomOnDoubleClick ?? source,
      preventScrolling: value.preventScrolling ?? true,
      source,
    };
  };
  let navigationGestureOptions: WorkflowNavigationGestureOptions = { vueFlowGestures: options.navigation?.vueFlowGestures, zoomOnScroll: options.navigation?.zoomOnScroll, zoomOnPinch: options.navigation?.zoomOnPinch, panOnScroll: options.navigation?.panOnScroll, panOnScrollSpeed: options.navigation?.panOnScrollSpeed, panOnScrollMode: options.navigation?.panOnScrollMode, zoomOnDoubleClick: options.navigation?.zoomOnDoubleClick, preventScrolling: options.navigation?.preventScrolling };
  let navigationGestures = resolveNavigationGestures(navigationGestureOptions);
  if (options.clearTraceOnPaneClick !== undefined && typeof options.clearTraceOnPaneClick !== 'boolean') throw new TypeError('Invalid pane trace clearing option.');
  if (options.onlyRenderVisibleElements !== undefined && typeof options.onlyRenderVisibleElements !== 'boolean') throw new TypeError('Invalid viewport culling option.');
  if (options.culling && (typeof options.culling.canCapture !== 'function' || typeof options.culling.revision !== 'function' || typeof options.culling.nodeBounds !== 'function' || typeof options.culling.stage !== 'function' || typeof options.culling.subscribeInvalidation !== 'function' || (options.culling.onFallback !== undefined && typeof options.culling.onFallback !== 'function') || (options.culling.edgeBounds !== undefined && typeof options.culling.edgeBounds !== 'function'))) throw new TypeError('Invalid culling capability.');
  if ([options.navigation?.topInset, options.navigation?.traceBarHeight].some(value => value !== undefined && (!Number.isFinite(value) || value < 0))) throw new TypeError('Invalid navigation overlay clearance.');
  let composition = resolveWorkflowCanvasComposition(options.composition);
  if (options.defaultHandles !== undefined && options.defaultHandles !== 'vue-flow') throw new TypeError('Invalid default handle policy.');
  const canvasNodeHandles = (node: WorkflowCanvasNode | undefined) => resolveCanvasNodeHandles(node, options.defaultHandles === 'vue-flow' && !(node?.type && options.renderers?.has('node', node.type)));
  const copyGraph = (input: WorkflowCanvasGraph): WorkflowCanvasGraph => ({
    ...input,
    nodes: input.nodes.map((node) => ({ ...node, position: { ...node.position } })),
    edges: input.edges.map((edge) => ({ ...edge })),
  });
  const validate = (input: WorkflowCanvasGraph): WorkflowCanvasGraph => {
    const value = copyGraph(input);
    const nodeIds = new Set<string>();
    const edgeIds = new Set<string>();
    for (const node of value.nodes) {
      if (!node.id || nodeIds.has(node.id)) throw new Error(`Duplicate or empty node id: '${node.id}'`);
      if (!Number.isFinite(node.position.x) || !Number.isFinite(node.position.y)) throw new Error(`Invalid position for node '${node.id}'`);
      if ([node.width, node.height, node.initialWidth, node.initialHeight].some(value => value !== undefined && (!Number.isFinite(value) || value < 0))) throw new Error(`Invalid dimensions for node '${node.id}'`);
      if (node.resizeVisible !== undefined && typeof node.resizeVisible !== 'boolean') throw new TypeError(`Invalid resize visibility for node '${node.id}'`);
      if (node.resizeAutoScale !== undefined && typeof node.resizeAutoScale !== 'boolean') throw new TypeError(`Invalid resize auto scale for node '${node.id}'`);
      if (node.resizeControls !== undefined) {
        const config = node.resizeControls;
        if (!config || typeof config !== 'object' || Array.isArray(config) || (config.handles !== undefined && (!Array.isArray(config.handles) || config.handles.some(value => !['n','ne','e','se','s','sw','w','nw'].includes(value)))) || (config.lines !== undefined && (!Array.isArray(config.lines) || config.lines.some(value => !['n','e','s','w'].includes(value))))) throw new TypeError(`Invalid resize controls for node '${node.id}'`);
      }
      if (node.resizeAppearance !== undefined) {
        const appearance = node.resizeAppearance;
        if (!appearance || typeof appearance !== 'object' || Array.isArray(appearance) || (appearance.color !== undefined && (typeof appearance.color !== 'string' || !appearance.color.trim())) || [appearance.handleClassName, appearance.lineClassName].some(value => value !== undefined && (typeof value !== 'string' || /[\u0000-\u001f\u007f]/.test(value)))) throw new TypeError(`Invalid resize appearance for node '${node.id}'`);
        normalizeNodeStyle(appearance.handleStyle); normalizeNodeStyle(appearance.lineStyle);
        if (appearance.positions !== undefined) {
          if (!appearance.positions || typeof appearance.positions !== 'object' || Array.isArray(appearance.positions)) throw new TypeError(`Invalid resize appearance for node '${node.id}'.`);
          for (const [position, entry] of Object.entries(appearance.positions)) {
            if (!['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'line-n', 'line-e', 'line-s', 'line-w'].includes(position) || (entry !== undefined && (!entry || typeof entry !== 'object' || (entry.className !== undefined && (typeof entry.className !== 'string' || /[\u0000-\u001f\u007f]/.test(entry.className)))))) throw new TypeError(`Invalid resize appearance for node '${node.id}'.`);
            normalizeNodeStyle(entry?.style);
          }
        }
      }
      if (node.ariaRole !== undefined && typeof node.ariaRole !== 'string') throw new TypeError(`Invalid ARIA role for node '${node.id}'`);
      parseHostAttributes(node.domAttributes, 'node');
      if ([node.sourcePosition, node.targetPosition].some(side => side !== undefined && !['top', 'right', 'bottom', 'left'].includes(side))) throw new TypeError(`Invalid default handle side for node '${node.id}'.`);
      const handles = new Set<string>();
      for (const handle of canvasNodeHandles(node)) {
        const key = JSON.stringify([handle.kind, handle.id]);
        if ((handle.id !== null && (typeof handle.id !== 'string' || !handle.id)) || !['source', 'target'].includes(handle.kind) || !['top', 'right', 'bottom', 'left'].includes(handle.side) || handles.has(key) || (handle.position && (!Number.isFinite(handle.position.x) || !Number.isFinite(handle.position.y)))) throw new TypeError(`Invalid or duplicate handle on node '${node.id}'.`);
        handles.add(key);
      }
      normalizeNodeStyle(node.style); nodeIds.add(node.id);
    }
    for (const edge of value.edges) {
      validateEdgeStyle(edge.style); validateEdgeVisualOptions(edge); validateEdgeMarker(edge.markerStart); validateEdgeMarker(edge.markerEnd);
      if (!edge.id || edgeIds.has(edge.id)) throw new Error(`Duplicate or empty edge id: '${edge.id}'`);
      if (edge.controlPoints && (!Array.isArray(edge.controlPoints) || edge.controlPoints.some((point) => !Number.isFinite(point?.x) || !Number.isFinite(point?.y)))) throw new TypeError(`Invalid control point on edge '${edge.id}'.`);
      if (!edge.source || !edge.target) throw new Error(`Workflow edge '${edge.id}' has an invalid endpoint.`);
      edgeIds.add(edge.id);
    }
    return value;
  };
  const initial = validate(initialGraph);
  const measurementSource = Symbol('workflow canvas measurement');
  let defaultMarkerColor = options.defaultMarkerColor;
  let defaultEdgeOptions = options.defaultEdgeOptions ? snapshotWorkflowEventData(options.defaultEdgeOptions) : undefined;
  const debugOptions = options.debug ? { ...options.debug } : undefined;
  if (debugOptions && (typeof debugOptions.sink !== 'function' || (debugOptions.enabled !== undefined && typeof debugOptions.enabled !== 'boolean') || (debugOptions.includePayload !== undefined && typeof debugOptions.includePayload !== 'boolean') || (debugOptions.includeHighFrequency !== undefined && typeof debugOptions.includeHighFrequency !== 'boolean') || (debugOptions.sanitize !== undefined && typeof debugOptions.sanitize !== 'function'))) throw new TypeError('Invalid canvas debug sink or options.');
  let debugObserver: ReturnType<typeof createWorkflowDebugObserver> | undefined;
  const interaction = createWorkflowInteractionState({ ...(options.elementsSelectable === undefined ? {} : { elementsSelectable: options.elementsSelectable }), ...options.interaction });
  const graphState = createGraphState({ nodes: [...initial.nodes], edges: [...initial.edges] }, { ...options, get elementsSelectable() { return interaction.get().elementsSelectable; }, defaultEdgeDeletable: () => defaultEdgeOptions?.deletable, validate: (snapshot) => { validate(snapshot as unknown as WorkflowCanvasGraph); } });
  const readLayoutSnapshot = graphState.getSnapshot; const readLayoutRevision = graphState.getRevision!;
  const sourceSelectionOptions = options.sourceSelection ? {...options.sourceSelection,managed:{nodes:options.sourceSelection.managed?.nodes ?? true,edges:options.sourceSelection.managed?.edges ?? true}} : undefined;
  const sourceSelection = sourceSelectionOptions ? createWorkflowSourceSelectionPolicy(graphState,sourceSelectionOptions) : undefined;
  const sourceSelectionEdges = sourceSelection ? createWorkflowSelectionEdgeIndex(initial.edges) : undefined;
  let sourceSpatialDirty = true;
  let sourceSpatialIndex: ReturnType<typeof createWorkflowControlOccluderIndex> | undefined;
  let sourceSpatialNodes = new Map<string, WorkflowCanvasNode>();
  const stopSourceSelectionIndex = sourceSelectionEdges ? graphState.subscribeChanges(event => {
    for (const edge of event.edges.removed) sourceSelectionEdges.remove(edge.id);
    for (const edge of event.edges.added) sourceSelectionEdges.upsert(edge);
    for (const {after} of event.edges.updated) sourceSelectionEdges.upsert(after);
    if (event.nodes.added.length || event.nodes.removed.length || event.nodes.updated.some(({before,after}) => { const {selected:_before,...oldNode}=before;const {selected:_after,...newNode}=after;return !equivalentSelection(oldNode,newNode); })) sourceSpatialDirty=true;
  }) : undefined;
  const effectiveEdge = (edge: WorkflowCanvasEdge): WorkflowCanvasEdge => defaultEdgeOptions ? { ...defaultEdgeOptions, ...edge, ...(edge.layout === undefined && defaultEdgeOptions.layout !== undefined ? { layout: defaultEdgeOptions.layout } : {}), ...(edge.labelShowBg === undefined && defaultEdgeOptions.labelShowBg !== undefined ? { labelShowBg: defaultEdgeOptions.labelShowBg } : {}) } : edge;
  const canReconnectEdge = (edge: WorkflowCanvasEdge, endpoint?: 'source' | 'target'): boolean => { const value = effectiveEdge(edge).reconnectable ?? edgesReconnectable; return (reconnectPresentation !== 'vue-flow' || connectionListeners.size > 0) && (value === true || (typeof value === 'string' && (endpoint === undefined || value === endpoint))); };
  const canSelect = (item: { selectable?: boolean; source?: string }) => item.selectable ?? (item.source !== undefined ? defaultEdgeOptions?.selectable : undefined) ?? interaction.get().elementsSelectable;
  const canDrag = (node: WorkflowCanvasNode) => node.draggable ?? interaction.get().nodesDraggable;
  const canConnect = (node: WorkflowCanvasNode) => node.connectable ?? interaction.get().nodesConnectable;
  const handleDisabled = (node: WorkflowCanvasNode, handle: WorkflowCanvasHandle) => !canConnect(node) || handle.connectable === false || (handle.canStart === false && handle.canEnd === false);
  const lifecycle = createWorkflowLifecycle();
  const measurementLedger = createWorkflowMeasurementLedger();
  let measurementLedgerSynchronized = false;
  if (options.onDiagnostic) lifecycle.subscribe((event) => { if (event.type === 'error') options.onDiagnostic!(event.diagnostic); });
  // The lifecycle exists before canvas.on and may emit diagnostics during initial render.
  const stopEarlyDebug = debugOptions?.enabled ? lifecycle.subscribe(event => {
    if (event.type !== 'error') return;
    const payload = { type: 'error' as const, diagnostic: event.diagnostic };
    if (debugOptions.sanitize) debugOptions.sink('error', debugOptions.sanitize('error', payload));
    else if (debugOptions.includePayload) debugOptions.sink('error', payload);
    else debugOptions.sink('error');
  }) : undefined;

  let graph: WorkflowCanvasGraph = graphState.getSnapshot();
  let graphStateRevision = graphState.getRevision?.();
  let graphHasSafeSnapshots = graphState.canSkipSnapshotRead?.() === true;
  const traceRevision = graphState.getRevision!; const canTraceSnapshot = graphState.canSkipSnapshotRead!;
  const traceCanvas = (nodes: readonly WorkflowCanvasNode[], edges: readonly WorkflowCanvasEdge[], id: string, options: TraceOptions) => {
    const safe = graphHasSafeSnapshots && graphStateRevision !== undefined && traceRevision() === graphStateRevision && canTraceSnapshot() && !['id', 'source', 'target'].some(key => Object.getOwnPropertyDescriptor(Object.prototype, key));
    return (safe ? traceNodesFromSafeSnapshot : traceNodes)(nodes, edges, id, options);
  };
  const elements = new Map<string, HTMLElement>();
  const nodeElementIds = new WeakMap<Element, string>();
  const edgeElementIds = new WeakMap<Element, string>();
  const mountingEdgeElements = new WeakSet<Element>();
  const mountingEdgeLabels = new WeakSet<Element>();
  const handleElementNodeIds = new WeakMap<Element, string>();
  const measuredNodeSizes = new Map<string, { width: number; height: number }>();
  const initialDimensionsReleased = new Set<string>();
  const initialDimensionStyles = new Map<string, { element: HTMLElement; width?: string; height?: string; baseWidth: string; baseHeight: string; baseMinWidth: string; baseMinHeight: string }>();
  const pendingInitialDimensionReleases = new Set<string>();
  let initialDimensionReleaseScheduled = false;
  const initialWidth = (node: WorkflowCanvasNode) => initialDimensionsReleased.has(node.id) ? undefined : node.initialWidth;
  const initialHeight = (node: WorkflowCanvasNode) => initialDimensionsReleased.has(node.id) ? undefined : node.initialHeight;
  let visibleNodes: readonly WorkflowCanvasNode[] = [];
  let measurementVisibleIds = new Set<string>();
  let keyboardMovementIds = new Set<string>();
  let measurementNodes = new Map<string, WorkflowCanvasNode>();
  let drawnNodes: readonly WorkflowCanvasNode[] = [];
  let drawnNodeIds = new Set<string>();
  let visibleEdges: readonly WorkflowCanvasEdge[] = [];
  let visibleEdgesRevision = 0;
  const visibleIncidentEdges = createWorkflowIncidentEdgeReader({ readEdges: () => visibleEdges, revision: () => visibleEdgesRevision, canCache: () => true });
  let absoluteRects = new Map<string, WorkflowHierarchyRect>();
  let hierarchyDiagnostics: { id: string; reason: string }[] = [];
  const canvasHierarchy = (items: readonly WorkflowCanvasNode[], edges: readonly WorkflowCanvasEdge[] = []) => {
    const result = resolveWorkflowHierarchy(items, edges, hierarchyOptions);
    if (!nodeExtent) return result;
    const byId = new Map(items.map(node => [node.id, node])); const done = new Set<string>();
    const original = new Map([...result.rects].map(([id, rect]) => [id, { ...rect }]));
    const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);
    for (const item of items) {
      const chain: WorkflowCanvasNode[] = []; let current: WorkflowCanvasNode | undefined = item;
      while (current && !done.has(current.id) && original.has(current.id)) { chain.push(current); current = current.parentId ? byId.get(current.parentId) : undefined; }
      for (let index = chain.length - 1; index >= 0; index--) {
        const node = chain[index]!; const rect = original.get(node.id)!; const originalParent = node.parentId ? original.get(node.parentId) : undefined; const parent = node.parentId ? result.rects.get(node.parentId) : undefined;
        let x = rect.x + (parent && originalParent ? parent.x - originalParent.x : 0); let y = rect.y + (parent && originalParent ? parent.y - originalParent.y : 0);
        if (node.parentId || !Array.isArray(node.extent)) { x = clamp(x, nodeExtent[0][0], nodeExtent[1][0] - rect.width); y = clamp(y, nodeExtent[0][1], nodeExtent[1][1] - rect.height); }
        if (node.extent === 'parent' && parent) { x = clamp(x, parent.x, parent.x + parent.width - rect.width); y = clamp(y, parent.y, parent.y + parent.height - rect.height); }
        result.rects.set(node.id, { ...rect, x, y }); done.add(node.id);
      }
    }
    return result;
  };
  const visualGeometryNodes = (items: readonly WorkflowCanvasNode[]): WorkflowCanvasNode[] => {
    if (!nodeExtent && !items.some(node => Array.isArray(node.extent))) return [...items];
    const rects = canvasHierarchy(items).rects;
    return items.map(node => { const rect = rects.get(node.id); if (!rect) return node; const parent = node.parentId ? rects.get(node.parentId) : undefined; const origin = node.origin ?? defaultNodeOrigin; return { ...node, position: { x: rect.x - (parent?.x ?? 0) + origin[0] * rect.width, y: rect.y - (parent?.y ?? 0) + origin[1] * rect.height } }; });
  };
  // Decision 8 (i-b): a drag commit derives each anchor from the rendered box (left + origin × size). When that exact
  // anchor comes back (managed or through a controlled host), convert it with the same size so it renders the shown state,
  // even if the element was reverted meanwhile; any other position drops the entry.
  const committedAnchorSizes = new Map<string, { x: number; y: number; width: number; height: number }>();
  const anchorSize = (node: WorkflowCanvasNode) => { const entry = committedAnchorSizes.get(node.id); if (!entry) return undefined; if (entry.x === node.position.x && entry.y === node.position.y) return entry; committedAnchorSizes.delete(node.id); return undefined; };
  const resolveCanvasVisibility = (snapshot: WorkflowCanvasGraph, includeRawEdges = false, includeEdges = true) => {
    const geometry = snapshot.nodes.map((node) => ({ ...node, origin: node.origin ?? defaultNodeOrigin, width: anchorSize(node)?.width || elements.get(node.id)?.offsetWidth || (node.width ?? initialWidth(node) ?? 240), height: anchorSize(node)?.height || elements.get(node.id)?.offsetHeight || (node.height ?? initialHeight(node) ?? 48), ...(node.hidden && node.group ? { group: { ...node.group, expanded: false } } : {}) }));
    const hierarchy = canvasHierarchy(geometry, includeEdges ? snapshot.edges : []);
    const visibleIds = new Set(hierarchy.visibleNodes.filter(node => !node.hidden).map(node => node.id));
    const original = new Map(snapshot.nodes.map(node => [node.id, node]));
    const visible = hierarchy.visibleNodes.filter(node => visibleIds.has(node.id)).map(node => original.get(node.id)!);
    const effectiveEdges = hierarchy.visibleEdges.map(effectiveEdge);
    const visibleEffectiveEdges = effectiveEdges.filter(edge => !edge.hidden && visibleIds.has(edge.source) && visibleIds.has(edge.target));
    const visibleEdgeIds = includeRawEdges ? new Set(visibleEffectiveEdges.map(edge => edge.id)) : undefined;
    const edges = visibleEdgeIds ? hierarchy.visibleEdges.filter(edge => visibleEdgeIds.has(edge.id)) : [];
    return { hierarchy, visibleIds, original, visible, edges, visibleEffectiveEdges };
  };
  const updateVisibility = () => {
    // The resolver needs dimensions to apply origins even before DOM measurement.
    const logical = resolveWorkflowHierarchy(graph.nodes, graph.edges, hierarchyOptions);
    drawnNodes = logical.visibleNodes; drawnNodeIds = new Set(drawnNodes.map(node => node.id));
    const resolved = resolveCanvasVisibility(graph); const { hierarchy } = resolved;
    absoluteRects = hierarchy.rects; hierarchyDiagnostics = hierarchy.diagnostics;
    keyboardMovementIds = new Set(hierarchy.visibleNodes.map(node => node.id));
    measurementVisibleIds = resolved.visibleIds; measurementNodes = resolved.original;
    visibleNodes = resolved.visible; visibleEdges = resolved.visibleEffectiveEdges; visibleEdgesRevision++;
  };
  updateVisibility();
  const doc = host.ownerDocument;
  const canvasListenerController = new doc.defaultView!.AbortController();
  let canvasListenerScopeAlive = true;
  let cullingRendered = new Set<string>(); let cullingRenderedEdges = new Set<string>();
  const culledEdges = createWorkflowCulledEdges(doc, { onSuspend: id => cullingRenderedEdges.delete(id), onMount: id => cullingRenderedEdges.add(id) });
  const detachedCardListeners = new WeakMap<HTMLElement, EventListener>();
  const pendingCardResources = new Set<string>();
  const culledElements = createWorkflowCulledElements(doc, {
    onSuspend: element => {
      const id = element.dataset.nodeId; if (id) cullingRendered.delete(id);
      observer?.unobserve(element); for (const handle of element.querySelectorAll<HTMLElement>('[data-handle-id][data-handle-kind]')) observer?.unobserve(handle);
      if (id && element.querySelector('[data-builtin-node-card]')) {
        const listener: EventListener = () => {
          if (!canvasListenerScopeAlive) return;
          if (pendingCardResources.has(id)) return; pendingCardResources.add(id);
          queueMicrotask(() => {
            pendingCardResources.delete(id); if (destroyed || !culledElements.has(id)) return;
            try { culledElements.ensureMounted(id); invalidateCulling(); renderEdges(); }
            catch (error) { if (!destroyed) lifecycle.reportError({ code: 'CULLING_RESOURCE_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'render', elementId: id }); }
          });
        };
        detachedCardListeners.set(element, listener); element.addEventListener('load', listener, true); element.addEventListener('error', listener, true);
      }
    },
    onMount: element => {
      const id = element.dataset.nodeId; if (id) cullingRendered.add(id);
      const listener = detachedCardListeners.get(element); if (listener) { element.removeEventListener('load', listener, true); element.removeEventListener('error', listener, true); detachedCardListeners.delete(element); }
      observer?.observe(element); for (const handle of element.querySelectorAll<HTMLElement>('[data-handle-id][data-handle-kind]')) observer?.observe(handle);
    },
  });
  let scheduleCulling = () => {};
  let invalidateCulling = () => {};
  const root = doc.createElement('div');
  root.className = 'graphkit-canvas';
  // edgePresentation.reducedMotion keeps this canvas's edges still. Its own attribute: the motion context toggles and removes data-workflow-reduced-motion.
  const staticEdges = options.edgePresentation?.reducedMotion === true;
  if (staticEdges) root.setAttribute('data-workflow-static-edges', '');
  const motionPreferenceListeners = new Set<(reduced: boolean) => void>();
  let refreshMotionContext = () => {};
  let destroyMotionContext = () => {};
  const readReducedMotion = () => { refreshMotionContext(); return prefersReducedMotion(root); };
  root.tabIndex = 0;
  root.setAttribute('aria-label', composition.labels.canvas);
  Object.assign(root.style, {
    position: 'relative', width: '100%', height: '100%', overflow: 'hidden', touchAction: 'auto',
    background: 'var(--bh-diagram-canvas)', color: 'var(--bh-diagram-node-title)',
  });
  const motionStyle = doc.createElement('style');
  motionStyle.textContent = `@keyframes wf-edge-dash { to { stroke-dashoffset: -10; } }
    :where(.graphkit-canvas [data-resize-decoration="handle"]) { background: var(--bh-diagram-node-fill); border: var(--bh-border-width-default) solid var(--bh-diagram-node-border); }
    :where(.graphkit-canvas [data-resize-decoration="line"]) { border: 0 solid var(--bh-resize-color); }
    :where(.graphkit-canvas [data-resize-visual-line="n"]) { border-top-width: var(--bh-resize-divider); }
    :where(.graphkit-canvas [data-resize-visual-line="s"]) { border-bottom-width: var(--bh-resize-divider); }
    :where(.graphkit-canvas [data-resize-visual-line="w"]) { border-left-width: var(--bh-resize-divider); }
    :where(.graphkit-canvas [data-resize-visual-line="e"]) { border-right-width: var(--bh-resize-divider); }
    .graphkit-canvas [data-edge-id][data-workflow-animated="true"] { animation: wf-edge-dash var(--bh-motion-loop-spinner) var(--bh-motion-easing-linear) infinite; }
    .graphkit-canvas [data-edge-id][data-workflow-animated="true"]:where(:not([data-workflow-semantic-dash])) { stroke-dasharray: 5; }
    .graphkit-canvas [data-edge-id][data-workflow-animated="true"]:where([data-workflow-tone-animation]) { stroke-dasharray: var(--graphkit-internal-animated-tone-dash, 5); }
    .graphkit-canvas[data-edge-animation-paused="true"] [data-edge-id][data-workflow-animated="true"] { animation-play-state: paused !important; }
    .graphkit-canvas [data-group-toggle] { width:var(--bh-size-target-minimum, 1.5rem); height:var(--bh-size-target-minimum, 1.5rem); transform-origin:top left; }
    ${workflowNodeCardWrapCss}
    .graphkit-canvas { --graphkit-resize-target:var(--bh-size-target-minimum, 1.5rem); }
    @media (any-pointer: coarse) { .graphkit-canvas [data-group-toggle] { width:var(--bh-size-target-touch, 2.75rem); height:var(--bh-size-target-touch, 2.75rem); } }
    @media (any-pointer: coarse) { .graphkit-canvas { --graphkit-resize-target:var(--bh-size-target-touch, 2.75rem); } }
    .graphkit-canvas [data-handle-default][data-connection-from], .graphkit-canvas [data-handle-default][data-connection-valid="true"] { outline: var(--bh-border-width-focused) solid var(--bh-color-border-success); }
    .graphkit-canvas [data-handle-default][data-connection-valid="false"] { outline: var(--bh-border-width-focused) solid var(--bh-color-border-danger); }
    .graphkit-canvas [data-selection-overlay]:focus-visible { outline: var(--bh-border-width-focused) solid var(--bh-color-border-focus); outline-offset: var(--bh-state-focus-offset); }
    @media (forced-colors: active) {
      .graphkit-canvas [data-workflow-scene] > [data-node-id][aria-selected="true"] { outline: 2px solid Highlight; }
      .graphkit-canvas [data-workflow-scene] > [data-node-id][data-previewed="true"]:not([aria-selected="true"]) { outline: 2px dashed Highlight; }
      .graphkit-canvas [data-workflow-forced-edge], .graphkit-canvas [data-workflow-forced-marker] > path { stroke: CanvasText !important; }
      .graphkit-canvas [data-workflow-forced-edge="selected"], .graphkit-canvas [data-workflow-forced-marker="selected"] > path { stroke: Highlight !important; }
      .graphkit-canvas [data-edge-focus] { stroke: Highlight !important; }
      .graphkit-canvas [data-workflow-forced-marker] > path:not([fill="none"]) { fill: CanvasText !important; }
      .graphkit-canvas [data-workflow-forced-marker="selected"] > path:not([fill="none"]) { fill: Highlight !important; }
    }
    .graphkit-canvas [data-workflow-jump-flashed="true"] { outline: var(--bh-border-width-focused) solid var(--bh-color-border-focus) !important; outline-offset: var(--bh-state-focus-offset) !important; }
    .bh-motion-reduced .graphkit-canvas [data-edge-id], .graphkit-canvas.bh-motion-reduced [data-edge-id], .graphkit-canvas[data-workflow-reduced-motion] [data-edge-id], .graphkit-canvas[data-workflow-static-edges] [data-edge-id] { animation: none !important; transition: none !important; }
    @media (prefers-reduced-motion: reduce) { .graphkit-canvas [data-edge-id] { animation: none !important; transition: none !important; } }`;
  motionStyle.textContent += workflowDefaultLookCss + workflowContrastStyles;
  root.append(motionStyle);
  let edgeAnimationPaused = false;
  let updateEdgeAnimationControl = () => {};
  const appliedEdgeStyle = new Map<string, string[]>();
  let selectionOverlayActive = false;
  let selectionOverlayPending: { nodes: ReadonlySet<string>; edges: ReadonlySet<string> } | undefined;
  let selectionOverlay: HTMLElement | undefined;
  let selectionBoundsIndex: ReturnType<typeof createWorkflowSelectionBoundsIndex> | undefined;
  let selectionChildren = new Map<string, string[]>();
  const scene = doc.createElement('div');
  scene.dataset.workflowScene = '';
  scene.setAttribute('role', 'listbox');
  scene.setAttribute('aria-multiselectable', 'true');
  scene.setAttribute('aria-label', composition.labels.nodes);
  Object.assign(scene.style, { position: 'absolute', inset: '0', transformOrigin: '0 0', touchAction: 'none' });
  const svg = doc.createElementNS(svgNamespace, 'svg');
  svg.setAttribute('role', 'group');
  svg.setAttribute('aria-label', composition.labels.connections);
  Object.assign(svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' });
  const defs = doc.createElementNS(svgNamespace, 'defs');
  const marker = doc.createElementNS(svgNamespace, 'marker');
  const markerId = `graphkit-arrow-${++canvasSequence}`;
  if (options.accessibility?.autoPanOnNodeFocus !== undefined && typeof options.accessibility.autoPanOnNodeFocus !== 'boolean') throw new TypeError('Invalid focus auto-pan setting.');
  let accessibility: WorkflowCanvasAccessibilityOptions = { nodesFocusable: true, edgesFocusable: true, disableKeyboardA11y: false, autoPanOnNodeFocus: true, keyboardMode: 'beehexa', ...options.accessibility, ariaLabelConfig: { ...options.accessibility?.ariaLabelConfig } };
  const nodeDescription = doc.createElement('span'); const edgeDescription = doc.createElement('span'); const movementAnnouncement = doc.createElement('span');
  movementAnnouncement.setAttribute('aria-live', 'assertive'); movementAnnouncement.setAttribute('aria-atomic', 'true');
  nodeDescription.id = `${markerId}-node-description`; edgeDescription.id = `${markerId}-edge-description`;
  for (const element of [nodeDescription, edgeDescription, movementAnnouncement]) Object.assign(element.style, { position: 'absolute', width: '1px', height: '1px', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap' });
  root.append(nodeDescription, edgeDescription, movementAnnouncement);
  const updateAccessibilityDescriptions = () => {
    nodeDescription.textContent = accessibility.ariaLabelConfig?.['node.a11yDescription.keyboardDisabled'] ?? accessibility.ariaLabelConfig?.['node.a11yDescription.default'] ?? 'Press space to select a node.';
    if (accessibility.disableKeyboardA11y) { movementAnnouncement.remove(); movementAnnouncement.textContent = ''; } else if (!movementAnnouncement.isConnected) root.append(movementAnnouncement);
    edgeDescription.textContent = accessibility.ariaLabelConfig?.['edge.a11yDescription.default'] ?? 'Press enter or space to select a connection.';
  };
  const syncNodeDescription = (node: WorkflowCanvasNode, element: HTMLElement) => {
    const custom = accessibility.ariaLabelConfig?.['node.a11yDescription.keyboardDisabled'] !== undefined || accessibility.ariaLabelConfig?.['node.a11yDescription.default'] !== undefined;
    if (accessibility.disableKeyboardA11y || (!canSelect(node) && !custom)) element.removeAttribute('aria-describedby');
    else element.setAttribute('aria-describedby', nodeDescription.id);
  };
  updateAccessibilityDescriptions();
  const nodeFocusable = (node: WorkflowCanvasNode) => node.focusable ?? accessibility.nodesFocusable ?? true;
  const edgeFocusable = (edge: WorkflowCanvasEdge) => edge.focusable ?? accessibility.edgesFocusable ?? true;
  const announceMovement = (id: string, direction: string) => {
    if (accessibility.disableKeyboardA11y) return;
    const position = absoluteRects.get(id); if (!position) return;
    const value = { direction, x: Math.trunc(position.x), y: Math.trunc(position.y) };
    movementAnnouncement.textContent = accessibility.ariaLabelConfig?.['node.a11yDescription.ariaLiveMessage']?.(value) ?? `Moved selected node ${direction}. New position, x: ${value.x}, y: ${value.y}`;
  };


  // Default arrowheads follow the Beehexa `flow.edge.marker` token ({space.200}) in graph units. A consumer overrides
  // it with `--bh-flow-edge-marker` on the canvas or with an explicit marker. The viewBox includes the default shape's
  // 1-unit stroke, so the painted head is exactly the token size. 16 is the token's published pixel value.
  const defaultMarkerViewBox = '-0.5 -0.5 11 11';
  const defaultMarkerTokenPixels = 16;
  // The browser resolves the token (calc, em, rem, var chains) through a hidden probe's computed width.
  let markerTokenProbe: HTMLElement | undefined;
  const resolveDefaultMarkerSize = () => {
    const view = doc.defaultView; if (!view || !root.isConnected) return defaultMarkerTokenPixels;
    if (!markerTokenProbe) {
      markerTokenProbe = doc.createElement('span'); markerTokenProbe.setAttribute('aria-hidden', 'true'); markerTokenProbe.dataset.workflowMarkerTokenProbe = '';
      markerTokenProbe.style.cssText = `position:absolute;visibility:hidden;pointer-events:none;width:var(--bh-flow-edge-marker, ${defaultMarkerTokenPixels}px);height:0;overflow:hidden`;
      root.append(markerTokenProbe);
      // The probe's width is the token, so a ResizeObserver reports any runtime change of the resolved length
      // (custom property, root font size, theme class) without polling; the next route applies it to every head.
      const Observer = view.ResizeObserver;
      if (Observer) {
        const tokenObserver = new Observer(() => { if (!destroyed && resolveDefaultMarkerSize() !== defaultMarkerSize) scheduleRoute(); });
        tokenObserver.observe(markerTokenProbe); canvasListenerController.signal.addEventListener('abort', () => tokenObserver.disconnect(), { once: true });
      }
    }
    const size = Number.parseFloat(view.getComputedStyle(markerTokenProbe).width);
    return Number.isFinite(size) && size > 0 ? size : defaultMarkerTokenPixels;
  };
  let defaultMarkerSize = defaultMarkerTokenPixels;
  const defaultSizedMarkers = new Set<SVGMarkerElement>();
  const applyDefaultMarkerSize = (element: SVGMarkerElement) => {
    defaultSizedMarkers.add(element);
    element.setAttribute('markerUnits', 'userSpaceOnUse'); element.setAttribute('markerWidth', String(defaultMarkerSize)); element.setAttribute('markerHeight', String(defaultMarkerSize));
  };
  marker.setAttribute('id', markerId);
  marker.setAttribute('viewBox', defaultMarkerViewBox);
  marker.setAttribute('refX', '9');
  marker.setAttribute('refY', '5');
  applyDefaultMarkerSize(marker);
  marker.setAttribute('orient', 'auto');
  const arrow = doc.createElementNS(svgNamespace, 'path');
  arrow.setAttribute('d', 'M 0 0 L 10 5 L 0 10 z');
  arrow.setAttribute('fill', workflowDefaultEdgeInk);
  marker.append(arrow);
  defs.append(marker);
  const failureMarker = marker.cloneNode(true) as SVGMarkerElement;
  const failureMarkerId = `${markerId}-failure`;
  failureMarker.id = failureMarkerId;
  failureMarker.querySelector('path')?.setAttribute('fill', 'var(--bh-color-text-danger)');
  defs.append(failureMarker);
  svg.append(defs);
  const semanticMarkers = new Map<string, { start: SVGMarkerElement; end: SVGMarkerElement }>();
  const failureMarks = new Map<string, SVGGElement>();
  const markerGeometry = (element: SVGMarkerElement, shape: Element, side: 'start' | 'end', kind: 'open' | 'closed' | 'diamond', explicit: boolean) => {
    element.setAttribute('viewBox', explicit ? '-10 -10 20 20' : defaultMarkerViewBox);
    element.setAttribute('refX', explicit ? '0' : side === 'start' ? '1' : '9');
    element.setAttribute('refY', explicit ? '0' : '5');
    if (explicit) {
      shape.setAttribute('d', kind === 'open' ? 'M -5 -4 L 0 0 L -5 4' : 'M -5 -4 L 0 0 L -5 4 L -5 -4');
      shape.setAttribute('stroke-linecap', 'round'); shape.setAttribute('stroke-linejoin', 'round');
    } else {
      shape.setAttribute('d', kind === 'open' ? 'M 1 1 L 9 5 L 1 9' : kind === 'closed' ? 'M 0 0 L 10 5 L 0 10 z' : 'M 1 5 L 5 1 L 9 5 L 5 9 z');
      shape.removeAttribute('stroke-linecap'); shape.removeAttribute('stroke-linejoin');
    }
  };
  let semanticMarkerSequence = 0;
  const markersFor = (id: string) => {
    let existing = semanticMarkers.get(id);
    if (existing) return existing;
    const create = (suffix: string) => {
      const item = doc.createElementNS(svgNamespace, 'marker'); item.id = `${markerId}-semantic-${++semanticMarkerSequence}-${suffix}`;
      item.setAttribute('viewBox', defaultMarkerViewBox); item.setAttribute('refX', suffix === 'start' ? '1' : '9'); item.setAttribute('refY', '5');
      applyDefaultMarkerSize(item); item.setAttribute('orient', 'auto');
      item.append(doc.createElementNS(svgNamespace, 'path')); defs.append(item); return item;
    };
    existing = { start: create('start'), end: create('end') }; semanticMarkers.set(id, existing); return existing;
  };
  const alignmentGuides = new Map<'x' | 'y', SVGLineElement>();
  const clearAlignmentGuides = () => { for (const line of alignmentGuides.values()) line.remove(); alignmentGuides.clear(); };
  const showAlignmentGuides = (guides: WorkflowAlignment) => {
    for (const axis of ['x', 'y'] as const) {
      const guide = guides[axis]; let line = alignmentGuides.get(axis);
      if (!guide) { line?.remove(); alignmentGuides.delete(axis); continue; }
      if (!line) {
        line = doc.createElementNS(svgNamespace, 'line'); line.dataset.alignmentGuide = axis; line.setAttribute('aria-hidden', 'true');
        line.setAttribute('stroke', 'var(--bh-color-border-focus)'); line.setAttribute('stroke-width', '1'); line.setAttribute('stroke-dasharray', '4 3');
        alignmentGuides.set(axis, line); svg.append(line);
      }
      line.setAttribute('x1', String(axis === 'x' ? guide.coordinate : guide.from));
      line.setAttribute('x2', String(axis === 'x' ? guide.coordinate : guide.to));
      line.setAttribute('y1', String(axis === 'y' ? guide.coordinate : guide.from));
      line.setAttribute('y2', String(axis === 'y' ? guide.coordinate : guide.to));
    }
  };
  scene.append(svg);
  const controlOwners = new WeakMap<Element, string>();
  const controlsOverlay = createWorkflowControlsOverlay(scene, { controlOwners, focusFallback: id => elements.get(id) ?? root });
  let resyncResizeControls = () => {};
  const resizeSizingProbe = doc.createElement('div'); resizeSizingProbe.dataset.resizeSizingProbe = ''; Object.assign(resizeSizingProbe.style, { position: 'absolute', width: 'var(--graphkit-resize-target)', height: '1px', padding: '0', border: '0', visibility: 'hidden', pointerEvents: 'none' }); root.append(resizeSizingProbe);
  let resizeSizingObserver: ResizeObserver | undefined;
  let cleanupResizeMedia = () => {};
  let resizeStackingRanks = new Map<string, number>();
  const resizeStackingRank = (id: string) => resizeStackingRanks.get(id) ?? 2147483645;
  let groupStackingRanks = new Map<string, number>();
  const groupStackingRank = (id: string) => groupStackingRanks.get(id) ?? 2147483646;
  const controlOcclusion = createWorkflowControlOcclusion(scene, { focusFallback: id => elements.get(id) ?? root });
  const clippedControls = new Set<string>();
  const toggleInsets = new Map<string, { x: number; y: number }>();
  const controlKey = (id: string, key: string) => JSON.stringify([id, key]);
  const removeControlClips = (id: string) => { controlOcclusion.cancelOwnerPointers(id); for (const name of ['group', 'n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw', 'line-n', 'line-e', 'line-s', 'line-w']) { const key = controlKey(id, name); if (clippedControls.delete(key)) controlOcclusion.remove(key); } toggleInsets.delete(id); };
  const hostOverlays = new Set<{ destroy(): void; getStackingLevels(): number[]; applyStackingRanks(ranks: ReadonlyMap<number, number>): void; getVisibleElements(): HTMLElement[] }>();
  const resizeControls = new Map<string, HTMLElement>();
  const resizeLines = new Map<string, Map<WorkflowResizeHandle, HTMLElement>>();
  const resizeAppearances = new Map<string, WorkflowResizeAppearance | undefined>();
  type ResizeSlot = { control: WorkflowResizeControlPosition; variant: 'handle' | 'line'; direction: WorkflowResizeHandle; container: HTMLElement; instance?: WorkflowResizeControlRenderInstance; failed: boolean; delivered?: string };
  const resizeSlots = new Map<string, { slots: ResizeSlot[]; disposed: boolean }>();
  // Never throws: a failing host renderer or listener must not interrupt node bookkeeping.
  const reportResizeControl = (id: string, slot: ResizeSlot, phase: WorkflowResizeControlError['phase'], error: unknown) => {
    const failure: WorkflowResizeControlError = Object.freeze({ kind: 'resize-control', type: slot.control, id, phase, error, failed: slot.failed });
    try { if (options.onResizeControlError) { options.onResizeControlError(failure); return; } } catch { /* fall through to the lifecycle diagnostic */ }
    try { lifecycle.reportError({ code: 'RESIZE_CONTROL_RENDERER_FAILED', message: `Resize control ${slot.control} of node '${id}' failed to ${phase}: ${error instanceof Error ? error.message : String(error)}`, stage: 'render', elementId: id }); } catch { /* lifecycle already disposed */ }
  };
  const disposeResizeSlot = (id: string, slot: ResizeSlot) => {
    const instance = slot.instance; slot.instance = undefined;
    try { instance?.dispose?.(); } catch (error) { reportResizeControl(id, slot, 'dispose', error); } finally { slot.container.replaceChildren(); const owner = slot.container.parentElement; if (owner) delete owner.dataset.resizeContent; }
  };
  const disposeResizeSlots = (id: string) => { const set = resizeSlots.get(id); if (!set) return; resizeSlots.delete(id); set.disposed = true; for (const slot of set.slots) disposeResizeSlot(id, slot); };
  const groupToggles = new Map<string, HTMLButtonElement>();
  // Decision 5: a scheduled route frame sizes toggle reserves itself, so its own toggle writes never schedule another frame.
  let inRoutePass = false;
  const routeFrameEndWaiters = new Set<(failure?: { error: unknown }) => void>();
  const controlBounds = (id: string) => { const rect = absoluteRects.get(id); return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : { x: 0, y: 0, width: 0, height: 0 }; };
  const background = createWorkflowCanvasBackground(doc, composition.background, options.backgroundRenderers);
  root.append(background.element, scene);
  // D9: pane <-> client affine map composed by the browser (ancestor transforms, CSS zoom,
  // scroll, shadow hosts). Three zero-size probes; read only on input, inside the layout the handler already forces.
  const paneProbeSpan = 1024;
  const paneProbeHost = doc.createElement('div'); paneProbeHost.dataset.workflowPaneProbe = ''; paneProbeHost.setAttribute('aria-hidden', 'true');
  Object.assign(paneProbeHost.style, { position: 'absolute', left: '0', top: '0', width: '0', height: '0', overflow: 'visible', pointerEvents: 'none', visibility: 'hidden' });
  const paneProbes = [[0, 0], [paneProbeSpan, 0], [0, paneProbeSpan]].map(([x, y]) => { const probe = doc.createElement('div'); Object.assign(probe.style, { position: 'absolute', left: `${x}px`, top: `${y}px`, width: '0', height: '0' }); paneProbeHost.append(probe); return probe; });
  root.append(paneProbeHost);
  type PaneMap = ((x: number, y: number) => Point) & { delta(dx: number, dy: number): Point; toClient(x: number, y: number): Point; linear: { a: number; b: number; c: number; d: number } };
  const paneMapper = (): PaneMap | undefined => {
    const [o, u, v] = paneProbes.map(probe => probe.getBoundingClientRect()) as [DOMRect, DOMRect, DOMRect];
    const a = (u.left - o.left) / paneProbeSpan, b = (u.top - o.top) / paneProbeSpan, c = (v.left - o.left) / paneProbeSpan, d = (v.top - o.top) / paneProbeSpan;
    const det = a * d - b * c;
    if (Math.abs(det) > 1e-9 && [a, b, c, d, o.left, o.top].every(Number.isFinite)) {
      // Axis-aligned maps divide directly (same inverse, fewer roundings: an identity map is exact).
      const delta = b === 0 && c === 0 ? (dx: number, dy: number): Point => ({ x: dx / a, y: dy / d }) : (dx: number, dy: number): Point => ({ x: (d * dx - c * dy) / det, y: (a * dy - b * dx) / det });
      return Object.assign((x: number, y: number) => delta(x - o.left, y - o.top), { delta, toClient: (x: number, y: number): Point => ({ x: o.left + a * x + c * y, y: o.top + b * x + d * y }), linear: { a, b, c, d } });
    }
    // Rendered (the browser reports a box, even a collapsed one) but singular: ignore the input. No layout engine
    // (jsdom reports no client rects) keeps the legacy rectangle formula, so offset mocks cannot fake a singular map.
    if (root.getClientRects().length > 0) return undefined;
    const rect = root.getBoundingClientRect(); return Object.assign((x: number, y: number) => ({ x: x - rect.left, y: y - rect.top }), { delta: (dx: number, dy: number): Point => ({ x: dx, y: dy }), toClient: (x: number, y: number): Point => ({ x: rect.left + x, y: rect.top + y }), linear: { a: 1, b: 0, c: 0, d: 1 } });
  };
  // Uniform axis-aligned host scale of the pane (client px per pane px), or `undefined` for rotation, skew,
  // non-uniform scale or a non-invertible transform: callers that need a scalar stay fail-closed there.
  const paneHostScale = (): number | undefined => {
    const linear = paneMapper()?.linear; if (!linear) return undefined; const { a, b, c, d } = linear;
    return b === 0 && c === 0 && a > 0 && Math.abs(a - d) <= a * 1e-6 ? a : undefined;
  };
  // Flow delta of a pointer gesture since its pointerdown. Viewport unchanged: the inverse linear part only, so an
  // identity map reproduces `client delta / zoom` bit for bit. Viewport changed: absolute mapping against `startPane`,
  // the pane point stored at pointerdown. `undefined` when the host transform is non-invertible (input is ignored).
  const paneGestureDelta = (start: { x: number; y: number; startPane: Point; viewport: WorkflowViewport }, clientX: number, clientY: number): Point | undefined => {
    const toPane = paneMapper(); if (!toPane) return undefined; const initial = start.viewport;
    if (initial.x === viewport.x && initial.y === viewport.y && initial.zoom === viewport.zoom) { const moved = toPane.delta(clientX - start.x, clientY - start.y); return { x: moved.x / viewport.zoom, y: moved.y / viewport.zoom }; }
    const now = toPane(clientX, clientY);
    return { x: (now.x - viewport.x) / viewport.zoom - (start.startPane.x - initial.x) / initial.zoom, y: (now.y - viewport.y) / viewport.zoom - (start.startPane.y - initial.y) / initial.zoom };
  };

  const nodes = new Map<string, WorkflowCanvasNode>();
  let selected: string | undefined = graph.nodes.find((node) => node.selected)?.id;
  const selectionContextListeners = new Set<(event: WorkflowSelectionContextMenuEvent) => void>();
  const selectionListeners = new Set<(nodeId: string | null) => void>();
  const selectionNodesListeners = new Set<(nodes: WorkflowCanvasNode[]) => void>();
  const selectionEdgesListeners = new Set<(edges: WorkflowCanvasEdge[]) => void>();
  const selectionGestures = createWorkflowSelectionGesturePublisher<WorkflowCanvasNode, WorkflowCanvasEdge>();
  const selectedSnapshot = (snapshot = graphState.getSnapshot()) => ({ nodes: snapshot.nodes.filter(node => node.selected), edges: snapshot.edges.filter(edge => edge.selected) });
  const nativeInput = (event: Event): Event | null => event instanceof doc.defaultView!.Event ? event : null;
  const moveListeners = new Set<(event: WorkflowMoveEvent) => void>();
  const nodeDragListeners = new Map<WorkflowNodeDragEventType, Set<(event: WorkflowNodeDragEvent) => void>>();
  const groupToggleListeners = new Set<(event: WorkflowGroupToggleEvent) => void>();
  const commandListeners = new Set<(command: WorkflowCanvasCommand) => void>();
  let commandVersion = 0;
  const layoutAppliedListeners = new Set<(event: WorkflowCanvasLayoutApplied) => void>();
  let appliedLayoutCount = 0; let layoutNotificationVersion = 0;
  const notifyLayoutApplied = (fallback: boolean, anchor: string | null) => {
    const version = ++layoutNotificationVersion; const revision = graphRevision; const event = { first: appliedLayoutCount++ === 0, fallback, anchor };
    for (const listener of [...layoutAppliedListeners]) { if (destroyed || version !== layoutNotificationVersion || graphRevision !== revision) break; if (layoutAppliedListeners.has(listener)) listener({ ...event }); }
  };
  let groupRequestSequence = 0;
  let graphRevision = 0;
  // Frame sizes the canvas layout wrote into expanded groups' width/height. A collapsed group whose fields still hold
  // exactly that size renders as the card alone (source: frame sizes are layout state, a collapsed group has none).
  const layoutFrameSizes = new Map<string, { width?: number; height?: number }>();
  let pendingGroupRequest: { id: string; expanded: boolean; requestId: number; revision: number; anchorId: string } | undefined;
  const resizeListeners = new Set<(event: WorkflowResizeEvent) => void>();
  const emitMove = (type: WorkflowMoveEvent['type'], positions: WorkflowMoveEvent['positions']) => { for (const fn of [...moveListeners]) if (moveListeners.has(fn)) fn({ type, positions: positions.map(({ id, position }) => ({ id, position: { ...position } })) }); };
  const viewportListeners = new Set<(viewport: WorkflowViewport) => void>();
  let activeTrace: { id: string; options: TraceOptions } | undefined;
  let finiteTraceDepth = 1;
  let lastTraceOptions: TraceOptions = { direction: 'both', depth: 1 };
  const snapshotTraceOptions = (value: TraceOptions): TraceOptions => {
    if (value == null) throw new TypeError('Invalid trace options.');
    const snapshot = { ...value };
    if (snapshot.loops != null) snapshot.loops = new Set(snapshot.loops);
    return snapshot;
  };
  let scheduleAutoRelayout = () => {}; let stopAutoRelayout = () => {}; let autoGroupCommit: WorkflowCanvasGraph | undefined;
  let capturedAutoFlip: { expected: WorkflowCanvasGraph; ids: string[]; placed: {id:string;position:Point;headerOffset?:Point}[]; anchor: string } | undefined;
  let activeAutoFlip: { plan: WorkflowGroupFlipLayoutPlan; lease: WorkflowCanvasGroupFlipMeasurement; anchor: string; outcome?: WorkflowLayoutOutcome } | undefined;
  let jumpsEnabled = options.jumps !== false;
  let jumpThreshold = options.jumpThreshold ?? 420;
  let jumpMaxChips = options.jumpMaxChips;
  let jumpIds = new Set<string>();
  let jumpDistance = new Set<string>();
  let jumpClearness = { pass1: new Set<string>(), pass2: new Set<string>() };
  let forceJumpDecision = false;
  let hostLayoutPending = options.viewerActions?.layoutPending ?? false; let internalLayoutPending = false; let layoutPending = hostLayoutPending;
  let defaultLayoutController: ReturnType<typeof createWorkflowLayoutController> | undefined;
  let pendingDefaultLayoutVerification: AbortController | undefined;
  let hoveredNode: string | null = null;
  const jumpHistory = createJumpHistory();
  let pendingNavigation: { kind: 'jump' | 'back'; from: WorkflowViewport; target: WorkflowViewport; proposalId: string; nodeId?: string } | undefined;
  let flashedNodeId: string | undefined; let flashTimer: ReturnType<typeof setTimeout> | undefined;
  const clearJumpFlash = () => {
    if (flashTimer !== undefined) clearTimeout(flashTimer);
    flashTimer = undefined;
    if (flashedNodeId !== undefined) elements.get(flashedNodeId)?.removeAttribute('data-workflow-jump-flashed');
    flashedNodeId = undefined;
  };
  const flashJumpNode = (id: string) => {
    clearJumpFlash(); const element = elements.get(id); if (!element) return;
    flashedNodeId = id; element.setAttribute('data-workflow-jump-flashed', 'true');
    flashTimer = setTimeout(clearJumpFlash, 1600);
  };
  let navigationRevision = 0; let navigationInFlight = false; let navigationSession: number | undefined;
  const jumpControls = new Map<string, { host: HTMLElement; controls: JumpControls; options: JumpControlOptions }>();
  let openJumpNodeId: string | undefined;
  const edgeGeometryListeners = new Set<(event: WorkflowEdgeGeometryEvent) => void>();
  let edgeEdit: { edgeId: string; index: number; pointerId: number; originX: number; originY: number; startPane: Point; viewport: WorkflowViewport; initial: Point[]; points: Point[]; moved: boolean } | undefined;
  const edgeControlElements = new Map<string, SVGCircleElement[]>();
  const paneEdgePoints = new Map<string, { id: string; index: number; control: SVGCircleElement; x: number; y: number }>();
  const paneEdgeKeys = new WeakMap<SVGCircleElement, string>();
  let paneEdgeSequence = 0n; let paneEdgeDirty = true;
  let paneEdgeIndex: ReturnType<typeof createWorkflowControlOccluderIndex> | undefined;
  const removePaneEdgePoint = (control: SVGCircleElement) => {
    const key = paneEdgeKeys.get(control);
    if (key !== undefined) { paneEdgePoints.delete(key); paneEdgeKeys.delete(control); paneEdgeDirty = true; }
  };
  const edgeControlStarts = new WeakMap<SVGCircleElement, (event: PointerEvent, fromPane: boolean) => typeof edgeEdit>();
  const edgeHitPaths = new Map<string, SVGPathElement>();
  const edgeFocusPaths = new Map<string, SVGPathElement>();
  const edgeFocusMasks = new Map<string, { mask: SVGMaskElement; white: SVGRectElement; cutout: SVGPathElement }>();
  const edgeInteractionPaths = new Map<string, { lease: object; path: string }>();
  let edgeFocusSerial = 0;
  let updateEdgeFocusZoom = () => {};
  const emitEdgeGeometry = (type: WorkflowEdgeGeometryEvent['type'], edgeId: string, points: readonly Point[], outcome?: WorkflowEdgeGeometryEvent['outcome']) => { for (const listener of [...edgeGeometryListeners]) if (edgeGeometryListeners.has(listener)) listener({ type, edgeId, controlPoints: points.map((point) => ({ ...point })), ...(outcome ? { outcome } : {}) }); };
  const connectionListeners = new Set<(event: WorkflowConnectionSessionEvent) => void>();
  let connectionPointer: number | undefined;
  let pendingConnectionListenersAttached = false;
  const releaseConnectionPointer = () => { connectionPointer = undefined; detachPendingConnectionListeners(); };
  let sourceTouchCleanup: (() => void) | undefined;
  let suppressedConnectionClick: { pointerId: number } | undefined;
  const isSuppressedConnectionClick = (event: Event) => {
    if (!suppressedConnectionClick || event.type !== 'click') return false;
    const id = (event as PointerEvent).pointerId;
    return typeof id === 'number' ? id === suppressedConnectionClick.pointerId : true;
  };
  let edgeSequence = 0;
  let viewport = { x: 0, y: 0, zoom: 1 };
  let dockIcons: ReturnType<typeof createWorkflowDockIcons> | undefined;
  let fullscreenAdapter: WorkflowFullscreen | undefined; let fullscreenFitSignal: AbortSignal | undefined; let fullscreenFitLaunch = false;
  const pendingDownloads = new Map<string, number>();
  const viewportController = createViewportController({ minZoom: minimumZoom, maxZoom: maximumZoom, controlled: options.navigation?.controlled, request: options.navigation?.request, translateExtent: options.navigation?.translateExtent });
  let syncingViewport = false;
  viewportController.subscribe(event => {
    if (event.type === 'start') {
      if (!fullscreenFitLaunch) fullscreenAdapter?.cancelRefit();
      if (navigationInFlight && navigationSession === undefined) navigationSession = event.session;
      else { pendingNavigation = undefined; navigationRevision++; }
    } else if (event.type === 'change' && event.session === 0 && !syncingViewport) { pendingNavigation = undefined; navigationRevision++; }
  });
  let viewportGesture: number | undefined;
  let viewportProposal: WorkflowViewport | undefined;
  let wheelSession: number | undefined;
  let wheelTimer: number | undefined;
  let wheelStart: { event: Event; session?: number; cancelled: boolean } | undefined;
  let wheelRevision = 0;
  let navigationMemory: WorkflowNavigationMemory = { parent: new Map(), child: new Map() };
  let navigationCursor: { id: string; focusId: string | undefined; unselectable?: true } | undefined;
  let keyboardNavigationGeneration = 0;
  let stopPendingNavigation: (() => void) | undefined;
  const cancelPendingNavigation = () => { const stop = stopPendingNavigation; stopPendingNavigation = undefined; stop?.(); };
  let canvasTexts: WorkflowCanvasTexts = options.texts ?? {};
  let accessibilityTextRevision = 0;
  const nodeRelationLabel = (label: string, incoming: readonly string[], outgoing: readonly string[]) => canvasTexts.accessibility?.nodeRelations?.(label, [...incoming], [...outgoing]) ?? `${label}. Incoming: ${incoming.join(', ') || 'none'}. Outgoing: ${outgoing.join(', ') || 'none'}.`;
  let findRenderOption = options.findRenderOption; let findRendererRevision = 0;
  const updateGroupToggleText = (button: HTMLButtonElement, node: WorkflowCanvasNode) => {
    const name = node.cardLook?.groupName || node.cardLook?.title || node.label || node.id;
    const expanded = node.group?.expanded === true;
    const format = expanded ? canvasTexts.group?.collapse : canvasTexts.group?.expand;
    const label = format ? format(name) : `${expanded ? 'Collapse' : 'Expand'} ${name}`;
    button.setAttribute('aria-label', label); button.title = label;
  };
  const snapshotLegendKinds = (kinds: readonly LegendKind[]): LegendKind[] => {
    if (!Array.isArray(kinds)) throw new TypeError('Legend kinds must be an array.');
    return kinds.map(kind => {
      if (!kind || typeof kind.kind !== 'string' || typeof kind.label !== 'string' || (kind.icon !== undefined && typeof kind.icon !== 'function') || (kind.renderIcon !== undefined && typeof kind.renderIcon !== 'function')) throw new TypeError('Invalid legend kind.');
      return { ...kind };
    });
  };
  let legendKinds = snapshotLegendKinds(options.legendKinds ?? []);
  let keymap: WorkflowKeymapBinding | undefined;
  let keymapOverrides: WorkflowKeymap = { ...options.keymap };
  viewportController.subscribe(event => {
    if (event.type === 'start' && wheelStart && event.nativeEvent === wheelStart.event) wheelStart.session = event.session;
    if (event.type === 'cancel' || event.type === 'end') {
      if (wheelStart?.session === event.session) wheelStart.cancelled = true;
      if (event.session === wheelSession) { wheelSession = undefined; if (wheelTimer !== undefined) doc.defaultView?.clearTimeout(wheelTimer); wheelTimer = undefined; }
      if (event.session === viewportGesture) { viewportGesture = undefined; viewportProposal = undefined; }
    }
  });
  let pan: { pointerId: number; x: number; y: number; originX: number; originY: number; moved: boolean } | undefined;
  type DropEdgePath = { path: string; nativeLine?: CapturedNativeLine; element: SVGPathElement; geometry: Pick<WorkflowCanvasEdge, 'source' | 'target' | 'sourceHandle' | 'targetHandle' | 'sourcePort' | 'targetPort' | 'type' | 'controlPoints' | 'pathOptions'> };
  const dropEdgeGeometry = (edge: WorkflowCanvasEdge): DropEdgePath['geometry'] => ({ source: edge.source, target: edge.target, sourceHandle: edge.sourceHandle, targetHandle: edge.targetHandle, sourcePort: edge.sourcePort, targetPort: edge.targetPort, type: edge.type, controlPoints: edge.controlPoints, pathOptions: edge.pathOptions });
  let drag: { pointerId: number; node: WorkflowCanvasNode; element: HTMLElement; x: number; y: number; startPane: Point; viewport: WorkflowViewport; originX: number; originY: number; previewX: number; previewY: number; moved: boolean; touch?: boolean; lastTouch?: Point; multiTouchAborted?: boolean; delayedCapture?: boolean; interactiveHandle?: boolean; selectionDeferred?: boolean; selectionOrigin?: boolean; nodeDragStarted?: boolean; positionChanged?: boolean; lastPositions?: Map<string, Point>; snapReference?: Point; snapAbsolute?: Map<string, Point>; snapApplied?: boolean; group: Map<string, { x: number; y: number }>; visualGroup: Map<string, { x: number; y: number }>; edgePaths?: Map<string, DropEdgePath>; selectionToken?: symbol } | undefined;
  const activeTouchPointers = new Set<number>();
  let nodePinch: { drag: NonNullable<typeof drag>; primary: number; secondary: number } | undefined;
  let resizePointer: { id: number; x: number; y: number; startPane: Point; viewport: WorkflowViewport } | undefined;
  let resizeOriginalNode: WorkflowCanvasNode | undefined;
  let resizeAxisDependencies: Map<string, readonly unknown[]> | undefined;
  let resizeAxisGeneration = 0;
  type ResizeAxisMeasurement = { width: number; height: number; rendered: boolean; zoom: string; transform: string; transformOrigin: string };
  let resizeAxisMeasured: Map<string, ResizeAxisMeasurement> | undefined;
  let resizeAxisTargetMeasured: ({ id: string } & ResizeAxisMeasurement) | undefined;
  const resizeAxisMeasure = (element: HTMLElement) => {
    const rendered = element.getClientRects().length > 0;
    const style = doc.defaultView!.getComputedStyle(element);
    const geometry = { zoom: style.zoom, transform: style.transform, transformOrigin: style.transformOrigin };
    if (!rendered) return { width: element.offsetWidth, height: element.offsetHeight, rendered, ...geometry };
    const pixels = (value: string) => /^-?(?:\d+\.?\d*|\.\d+)px$/.test(value) ? Number.parseFloat(value) : NaN;
    const extra = (values: string[]) => values.reduce((sum, value) => { const size = pixels(value); return sum + (Number.isFinite(size) ? size : 0); }, 0);
    let width = pixels(style.width); let height = pixels(style.height);
    if (style.boxSizing !== 'border-box') { width += extra([style.paddingLeft, style.paddingRight, style.borderLeftWidth, style.borderRightWidth]); height += extra([style.paddingTop, style.paddingBottom, style.borderTopWidth, style.borderBottomWidth]); }
    return { width: Number.isFinite(width) ? width : element.offsetWidth, height: Number.isFinite(height) ? height : element.offsetHeight, rendered, ...geometry };
  };
  // Restored nodes may have fractional CSS border boxes that offsetWidth rounds.
  // Keep this measurement scoped to invalidated nodes; detached nodes use the last
  // measurement until their host invalidates and restores them again.
  const restoredNodeSizes = new Map<string, { element: HTMLElement; width: number; height: number }>();
  const restoredNodeSize = (id: string, element: HTMLElement | undefined) => {
    const previous = restoredNodeSizes.get(id);
    if (!element || !previous || previous.element !== element) { if (previous) restoredNodeSizes.delete(id); return undefined; }
    if (!element.isConnected) return previous;
    const measured = resizeAxisMeasure(element);
    if (measured.rendered && measured.width > 0 && measured.height > 0) {
      previous.width = measured.width; previous.height = measured.height;
    }
    return previous;
  };
  const resizeAxisSameSize = (a: number, b: number) => Math.abs(a - b) < 1 / 128;
  const resizeAxisSameTransform = (a: ResizeAxisMeasurement, b: ResizeAxisMeasurement) => a.zoom === b.zoom && a.transform === b.transform && a.transformOrigin === b.transformOrigin;
  const resizeAxisSignature = (items: readonly WorkflowCanvasNode[], id: string) => {
    const byId = new Map(items.map(item => [item.id, item])); const target = byId.get(id); const selected: WorkflowCanvasNode[] = [];
    if (target) { selected.push(target); let parent = target.parentId; const seen = new Set<string>(); while (parent && !seen.has(parent)) { seen.add(parent); const item = byId.get(parent); if (!item) break; selected.push(item); parent = item.parentId; } }
    for (const item of items) if (item.parentId === id) selected.push(item);
    return new Map(selected.map(item => {
      const extent = Array.isArray(item.extent) ? [item.extent[0][0], item.extent[0][1], item.extent[1][0], item.extent[1][1]] : [item.extent];
      const limits = item.id === id ? item.resizeConstraints : undefined; const limitExtent = limits?.extent;
      const axes = item.id === id ? item.resizeAxes : undefined;
      return [item.id, [item.parentId, item.position.x, item.position.y, item.origin?.[0], item.origin?.[1], item.width, item.height, ...extent, item.expandParent, item.group?.expanded, item.hidden,
        limits?.minWidth, limits?.maxWidth, limits?.minHeight, limits?.maxHeight, limits?.keepAspectRatio, limits?.aspectRatioAnchor, limitExtent?.x, limitExtent?.y, limitExtent?.width, limitExtent?.height,
        ...(['n','ne','e','se','s','sw','w','nw'] as const).map(direction => axes?.handles?.[direction]), ...(['n','e','s','w'] as const).map(direction => axes?.lines?.[direction])]] as const;
    }));
  };
  const resizeAxisDependenciesMatch = (before: Map<string, readonly unknown[]>, after: Map<string, readonly unknown[]>) => before.size === after.size && [...before].every(([id, fields]) => { const next = after.get(id); return !!next && fields.length === next.length && fields.every((field, i) => Object.is(field, next[i])); });
  const resizeAxisMeasurementsMatch = () => {
    if (resizeAxisTargetMeasured) {
      const before = resizeAxisTargetMeasured; const element = elements.get(before.id); if (!element) return false; const measured = resizeAxisMeasure(element);
      if (!resizeAxisSameSize(measured.width, before.width) || !resizeAxisSameSize(measured.height, before.height) || !resizeAxisSameTransform(measured, before)) return false;
    }
    if (!resizeAxisMeasured) return true;
    for (const [id, before] of resizeAxisMeasured) {
      const element = elements.get(id); if (!element) return false;
      const preview = resizePreviewOriginals.has(id) ? absoluteRects.get(id) : undefined;
      const measured = resizeAxisMeasure(element);
      if (!resizeAxisSameSize(measured.width, preview && before.rendered ? preview.width : before.width) || !resizeAxisSameSize(measured.height, preview && before.rendered ? preview.height : before.height) || !resizeAxisSameTransform(measured, before)) return false;
    }
    return true;
  };
  const resizePreviewOriginals = new Map<string, { widthStyle: string; heightStyle: string; width: number; height: number; explicitWidth?: number; explicitHeight?: number }>();
  type ResizePreviewDimension = { original: string; priority: string; applied: string };
  type ResizeTargetPreview = { id: string; element: HTMLElement; width: ResizePreviewDimension; height: ResizePreviewDimension };
  let resizeTargetPreview: ResizeTargetPreview | undefined;
  const applyResizeTargetSize = (id: string, element: HTMLElement, size: Pick<WorkflowResizeRect, 'width' | 'height'>) => {
    const previous = resizeTargetPreview?.element === element ? resizeTargetPreview : undefined;
    const apply = (property: 'width' | 'height'): ResizePreviewDimension => {
      const current = element.style.getPropertyValue(property);
      const currentPriority = element.style.getPropertyPriority(property);
      const owned = previous?.[property];
      const original = owned && current === owned.applied && currentPriority === '' ? owned : { original: current, priority: currentPriority };
      element.style.setProperty(property, `${size[property]}px`);
      return { original: original.original, priority: original.priority, applied: element.style.getPropertyValue(property) };
    };
    resizeTargetPreview = { id, element, width: apply('width'), height: apply('height') };
  };
  const restoreResizeTargetSize = (id: string) => {
    const preview = resizeTargetPreview;
    if (!preview || preview.id !== id) return;
    resizeTargetPreview = undefined;
    const { element } = preview;
    if (elements.get(id) !== element) return;
    for (const property of ['width', 'height'] as const) {
      const { original, priority, applied } = preview[property];
      if (element.style.getPropertyValue(property) === applied && element.style.getPropertyPriority(property) === '') {
        element.style.setProperty(property, original, priority);
      }
    }
  };
  let layoutPreview: { frame: Map<string, WorkflowLayoutPreviewGeometry>; onCancel: () => void } | undefined;
  const layoutPreviewStyles = new Map<string, { element: HTMLElement; width: string; height: string }>();
  const endLayoutPreview = (notify: boolean) => {
    const previous = layoutPreview; if (!previous) return; layoutPreview = undefined;
    let failure: unknown; let failed = false;
    try { if (!destroyed) { renderEdges(); updateSelectionOverlayGeometry(previous.frame.keys()); } } catch (error) { failure = error; failed = true; }
    try { if (notify) previous.onCancel(); } catch (error) { if (failed) throw new AggregateError([failure, error], 'Layout preview and cancellation failed.'); throw error; }
    if (failed) throw failure;
  };
  const isNestedCanvasInput = (event: Event) => {
    for (const part of event.composedPath()) {
      if (part === root) break;
      if (part instanceof doc.defaultView!.Element && part.classList.contains('graphkit-canvas')) return true;
    }
    return false;
  };
  const cancelLayoutPreviewInput = (event: Event) => {
    if (event.defaultPrevented || isNestedCanvasInput(event)) return;
    fullscreenAdapter?.cancelRefit(); defaultLayoutController?.cancel(); pendingDefaultLayoutVerification?.abort(); if (layoutPreview) endLayoutPreview(true);
  };
  root.addEventListener('pointerdown', cancelLayoutPreviewInput, { capture: true, signal: canvasListenerController.signal });
  root.addEventListener('keydown', cancelLayoutPreviewInput, { capture: true, signal: canvasListenerController.signal });
  function changesForAbsoluteRects(requests: readonly { id: string; rect: WorkflowHierarchyRect; resize?: { handle: WorkflowResizeHandle; keepAspectRatio?: boolean; aspectRatioAnchor?: 'legacy' | 'vue-flow'; axisPlan?: { childOffset: { x: number; y: number } } }; initialSize?: { width: number; height: number }; parentRelative?: boolean }[]): GraphChange<WorkflowCanvasNode>[] {
    const before = graphState.getSnapshot().nodes;
    const originalById = new Map(before.map(node => [node.id, node]));
    const initialSizes = new Map(requests.filter((request) => request.initialSize).map((request) => [request.id, request.initialSize!]));
    const baseline = visualGeometryNodes(before.map((node) => { const element = elements.get(node.id); const initial = initialSizes.get(node.id); const original = resizePreviewOriginals.get(node.id); return { ...node, origin: node.origin ?? defaultNodeOrigin, width: initial?.width ?? original?.width ?? (element?.offsetWidth || (node.width ?? initialWidth(node) ?? 240)), height: initial?.height ?? original?.height ?? (element?.offsetHeight || (node.height ?? initialHeight(node) ?? 48)) }; }));
    const byId = new Map(baseline.map((node) => [node.id, node]));
    // A parent-relative request is anchored to the parent's pre-resize box, not to a live expandParent preview.
    if (requests.some(request => request.parentRelative)) { const rects = resolveWorkflowHierarchy(baseline, [], hierarchyOptions).rects; requests = requests.map(request => { if (!request.parentRelative) return request; const parentId = byId.get(request.id)?.parentId; const parent = parentId ? rects.get(parentId) : undefined; return { ...request, rect: { ...request.rect, x: request.rect.x + (parent?.x ?? 0), y: request.rect.y + (parent?.y ?? 0) } }; }); }
    const parentIds = hierarchyOptions.parentPolicy === 'any-node' ? new Set(baseline.flatMap(node => node.parentId ? [node.parentId] : [])) : undefined;
    if (requests.every((request) => { const node = byId.get(request.id); return node && !node.extent && !node.expandParent && !(request.resize && (node.group || parentIds?.has(node.id))); })) {
      const geometry = resolveWorkflowHierarchy(baseline, [], hierarchyOptions).rects;
      return requests.flatMap(({ id, rect }) => {
        const node = byId.get(id)!; const parent = node.parentId ? geometry.get(node.parentId) : undefined; const origin = node.origin ?? [0, 0];
        const position = { x: rect.x - (parent?.x ?? 0) + origin[0] * rect.width, y: rect.y - (parent?.y ?? 0) + origin[1] * rect.height };
        const patch: Partial<WorkflowCanvasNode> = {};
        const original = originalById.get(id)!;
        if (position.x !== original.position.x || position.y !== original.position.y) patch.position = position;
        if (rect.width !== node.width) patch.width = rect.width; if (rect.height !== node.height) patch.height = rect.height;
        return Object.keys(patch).length ? [{ type: 'update' as const, id, patch }] : [];
      });
    }
    let updated = baseline;
    for (const request of requests) updated = applyWorkflowChildRect(updated, request.id, request.rect, request.resize ? { ...hierarchyOptions, mode: 'resize', ...request.resize } : hierarchyOptions);
    return updated.flatMap((next, index) => {
      const old = baseline[index]!; const patch: Partial<WorkflowCanvasNode> = {};
      if (next.position.x !== old.position.x || next.position.y !== old.position.y || ((next.width !== old.width || next.height !== old.height) && !equivalentSelection(next.position, originalById.get(next.id)!.position))) patch.position = next.position;
      if (next.width !== old.width) patch.width = next.width;
      if (next.height !== old.height) patch.height = next.height;
      return Object.keys(patch).length ? [{ type: 'update' as const, id: next.id, patch }] : [];
    });
  }
  function nodeChangesCommitted(changes: readonly GraphChange<WorkflowCanvasNode>[]): boolean {
    return changes.every((change) => {
      const node = change.type === 'add' ? graphState.getNode(change.item.id) : graphState.getNode(change.id);
      if (change.type === 'add') return !!node && equivalentSelection(node, change.item);
      if (change.type === 'position') return !!node && equivalentSelection(node.position, change.position);
      if (change.type === 'update') return !!node && Object.entries(change.patch).every(([key, value]) => equivalentSelection((node as unknown as Record<string, unknown>)[key], value));
      if (change.type === 'replace') return !!node && equivalentSelection(node, change.item);
      if (change.type === 'remove') return !node;
      if (change.type === 'select') return !!node && !!node.selected === change.selected;
      return !!node && node.width === change.dimensions.width && node.height === change.dimensions.height;
    });
  }
  const resizeSession = createWorkflowResizeSession({ shouldResize: (rect, state, direction, event) => {
    const generation = resizeAxisGeneration;
    if (state.axisPlan && options.shouldResize && !resizeAxisMeasurementsMatch()) { cancelResize(event); return false; }
    const result = options.shouldResize?.(rect, state, direction, event);
    if (state.axisPlan && options.shouldResize && generation === resizeAxisGeneration && resizeSession.getState() && !resizeAxisMeasurementsMatch()) { cancelResize(event); return false; }
    return result;
  }, onCommit: ({ id, rect, handle, initial, axisPlan }) => {
    if (axisPlan && !resizeAxisMeasurementsMatch()) return 'cancelled';
    const node = graphState.getNode(id); if (!node) return 'cancelled';
    const changes = changesForAbsoluteRects([{ id, rect, parentRelative: true, resize: { handle, keepAspectRatio: node.resizeConstraints?.keepAspectRatio, aspectRatioAnchor: node.resizeConstraints?.aspectRatioAnchor, ...(axisPlan ? { axisPlan } : {}) }, initialSize: initial }]);
    // Proposal listeners can synchronously apply host styles or begin another resize.
    restoreResizeTargetSize(id);
    if (!changes.length) return 'cancelled';
    let proposed = false;
    const off = graphState.subscribeProposals((event) => { if (event.collection === 'nodes') proposed = true; });
    try { graphState.proposeChanges({ nodes: changes }); }
    finally { off(); }
    const committed = nodeChangesCommitted(changes);
    return committed ? 'committed' : proposed ? 'proposed' : 'cancelled';
  } });
  const gestureKeys = createWorkflowGestureKeys(root);
  const selectionPressed = (event: MouseEvent) => gestureKeys.matches(gesturePolicy.selectionKey, event);
  const multiPressed = (event: MouseEvent | KeyboardEvent) => gestureKeys.matches(gesturePolicy.multiSelectionKey, event);
  const gestureKeyDown = (event: KeyboardEvent) => gestureKeys.keyDown(event); const gestureKeyUp = (event: KeyboardEvent) => gestureKeys.keyUp(event);
  const gestureFocusOut = (event: FocusEvent) => { if (!(event.relatedTarget instanceof doc.defaultView!.Node) || !root.contains(event.relatedTarget)) gestureKeys.reset(); };
  root.addEventListener('keydown', gestureKeyDown, { capture: true, signal: canvasListenerController.signal }); root.addEventListener('keyup', gestureKeyUp, { capture: true, signal: canvasListenerController.signal }); root.addEventListener('focusout', gestureFocusOut, { signal: canvasListenerController.signal });
  let box: { pointerId: number; x: number; y: number; flowX: number; flowY: number; currentX: number; currentY: number; startClientX: number; startClientY: number; currentClientX: number; currentClientY: number; additive: boolean; element: HTMLElement; captureTarget: Element; pendingThreshold: boolean; selectionActive?: boolean; selectionToken?: symbol; sourceNodes?: Set<string>; sourceEdges?: Set<string>; sourceProposed?: boolean } | undefined;
  let suppressBoxClick = false;
  const suppressedNodeClicks = new Map<number, { capture: boolean; pointerOnly: boolean }>();
  const suppressedPaneClicks = new WeakSet<Event>();
  const suppressNodeClick = (pointerId: number, capture: boolean, pointerOnly = false) => {
    const record = { capture, pointerOnly }; suppressedNodeClicks.set(pointerId, record);
    setTimeout(() => { if (suppressedNodeClicks.get(pointerId) === record) suppressedNodeClicks.delete(pointerId); }, 0);
  };
  let selectionPanFrame: number | undefined;
  const stopSelectionPan = () => { if (selectionPanFrame !== undefined) doc.defaultView?.cancelAnimationFrame(selectionPanFrame); selectionPanFrame = undefined; };
  let syncSelectionViewport: () => void = () => {};
  let scheduleSelectionPan: () => void = () => {};
  let movePanFrame: number | undefined;
  let latestMovePanPoint: Point | undefined;
  let pendingMovePan: { owner: NonNullable<typeof drag>; point: Point; before: WorkflowViewport; target: WorkflowViewport; proposalId?: string } | undefined;
  let movePanInFlight = false; let movePanOutcome: 'committed' | 'proposed' | 'cancelled' | undefined;
  let resumeMovePan = (_proposalId?: string) => {};
  let pendingConnectionPan: { epoch: number; pointer: number; point: Point; target: WorkflowViewport; proposalId?: string } | undefined;
  let connectionPanInFlight = false; let connectionPanOutcome: 'committed' | 'proposed' | 'cancelled' | undefined;
  let resumeConnectionPan = (_proposalId?: string) => {};
  const stopMovePan = () => { if (movePanFrame !== undefined) doc.defaultView?.cancelAnimationFrame(movePanFrame); movePanFrame = undefined; pendingMovePan = undefined; };
  let observingDragTouches = false;
  const trackDragTouchMovement = (event: PointerEvent) => {
    if (event.pointerType === 'touch' && drag?.touch && event.pointerId === drag.pointerId) drag.lastTouch = { x: event.clientX, y: event.clientY };
    if (event.pointerType === 'touch' && drag?.touch && activeTouchPointers.size > 1 && activeTouchPointers.has(event.pointerId)) { drag.multiTouchAborted = true; stopMovePan(); }
  };
  const observeDragTouches = () => {
    if (observingDragTouches) return;
    doc.addEventListener('pointermove', trackDragTouchMovement, {capture:true, passive:true, signal:canvasListenerController.signal}); observingDragTouches = true;
  };
  const stopObservingDragTouches = () => { if (observingDragTouches) { observingDragTouches = false; doc.removeEventListener('pointermove', trackDragTouchMovement, true); } };
  const pointers = new Map<number, { x: number; y: number }>();
  const pendingLockedPanPointers = new Map<number, symbol>();
  const lockedPanCaptures = new Map<number, Element>();
  let lockedPanListenersAttached = false;
  const pendingLockedPanMoves: { event: PointerEvent; seenAtRoot: boolean; kind: 'move' | 'end'; token: symbol }[] = [];
  const handledTrustedLockedPanEvents = new WeakSet<Event>();
  let destroyed = false;
  let progressivePending = false;
  let progressiveInternal = false;
  let fallbackProgressive = () => {};
  let progressiveObserver: ReturnType<typeof createWorkflowProgressiveObserver> | undefined;
  let progressiveStage: ReturnType<typeof createGraphElements> | undefined;
  let progressiveViewportWidth = 0; let progressiveViewportHeight = 0;
  let initialFitPending = false;
  let viewerActions: ReturnType<typeof mountWorkflowViewerActions> | undefined;
  let panelHost: HTMLElement | undefined;
  let panelSurface: ReturnType<typeof createWorkflowResponsivePanelSurface> | undefined; let panelInset = 0;
  const panelInsetListeners = new Set<(width: number) => void>();
  let detailPanel: WorkflowDetailPanel<WorkflowCanvasNode> | undefined;
  let panelFollowProposal: string | null | undefined;
  let updatePanel = () => {};
  let statusView: WorkflowCanvasStatusView | undefined;
  let statusState: Omit<WorkflowCanvasStatus, 'nodeCount'> = options.status ? { ...options.status.initial } : { loading: false, layoutPending: false, firstLayoutComplete: graph.nodes.length > 0 && !layoutPending, layoutFailure: null };
  let internalLayoutFailure: 'error' | 'fallback' | null = null; let internalFirstLayoutComplete = false;
  let updateStatus = () => {};
  let shortcuts: WorkflowShortcutsDialog | undefined;
  let updateShortcuts = () => {};
  let traceControl: WorkflowTraceControl | undefined;
  let traceHost!: HTMLElement;
  let updateTraceControl: (trace: NodeTrace | null) => void = () => {};
  let find: WorkflowFind<WorkflowCanvasNode> | undefined;
  let updateFind = () => {};
  let scheduleOverflowMeasurement = () => {};
  let scheduleOverflowNodes = (_ids: readonly string[]) => {};
  let updateOverview = () => {};
  let legendUpdateVersion = 0;
  let updateLegend = () => {};
  let minimap: WorkflowMinimap | undefined;
  let minimapExplicitLabel = options.minimap?.label;
  let minimapLabelRevision = 0;
  let legend: WorkflowLegend | undefined;
  let previewed: string | undefined;
  const pendingViewportEvents: WorkflowViewport[] = [];
  const nodeCardRenderer = createWorkflowNodeCardRenderer({ look: node => node.cardLook ?? {}, renderIcon: options.cardIconRenderer, tones: options.cardTones });
  const cardBatch = workflowNodeCardBatches.get(nodeCardRenderer)!;
  let cardViewportZoom = viewport.zoom;
  let notifyingViewport = false;
  let viewportNotificationVersion = 0;
  let updateControlsPolicy = () => {};
  let zoomMenu: WorkflowZoomMenu | undefined;
  let updateZoomMenu = () => {};
  let jumpControlZoom = viewport.zoom;
  let scheduleConnectionPreview = () => {};
  const renderViewport = (nativeEvent: Event | null = null, notify = true) => {
    scheduleOverflowMeasurement();
    const candidate = { ...viewport };
    let committed = true;
    viewportController.setPane({ width: root.clientWidth, height: root.clientHeight });
    if (destroyed) return false;
    if (syncingViewport) viewportController.sync(candidate);
    else if (!equivalentSelection(candidate, viewportController.get())) {
      let session = viewportGesture ?? (nativeEvent?.type === 'wheel' && navigationGestures.source ? wheelSession : undefined);
      if (session === undefined && nativeEvent?.type === 'wheel' && navigationGestures.source && viewportGesture === undefined) {
        const attempt = { event: nativeEvent, session: undefined as number | undefined, cancelled: false }; wheelStart = attempt;
        try { session = viewportController.begin(nativeEvent); }
        finally { if (wheelStart === attempt) wheelStart = undefined; }
        if (!destroyed && attempt.session === session && !attempt.cancelled && wheelSession === undefined) wheelSession = session;
      }
      session ??= viewportController.begin(nativeEvent);
      if (destroyed) return false;
      const wheelFrame = wheelSession === session ? ++wheelRevision : undefined;
      try {
        const outcome = viewportController.propose(session, candidate, nativeEvent); committed = outcome === 'committed';
        if (destroyed) return false;
        if (viewportGesture === session) viewportProposal = outcome === 'proposed' ? candidate : undefined;
        else if (wheelSession === session) {
          if (wheelRevision === wheelFrame) {
            if (wheelTimer !== undefined) doc.defaultView?.clearTimeout(wheelTimer);
            wheelTimer = doc.defaultView?.setTimeout(() => {
              if (wheelSession !== session || destroyed) return;
              wheelSession = undefined; wheelTimer = undefined; viewportController.end(session, nativeEvent);
            }, 150);
          }
        } else viewportController.end(session, nativeEvent);
      } catch (error) {
        if (!destroyed && wheelSession === session) {
          wheelSession = undefined; if (wheelTimer !== undefined) doc.defaultView?.clearTimeout(wheelTimer); wheelTimer = undefined;
          try { viewportController.cancel(session, nativeEvent); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Wheel update and cancellation failed.'); }
        }
        throw error;
      }
      finally { if (!destroyed) viewport = viewportController.get(); }
    }
    if (destroyed) return false;
    viewport = viewportController.get(); updateControlsPolicy();
    background.update(viewport);
    if (cardViewportZoom !== viewport.zoom) { culledElements.restoreAll(); invalidateCulling(); cardViewportZoom = viewport.zoom; }
    nodeCardRenderer.setZoom(viewport.zoom);
    scene.style.transform = `translate(${viewport.x}px, ${viewport.y}px) scale(${viewport.zoom})`;
    updateEdgeFocusZoom();
    if (jumpControlZoom !== viewport.zoom) { jumpControlZoom = viewport.zoom; for (const { host } of jumpControls.values()) host.style.transform = `scale(${1 / viewport.zoom})`; for (const toggle of groupToggles.values()) toggle.style.transform = `scale(${1 / viewport.zoom})`; if (groupToggles.size) scheduleRoute(); resyncResizeControls(); }
    if (openJumpNodeId) jumpControls.get(openJumpNodeId)?.controls.reposition?.();
    updateOverview();
    syncSelectionViewport();
    scheduleConnectionPreview();
    scheduleCulling();
    if (!notify || !viewportListeners.size) return committed;
    viewportNotificationVersion++;
    pendingViewportEvents.push({ ...viewport });
    if (notifyingViewport) return committed;
    notifyingViewport = true;
    let failure: unknown; let failed = false;
    try {
      for (let i = 0; i < pendingViewportEvents.length; i++) {
        const snapshot = pendingViewportEvents[i]!;
        for (const listener of [...viewportListeners]) if (viewportListeners.has(listener)) {
          try { listener({ ...snapshot }); } catch (error) { if (!failed) { failure = error; failed = true; } }
        }
      }
    } finally { pendingViewportEvents.length = 0; notifyingViewport = false; }
    if (failed) throw failure;
    return committed;
  };
  let activeJumpPan: { destination: WorkflowViewport; session?: number } | undefined;
  const navigateWithHistory = (kind: 'jump' | 'back', target: WorkflowViewport, nodeId?: string): boolean => {
    pendingNavigation = undefined; const attempt = ++navigationRevision;
    const from = activeJumpPan?.destination ?? viewportController.get();
    const normalized = viewportController.normalize(target, { width: root.clientWidth, height: root.clientHeight });
    if (!activeJumpPan && equivalentSelection(from, normalized)) { if (kind === 'jump' && nodeId) flashJumpNode(nodeId); return false; }
    const reduced = readReducedMotion();
    if (options.navigation?.jumpAnimation && !options.navigation.controlled && !options.navigation.request && !reduced && root.clientWidth > 0 && root.clientHeight > 0) {
      viewportTransition.cancel();
      const pan: NonNullable<typeof activeJumpPan> = { destination: normalized }; activeJumpPan = pan;
      const width = root.clientWidth; const height = root.clientHeight;
      const previousLaunchingTransition = launchingViewportTransition;
      navigationInFlight = true; navigationSession = undefined; launchingViewportTransition = true;
      let transition: ReturnType<typeof viewportTransition.start>;
      try {
        transition = viewportTransition.start(normalized, { duration: kind === 'jump' ? 450 : 400, ease: t => 1 - (1 - t) ** 3, interpolate: (start, end, t) => {
          const zoom = start.zoom + (end.zoom - start.zoom) * t;
          const cx = (width / 2 - start.x) / start.zoom * (1 - t) + (width / 2 - end.x) / end.zoom * t;
          const cy = (height / 2 - start.y) / start.zoom * (1 - t) + (height / 2 - end.y) / end.zoom * t;
          return { x: width / 2 - cx * zoom, y: height / 2 - cy * zoom, zoom };
        } });
        pan.session = navigationSession;
      } catch (error) { if (activeJumpPan === pan) activeJumpPan = undefined; throw error; }
      finally { navigationInFlight = false; navigationSession = undefined; launchingViewportTransition = previousLaunchingTransition; }
      if (destroyed || navigationRevision !== attempt) { if (activeJumpPan === pan) viewportTransition.cancel(); return false; }
      if (kind === 'jump') { jumpHistory.push(from); if (nodeId) flashJumpNode(nodeId); } else jumpHistory.back();
      void transition.then(() => { if (activeJumpPan === pan) activeJumpPan = undefined; }, error => { if (activeJumpPan === pan) activeJumpPan = undefined; if (!destroyed) lifecycle.reportError({ code: 'JUMP_NAVIGATION_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'viewport' }); });
      return true;
    }
    if (activeJumpPan) { viewportTransition.cancel(); activeJumpPan = undefined; }

    let proposed: { viewport: WorkflowViewport; proposalId: string } | undefined;
    const off = viewportController.subscribe(event => { if (event.type === 'change' && event.session === navigationSession && event.outcome === 'proposed' && event.proposed && event.proposalId) proposed = { viewport: { ...event.proposed }, proposalId: event.proposalId }; });
    navigationInFlight = true; navigationSession = undefined;
    let committed = false;
    try { viewport = normalized; committed = renderViewport(); }
    finally { navigationInFlight = false; navigationSession = undefined; off(); }
    if (destroyed || navigationRevision !== attempt) return false;
    if (committed && equivalentSelection(viewportController.get(), normalized)) {
      if (kind === 'jump') { jumpHistory.push(from); if (nodeId) flashJumpNode(nodeId); } else jumpHistory.back();
      return true;
    }
    if (proposed) pendingNavigation = { kind, from, target: proposed.viewport, proposalId: proposed.proposalId, ...(nodeId ? { nodeId } : {}) };
    return false;
  };
  let launchingViewportTransition = false;
  let transitionSession: number | undefined;
  viewportController.subscribe(event => {
    if (movePanInFlight && pendingMovePan && event.type === 'change' && event.proposed && equivalentSelection(event.proposed, pendingMovePan.target)) {
      movePanOutcome = event.outcome; pendingMovePan.proposalId = event.proposalId;
    }
    if (connectionPanInFlight && pendingConnectionPan && event.type === 'change' && event.proposed && equivalentSelection(event.proposed, pendingConnectionPan.target)) {
      connectionPanOutcome = event.outcome; pendingConnectionPan.proposalId = event.proposalId;
    }
    if (event.type === 'start' && launchingViewportTransition) transitionSession = event.session;
    if (event.session !== transitionSession) return;
    if (event.type === 'change') { viewport = viewportController.get(); renderViewport(); }
    else if (event.type === 'cancel' || event.type === 'end') { if (activeJumpPan?.session === event.session) activeJumpPan = undefined; transitionSession = undefined; }
  });
  const viewportTransition = createWorkflowViewportTransition(viewportController, {
    now: () => doc.defaultView!.performance.now(),
    request: callback => doc.defaultView!.requestAnimationFrame(callback),
    cancel: handle => doc.defaultView!.cancelAnimationFrame(handle as number),
  }, session => { transitionSession = session; });
  renderViewport();
  const selectMany = (ids: ReadonlySet<string>, preserveEdges = false) => {
    if (sourceSelection) { sourceSelection.selectNodes([...ids],preserveEdges); return; }
    const changes = graph.nodes.flatMap((node) => {
      const next = ids.has(node.id);
      return Boolean(node.selected) === next ? [] : [{ type: 'select' as const, id: node.id, selected: next }];
    });
    const edgeChanges = preserveEdges ? [] : graph.edges.flatMap(edge => edge.selected ? [{ type: 'select' as const, id: edge.id, selected: false }] : []);
    if (changes.length || edgeChanges.length) graphState.proposeChanges({ nodes: changes, edges: edgeChanges });
  };
  const select = (id?: string, additive = false): SourceChangesDispatchResult | undefined => {
    const node = id === undefined ? undefined : graph.nodes.find((item) => item.id === id);
    if (id === undefined && !interaction.get().elementsSelectable) return;
    if (node && (node.hidden || !canSelect(node))) return;
    if (sourceSelection) {
      if (id === undefined) sourceSelection.clear();
      else if (node?.selected) { if (additive) sourceSelection.removeNodes([id]); }
      else return sourceSelection.selectNodes([id],additive);
      return;
    }
    const ids = additive ? new Set(graph.nodes.filter((item) => item.selected).map((item) => item.id)) : new Set<string>();
    if (id !== undefined) { if (additive && ids.has(id)) ids.delete(id); else ids.add(id); }
    selectMany(ids, additive);
    return undefined;
  };
  const requestPanelNode = (id: string, focus = false): boolean => {
    if (!detailPanel || !composition.panel.visible || !nodes.has(id)) return false;
    if (!graphState.getNode(id)?.selected) select(id);
    const selected = graphState.getNode(id); if (!selected?.selected || destroyed) return false;
    if (detailPanel.getNode()?.id !== id && !(options.panel?.controlled && panelFollowProposal === id)) detailPanel.select(selected);
    if (focus && detailPanel.getNode()?.id === id) detailPanel.focusContent();
    return true;
  };
  const selectEdge = (id: string, additive = false) => {
    const edge = graph.edges.find(item => item.id === id);
    if (!edge || edge.hidden || !canSelect(edge)) return;
    if (sourceSelection) { if (edge.selected && additive) sourceSelection.removeEdges([id]); else sourceSelection.selectEdges([id],additive); return; }
    const selected = additive ? !edge.selected : true;
    const edgeChanges = graph.edges.flatMap(item => {
      const next = item.id === id ? selected : additive ? !!item.selected : false;
      return !!item.selected === next ? [] : [{ type: 'select' as const, id: item.id, selected: next }];
    });
    const nodeChanges = additive ? [] : graph.nodes.flatMap(node => node.selected ? [{ type: 'select' as const, id: node.id, selected: false }] : []);
    if (nodeChanges.length || edgeChanges.length) graphState.proposeChanges({ nodes: nodeChanges, edges: edgeChanges });
  };
  const notifyEdgeSelection = (before: readonly WorkflowCanvasEdge[], current: readonly WorkflowCanvasEdge[]) => {
    const oldIds = before.filter(edge => edge.selected).map(edge => edge.id);
    const next = current.filter(edge => edge.selected);
    if (oldIds.length === next.length && oldIds.every((id, index) => id === next[index]?.id)) return;
    if (!selectionEdgesListeners.size) return;
    // Preserve the committed event across reentrant graph updates, while giving each
    // subscriber its own detached graph-state copy (including nested metadata).
    const snapshot = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: [], edges: [...next] });
    try {
      for (const listener of [...selectionEdgesListeners]) if (selectionEdgesListeners.has(listener)) listener(snapshot.getSnapshot().edges);
    } finally { snapshot.destroy(); }
  };
  const notifySelection = (before: readonly WorkflowCanvasNode[], committed: readonly WorkflowCanvasNode[]) => {
    const oldIds = before.filter((node) => node.selected).map((node) => node.id);
    const current = committed.filter((node) => node.selected);
    if (oldIds.length === current.length && oldIds.every((id, i) => id === current[i]?.id)) return;
    const firstId = current[0]?.id ?? null;
    for (const listener of [...selectionListeners]) if (selectionListeners.has(listener)) listener(firstId);
    for (const listener of [...selectionNodesListeners]) if (selectionNodesListeners.has(listener)) listener(copyValue(current, new WeakMap()));
  };
  const dragPosition = (node: WorkflowCanvasNode) => absoluteRects.get(node.id) ?? node.position;
  // Decision 8 (i-b), at rest: with a nonzero origin a host rule that sizes a node from its own position can make
  // placement alternate (left = anchor − origin × width(left)). Track the rendered states (left, top, width, height) of
  // each node since its last model change (keyed by the node object, so any model change resets it). When placement
  // would leave a state that was already visited, the sequence is a cycle: hold the current rendered state instead of
  // re-placing. Keyed on state, not on a count; the advisory diagnostic for this is a proposed design, not emitted.
  let restingRevision = -1;
  let restingStates = new WeakMap<WorkflowCanvasNode, Set<string>>();
  let restingHolds = new WeakMap<WorkflowCanvasNode, Point>();
  // The node's last resting state (a fixed point or a held state). Placement does not move the node there, so a size
  // change observed at the same left/top was not caused by the canvas's placement: the host changed the size (for
  // example a class toggle) and the placement sequence starts again for that node.
  let restingRests = new WeakMap<WorkflowCanvasNode, { x: number; y: number; width: number; height: number }>();
  // A placement that moves the node: once written, a synchronous read of its size tells whether the new left/top is a
  // fixed point (the host CSS keeps the size), which makes it the node's resting state.
  let restingMoves = new WeakMap<WorkflowCanvasNode, { width: number; height: number }>();
  const restingPlaced = (node: WorkflowCanvasNode, element: HTMLElement, position: Point) => {
    const before = restingMoves.get(node); if (!before) return; restingMoves.delete(node);
    if (element.offsetWidth === before.width && element.offsetHeight === before.height) restingRests.set(node, { ...position, ...before });
  };
  const restingPlacement = (node: WorkflowCanvasNode, element: HTMLElement, next: Point): Point => {
    const origin = node.origin ?? defaultNodeOrigin;
    if ((origin[0] === 0 && origin[1] === 0) || drag?.visualGroup.has(node.id) || resizeSession.getState() || layoutPreview) return next;
    // Any graph change (including an ancestor move) starts a new placement sequence.
    if (restingRevision !== graphRevision) { restingRevision = graphRevision; restingStates = new WeakMap(); restingHolds = new WeakMap(); restingRests = new WeakMap(); restingMoves = new WeakMap(); }
    const rect = absoluteRects.get(node.id);
    const left = Number.parseFloat(element.style.left); const top = Number.parseFloat(element.style.top);
    const rest = restingRests.get(node);
    if (rest && rect && rest.x === left && rest.y === top && (rest.width !== rect.width || rest.height !== rect.height)) { restingStates.delete(node); restingHolds.delete(node); restingRests.delete(node); }
    const held = restingHolds.get(node);
    if (held) { if (rect) absoluteRects.set(node.id, { ...rect, x: held.x, y: held.y }); return held; }
    if (!rect || !Number.isFinite(left) || !Number.isFinite(top)) return next;
    if (left === next.x && top === next.y) { restingRests.set(node, { x: left, y: top, width: rect.width, height: rect.height }); return next; }
    let seen = restingStates.get(node); if (!seen) { seen = new Set(); restingStates.set(node, seen); }
    const state = `${left},${top},${rect.width},${rect.height}`;
    if (!seen.has(state)) { seen.add(state); restingMoves.set(node, { width: rect.width, height: rect.height }); return next; }
    const current = { x: left, y: top }; restingHolds.set(node, current); restingRests.set(node, { ...current, width: rect.width, height: rect.height }); absoluteRects.set(node.id, { ...rect, ...current });
    return current;
  };
  const dragRounding = (value: NonNullable<typeof drag>, id: string) => {
    const origin = value.snapApplied ? value.snapAbsolute?.get(id) : undefined;
    if (!origin) return { x: 0, y: 0 };
    const x = origin.x + value.previewX - value.originX; const y = origin.y + value.previewY - value.originY;
    return { x: Math.round(x) - x, y: Math.round(y) - y };
  };
  // Drag-start sizes of each dragged node, keyed by the drag's visual group.
  const dragStartSizes = new WeakMap<ReadonlyMap<string, Point>, ReadonlyMap<string, { width: number; height: number }>>();
  const refreshPreviewPositions = () => {
    const resizing = resizeSession.getState();
    const resizeNode = resizing && graph.nodes.find((node) => node.id === resizing.id);
    if (resizing && resizeNode) {
      const baseline = visualGeometryNodes(graph.nodes.map((node) => { const element = elements.get(node.id); const original = resizePreviewOriginals.get(node.id); return { ...node, origin: node.origin ?? defaultNodeOrigin, width: node.id === resizing.id ? resizing.initial.width : original?.width ?? (element?.offsetWidth || (node.width ?? initialWidth(node) ?? 240)), height: node.id === resizing.id ? resizing.initial.height : original?.height ?? (element?.offsetHeight || (node.height ?? initialHeight(node) ?? 48)) }; }));
      const before = resolveWorkflowHierarchy(baseline, [], hierarchyOptions).rects; const parent = resizeNode.parentId ? before.get(resizeNode.parentId) : undefined;
      const rect = { ...resizing.rect, x: resizing.rect.x + (parent?.x ?? 0), y: resizing.rect.y + (parent?.y ?? 0) };
      absoluteRects = canvasHierarchy(applyWorkflowChildRect(baseline, resizing.id, rect, { ...hierarchyOptions, mode: 'resize', handle: resizing.handle, keepAspectRatio: resizeNode.resizeConstraints?.keepAspectRatio, aspectRatioAnchor: resizeNode.resizeConstraints?.aspectRatioAnchor, ...(resizing.axisPlan ? { axisPlan: resizing.axisPlan } : {}) })).rects;
      return;
    }
    const geometry = graph.nodes.map((node) => {
      const origin = drag?.visualGroup.get(node.id);
      const rounding = drag && origin ? dragRounding(drag, node.id) : { x: 0, y: 0 };
      const position = resizing?.id === node.id ? { x: resizing.rect.x + (node.origin?.[0] ?? defaultNodeOrigin[0]) * resizing.rect.width, y: resizing.rect.y + (node.origin?.[1] ?? defaultNodeOrigin[1]) * resizing.rect.height } : drag && origin ? { x: origin.x + drag.previewX - drag.originX + rounding.x, y: origin.y + drag.previewY - drag.originY + rounding.y } : node.position;
      const element = elements.get(node.id); const preview = layoutPreview?.frame.get(node.id); const restored = restoredNodeSize(node.id, element);
      const width = preview?.width ?? (resizing?.id === node.id ? resizing.rect.width : restored?.width || element?.offsetWidth || (node.width ?? initialWidth(node) ?? 240)); const height = preview?.height ?? (resizing?.id === node.id ? resizing.rect.height : restored?.height || element?.offsetHeight || (node.height ?? initialHeight(node) ?? 48));
      // Decision 8 (i-b): the pointer moves a dragged node's rendered left/top, not its anchor, so a size change caused by
      // host CSS during the drag does not shift the node by origin × Δsize.
      const start = drag && origin && !preview && resizing?.id !== node.id ? dragStartSizes.get(drag.visualGroup)?.get(node.id) : undefined; const nodeOrigin = node.origin ?? defaultNodeOrigin;
      const anchored = start ? { x: position.x + nodeOrigin[0] * (width - start.width), y: position.y + nodeOrigin[1] * (height - start.height) } : position;
      return { ...node, origin: nodeOrigin, position: preview ? { x: preview.x, y: preview.y } : anchored, width, height };
    });
    absoluteRects = canvasHierarchy(geometry).rects;
  };
  const constrainMovement = (ids: Iterable<string>, dx: number, dy: number, lookup: ReadonlyMap<string, WorkflowCanvasNode> = nodes) => {
    let minX = -Infinity; let maxX = Infinity; let minY = -Infinity; let maxY = Infinity;
    for (const id of ids) {
      const node = lookup.get(id); const parent = node?.parentId ? lookup.get(node.parentId) : undefined;
      if (!node) continue;
      const nodeRect = absoluteRects.get(id); if (!nodeRect) continue;
      if (nodeExtent && (node.parentId || !Array.isArray(node.extent))) { minX = Math.max(minX, nodeExtent[0][0] - nodeRect.x); maxX = Math.min(maxX, nodeExtent[1][0] - nodeRect.x - nodeRect.width); minY = Math.max(minY, nodeExtent[0][1] - nodeRect.y); maxY = Math.min(maxY, nodeExtent[1][1] - nodeRect.y - nodeRect.height); }
      const parentRect = parent && node.extent === 'parent' && !node.expandParent ? absoluteRects.get(parent.id) : undefined;
      if (parentRect) { minX = Math.max(minX, parentRect.x - nodeRect.x); maxX = Math.min(maxX, parentRect.x + parentRect.width - nodeRect.x - nodeRect.width); minY = Math.max(minY, parentRect.y - nodeRect.y); maxY = Math.min(maxY, parentRect.y + parentRect.height - nodeRect.y - nodeRect.height); }
      if (Array.isArray(node.extent)) { const box = node.extent as WorkflowCoordinateExtent; const parentBox = node.parentId ? absoluteRects.get(node.parentId) : undefined; const x = parentBox?.x ?? 0, y = parentBox?.y ?? 0; minX = Math.max(minX, x + box[0][0] - nodeRect.x); maxX = Math.min(maxX, x + box[1][0] - nodeRect.x - nodeRect.width); minY = Math.max(minY, y + box[0][1] - nodeRect.y); maxY = Math.min(maxY, y + box[1][1] - nodeRect.y - nodeRect.height); }
    }
    return { x: minX <= maxX ? Math.max(minX, Math.min(maxX, dx)) : 0, y: minY <= maxY ? Math.max(minY, Math.min(maxY, dy)) : 0 };
  };
  const movementInputsEqual = (before: WorkflowCanvasGraph, after: WorkflowCanvasGraph, beforeRects: ReadonlyMap<string, WorkflowHierarchyRect>, afterRects: ReadonlyMap<string, WorkflowHierarchyRect>) => {
    const oldNodes = new Map(before.nodes.map(node => [node.id, node])); const newNodes = new Map(after.nodes.map(node => [node.id, node]));
    const selected = (graph: WorkflowCanvasGraph) => graph.nodes.filter(node => node.selected).map(node => node.id);
    const oldSelected = selected(before); const newSelected = selected(after);
    if (!equivalentSelection(oldSelected, newSelected)) return false;
    const relevant = new Set(oldSelected); const expandable = new Set<string>();
    const collect = (lookup: ReadonlyMap<string, WorkflowCanvasNode>) => {
      for (const id of oldSelected) {
        let node = lookup.get(id); const seen = new Set<string>(); let expands = true;
        while (node && !seen.has(node.id)) { seen.add(node.id); relevant.add(node.id); if (!node.parentId) break; if (expands && node.expandParent) expandable.add(node.parentId); else expands = false; node = lookup.get(node.parentId); }
      }
    };
    collect(oldNodes); collect(newNodes);
    for (const node of before.nodes) if (node.parentId && expandable.has(node.parentId)) relevant.add(node.id);
    for (const node of after.nodes) if (node.parentId && expandable.has(node.parentId)) relevant.add(node.id);
    const projection = (node: WorkflowCanvasNode | undefined) => node && ({ id: node.id, position: node.position, width: node.width, height: node.height, parentId: node.parentId, origin: node.origin, extent: node.extent, expandParent: node.expandParent, group: node.group, hidden: node.hidden, selected: node.selected, draggable: node.draggable });
    for (const id of relevant) if (!equivalentSelection(projection(oldNodes.get(id)), projection(newNodes.get(id))) || !equivalentSelection(beforeRects.get(id), afterRects.get(id))) return false;
    return true;
  };
  // Decision 8 (i-b): with a nonzero origin the anchor depends on the rendered size, which host CSS may derive from the
  // position. Convert the rendered preview left/top with the size read in the same frame, so the committed anchor
  // re-renders the state that was shown (a fixed point of the commit by construction).
  const renderedAnchor = (id: string, fallback: Point): Point => {
    const node = nodes.get(id); const element = elements.get(id); const view = doc.defaultView;
    const origin = node?.origin ?? defaultNodeOrigin;
    if (!node || !element || !view || (origin[0] === 0 && origin[1] === 0) || !element.isConnected || element.parentElement !== scene) return fallback;
    const style = view.getComputedStyle(element);
    if (style.position !== 'absolute' || style.boxSizing !== 'border-box') return fallback;
    const pixels = (value: string) => /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?px$/i.test(value) ? Number.parseFloat(value) : NaN;
    const left = pixels(element.style.left); const top = pixels(element.style.top); const width = pixels(style.width); const height = pixels(style.height);
    if (![left, top, width, height].every(Number.isFinite)) return fallback;
    const parent = node.parentId ? absoluteRects.get(node.parentId) : undefined;
    return { x: left - (parent?.x ?? 0) + origin[0] * width, y: top - (parent?.y ?? 0) + origin[1] * height };
  };
  const dragPositions = (value: NonNullable<typeof drag>) => [...value.visualGroup].map(([id, position]) => { const rounding = dragRounding(value, id); const anchor = { x: position.x + value.previewX - value.originX + rounding.x, y: position.y + value.previewY - value.originY + rounding.y }; return { id, position: value.moved ? renderedAnchor(id, anchor) : anchor }; });
  const alignmentCandidates = (value: NonNullable<typeof drag>, visual: boolean) => {
    const selected = value.group; const included = new Map<string, boolean>();
    const movesWithSelection = (id: string): boolean => {
      const path: string[] = []; let current: string | undefined = id;
      while (current !== undefined && !included.has(current)) { path.push(current); if (selected.has(current)) break; current = nodes.get(current)?.parentId; }
      let moves = current !== undefined && (selected.has(current) || included.get(current) === true);
      for (let i = path.length - 1; i >= 0; i--) { moves ||= selected.has(path[i]!); included.set(path[i]!, moves); }
      return included.get(id) ?? false;
    };
    return visibleNodes.flatMap(node => { const rect = absoluteRects.get(node.id); return rect && !movesWithSelection(node.id) ? [{ id: node.id, ...(visual ? fitNodeRect(node, rect) : rect) }] : []; });
  };
  const transformTranslation = (element: HTMLElement): Point | undefined => {
    const view = doc.defaultView!; const style = view.getComputedStyle(element);
    if ((style.rotate && style.rotate !== 'none') || (style.scale && style.scale !== 'none' && style.scale !== '1')) return;
    let x = 0; let y = 0;
    if (style.transform && style.transform !== 'none') {
      try { const matrix = new view.DOMMatrixReadOnly(style.transform); if (!matrix.is2D || matrix.a !== 1 || matrix.b !== 0 || matrix.c !== 0 || matrix.d !== 1) return; x = matrix.e; y = matrix.f; } catch { return; }
    }
    if (style.translate && style.translate !== 'none') {
      const parts = style.translate.trim().split(/\s+/); if (parts.length > 2 || parts.some(part => !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)px$/.test(part))) return;
      x += Number.parseFloat(parts[0]!); y += parts[1] ? Number.parseFloat(parts[1]) : 0;
    }
    return Number.isFinite(x) && Number.isFinite(y) ? { x, y } : undefined;
  };
  // Header offset inside its frame, from client rects. Chromium reports client rects in single precision, so dividing
  // by the zoom carries float32 noise (e.g. 7.99999 for 8) into graph positions. Without CSS translations the offset is
  // pure layout, which Chromium places in LayoutUnits (1/64 px); snapping recovers the exact layout offset.
  const headerLayoutOffset = (clientDelta: number, frameTranslation: Point, headerTranslation: Point) => {
    // D9: a uniform host scale is part of the client delta; rotation or skew keeps today's zoom-only divisor.
    const offset = clientDelta / (viewport.zoom * (paneHostScale() ?? 1));
    return frameTranslation.x === 0 && frameTranslation.y === 0 && headerTranslation.x === 0 && headerTranslation.y === 0 ? Math.round(offset * 64) / 64 : offset;
  };
  const groupHeaderPosition = (node: WorkflowCanvasNode) => {
    const position = dragPosition(node); const header = groupHeaders.get(node.id)?.header; const element = elements.get(node.id);
    // offsetLeft/Top are relative to the padding edge of an offset parent. The
    // expanded frame's border is part of its graph-space header position.
    const borderX = element && header?.offsetParent === element ? element.clientLeft : 0;
    const borderY = element && header?.offsetParent === element ? element.clientTop : 0;
    const frameTranslation = element && transformTranslation(element); const headerTranslation = header && transformTranslation(header);
    if (element && header && frameTranslation && headerTranslation && viewport.zoom > 0) {
      const frameRect = element.getBoundingClientRect(); const headerRect = header.getBoundingClientRect();
      return { x: position.x + headerLayoutOffset(headerRect.left - frameRect.left, frameTranslation, headerTranslation) + frameTranslation.x, y: position.y + headerLayoutOffset(headerRect.top - frameRect.top, frameTranslation, headerTranslation) + frameTranslation.y };
    }
    return header && header.offsetWidth > 0 && header.offsetHeight > 0 ? { x: position.x + header.offsetLeft + borderX + (frameTranslation?.x ?? 0) + (headerTranslation?.x ?? 0), y: position.y + header.offsetTop + borderY + (frameTranslation?.y ?? 0) + (headerTranslation?.y ?? 0) } : position;
  };
  function requestGroupToggle(id: string): number | undefined {
    if (destroyed) throw new Error('Workflow canvas has been destroyed.');
    const node = nodes.get(id); if (!node?.group || node.group.collapsible === false) return undefined;
    const requestId = ++groupRequestSequence;
    const anchorId = pendingGroupRequest?.revision === graphRevision ? pendingGroupRequest.anchorId : id;
    const request = { id, expanded: !node.group.expanded, requestId, revision: graphRevision, anchorId };
    pendingGroupRequest = request;
    for (const listener of [...groupToggleListeners]) if (groupToggleListeners.has(listener)) listener({ id, expanded: request.expanded, requestId });
    return requestId;
  }
  const paths = new Map<string, SVGPathElement>();
  const reconnectControls = new Map<string, { source: SVGCircleElement; target: SVGCircleElement }>();
  const edgeLabels = new Map<string, SVGTextElement>();
  const edgeLabelBackgrounds = new Map<string, SVGRectElement>();
  const edgeLabelMeasurements = new Map<string, { key: string; width: number; height: number }>();
  let edgeLabelObserver: ResizeObserver | undefined;
  const observedEdgeLabels = new WeakSet<Element>();
  let edgeLabelStyleObserver: MutationObserver | undefined;
  let cleanupLabelObservation = () => {};
  let cleanupFontShapeObservation = () => {};
  const labelStyleKeys = new Map<string, string[]>(); const labelBackgroundStyleKeys = new Map<string, string[]>();
  const applyLabelStyle = (element: SVGElement, style: WorkflowCanvasEdge['labelStyle'], keys: Map<string, string[]>, id: string) => {
    for (const key of keys.get(id) ?? []) element.style.removeProperty(key);
    element.style.pointerEvents = 'visiblePainted';
    const applied: string[] = [];
    for (const [property, value] of Object.entries(style ?? {})) {
      if (value == null) continue; const key = property.startsWith('--') ? property : property.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
      element.style.setProperty(key, String(value)); applied.push(key);
    }
    keys.set(id, applied);
  };
  type EdgeLabelMetrics = { key: string; width: number; height: number };
  type EdgeLabelBounds = { x: number; y: number; width: number; height: number };
  const measureEdgeLabel = (edge: WorkflowCanvasEdge, text: SVGTextElement): EdgeLabelMetrics | undefined => {
    const key = JSON.stringify([text.textContent, edge.labelStyle]); const cached = edgeLabelMeasurements.get(edge.id);
    if (cached?.key === key) return cached;
    try {
      const box = text.getBBox();
      if (Number.isFinite(box.width) && Number.isFinite(box.height) && box.width > 0 && box.height >= 0) return { key, width: box.width, height: box.height };
    } catch { /* The browser cannot measure a detached or hidden SVG label yet. */ }
    return undefined;
  };
  const labelBackgroundBounds = (edge: WorkflowCanvasEdge, point: Point, metrics: EdgeLabelMetrics): EdgeLabelBounds => {
    const [px, py] = edge.labelBgPadding ?? [8, 2];
    return { x: point.x - metrics.width / 2 - px, y: point.y - metrics.height / 2 - py, width: metrics.width + 2 * px, height: metrics.height + 2 * py };
  };
  const writeLabelBackground = (bg: SVGRectElement, bounds: EdgeLabelBounds | undefined) => {
    if (!bounds) { if (bg.getAttribute('visibility') !== 'hidden') bg.setAttribute('visibility', 'hidden'); return; }
    if (bg.hasAttribute('visibility')) bg.removeAttribute('visibility');
    for (const name of ['x', 'y', 'width', 'height'] as const) {
      const next = String(bounds[name]); if (bg.getAttribute(name) !== next) bg.setAttribute(name, next);
    }
    // The default look's pill: round ends of half the measured height.
    if (bg.hasAttribute('data-edge-label-pill')) { const radius = String(bounds.height / 2); if (bg.getAttribute('rx') !== radius) { bg.setAttribute('rx', radius); bg.setAttribute('ry', radius); } }
  };
  const usableMarkBounds = (bounds: EdgeLabelBounds | undefined) => bounds && Object.values(bounds).every(Number.isFinite) && bounds.width > 0 ? bounds : undefined;
  const readLabelTextBounds = (id: string): EdgeLabelBounds | null => {
    const label = edgeLabels.get(id); if (!label || typeof label.getBBox !== 'function') return null;
    try { const box = label.getBBox(); if ([box.x, box.y, box.width, box.height].every(Number.isFinite) && box.width > 0 && box.height >= 0) return { x: box.x, y: box.y, width: box.width, height: box.height }; }
    catch { /* The browser cannot measure a detached or hidden SVG label yet. */ }
    return null;
  };
  const writeFailureMark = (id: string, point: Point, bounds: EdgeLabelBounds | null) => {
    const mark = failureMarks.get(id); if (!mark) return;
    const position = workflowFailureMarkPosition(point, bounds, { size: 16, gap: 4 });
    const transform = `translate(${position.x - 8} ${position.y - 8}) scale(${16 / 24})`;
    if (mark.getAttribute('transform') !== transform) mark.setAttribute('transform', transform);
  };
  type EdgeLabelPlacement = { edge: WorkflowCanvasEdge; point: Point };
  // Every read precedes every write, so any number of labels costs one browser layout instead of one each.
  // A read can reach host code; once that code replaces the draw, its own pass has already placed the labels.
  const placeEdgeLabels = (placements: readonly EdgeLabelPlacement[], isCurrent: () => boolean, withFailureMarks = true) => {
    const writes: (() => void)[] = [];
    for (const { edge, point } of placements) {
      if (!isCurrent()) return;
      const text = edgeLabels.get(edge.id); const bg = edgeLabelBackgrounds.get(edge.id);
      let bounds: EdgeLabelBounds | undefined;
      if (text && bg) {
        const metrics = measureEdgeLabel(edge, text); if (!isCurrent()) return;
        if (metrics) { edgeLabelMeasurements.set(edge.id, metrics); bounds = labelBackgroundBounds(edge, point, metrics); }
        writes.push(() => writeLabelBackground(bg, bounds));
      }
      if (withFailureMarks && failureMarks.has(edge.id)) {
        const markBounds = usableMarkBounds(bounds) ?? readLabelTextBounds(edge.id); if (!isCurrent()) return;
        writes.push(() => writeFailureMark(edge.id, point, markBounds));
      }
    }
    for (const write of writes) write();
  };
  const positionFailureMarks = (ids: Iterable<string>) => {
    const revision = graphRevision; const writes: (() => void)[] = [];
    for (const id of ids) {
      const route = currentRoutes.get(id); if (!route || !failureMarks.has(id)) continue;
      const bg = edgeLabelBackgrounds.get(id); const value = (name: string) => Number(bg!.getAttribute(name));
      const background = bg && bg.getAttribute('visibility') !== 'hidden' ? usableMarkBounds({ x: value('x'), y: value('y'), width: value('width'), height: value('height') }) : undefined;
      const bounds = background ?? readLabelTextBounds(id); if (destroyed || graphRevision !== revision) return;
      writes.push(() => writeFailureMark(id, route.label, bounds));
    }
    for (const write of writes) write();
  };
  let observer: ResizeObserver | undefined;
  const nodeLabels = new Map<string, HTMLElement>();
  const nodeShapes = new Map<string, SVGSVGElement>();
  const nodeStyleKeys = new Map<string, string[]>();
  const nodeTraceOpacity = new WeakMap<HTMLElement, { base: string; priority: string; applied: string; appliedPriority: string }>();
  const nodePreviewShadow = new WeakMap<HTMLElement, { base: string; priority: string; applied: string; appliedPriority: string }>();
  const nodeHostAttributes = new Map<string, Map<string, string>>();
  const nodeHostListeners = new Map<string, Map<string, WorkflowHostListener>>();
  const edgeHostAttributes = new Map<string, Map<string, string>>();
  const edgeHostListeners = new Map<string, Map<string, WorkflowHostListener>>();
  const syncHostAttributes = (kind: 'node' | 'edge', id: string, element: Element, attributes?: WorkflowNodeDOMAttributes) => {
    const values = kind === 'node' ? nodeHostAttributes : edgeHostAttributes;
    const listeners = kind === 'node' ? nodeHostListeners : edgeHostListeners;
    const { values: nextAttributes, listeners: nextListeners } = parseHostAttributes(attributes, kind);
    for (const [name] of values.get(id) ?? []) if (!nextAttributes.has(name)) element.removeAttribute(name);
    for (const [name, value] of nextAttributes) if (element.getAttribute(name) !== value) element.setAttribute(name, value);
    for (const [name, old] of listeners.get(id) ?? []) if (!nextListeners.has(name) && old.invoker) element.removeEventListener(old.event, old.invoker, old.options);
    for (const [name, next] of nextListeners) {
      const old = listeners.get(id)?.get(name);
      if (old) { old.listener = next.listener; nextListeners.set(name, old); }
      else {
        next.invoker = event => {
          if (!canvasListenerScopeAlive) return;
          const handlers = next.listener;
          if (typeof handlers === 'function') { handlers.call(element, event); return; }
          let stopped = false; const original = event.stopImmediatePropagation; const own = Object.prototype.hasOwnProperty.call(event, 'stopImmediatePropagation');
          event.stopImmediatePropagation = () => { stopped = true; original.call(event); };
          try {
            for (const handler of handlers.slice()) {
              if (stopped || !canvasListenerScopeAlive) break;
              try { handler.call(element, event); } catch (error) { const report = doc.defaultView?.reportError; if (!report) throw error; report.call(doc.defaultView, error); }
            }
          } finally { if (own) event.stopImmediatePropagation = original; else delete (event as Partial<Event>).stopImmediatePropagation; }
        };
        element.addEventListener(next.event, next.invoker, next.options);
      }
    }
    values.set(id, nextAttributes); listeners.set(id, nextListeners);
  };
  const syncNodeHostAttributes = (id: string, element: HTMLElement, attributes?: WorkflowNodeDOMAttributes) => syncHostAttributes('node', id, element, attributes);
  const customNodes = new Map<string, { type: string; container: HTMLElement; handle: WorkflowRendererHandle<WorkflowCanvasRendererContext>; geometry: WorkflowCanvasRendererContext['geometry'] }>();
  const builtCards = new Map<string, { container: HTMLElement; handle: ReturnType<typeof nodeCardRenderer.factory> }>();
  const groupHeaders = new Map<string, ReturnType<typeof createWorkflowGroupHeader>>();
  /** Content containers already in their node's element whose content is not drawn yet. */
  const contentHolders = new Map<string, HTMLElement>();
  /** Nodes whose element was made for the content that follows it. */
  const emptyBoxes = new Set<string>();
  const overflowAdvisory = options.onNodeContentOverflow ? createWorkflowNodeOverflowAdvisory(options.onNodeContentOverflow) : undefined;
  const overflowNodes = new Set<string>();
  let overflowFrame: number | undefined;
  const overflowDirty = createWorkflowOverflowDirtySet();
  /**
   * Containment in a border box with CSS border radii (CSS Backgrounds 3, corner shaping and overlap scaling).
   * Returns undefined when a radius cannot be resolved, so the caller keeps its previous outline query.
   */
  const cssRoundedBoxContains = (style: CSSStyleDeclaration, width: number, height: number) => {
    const corner = (name: string): [number, number] | undefined => {
      const parts = style.getPropertyValue(name).trim().split(/\s+/); if (parts.length < 1 || parts.length > 2 || !parts[0]) return;
      const resolve = (value: string, basis: number) => { const match = value.match(/^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)(px|%)$/i); if (!match) return NaN; const number = Number(match[1]); return Math.max(0, match[2] === '%' ? number * basis / 100 : number); };
      const x = resolve(parts[0], width); const y = resolve(parts[1] ?? parts[0], height);
      return Number.isFinite(x) && Number.isFinite(y) ? (x === 0 || y === 0 ? [0, 0] : [x, y]) : undefined;
    };
    const tl = corner('border-top-left-radius'); const tr = corner('border-top-right-radius'); const br = corner('border-bottom-right-radius'); const bl = corner('border-bottom-left-radius');
    if (!tl || !tr || !br || !bl) return;
    // CSS Borders 4 `corner-shape`: each corner is superellipse(K); round (or an engine without the property) is 1.
    // An unparsed value returns undefined, so the caller keeps its previous outline query.
    const shapeOf = (name: string): number | undefined => {
      const value = style.getPropertyValue(name).trim().toLowerCase(); if (!value || value === 'round') return 1;
      const keyword: Record<string, number> = { squircle: 2, bevel: 0, scoop: -1, notch: -Infinity, square: Infinity }; if (value in keyword) return keyword[value];
      const match = value.match(/^superellipse\(\s*(-?infinity|[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?)\s*\)$/); if (!match) return;
      return match[1] === 'infinity' ? Infinity : match[1] === '-infinity' ? -Infinity : Number(match[1]);
    };
    const shapes = ['corner-top-left-shape', 'corner-top-right-shape', 'corner-bottom-right-shape', 'corner-bottom-left-shape'].map(shapeOf);
    if (shapes.some(shape => shape === undefined)) return;
    const sums: [number, number][] = [[width, tl[0] + tr[0]], [width, bl[0] + br[0]], [height, tl[1] + bl[1]], [height, tr[1] + br[1]]];
    const factor = Math.min(1, ...sums.map(([side, sum]) => sum > 0 ? side / sum : 1));
    const radii = [tl, tr, br, bl].map(([x, y]) => [x * factor, y * factor] as const);
    return (point: Readonly<{ x: number; y: number }>) => {
      const { x, y } = point; if (!(x >= 0 && x <= width && y >= 0 && y <= height)) return false;
      const centres = [[radii[0]![0], radii[0]![1]], [width - radii[1]![0], radii[1]![1]], [width - radii[2]![0], height - radii[2]![1]], [radii[3]![0], height - radii[3]![1]]] as const;
      for (const [index, [rx, ry]] of radii.entries()) {
        if (rx === 0 || ry === 0) continue; const [cx, cy] = centres[index]!;
        const outsideX = index === 0 || index === 3 ? x < cx : x > cx; const outsideY = index < 2 ? y < cy : y > cy;
        if (!outsideX || !outsideY) continue;
        // Normalised depth into the corner (0 at the curve centre, 1 at the box corner); superellipse(K) has exponent
        // 2^|K|, convex for K >= 0 and mirrored into the corner (concave) for K < 0.
        const u = Math.min(1, Math.abs(x - cx) / rx); const v = Math.min(1, Math.abs(y - cy) / ry); const k = shapes[index]!;
        if (k === Infinity) continue; if (k === -Infinity) return false;
        const e = 2 ** Math.abs(k);
        if (k >= 0 ? u ** e + v ** e > 1 : (1 - u) ** e + (1 - v) ** e < 1) return false;
      }
      return true;
    };
  };
  const runOverflowMeasurement = (ids?: readonly string[]) => {
    if (!overflowAdvisory || destroyed) return;
    const view = doc.defaultView; const current = new Set<string>();
    const candidates = ids ? ids.flatMap(id => { const node = measurementNodes.get(id); return node && measurementVisibleIds.has(id) ? [node] : []; }) : visibleNodes;
    for (const node of candidates) {
      if (culledElements.has(node.id)) { if (overflowNodes.has(node.id)) current.add(node.id); continue; }
      const card = builtCards.get(node.id); const element = elements.get(node.id);
      if (!card || !element) continue;
      current.add(node.id); overflowNodes.add(node.id);
      const box = element.getBoundingClientRect(); let width = element.offsetWidth; let height = element.offsetHeight;
      // F18: offsetWidth/Height round to whole px while content rects are fractional. The computed border box is the
      // same transform-independent layout size, unrounded; it is used only when it agrees with the offset size.
      if (view && width > 0 && height > 0) {
        const style = view.getComputedStyle(element); const px = (name: string) => Number.parseFloat(style.getPropertyValue(name));
        const extra = style.boxSizing === 'border-box' ? [0, 0] : [px('padding-left') + px('padding-right') + px('border-left-width') + px('border-right-width'), px('padding-top') + px('padding-bottom') + px('border-top-width') + px('border-bottom-width')];
        const exactWidth = px('width') + extra[0]!; const exactHeight = px('height') + extra[1]!;
        if (Math.abs(exactWidth - width) < 1 && Math.abs(exactHeight - height) < 1) { width = exactWidth; height = exactHeight; }
      }
      const rootCard = card.container.querySelector<HTMLElement>('[data-workflow-node-card]');
      const content = rootCard?.querySelector<HTMLElement>(rootCard.dataset.detail === 'overview' ? '[data-card-overview]' : '[data-card-rows]');
      const bounds = width > 0 && height > 0 ? { x: 0, y: 0, width, height } : null;
      const path = nodeShapes.get(node.id)?.querySelector<SVGPathElement>('[data-node-shape]') ?? doc.createElementNS(svgNamespace, 'path');
      if (bounds && !node.shape) path.setAttribute('d', shapeOutline('rect', 0, 0, width, height, Number.parseFloat(view?.getComputedStyle(element).borderTopLeftRadius ?? '') || 0));
      else if (bounds && node.shape === 'rect') path.setAttribute('d', shapeOutline('rect', 0, 0, width, height, Number.parseFloat(view?.getComputedStyle(element).borderTopLeftRadius ?? '') || 0));
      const unresolved = !view || !bounds || !(box.width > 0 && box.height > 0) || !content || typeof path.isPointInFill !== 'function' || typeof view.DOMPoint !== 'function' || doc.fonts?.status === 'loading';
      if (unresolved) { overflowAdvisory.update({ id: node.id, bounds, content: null }); continue; }
      const boxes: WorkflowContentRect[] = []; let measurable = true;
      const append = (rect: DOMRect) => {
        if (!(rect.width > 0 && rect.height > 0)) return;
        const rounded = (value: number) => Math.round(value * 10000) / 10000;
        boxes.push({ x: rounded((rect.left - box.left) / viewport.zoom), y: rounded((rect.top - box.top) / viewport.zoom), width: rounded(rect.width / viewport.zoom), height: rounded(rect.height / viewport.zoom) });
      };
      const walker = doc.createTreeWalker(content, view.NodeFilter.SHOW_TEXT);
      for (let item = walker.nextNode(); item; item = walker.nextNode()) {
        if (!item.textContent?.trim()) continue;
        const parent = item.parentElement; if (!parent || parent.closest('[hidden]') || view.getComputedStyle(parent).display === 'none' || view.getComputedStyle(parent).visibility === 'hidden') continue;
        const range = doc.createRange(); range.selectNodeContents(item);
        if (typeof range.getClientRects !== 'function') { measurable = false; break; }
        const rects = range.getClientRects(); if (!rects.length) { measurable = false; break; }
        for (const rect of rects) append(rect);
      }
      for (const image of content.querySelectorAll<HTMLImageElement>('img:not([hidden])')) if (!image.closest('[hidden]') && view.getComputedStyle(image).visibility !== 'hidden') { if (!image.complete || !image.naturalWidth) measurable = false; else append(image.getBoundingClientRect()); }
      if (!measurable) { overflowAdvisory.update({ id: node.id, bounds, content: null }); continue; }
      // Rect and unshaped cards have no rendered outline path; a detached SVG path never reports a fill hit in
      // Chromium, so test the card's own CSS rounded border box instead. Shaped cards keep their attached outline.
      const rounded = !nodeShapes.has(node.id) && bounds ? cssRoundedBoxContains(view.getComputedStyle(element), bounds.width, bounds.height) : undefined;
      overflowAdvisory.update({ id: node.id, bounds, content: boxes, containsPoint: rounded ?? (point => path.isPointInFill(new view.DOMPoint(point.x, point.y))) });
    }
    for (const id of ids ?? overflowNodes) if (!current.has(id) && overflowNodes.has(id)) { overflowAdvisory.remove(id); overflowNodes.delete(id); }
  };
  const flushOverflowMeasurement = () => {
    overflowFrame = undefined;
    runOverflowMeasurement(overflowDirty.take());
  };
  const queueOverflowMeasurement = () => {
    if (!overflowAdvisory || destroyed || overflowFrame !== undefined) return;
    const view = doc.defaultView;
    if (!view?.requestAnimationFrame) { flushOverflowMeasurement(); return; }
    overflowFrame = view.requestAnimationFrame(flushOverflowMeasurement);
  };
  scheduleOverflowMeasurement = () => { overflowDirty.invalidateAll(); queueOverflowMeasurement(); };
  scheduleOverflowNodes = (ids) => { overflowDirty.invalidate(ids); queueOverflowMeasurement(); };
  const cleanupOverflowMeasurement = () => {
    if (overflowFrame !== undefined) doc.defaultView?.cancelAnimationFrame(overflowFrame);
    overflowFrame = undefined; overflowDirty.clear(); doc.fonts?.removeEventListener('loading', scheduleOverflowMeasurement); doc.fonts?.removeEventListener('loadingdone', scheduleOverflowMeasurement); doc.fonts?.removeEventListener('loadingerror', scheduleOverflowMeasurement);
    root.removeEventListener('load', scheduleOverflowMeasurement, true); root.removeEventListener('error', scheduleOverflowMeasurement, true);
    overflowAdvisory?.destroy(); overflowNodes.clear();
  };
  const customEdges = new Map<string, { type: string; container: SVGGElement; handle: WorkflowRendererHandle<WorkflowCanvasRendererContext> }>();
  const customEdgeLabels = new Map<string, { type: string; container: SVGGElement; handle: WorkflowRendererHandle<WorkflowCanvasRendererContext> }>();
  const customLabelOpacity = new WeakMap<SVGElement, { base: string; applied: string }>();
  const customEdgeOpacity = new WeakMap<SVGElement, { base: string; basePriority: string; applied: string; appliedPriority: string }>();
  const handleIndex = createWorkflowHandleIndex();
  type MountedHandle = { container: HTMLElement; descriptor?: WorkflowCanvasHandle; type?: string; renderer?: WorkflowRendererHandle<WorkflowCanvasRendererContext>; geometry?: WorkflowCanvasRendererContext['geometry'] };
  const mountedHandles = new Map<string, Map<string, MountedHandle>>();
  const handleKey = (handle: WorkflowCanvasHandle) => JSON.stringify([handle.kind, handle.id]);
  const connectionRadius = options.connection?.radius ?? 20;
  if (!Number.isFinite(connectionRadius) || connectionRadius < 0) throw new TypeError('Connection radius must be a nonnegative finite number.');
  const connectionRadiusUnits = options.connection?.radiusUnits === undefined ? 'screen' : options.connection.radiusUnits;
  if (connectionRadiusUnits !== 'screen' && connectionRadiusUnits !== 'flow') throw new TypeError('Invalid connection radius units.');
  if (!Number.isFinite(autoPanPolicy.connection.speed) || autoPanPolicy.connection.speed < 0) throw new TypeError('Connection auto-pan speed must be a nonnegative finite number.');
  let connectionPanFrame: number | undefined;
  let connectionPanEpoch = 0;
  let connectionPanPoint: { x: number; y: number } | undefined;
  const stopConnectionPan = () => {
    if (connectionPanFrame !== undefined) doc.defaultView?.cancelAnimationFrame(connectionPanFrame);
    connectionPanFrame = undefined; connectionPanPoint = undefined; pendingConnectionPan = undefined; connectionPanEpoch++;
  };
  const connectionLayer = doc.createElementNS(svgNamespace, 'svg');
  connectionLayer.dataset.workflowConnectionLayer = '';
  connectionLayer.setAttribute('aria-hidden', 'true');
  Object.assign(connectionLayer.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' });
  scene.append(connectionLayer);
  const containerStyleDefaults = new Map<string, { value: string; priority: string }>();
  let containerStyleKeys: string[] = [];
  let connectionLineContainerStyle = { ...options.connection?.lineContainerStyle };
  const applyConnectionContainerStyle = () => {
    for (const key of containerStyleKeys) { const prior = containerStyleDefaults.get(key)!; if (prior.value) connectionLayer.style.setProperty(key, prior.value, prior.priority); else connectionLayer.style.removeProperty(key); }
    containerStyleKeys = [];
    for (const [property, value] of Object.entries(connectionLineContainerStyle)) {
      const key = property.startsWith('--') ? property : property.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
      if (!containerStyleDefaults.has(key)) containerStyleDefaults.set(key, { value: connectionLayer.style.getPropertyValue(key), priority: connectionLayer.style.getPropertyPriority(key) });
      if (value != null) { connectionLayer.style.setProperty(key, String(value)); containerStyleKeys.push(key); }
    }
  };
  applyConnectionContainerStyle();
  const connectionPreview = doc.createElementNS(svgNamespace, 'path');
  connectionPreview.dataset.connectionPreview = '';
  connectionPreview.setAttribute('fill', 'none');
  connectionPreview.setAttribute('stroke', workflowDefaultEdgeInk);
  connectionPreview.setAttribute('stroke-width', '2');
  connectionPreview.setAttribute('stroke-dasharray', '5 4');
  connectionPreview.style.display = 'none';
  let connectionLineClass = options.connection?.lineClass ?? '';
  let connectionLineStyle = { ...options.connection?.lineStyle };
  let connectionLineType = options.connection?.lineType;
  let connectionLineMarkerStart = options.connection?.lineMarkerStart == null || typeof options.connection.lineMarkerStart === 'string' ? options.connection?.lineMarkerStart : { ...options.connection.lineMarkerStart };
  let connectionLineMarkerEnd = options.connection?.lineMarkerEnd == null || typeof options.connection.lineMarkerEnd === 'string' ? options.connection?.lineMarkerEnd : { ...options.connection.lineMarkerEnd };
  const connectionMarkers = new Map<'start' | 'end', SVGMarkerElement>();
  let connectionLineStyleKeys: string[] = [];
  const applyConnectionLineAppearance = () => {
    for (const key of connectionLineStyleKeys) connectionPreview.style.removeProperty(key);
    connectionLineStyleKeys = [];
    for (const [property, value] of Object.entries(connectionLineStyle)) {
      if (value == null) continue; const key = property.startsWith('--') ? property : property.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
      connectionPreview.style.setProperty(key, String(value)); connectionLineStyleKeys.push(key);
    }
    if (connectionLineClass) connectionPreview.setAttribute('class', connectionLineClass); else connectionPreview.removeAttribute('class');
    for (const [suffix, value] of [['start',connectionLineMarkerStart],['end',connectionLineMarkerEnd]] as const) {
      const markerValue=resolveWorkflowMarker(value);
      if (markerValue.kind === 'none') { connectionPreview.removeAttribute(`marker-${suffix}`); connectionMarkers.get(suffix)?.remove(); connectionMarkers.delete(suffix); continue; }
      if (markerValue.kind === 'reference') { connectionPreview.setAttribute(`marker-${suffix}`,markerValue.cssUrl); connectionMarkers.get(suffix)?.remove(); connectionMarkers.delete(suffix); continue; }
      let item=connectionMarkers.get(suffix);if (!item) {item=doc.createElementNS(svgNamespace,'marker');item.id=`${markerId}-connection-${suffix}`;item.setAttribute('viewBox','0 0 10 10');item.setAttribute('refX',suffix==='start'?'1':'9');item.setAttribute('refY','5');item.append(doc.createElementNS(svgNamespace,'path'));defs.append(item);connectionMarkers.set(suffix,item);}
      item.setAttribute('markerWidth',String(markerValue.width));item.setAttribute('markerHeight',String(markerValue.height));item.setAttribute('markerUnits',markerValue.markerUnits);item.setAttribute('orient',markerValue.orient);
      const shape=item.firstElementChild!;const color=markerValue.color ?? workflowDefaultEdgeInk;markerGeometry(item,shape,suffix,markerValue.type==='arrow'?'open':'closed',true);shape.setAttribute('fill',markerValue.type==='arrow'?'none':color);shape.setAttribute('stroke',color);shape.setAttribute('stroke-width',String(markerValue.strokeWidth));connectionPreview.setAttribute(`marker-${suffix}`,`url(#${item.id})`);
    }
  };
  applyConnectionLineAppearance();
  connectionLayer.append(connectionPreview);
  let connectionLineHost = doc.createElementNS(svgNamespace, 'g');
  connectionLayer.append(connectionLineHost);
  let customConnectionLine: { update(context: Readonly<WorkflowConnectionLineContext>): void; dispose(): void } | undefined;
  let connectionLineRevision = 0;
  let connectionGestureRevision = 0;
  let updatingConnectionLine = false;
  let pendingConnectionLine: { line: NonNullable<typeof customConnectionLine>; context: Readonly<WorkflowConnectionLineContext>; gesture: number } | undefined;
  let connectionLineTimer: number | undefined;
  const clearPendingConnectionLine = () => {
    pendingConnectionLine = undefined;
    if (connectionLineTimer !== undefined) { doc.defaultView!.clearTimeout(connectionLineTimer); connectionLineTimer = undefined; }
  };
  const updateConnectionLine = (line: NonNullable<typeof customConnectionLine>, context: Readonly<WorkflowConnectionLineContext>) => {
    if (updatingConnectionLine) { pendingConnectionLine = { line, context, gesture: connectionGestureRevision }; return; }
    clearPendingConnectionLine();
    updatingConnectionLine = true;
    try { line.update(context); }
    finally {
      updatingConnectionLine = false;
      if (pendingConnectionLine && connectionLineTimer === undefined) {
        connectionLineTimer = doc.defaultView!.setTimeout(() => {
          connectionLineTimer = undefined;
          const pending = pendingConnectionLine; pendingConnectionLine = undefined;
          if (!pending || destroyed || connectionGestureRevision !== pending.gesture || customConnectionLine !== pending.line) return;
          try { updateConnectionLine(pending.line, pending.context); }
          catch (error) {
            const failures: unknown[] = [error];
            if (!destroyed && connectionGestureRevision === pending.gesture && customConnectionLine === pending.line) {
              connectionPreview.style.display = 'none';
              const pointer = connectionPointer; releaseConnectionPointer();
              try { stopConnectionPan(); } catch (failure) { failures.push(failure); }
              try { if (pointer !== undefined && root.hasPointerCapture?.(pointer)) root.releasePointerCapture(pointer); } catch (failure) { failures.push(failure); }
              try { sourceTouchCleanup?.(); connectionSession.fail(); } catch (failure) { failures.push(failure); }
              if (!destroyed && connectionGestureRevision === pending.gesture && customConnectionLine === pending.line) {
                try { disposeConnectionLine(); } catch (failure) { failures.push(failure); }
              }
            }
            try { lifecycle.reportError({ code: 'CONNECTION_LINE_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'connection' }); } catch (failure) { failures.push(failure); }
            if (failures.length > 1) throw new AggregateError(failures, 'Connection line update and cleanup failed.');
            throw error;
          }
        }, 0);
      }
    }
  };
  const renewConnectionLineHost = () => {
    const previous = connectionLineHost;
    connectionLineHost = doc.createElementNS(svgNamespace, 'g');
    connectionLayer.append(connectionLineHost);
    previous.remove();
    return previous;
  };
  const disposeConnectionLine = () => {
    clearPendingConnectionLine();
    const current = customConnectionLine; customConnectionLine = undefined;
    const previousHost = renewConnectionLineHost();
    try { current?.dispose(); }
    catch (error) { lifecycle.reportError({ code: 'CONNECTION_LINE_DISPOSE_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'connection' }); throw error; }
    finally { previousHost.replaceChildren(); }
  };
  const connectionSession = createWorkflowConnectionSession({
    mode: options.connection?.mode,
    validate: options.connection?.validate,
    dragThreshold: options.connection?.dragThreshold,
    onCommit: (connection, reconnect) => {
      const source = nodes.get(connection.source); const target = nodes.get(connection.target);
      if (!source || !target || !canConnect(source) || !canConnect(target)) return 'cancelled';
      const lookup = (node: WorkflowCanvasNode, kind: WorkflowHandleType, id: string | null) => (canvasNodeHandles(node)).find((handle) => handle.kind === kind && (id === null || handle.id === id));
      const sourceHandle = lookup(source, 'source', connection.sourceHandle) ?? (options.connection?.mode === 'loose' ? lookup(source, 'target', connection.sourceHandle) : undefined);
      const targetHandle = lookup(target, 'target', connection.targetHandle) ?? (options.connection?.mode === 'loose' ? lookup(target, 'source', connection.targetHandle) : undefined);
      if (!sourceHandle || !targetHandle || sourceHandle.connectable === false || targetHandle.connectable === false) return 'cancelled';
      const old = reconnect && graphState.getEdge(reconnect.edgeId);
      if (reconnect && (!old || !canReconnectEdge(old, reconnect.endpoint))) return 'cancelled';
      let advisoryError: unknown; let advisoryErrorPresent = false;
      const advisoryCallback = options.connection?.onCapacityAdvisory;
      const advisoryGraph = advisoryCallback && (sourceHandle.capacityAdvisory !== undefined || targetHandle.capacityAdvisory !== undefined) ? graphState.getSnapshot() : undefined;
      if (advisoryCallback && advisoryGraph) {
        const entries = [
          { nodeId: source.id, handle: sourceHandle },
          { nodeId: target.id, handle: targetHandle },
        ];
        for (const { nodeId, handle } of entries) {
          if (destroyed || !equivalentSelection(advisoryGraph, graphState.getSnapshot())) break;
          const defaultHandle = canvasNodeHandles(nodes.get(nodeId)).find(item => item.kind === handle.kind);
          const advisory = getWorkflowHandleCapacityAdvisory(nodeId, handle.kind, handle.id, handle.capacityAdvisory, advisoryGraph.edges, defaultHandle ? { defaultHandleId: defaultHandle.id, ...(options.connection?.mode === 'loose' ? { looseHandles: canvasNodeHandles(nodes.get(nodeId)) } : {}) } : undefined);
          if (!advisory) continue;
          try { advisoryCallback(Object.freeze(advisory)); }
          catch {
            try { lifecycle.reportError({ code: 'HANDLE_CAPACITY_ADVISORY_FAILED', message: 'The handle capacity advisory callback failed.', stage: 'connection', elementId: nodeId }); }
            catch (error) { if (!advisoryErrorPresent) { advisoryError = error; advisoryErrorPresent = true; } }
          }
        }
      }
      const commit = (): WorkflowConnectionCommit => {
      if (destroyed || (advisoryGraph && !equivalentSelection(advisoryGraph, graphState.getSnapshot()))) return 'cancelled';
      const hostCommit = options.connection?.onCommit?.(connection, reconnect);
      if (hostCommit !== undefined) return hostCommit;
      const liveSource = nodes.get(connection.source); const liveTarget = nodes.get(connection.target);
      if (!liveSource || !liveTarget || !canConnect(liveSource) || !canConnect(liveTarget)) return 'cancelled';
      if (old) {
        const result = graphState.reconnectEdge(old.id, connection, { shouldReplaceId: options.connection?.reconnectReplaceId });
        return result ? result.status : 'cancelled';
      }
      let id: string;
      if (options.connection?.createEdgeId) id = options.connection.createEdgeId(connection);
      else { do { id = `workflow-edge-${++edgeSequence}`; } while (graphState.getEdge(id)); }
      if (!id || graphState.getEdge(id)) throw new Error('Connection edge ID is empty or already exists.');
      const edge: WorkflowCanvasEdge = { ...defaultEdgeOptions, id, ...connection };
      let proposed = false;
      const unsubscribe = graphState.subscribeProposals((proposal) => { if (proposal.collection === 'edges') proposed = true; });
      try { graphState.proposeChanges({ edges: [{ type: 'add', item: edge }] }); }
      finally { unsubscribe(); }
      const committed = graphState.getEdge(id);
      if (!proposed && !committed) return 'cancelled';
      if (committed && committed.source === edge.source && committed.target === edge.target && (committed.sourceHandle ?? null) === edge.sourceHandle && (committed.targetHandle ?? null) === edge.targetHandle) return 'committed';
      return proposed ? 'proposed' : 'cancelled';
      };
      let result: WorkflowConnectionCommit;
      try { result = commit(); }
      catch (error) { if (advisoryErrorPresent) throw new AggregateError([advisoryError, error], 'Connection and advisory diagnostic both failed.'); throw error; }
      if (advisoryErrorPresent) throw advisoryError;
      return result;
    },
  });
  // Same error as screenToFlowPosition: a singular host transform has no inverse. Observers skip a gesture, scroll or
  // viewport update that raises it (the last observation stays) and report it only from an explicit refresh.
  const mapScreenToPane = (point: Point): Point => { const toPane = paneMapper(); if (!toPane) throw new RangeError('Screen position cannot be mapped through a non-invertible host transform.'); return toPane(point.x, point.y); };
  const connectionObservers = new Set<ReturnType<typeof observeWorkflowConnection>>();
  const createConnectionObserver = () => {
    if (destroyed) throw new Error('Workflow canvas has been destroyed.');
    const observer = observeWorkflowConnection(connectionSession, {
      screenToFlow: point => { const pane = mapScreenToPane(point); return { x: (pane.x - viewport.x) / viewport.zoom, y: (pane.y - viewport.y) / viewport.zoom }; },
      subscribeViewport: listener => {
        const onViewport = () => listener();
        viewportListeners.add(onViewport); doc.addEventListener('scroll', onViewport, true); doc.defaultView?.addEventListener('resize', onViewport);
        return () => { viewportListeners.delete(onViewport); doc.removeEventListener('scroll', onViewport, true); doc.defaultView?.removeEventListener('resize', onViewport); };
      },
    });
    const destroyObserver = observer.destroy;
    const owned = { ...observer, destroy: () => { try { destroyObserver(); } finally { connectionObservers.delete(owned); } } };
    connectionObservers.add(owned); return owned;
  };
  const geometryListeners = new Set<() => void>();
  const geometryObservers = new Set<ReturnType<typeof observeWorkflowConnectionGeometry<WorkflowCanvasNode>>>();
  const readInternalNode = (id: string) => getWorkflowInternalNode(id, {
    getNode: nodeId => { const node = measurementNodes.get(nodeId); return node === undefined ? undefined : copyValue(node, new WeakMap()); },
    getGeometry: nodeId => {
      const rect = absoluteRects.get(nodeId); if (!rect) return undefined;
      const element = elements.get(nodeId);
      const cached = culledElements.has(nodeId) ? measuredNodeSizes.get(nodeId) : undefined;
      return { positionAbsolute: { x: rect.x, y: rect.y }, measured: { ...((element?.offsetWidth || cached?.width) ? { width: element?.offsetWidth || cached!.width } : {}), ...((element?.offsetHeight || cached?.height) ? { height: element?.offsetHeight || cached!.height } : {}) } };
    },
    getHandleBounds: nodeId => {
      const node = nodes.get(nodeId); if (!node || !elements.has(nodeId)) return undefined;
      const bounds = handleIndex.list(nodeId);
      return bounds.length === canvasNodeHandles(node).length ? bounds : undefined;
    },
  });
  const createConnectionGeometryObserver = () => {
    if (destroyed) throw new Error('Workflow canvas has been destroyed.');
    const source = createConnectionObserver();
    let observer: ReturnType<typeof observeWorkflowConnectionGeometry<WorkflowCanvasNode>>;
    try {
      observer = observeWorkflowConnectionGeometry(source, {
        getInternalNode: readInternalNode,
        screenToPane: mapScreenToPane,
        flowToPane: point => ({ x: point.x * viewport.zoom + viewport.x, y: point.y * viewport.zoom + viewport.y }),
        subscribeGeometry: listener => {
          geometryListeners.add(listener);
          viewportListeners.add(listener);
          doc.addEventListener('scroll', listener, true);
          doc.defaultView?.addEventListener('resize', listener);
          return () => { geometryListeners.delete(listener); viewportListeners.delete(listener); doc.removeEventListener('scroll', listener, true); doc.defaultView?.removeEventListener('resize', listener); };
        },
      });
    } catch (error) { source.destroy(); throw error; }
    const owned = { ...observer, destroy: () => { try { observer.destroy(); } finally { try { source.destroy(); } finally { geometryObservers.delete(owned); } } } };
    geometryObservers.add(owned); return owned;
  };
  const notifyConnectionGeometry = () => {
    let failed = false; let failure: unknown;
    for (const listener of [...geometryListeners]) if (geometryListeners.has(listener)) {
      try { listener(); } catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    if (failed) throw failure;
  };
  const connectionPath = (state: WorkflowConnectionSessionState, start: WorkflowHandleBounds, from: Point, to: Point, context: Readonly<WorkflowConnectionLineContext>) => {
    if (options.connection?.line) return options.connection.line(context);
    if (!connectionLineType) return `M${from.x} ${from.y} L${to.x} ${to.y}`;
    const target=state.target && handleIndex.get(state.target.nodeId,state.target.kind,state.target.id);
    const opposite: Record<Side,Side>={top:'bottom',bottom:'top',left:'right',right:'left'};
    const center=(handle:WorkflowHandleBounds):Point=>({x:handle.x+handle.width/2,y:handle.y+handle.height/2});
    return buildWorkflowEdgeGeometry(connectionLineType,{source:center(start),target:target?center(target):to,sourceSide:start.side,targetSide:target?.side ?? opposite[start.side]},{compatibility:'vue-flow'}).path;
  };
  const makeConnectionLineContext = (state: WorkflowConnectionSessionState, start: WorkflowHandleBounds, from: Point, to: Point): WorkflowConnectionLineContext => {
    const valid=state.target?!!state.connection:null;
    if (!options.connection?.line && !options.connection?.lineRenderer) return Object.freeze({from:Object.freeze({...from}),to:Object.freeze({...to}),valid});
    const target=state.target && handleIndex.get(state.target.nodeId,state.target.kind,state.target.id);const opposite:Record<Side,Side>={top:'bottom',bottom:'top',left:'right',right:'left'};
    const center=(handle:WorkflowHandleBounds):Point=>({x:handle.x+handle.width/2,y:handle.y+handle.height/2});
    return snapshotWorkflowEventData({from,to,valid,fromNode:nodes.get(state.start.nodeId),toNode:state.target ? nodes.get(state.target.nodeId) ?? null : null,fromHandle:start,toHandle:target ?? null,fromPosition:start.side,toPosition:target?.side ?? opposite[start.side],fromHandleCenter:center(start),toHandleCenter:target?center(target):null,connectionStatus:valid===null?null:valid?'valid':'invalid',lineType:connectionLineType ?? 'straight',lineStyle:connectionLineStyle,markerStart:connectionPreview.getAttribute('marker-start'),markerEnd:connectionPreview.getAttribute('marker-end')});
  };
  let previousHandleConnection: WorkflowConnectionSessionState | null = null;
  let handleConnectionRevision = 0;
  const renderConnectionPreview = (state: WorkflowConnectionSessionState, lineRevision: number) => {
      const start = handleIndex.get(state.start.nodeId, state.start.kind, state.start.id);
      if (start) {
        const from = workflowHandleAnchor(start); const pane = paneMapper()?.(state.pointer.x, state.pointer.y);
        if (!pane) return; // D9: non-invertible host transform; skip this frame rather than draw to NaN
        const x = (pane.x - viewport.x) / viewport.zoom;
        const y = (pane.y - viewport.y) / viewport.zoom;
        const context = makeConnectionLineContext(state,start,from,{x,y});
        try {
          if (options.connection?.lineRenderer) {
            if (customConnectionLine) updateConnectionLine(customConnectionLine, context);
            else {
              renewConnectionLineHost();
              const mountedHost = connectionLineHost;
              const mounted = options.connection.lineRenderer(mountedHost, context);
              if (!mounted || typeof mounted.update !== 'function' || typeof mounted.dispose !== 'function') throw new TypeError('Connection line renderer must provide update and dispose functions.');
              if (destroyed || lineRevision !== connectionLineRevision || connectionLineHost !== mountedHost) {
                try { mounted.dispose(); } finally { mountedHost.replaceChildren(); mountedHost.remove(); }
              } else customConnectionLine = mounted;
            }
            if (!destroyed && lineRevision === connectionLineRevision) { connectionPreview.style.display = 'none'; connectionLineHost.style.display = ''; }
          } else {
            const path = connectionPath(state,start,from,{x,y},context);
            if (typeof path !== 'string') throw new TypeError('Connection line renderer must return an SVG path string.');
            if (!destroyed && lineRevision === connectionLineRevision) {
              connectionPreview.setAttribute('d', path);
              connectionPreview.style.display = '';
            }
          }
        } catch (error) {
          if (!destroyed && lineRevision === connectionLineRevision) connectionPreview.style.display = 'none';
          const failures: unknown[] = [error];
          try { if (!destroyed && lineRevision === connectionLineRevision) disposeConnectionLine(); } catch (failure) { failures.push(failure); }
          try { lifecycle.reportError({ code: 'CONNECTION_LINE_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'connection' }); } catch (failure) { failures.push(failure); }
          if (failures.length > 1) throw new AggregateError(failures, 'Connection line update and cleanup failed.');
          throw error;
        }
      } else if (!destroyed && lineRevision === connectionLineRevision) {
        // A hidden or unmeasured source has no trustworthy anchor. Keep the
        // gesture and renderer alive, but do not leave its previous line visible.
        connectionPreview.style.display = 'none'; connectionLineHost.style.display = 'none';
      }
  };
  let connectionPreviewFrame: number | undefined;
  let connectionPreviewFrameUsesTimer = false;
  const cancelConnectionPreviewFrame = () => {
    if (connectionPreviewFrame !== undefined) { if (connectionPreviewFrameUsesTimer) doc.defaultView!.clearTimeout(connectionPreviewFrame); else doc.defaultView!.cancelAnimationFrame(connectionPreviewFrame); connectionPreviewFrame = undefined; }
  };
  scheduleConnectionPreview = () => {
    if (destroyed || connectionPreviewFrame !== undefined || !connectionSession.getState()?.started) return;
    const gesture = connectionGestureRevision;
    const refresh = () => {
      connectionPreviewFrame = undefined;
      if (destroyed) return;
      const state = connectionSession.getState();
      if (!state?.started || gesture !== connectionGestureRevision) return;
      try { renderConnectionPreview(state, ++connectionLineRevision); }
      catch (error) {
        const failures: unknown[] = [error];
        if (!destroyed && gesture === connectionGestureRevision) {
          const pointer = connectionPointer; releaseConnectionPointer();
          try { stopConnectionPan(); } catch (failure) { failures.push(failure); }
          try { if (pointer !== undefined && root.hasPointerCapture?.(pointer)) root.releasePointerCapture(pointer); } catch (failure) { failures.push(failure); }
          try { sourceTouchCleanup?.(); connectionSession.fail(); } catch (failure) { failures.push(failure); }
        }
        if (failures.length > 1) throw new AggregateError(failures, 'Connection line refresh and cleanup failed.');
        throw error;
      }
    };
    const view = doc.defaultView!; connectionPreviewFrameUsesTimer = typeof view.requestAnimationFrame !== 'function';
    connectionPreviewFrame = connectionPreviewFrameUsesTimer ? view.setTimeout(refresh, 0) : view.requestAnimationFrame(refresh);
  };
  connectionSession.subscribe((event) => {
    if (event.type === 'connectEnd' && sourceTouchCleanup) {
      const pointer = connectionPointer; releaseConnectionPointer();
      sourceTouchCleanup(); stopConnectionPan(); connectionPreview.style.display = 'none';
      if (pointer !== undefined && root.hasPointerCapture?.(pointer)) root.releasePointerCapture(pointer);
    }
    if (event.type === 'connectStart' || event.type === 'clickConnectStart' || event.type === 'connectEnd' || event.type === 'clickConnectEnd') connectionGestureRevision++;
    const lineRevision = ++connectionLineRevision;
    if (!refreshHandleConnection() || destroyed) return;
    if (event.type === 'connectionProgress') {
      cancelConnectionPreviewFrame();
      renderConnectionPreview(event.state, lineRevision);
    } else if (event.type === 'connectEnd' || event.type === 'clickConnectEnd') { cancelConnectionPreviewFrame(); connectionPreview.style.display = 'none'; disposeConnectionLine(); }
    const failures: unknown[] = [];
    for (const listener of [...connectionListeners]) if (connectionListeners.has(listener)) {
      try {
        const edge = event.state.originalEdge === undefined ? undefined : snapshotWorkflowEventData(event.state.originalEdge);
        const state = { ...event.state, start: { ...event.state.start }, origin: { ...event.state.origin }, pointer: { ...event.state.pointer }, target: event.state.target && { ...event.state.target }, connection: event.state.connection && { ...event.state.connection }, ...(event.state.reconnect && { reconnect: { ...event.state.reconnect } }), ...(edge !== undefined && { originalEdge: edge }) };
        listener({ ...event, state, ...(event.originalEdge !== undefined && { originalEdge: edge }) });
      } catch (error) { failures.push(error); }
    }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Connection subscribers failed.');
  });
  const connectionHandle = (nodeId: string, kind: WorkflowHandleType, id: string | null): WorkflowConnectionHandle | undefined => {
    const node = nodes.get(nodeId);
    const handle = canvasNodeHandles(node).find((item) => item.kind === kind && item.id === id);
    if (!node || !handle) return undefined;
    const enabled = canConnect(node) && handle.connectable !== false;
    return { nodeId, id, kind, canStart: enabled && handle.canStart !== false, canEnd: enabled && handle.canEnd !== false, ...(handle.validate ? { validate: handle.validate } : {}) };
  };
  const handleAt = (x: number, y: number, eventTarget: EventTarget | null): WorkflowConnectionHandle | undefined => {
    const view = doc.defaultView;
    const tree = root.getRootNode();
    const hitRoot = (tree.nodeType === 9 || tree.nodeType === 11) && 'elementFromPoint' in tree && typeof tree.elementFromPoint === 'function' ? tree as Document | ShadowRoot : doc;
    const underneath = typeof hitRoot.elementFromPoint === 'function' ? hitRoot.elementFromPoint(x, y) : null;
    const direct = underneath ?? (eventTarget instanceof view!.Element ? eventTarget : null);
    // A unique mounted handle ancestor must be the direct winner of the scan
    // below. Leave ambiguous host-reparented handles to the original ordering.
    let directHandle: { nodeId: string; key: string } | undefined; let ambiguousDirect = false;
    for (let element = direct; element && element !== root; element = element.parentElement) {
      const nodeId = handleElementNodeIds.get(element as HTMLElement); if (nodeId === undefined) continue;
      for (const [key, item] of mountedHandles.get(nodeId) ?? []) if (item.container === element) {
        if (directHandle) ambiguousDirect = true; else directHandle = { nodeId, key };
      }
    }
    // Vue Flow default-handle resolution can call a host-provided registry for
    // every node. Preserve that callback order by retaining the scan there.
    if (directHandle && !ambiguousDirect && (options.defaultHandles !== 'vue-flow' || !options.renderers)) {
      const node = nodes.get(directHandle.nodeId);
      if (node) {
        const descriptor = new Map(canvasNodeHandles(node).map(handle => [handleKey(handle), handle])).get(directHandle.key);
        if (descriptor) {
          const enabled = canConnect(node) && descriptor.connectable !== false;
          return { nodeId: directHandle.nodeId, id: descriptor.id, kind: descriptor.kind, canStart: enabled && descriptor.canStart !== false, canEnd: enabled && descriptor.canEnd !== false, ...(descriptor.validate ? { validate: descriptor.validate } : {}) };
        }
      }
    }
    const start = connectionSession.getState()?.start;
    let closest: { handle: WorkflowConnectionHandle; distance: number } | undefined;
    // D9: 'flow' radius divides client distance by the composed scale (zoom x isotropic host scale); read once per lookup.
    const hostLinear = connectionRadiusUnits === 'flow' ? paneMapper()?.linear : undefined;
    const flowDivisor = viewport.zoom * (hostLinear ? Math.sqrt(Math.abs(hostLinear.a * hostLinear.d - hostLinear.b * hostLinear.c)) : 1);
    for (const [nodeId, items] of mountedHandles) {
      const node = nodes.get(nodeId);
      if (!node) continue;
      const descriptors = new Map((canvasNodeHandles(node)).map((handle) => [handleKey(handle), handle]));
      for (const [key, item] of items) {
        const descriptor = descriptors.get(key);
        if (!descriptor) continue;
        const enabled = canConnect(node) && descriptor.connectable !== false;
        const handle: WorkflowConnectionHandle = { nodeId, id: descriptor.id, kind: descriptor.kind, canStart: enabled && descriptor.canStart !== false, canEnd: enabled && descriptor.canEnd !== false, ...(descriptor.validate ? { validate: descriptor.validate } : {}) };
        if (direct && item.container.contains(direct)) return handle;
        if (start && start.nodeId === nodeId && start.id === descriptor.id && start.kind === descriptor.kind) continue;
        const rect = item.container.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        const distance = Math.hypot(x - (rect.left + rect.width / 2), y - (rect.top + rect.height / 2));
        if ((connectionRadiusUnits === 'flow' ? distance / flowDivisor : distance) > connectionRadius) continue;
        if (!closest || distance < closest.distance || (distance === closest.distance && start && closest.handle.kind === start.kind && handle.kind !== start.kind)) closest = { handle, distance };
      }
    }
    if (closest) return closest.handle;
    const nodeId = direct?.closest<HTMLElement>('[data-node-id]')?.dataset.nodeId;
    const node = nodeId && nodes.get(nodeId);
    if (!start || !node || !node.connectOnBody || !canConnect(node)) return undefined;
    for (const descriptor of canvasNodeHandles(node)) {
      if ((options.connection?.mode ?? 'strict') === 'strict' && descriptor.kind === start.kind) continue;
      const candidate = connectionHandle(node.id, descriptor.kind, descriptor.id);
      if (candidate?.canEnd && !(candidate.nodeId === start.nodeId && candidate.id === start.id && candidate.kind === start.kind)) return candidate;
    }
    return undefined;
  };
  const connectionMetadata = (event: Event | null, reconnect?: WorkflowReconnect) => ({
    nativeEvent: event, instance: interactionEvents.instance,
    ...(reconnect ? { originalEdge: snapshotWorkflowEventData(graphState.getEdge(reconnect.edgeId)) } : {}),
  });
  // A cancelled or superseded touch can still produce a native click when the
  // finger is released. Keep its identity until that pointer actually ends.
  const suppressTouchConnectionClickUntilRelease = (pointerId: number) => {
    const record = { pointerId }; suppressedConnectionClick = record;
    const view = doc.defaultView!;
    const cleanup = () => { doc.removeEventListener('pointerup', release, true); doc.removeEventListener('pointercancel', release, true); view.removeEventListener('blur', blur); };
    const release = (event: PointerEvent) => {
      if (event.pointerId !== pointerId) return;
      cleanup();
      if (event.type === 'pointercancel') { if (suppressedConnectionClick === record) suppressedConnectionClick = undefined; }
      else view.setTimeout(() => { if (suppressedConnectionClick === record) suppressedConnectionClick = undefined; }, 0);
    };
    const blur = () => { cleanup(); if (suppressedConnectionClick === record) suppressedConnectionClick = undefined; };
    doc.addEventListener('pointerup', release, { capture: true, signal: canvasListenerController.signal });
    doc.addEventListener('pointercancel', release, { capture: true, signal: canvasListenerController.signal });
    view.addEventListener('blur', blur, { signal: canvasListenerController.signal });
  };
  const startPointerConnection = (event: PointerEvent, start: WorkflowConnectionHandle, reconnect?: WorkflowReconnect) => {
    if (event.button !== 0 || connectionSession.getState() || drag) return;
    if (event.pointerType === 'touch' && options.connection?.touchBehavior === 'vue-flow') {
      const owner = event.currentTarget as Element; const pointerId = event.pointerId;
      const begin = (touchEvent: Event) => { const e = touchEvent as TouchEvent; if (e.defaultPrevented || destroyed || connectionSession.getState() || drag) return; const point = e.touches[0]; if (!point) return;
        const liveStart = reconnect ? reconnectStart(reconnect.edgeId, reconnect.endpoint) : connectionHandle(start.nodeId, start.kind, start.id); if (!liveStart || destroyed || connectionSession.getState() || drag) return; const token = Symbol('source-touch'); const begun = connectionSession.beginPointer(liveStart, { x: point.clientX, y: point.clientY }, reconnect, { ...connectionMetadata(e, reconnect), sourceTouch: true, internalToken: token }); if (!begun || destroyed) return; if (connectionSession.getGestureToken() !== token) { suppressTouchConnectionClickUntilRelease(pointerId); return; }
        suppressTouchConnectionClickUntilRelease(pointerId);
        // Touch keeps capture from the start (unlike mouse, R15): its tap already click-connects in `end`, and a host that
        // consumes the release (stopPropagation on touchend) must also keep the synthesized click from reaching the handle.
        connectionPointer = pointerId; connectionPanEpoch++; initialFitPending = false; try { root.setPointerCapture?.(pointerId); } catch { /* pointer already released */ } startSourceTouch();
      };
      owner.addEventListener('touchstart', begin, { once: true, passive: true }); doc.defaultView!.setTimeout(() => owner.removeEventListener('touchstart', begin), 0); event.stopPropagation(); return;
    }
    if (!connectionSession.beginPointer(start, { x: event.clientX, y: event.clientY }, reconnect, connectionMetadata(event, reconnect)) || destroyed || !connectionSession.getState()) return;
    connectionPointer = event.pointerId; attachPendingConnectionListeners(); connectionPanEpoch++; initialFitPending = false; event.stopPropagation();
  };
  // Vue Flow parity: capture only after the drag threshold, so a plain press keeps its native click on the handle content.
  const captureStartedConnection = (pointerId: number | undefined) => { if (pointerId === undefined || !connectionSession.getState()?.started || root.hasPointerCapture?.(pointerId)) return; try { root.setPointerCapture?.(pointerId); } catch { /* pointer already released */ } };
  root.addEventListener('dragstart', event => {
    if (connectionPointer !== undefined && connectionSession.getState()?.input === 'pointer') event.preventDefault();
  }, { signal: canvasListenerController.signal });
  const cancelActiveConnection = (event: Event | null = null) => {
    const pointer = connectionPointer; releaseConnectionPointer();
    if (sourceTouchCleanup) {
      // Release the old touch gesture before notifying the host: its callback may
      // synchronously begin a replacement connection.
      const failures: unknown[] = [];
      for (const cleanup of [sourceTouchCleanup, stopConnectionPan, () => { connectionPreview.style.display = 'none'; }, () => { if (pointer !== undefined && root.hasPointerCapture?.(pointer)) root.releasePointerCapture(pointer); }, () => connectionSession.cancel({ nativeEvent: event })]) {
        try { cleanup(); } catch (error) { failures.push(error); }
      }
      if (failures.length === 1) throw failures[0];
      if (failures.length > 1) throw new AggregateError(failures, 'Touch connection cancellation failed.');
      return;
    }
    try { connectionSession.cancel({ nativeEvent: event }); }
    finally {
      stopConnectionPan();
      connectionPreview.style.display = 'none';
      if (pointer !== undefined && root.hasPointerCapture?.(pointer)) root.releasePointerCapture(pointer);
    }
  };
  const startSourceTouch = () => {
    const originalPointer = connectionPointer; let active = true;
    const clean = () => { if (!active) return; active = false; doc.removeEventListener('touchmove', move); doc.removeEventListener('touchend', end); doc.removeEventListener('touchcancel', cancel); if (sourceTouchCleanup === clean) sourceTouchCleanup = undefined; };
    const move = (event: TouchEvent) => { if (!active || !connectionSession.getState()) return; const touch = event.touches[0]; if (!touch) return; const point = { x: touch.clientX, y: touch.clientY }; try { connectionSession.movePointer(point, handleAt(point.x, point.y, null), { nativeEvent: event }); if (active && connectionSession.getState()?.started) { captureStartedConnection(originalPointer); scheduleConnectionPan(point); } } catch (error) { if (sourceTouchCleanup === clean) cancelActiveConnection(); throw error; } };
    const end = (event: TouchEvent) => { if (!active || event.touches.length) return; const gesture = connectionSession.getState(); if (!gesture) { clean(); return; } try { const revision = graphRevision; const sameHandle = (a: WorkflowConnectionHandle | null, b: WorkflowConnectionHandle | null | undefined) => !!a && !!b && a.nodeId === b.nodeId && a.id === b.id && a.kind === b.kind && a.canStart === b.canStart && a.canEnd === b.canEnd && a.validate === b.validate; const start = gesture.reconnect ? reconnectStart(gesture.reconnect.edgeId, gesture.reconnect.endpoint) : connectionHandle(gesture.start.nodeId, gesture.start.kind, gesture.start.id); const target = gesture.target && connectionHandle(gesture.target.nodeId, gesture.target.kind, gesture.target.id); const currentHit = gesture.target && handleAt(gesture.pointer.x, gesture.pointer.y, null); if (sourceTouchCleanup !== clean) return; if (revision !== graphRevision || !sameHandle(gesture.start, start) || (gesture.target && (!sameHandle(gesture.target, target) || !sameHandle(gesture.target, currentHit)))) { cancelActiveConnection(event); return; } } catch (error) { if (sourceTouchCleanup === clean) { clean(); if (connectionPointer === originalPointer) releaseConnectionPointer(); stopConnectionPan(); connectionPreview.style.display = 'none'; if (originalPointer !== undefined && root.hasPointerCapture?.(originalPointer)) root.releasePointerCapture(originalPointer); try { connectionSession.fail({ nativeEvent: event }); } catch (failure) { throw new AggregateError([error, failure], 'Touch validation and cleanup failed.'); } } throw error; } clean(); if (connectionPointer === originalPointer) releaseConnectionPointer(); stopConnectionPan(); connectionPreview.style.display = 'none'; if (originalPointer !== undefined && root.hasPointerCapture?.(originalPointer)) root.releasePointerCapture(originalPointer); connectionSession.endPointerCached({ nativeEvent: event }); let handledClick = false; if (!gesture.started && options.connection?.connectOnClick !== false && !destroyed && !connectionSession.getState()) handledClick = connectionSession.beginClick(gesture.start, gesture.pointer, gesture.reconnect, { nativeEvent: event, instance: gesture.instance, originalEdge: gesture.originalEdge }); if ((gesture.started || handledClick) && originalPointer !== undefined) { const record = { pointerId: originalPointer }; suppressedConnectionClick = record; setTimeout(() => { if (suppressedConnectionClick === record) suppressedConnectionClick = undefined; }, 0); } };
    const cancel = (event: TouchEvent) => { if (active) cancelActiveConnection(event); };
    sourceTouchCleanup?.(); sourceTouchCleanup = clean; doc.addEventListener('touchmove', move, { passive: true }); doc.addEventListener('touchend', end, { passive: true }); doc.addEventListener('touchcancel', cancel, { passive: true });
  };
  const scheduleConnectionPan = (point: { x: number; y: number }) => {
    if (!connectionPanPoint || connectionPanPoint.x !== point.x || connectionPanPoint.y !== point.y) pendingConnectionPan = undefined;
    connectionPanPoint = point;
    const view = doc.defaultView;
    if (!autoPanPolicy.connection.enabled || !autoPanPolicy.connection.speed || !view?.requestAnimationFrame || connectionPanFrame !== undefined) return;
    const tick = () => {
      connectionPanFrame = undefined;
      const current = connectionPanPoint; const pointer = connectionPointer; const epoch = connectionPanEpoch; const connectionPanSpeed = autoPanPolicy.connection.speed;
      if (!current || pointer === undefined || !connectionSession.getState()?.started || destroyed) return;
      // Edges are the pane's own: the pointer goes through the D9 pane mapper (host scale, rotation, nesting) and is
      // tested against the pane's untransformed box; the speed is then already in pane units, like viewport.x/y.
      const toPane = paneMapper(); if (!toPane) return;
      // No layout engine (jsdom: no client rects) keeps the legacy rectangle, as paneMapper does.
      const legacyRect = root.getClientRects().length === 0 ? root.getBoundingClientRect() : undefined;
      const width = legacyRect ? legacyRect.width : root.clientWidth; const height = legacyRect ? legacyRect.height : root.clientHeight;
      if (width <= 0 || height <= 0) return;
      const local = toPane(current.x, current.y); if (!Number.isFinite(local.x) || !Number.isFinite(local.y)) return;
      const sourceAcceleration = autoPanPolicy.connection.acceleration === 'vue-flow';
      const x = sourceAcceleration ? workflowAutoPanVelocity(local.x, width, connectionPanSpeed) : local.x < 32 ? connectionPanSpeed : local.x > width - 32 ? -connectionPanSpeed : 0;
      const y = sourceAcceleration ? workflowAutoPanVelocity(local.y, height, connectionPanSpeed) : local.y < 32 ? connectionPanSpeed : local.y > height - 32 ? -connectionPanSpeed : 0;
      if (!x && !y) return;
      const before = { ...viewport }; const target = viewportController.normalize({ ...viewport, x: viewport.x + x, y: viewport.y + y });
      const pending = { epoch, pointer, point: { ...current }, target };
      pendingConnectionPan = pending;
      try {
        connectionPanOutcome = undefined; connectionPanInFlight = true;
        try { viewport = { ...target }; renderViewport(); } finally { connectionPanInFlight = false; }
        if (destroyed || connectionPointer !== pointer || connectionPanEpoch !== epoch || connectionPanPoint !== current) {
          if (pendingConnectionPan === pending) pendingConnectionPan = undefined;
          const latest = connectionPanPoint;
          if (!destroyed && connectionPointer === pointer && latest && connectionSession.getState()?.started && (viewport.x !== before.x || viewport.y !== before.y)) connectionSession.movePointer(latest, handleAt(latest.x, latest.y, null));
          return;
        }
        if (viewport.x !== before.x || viewport.y !== before.y) {
          if (pendingConnectionPan === pending) pendingConnectionPan = undefined;
          connectionSession.movePointer(current, handleAt(current.x, current.y, null));
          if (!destroyed && connectionPointer === pointer && connectionPanEpoch === epoch && connectionPanPoint === current && equivalentSelection(viewport, target) && connectionSession.getState()) scheduleConnectionPan(current);
        } else if (connectionPanOutcome !== 'proposed' && pendingConnectionPan === pending) pendingConnectionPan = undefined;
      } catch (error) {
        if (connectionPointer === pointer && connectionPanEpoch === epoch) cancelActiveConnection();
        if (!destroyed) lifecycle.reportError({ code: 'CONNECTION_AUTOPAN_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'connection' });
      }
    };
    connectionPanFrame = view.requestAnimationFrame(tick);
  };
  resumeConnectionPan = proposalId => {
    if (connectionPanInFlight || !pendingConnectionPan) return;
    const pending = pendingConnectionPan; pendingConnectionPan = undefined;
    if (destroyed || connectionPointer !== pending.pointer || connectionPanEpoch !== pending.epoch || (proposalId !== undefined && proposalId !== pending.proposalId) || !equivalentSelection(viewport, pending.target) || !connectionSession.getState()?.started) return;
    try {
      connectionSession.movePointer(pending.point, handleAt(pending.point.x, pending.point.y, null));
      if (!destroyed && connectionPointer === pending.pointer && connectionPanEpoch === pending.epoch && connectionPanPoint?.x === pending.point.x && connectionPanPoint.y === pending.point.y && connectionSession.getState()) scheduleConnectionPan(pending.point);
    } catch (error) {
      if (connectionPointer === pending.pointer && connectionPanEpoch === pending.epoch) {
        try { cancelActiveConnection(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Connection auto-pan and cleanup failed.'); }
      }
      throw error;
    }
  };
  const reconnectStart = (edgeId: string, endpoint: 'source' | 'target', edge = graphState.getEdge(edgeId)): WorkflowConnectionHandle | undefined => {
    if (!edge || !canReconnectEdge(edge, endpoint)) return undefined;
    const fixedNodeId = endpoint === 'source' ? edge.target : edge.source;
    const fixedKind = endpoint === 'source' ? 'target' : 'source';
    const fixedId = endpoint === 'source' ? edge.targetHandle : edge.sourceHandle;
    const node = nodes.get(fixedNodeId);
    const find = (kind: WorkflowHandleType) => canvasNodeHandles(node).find(handle => handle.kind === kind && (!fixedId || handle.id === fixedId));
    const descriptor = find(fixedKind) ?? (options.connection?.mode === 'loose' ? find(fixedKind === 'source' ? 'target' : 'source') : undefined);
    if (!descriptor) return undefined;
    const handle = connectionHandle(fixedNodeId, descriptor.kind, descriptor.id);
    return handle && node && canConnect(node) && descriptor.connectable !== false ? { ...handle, canStart: true } : undefined;
  };
  function commitEdgePoints(id: string, points: readonly Point[]): 'committed' | 'proposed' | 'cancelled' {
    const edge = graphState.getEdge(id); if (!edge || edge.editable !== true) return 'cancelled';
    let proposed = false; const off = graphState.subscribeProposals((event) => { if (event.collection === 'edges') proposed = true; });
    try { graphState.proposeChanges({ edges: [{ type: 'update', id, patch: { controlPoints: points.map((point) => ({ ...point })) } }] }); } finally { off(); }
    return equivalentSelection(graphState.getEdge(id)?.controlPoints ?? [], points) ? 'committed' : proposed ? 'proposed' : 'cancelled';
  }
  function cancelEdgeEdit(preserveCapture = false) {
    const edit = edgeEdit; if (!edit) return; edgeEdit = undefined;
    try { emitEdgeGeometry('cancel', edit.edgeId, edit.initial); }
    finally { if (!preserveCapture && root.hasPointerCapture?.(edit.pointerId)) root.releasePointerCapture(edit.pointerId); if (!destroyed) renderEdges(); }
  }
  function syncEdgeControlPoints(edge: WorkflowCanvasEdge) {
    const revision = graphRevision; const textRevision = accessibilityTextRevision;
    const points = edgeEdit?.edgeId === edge.id ? edgeEdit.points : edge.controlPoints ?? [];
    const wanted = edge.editable === true ? points.length : 0;
    let controls = edgeControlElements.get(edge.id);
    if (!controls) { controls = []; edgeControlElements.set(edge.id, controls); }
    while (controls.length > wanted) { const control = controls.pop()!; removePaneEdgePoint(control); control.remove(); }
    while (controls.length < wanted) {
      const index = controls.length; const circle = doc.createElementNS(svgNamespace, 'circle');
      circle.dataset.edgeControl = edge.id; circle.dataset.controlIndex = String(index); circle.setAttribute('r', '6'); circle.setAttribute('fill', 'var(--bh-diagram-node-fill)'); circle.setAttribute('stroke', 'var(--bh-color-border-focus)'); circle.setAttribute('stroke-width', '2'); circle.style.pointerEvents = 'all'; circle.setAttribute('tabindex', '0'); circle.setAttribute('role', 'button'); const label = canvasTexts.accessibility?.moveControlPoint?.(index + 1, edge.id) ?? `Move control point ${index + 1} of edge ${edge.id}`; if (destroyed || revision !== graphRevision || textRevision !== accessibilityTextRevision) return; circle.setAttribute('aria-label', label);
      const beginControl = (event: PointerEvent, fromPane: boolean) => { if (!canvasListenerScopeAlive || event.defaultPrevented) return;
        if (event.button !== 0 || (event.pointerType === 'touch' && event.isPrimary === false) || edgeEdit || drag || box || resizePointer || connectionSession.getState()) return;
        const startPane = paneMapper()?.(event.clientX, event.clientY); if (!startPane) return;
        if (destroyed || edgeEdit || drag || box || resizePointer || connectionSession.getState()) return;
        const startViewport = {...viewport};
        const live = graphState.getEdge(edge.id); if (!live?.editable || !live.controlPoints?.[index]) return;
        const initial = live.controlPoints.map((point) => ({ ...point }));
        const started = edgeEdit = { edgeId: edge.id, index, pointerId: event.pointerId, originX: event.clientX, originY: event.clientY, startPane, viewport:startViewport, initial, points: initial.map((point) => ({ ...point })), moved: false };
        try { emitEdgeGeometry('start', edge.id, initial); if (edgeEdit === started) root.setPointerCapture?.(event.pointerId); }
        catch (error) { try { if (edgeEdit === started) cancelEdgeEdit(); } catch (failure) { throw new AggregateError([error, failure], 'Edge edit and cleanup failed.'); } throw error; }
        if (!fromPane) { event.stopPropagation(); event.preventDefault(); }
        return edgeEdit === started ? started : undefined;
      }; edgeControlStarts.set(circle, beginControl); circle.addEventListener('pointerdown', event => beginControl(event, false));
      circle.addEventListener('keydown', (event) => { if (!canvasListenerScopeAlive) return;
        if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
        const dx = event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0; const dy = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
        if (!dx && !dy) return; event.preventDefault(); event.stopPropagation();
        const live = graphState.getEdge(edge.id); if (!live?.editable || !live.controlPoints?.[index]) return;
        const points = live.controlPoints.map((point) => ({ ...point })); const step = event.shiftKey ? 20 : 1; points[index] = { x: points[index]!.x + dx * step, y: points[index]!.y + dy * step };
        emitEdgeGeometry('start', edge.id, live.controlPoints); const outcome = commitEdgePoints(edge.id, points); emitEdgeGeometry(outcome === 'cancelled' ? 'cancel' : 'end', edge.id, points, outcome);
      });
      const key = String(++paneEdgeSequence); paneEdgeKeys.set(circle, key);
      paneEdgePoints.set(key, { id: edge.id, index, control: circle, x: points[index]!.x, y: points[index]!.y }); paneEdgeDirty = true;
      controls.push(circle); svg.append(circle);
    }
    for (let index = 0; index < wanted; index++) { const control = controls[index]!; const key = paneEdgeKeys.get(control)!; const recorded = paneEdgePoints.get(key)!; if (recorded.x !== points[index]!.x || recorded.y !== points[index]!.y) { recorded.x = points[index]!.x; recorded.y = points[index]!.y; paneEdgeDirty = true; } const hit = edgeHitPaths.get(edge.id); if (!control.isConnected || (hit && !(hit.compareDocumentPosition(control) & 4))) svg.append(control); control.setAttribute('cx', String(points[index]!.x)); controls[index]!.setAttribute('cy', String(points[index]!.y)); }
  }
  const createReconnectControl = (edgeId: string, endpoint: 'source' | 'target') => {
    const circle = doc.createElementNS(svgNamespace, 'circle');
    circle.dataset.reconnectEdge = edgeId; circle.dataset.reconnectEndpoint = endpoint;
    circle.setAttribute('r', String(reconnectRadius)); circle.setAttribute('fill', 'var(--bh-diagram-node-fill)');
    circle.setAttribute('stroke', workflowDefaultEdgeInk); circle.setAttribute('stroke-width', '2');
    circle.setAttribute('role', 'button'); circle.setAttribute('tabindex', '0');
    circle.setAttribute('aria-label', canvasTexts.accessibility?.reconnect?.(endpoint, edgeId) ?? `Reconnect ${endpoint} of ${edgeId}`);
    circle.style.pointerEvents = 'all';
    circle.addEventListener('pointerdown', (event) => { if (!canvasListenerScopeAlive || event.defaultPrevented) return;
      const start = reconnectStart(edgeId, endpoint);
      if (start) startPointerConnection(event, start, { edgeId, endpoint });
    });
    const activate = (x: number, y: number, event: Event) => {
      if (isSuppressedConnectionClick(event)) { suppressedConnectionClick = undefined; return; }
      const start = reconnectStart(edgeId, endpoint);
      if (start && !connectionSession.getState()) connectionSession.beginClick(start, { x, y }, { edgeId, endpoint }, connectionMetadata(event, { edgeId, endpoint }));
    };
    circle.addEventListener('click', (event) => { if (!canvasListenerScopeAlive || event.defaultPrevented) return; event.stopPropagation(); activate(event.clientX, event.clientY, event); });
    circle.addEventListener('keydown', (event) => { if (!canvasListenerScopeAlive) return;
      if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
      if (event.key !== 'Enter' && event.key !== ' ') return;
      event.preventDefault(); event.stopPropagation();
      const rect = circle.getBoundingClientRect(); activate(rect.left + rect.width / 2, rect.top + rect.height / 2, event);
    });
    return circle;
  };
  let rendererCleanupFailure: unknown;
  let rendererCleanupFailed = false;
  type RendererLease = { active: boolean; observers: Set<{ destroy(): void }>; edgeId?: string };
  const containerLeases = new WeakMap<Element, RendererLease>();
  const handleLeases = new WeakMap<WorkflowRendererHandle<WorkflowCanvasRendererContext>, RendererLease>();
  const leaseFor = (container: Element) => {
    let lease = containerLeases.get(container);
    if (!lease) { lease = { active: true, observers: new Set() }; containerLeases.set(container, lease); }
    return lease;
  };
  const applyEdgeInteractionPath = (id: string) => {
    const d = edgeInteractionPaths.get(id)?.path ?? paths.get(id)?.getAttribute('d') ?? '';
    edgeHitPaths.get(id)?.setAttribute('d', d); edgeFocusPaths.get(id)?.setAttribute('d', d); edgeFocusMasks.get(id)?.cutout.setAttribute('d', d);
    if (edgeFocusPaths.has(id)) updateEdgeFocusZoom();
  };
  const releaseRendererLease = (lease: RendererLease | undefined) => { if (!lease) return; lease.active = false; if (lease.edgeId && edgeInteractionPaths.get(lease.edgeId)?.lease === lease) { edgeInteractionPaths.delete(lease.edgeId); applyEdgeInteractionPath(lease.edgeId); } for (const observer of lease.observers) observer.destroy(); lease.observers.clear(); };
  const rendererInteraction = new WeakMap<WorkflowRendererHandle<WorkflowCanvasRendererContext>, NonNullable<WorkflowCanvasRendererContext['interaction']>>();
  const rendererEdgeInteraction = new WeakMap<WorkflowRendererHandle<WorkflowCanvasRendererContext>, NonNullable<WorkflowCanvasRendererContext['edgeInteraction']>>();
  const rendererHandleInteraction = new WeakMap<WorkflowRendererHandle<WorkflowCanvasRendererContext>, NonNullable<WorkflowCanvasRendererContext['handleInteraction']>>();
  const rendererEdgePresentation = new WeakMap<WorkflowRendererHandle<WorkflowCanvasRendererContext>, { semantics: NonNullable<WorkflowCanvasRendererContext['edgeSemantics']>; presentation: NonNullable<WorkflowCanvasRendererContext['edgePresentation']> }>();
  const mountRenderer = (kind: 'node' | 'edge' | 'edge-label' | 'handle', type: string, container: Element, context: WorkflowCanvasRendererContext) => {
    const lease = leaseFor(container); cardBatch.finish();
    try {
      const handle = options.renderers!.mount(kind, type, container, context);
      handleLeases.set(handle, lease);
      if (context.interaction) rendererInteraction.set(handle, context.interaction);
      if (context.edgeInteraction) rendererEdgeInteraction.set(handle, context.edgeInteraction);
      if (context.handleInteraction) rendererHandleInteraction.set(handle, context.handleInteraction);
      if (context.edgeSemantics && context.edgePresentation) rendererEdgePresentation.set(handle, { semantics: context.edgeSemantics, presentation: context.edgePresentation });
      if (handle.failed) releaseRendererLease(lease);
      return handle;
    } catch (error) { releaseRendererLease(lease); throw error; }
  };
  const updateRenderer = (handle: WorkflowRendererHandle<WorkflowCanvasRendererContext>, context: WorkflowCanvasRendererContext) => {
    if (context.interaction) rendererInteraction.set(handle, context.interaction);
    if (context.edgeInteraction) rendererEdgeInteraction.set(handle, context.edgeInteraction);
    if (context.handleInteraction) rendererHandleInteraction.set(handle, context.handleInteraction);
    if (context.edgeSemantics && context.edgePresentation) rendererEdgePresentation.set(handle, { semantics: context.edgeSemantics, presentation: context.edgePresentation });
    cardBatch.finish();
    try { handle.update(context); } finally { if (handle.failed) { const lease = handleLeases.get(handle); releaseRendererLease(lease); } }
  };
  const disposeRenderer = (handle: WorkflowRendererHandle<WorkflowCanvasRendererContext> | undefined) => {
    if (!handle) return;
    const lease = handleLeases.get(handle); releaseRendererLease(lease);
    try { handle.dispose(); } catch (error) { if (!rendererCleanupFailed) { rendererCleanupFailed = true; rendererCleanupFailure = error; } }
  };
  const withFocusFallback = (container: Element, action: () => void, fallback: () => HTMLElement | SVGElement) => {
    const focused = container.contains(workflowCanvasActiveElement(root));
    let focusMoved = false;
    const onFocus = () => { focusMoved = !container.contains(workflowCanvasActiveElement(root)); };
    const focusTrees: Node[] = [];
    if (focused) {
      let tree: Node = root.getRootNode();
      while (true) {
        focusTrees.push(tree);
        if (tree === doc || !('host' in tree)) break;
        tree = (tree as ShadowRoot).host.getRootNode();
      }
      for (const tree of focusTrees) tree.addEventListener('focusin', onFocus as EventListener, true);
    }
    try { action(); }
    finally { for (const tree of focusTrees) tree.removeEventListener('focusin', onFocus as EventListener, true); }
    if (focused && !focusMoved && !destroyed && root.isConnected) fallback().focus({ preventScroll: true });
  };
  const disposeEdgeLabel = (container: Element, handle: WorkflowRendererHandle<WorkflowCanvasRendererContext>, fallback: () => HTMLElement | SVGElement) => {
    withFocusFallback(container, () => { disposeRenderer(handle); container.remove(); }, fallback);
  };
  const flushRendererCleanup = () => { if (rendererCleanupFailed) { const failure = rendererCleanupFailure; rendererCleanupFailed = false; rendererCleanupFailure = undefined; throw failure; } };
  const dragGroupFor = (chosen: readonly WorkflowCanvasNode[]) => {
    const chosenIds = new Set(chosen.map(item => item.id));
    // Source-compatible snapping uses graph order, which can differ from hierarchy render order.
    const ordered = options.multiDragSnapReference === 'selection' ? graph.nodes.filter(item => chosenIds.has(item.id)) : chosen;
    const group = new Map(ordered.filter(item => {
      let parent = item.parentId; const seen = new Set<string>();
      while (parent && !seen.has(parent)) { if (chosenIds.has(parent)) return false; seen.add(parent); parent = nodes.get(parent)?.parentId; }
      return true;
    }).map(item => [item.id, { ...item.position }]));
    const visualGroup = new Map([...group].map(([nodeId, position]) => { const node = nodes.get(nodeId)!; const rect = absoluteRects.get(nodeId); const parent = node.parentId ? absoluteRects.get(node.parentId) : undefined; const origin = node.origin ?? defaultNodeOrigin; return [nodeId, rect ? { x: rect.x - (parent?.x ?? 0) + origin[0] * rect.width, y: rect.y - (parent?.y ?? 0) + origin[1] * rect.height } : position]; }));
    dragStartSizes.set(visualGroup, new Map([...group.keys()].flatMap(nodeId => { const rect = absoluteRects.get(nodeId); return rect ? [[nodeId, { width: rect.width, height: rect.height }] as const] : []; })));
    return { group, visualGroup };
  };
  function selectionOverlayMatches(expected: { nodes: ReadonlySet<string>; edges: ReadonlySet<string> }, snapshot: WorkflowCanvasGraph) {
    const nodes = snapshot.nodes.filter(node => node.selected); const edges = snapshot.edges.filter(edge => edge.selected);
    return nodes.length === expected.nodes.size && edges.length === expected.edges.size && nodes.every(node => expected.nodes.has(node.id)) && edges.every(edge => expected.edges.has(edge.id));
  }
  function reconcileSelectionOverlay(snapshot: WorkflowCanvasGraph) {
    if (selectionOverlayPending) { selectionOverlayActive = selectionOverlayMatches(selectionOverlayPending, snapshot); selectionOverlayPending = undefined; }
    if (selectionOverlayActive && !snapshot.nodes.some(node => node.selected)) selectionOverlayActive = false;
    updateSelectionOverlay();
  }
  function removeSelectionOverlay() {
    const focused = !!selectionOverlay && workflowCanvasActiveElement(root) === selectionOverlay;
    selectionOverlay?.remove(); selectionOverlay = undefined; selectionBoundsIndex = undefined; selectionChildren.clear();
    if (focused && !destroyed && root.isConnected) root.focus({ preventScroll: true });
  }
  function updateSelectionOverlay() {
    if (!selectionOverlayActive || destroyed) { removeSelectionOverlay(); return; }
    const selectedNodes = visibleNodes.filter(item => item.selected);
    const rects = selectedNodes.flatMap(node => { const rect = absoluteRects.get(node.id); return rect ? [{ id: node.id, rect: fitNodeRect(node, rect) }] : []; });
    if (!rects.length) { removeSelectionOverlay(); return; }
    selectionBoundsIndex = createWorkflowSelectionBoundsIndex(rects);
    selectionChildren = new Map();
    for (const node of graph.nodes) if (node.parentId) { const children = selectionChildren.get(node.parentId) ?? []; children.push(node.id); selectionChildren.set(node.parentId, children); }
    const bounds = selectionBoundsIndex.bounds(); if (!bounds || !(bounds.width > 0 && bounds.height > 0)) return;
    const { x: left, y: top, width, height } = bounds;
    if (!selectionOverlay) {
      const overlay = doc.createElement('div'); overlay.dataset.selectionOverlay = ''; overlay.setAttribute('role', 'group'); overlay.setAttribute('aria-label', canvasTexts.accessibility?.selectionGroup ?? 'Selected nodes'); overlay.tabIndex = accessibility.disableKeyboardA11y ? -1 : 0;
      Object.assign(overlay.style, { position: 'absolute', boxSizing: 'border-box', border: 'var(--bh-border-width-default) dashed var(--bh-color-border-focus)', zIndex: '0', touchAction: 'none' });
      overlay.addEventListener('pointerdown', event => { if (!canvasListenerScopeAlive || event.defaultPrevented) return;
        if (event.button !== 0 || drag || !interaction.get().elementsSelectable || selectionPressed(event) || gestureKeys.matches(gesturePolicy.panActivationKey, event) || workflowGestureEventExcluded(event, root, gesturePolicy.noDragClassName)) return;
        const dragStartPane = paneMapper()?.(event.clientX, event.clientY); if (!dragStartPane || destroyed || drag) return;
        const dragViewport = {...viewport};
        const revision = graphRevision;
        const chosen = visibleNodes.filter(item => item.selected && canDrag(item)); const node = chosen[0]; if (!node) return;
        const { group, visualGroup } = dragGroupFor(chosen); if (!group.size) return;
        initialFitPending = false; cancelAsyncFit();
        if (destroyed || graphRevision !== revision) return;
        drag = { pointerId: event.pointerId, node, element: overlay, x: event.clientX, y: event.clientY, startPane:dragStartPane, viewport:dragViewport, originX: node.position.x, originY: node.position.y, previewX: node.position.x, previewY: node.position.y, moved: false, touch:event.pointerType === 'touch', selectionOrigin: true, group, visualGroup };
        const activeDrag = drag;
        if (!accessibility.disableKeyboardA11y) overlay.focus({ preventScroll: true });
        if (destroyed || drag !== activeDrag || graphRevision !== revision) { if (!destroyed && drag === activeDrag) stopPan({ pointerId: event.pointerId, type: 'pointercancel' } as PointerEvent); return; }
        overlay.setPointerCapture?.(event.pointerId); event.stopPropagation();
        if (drag === activeDrag && activeDrag.touch) observeDragTouches();
      });
      overlay.addEventListener('contextmenu', event => { if (!canvasListenerScopeAlive) return; const selected = graphState.getSnapshot().nodes.filter(node => node.selected); if (selected.length) publishSelectionContext(event, selected); });
      overlay.addEventListener('keydown', event => { if (!canvasListenerScopeAlive) return;
        if ((event.key === 'ContextMenu' || (event.key === 'F10' && event.shiftKey)) && !event.defaultPrevented) { const selected = graphState.getSnapshot().nodes.filter(node => node.selected); if (selected.length) publishSelectionContext(event, selected); return; }
        if (accessibility.disableKeyboardA11y || event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || !['ArrowUp','ArrowDown','ArrowLeft','ArrowRight'].includes(event.key)) return;
        const chosen = visibleNodes.filter(item => item.selected && canDrag(item)); if (!chosen.length) return;
        const { group } = dragGroupFor(chosen); const grid = canvasSnapGrid ?? [15, 15]; const factor = event.shiftKey ? 4 : 1;
        const dx = (event.key === 'ArrowLeft' ? -1 : event.key === 'ArrowRight' ? 1 : 0) * (canvasSnapToGrid ? grid[0] : 5) * factor;
        const dy = (event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0) * (canvasSnapToGrid ? grid[1] : 5) * factor;
        const lookup = new Map(graph.nodes.map(node => [node.id, node]));
        const requests = [...group.keys()].flatMap(id => { const rect = absoluteRects.get(id); if (!rect) return []; let x = rect.x + dx, y = rect.y + dy; if (canvasSnapToGrid) { x = snapWorkflowCoordinate(x, grid[0]); y = snapWorkflowCoordinate(y, grid[1]); } const limited = constrainMovement([id], x - rect.x, y - rect.y, lookup); return [{ id, rect: { ...rect, x: rect.x + limited.x, y: rect.y + limited.y } }]; });
        event.preventDefault(); event.stopPropagation(); const changes = changesForAbsoluteRects(requests); if (changes.length) graphState.proposeChanges({ nodes: changes });
      });
      scene.append(overlay); selectionOverlay = overlay;
    }
    selectionOverlay.tabIndex = accessibility.disableKeyboardA11y ? -1 : 0;
    selectionOverlay.setAttribute('aria-label', canvasTexts.accessibility?.selectionGroup ?? 'Selected nodes');
    Object.assign(selectionOverlay.style, { left: `${left}px`, top: `${top}px`, width: `${width}px`, height: `${height}px`, transform: '', pointerEvents: interaction.get().elementsSelectable ? 'auto' : 'none' });
  }
  function updateSelectionOverlayGeometry(dirtyIds: Iterable<string>) {
    if (!selectionOverlay || !selectionBoundsIndex) return;
    // A concurrent measurement during drag needs the currently previewed geometry.
    if (drag?.moved) { updateSelectionOverlay(); return; }
    const stack = [...dirtyIds]; const visited = new Set<string>();
    while (stack.length) { const id = stack.pop()!; if (visited.has(id)) continue; visited.add(id); const rect = absoluteRects.get(id); if (rect) selectionBoundsIndex.update(id, rect); for (const child of selectionChildren.get(id) ?? []) stack.push(child); }
    const bounds = selectionBoundsIndex.bounds(); if (!bounds) return;
    Object.assign(selectionOverlay.style, { left: `${bounds.x}px`, top: `${bounds.y}px`, width: `${bounds.width}px`, height: `${bounds.height}px`, transform: '' });
  }
  const interactiveSelector = `button, input, select, textarea, a[href], summary, [contenteditable]:not([contenteditable="false"]), [data-no-drag]`;
  const interactiveTarget = (target: EventTarget | null, ignoreRoleOn?: Element) => target instanceof doc.defaultView!.Element && !!closestWorkflowControl(target, interactiveSelector, ignoreRoleOn);
  const interactiveNodeEvent = (event: Event, node: HTMLElement) => { for (const target of event.composedPath()) { if (target === node) break; if (target instanceof doc.defaultView!.Element && (isWorkflowControlLabel(target) || matchesWorkflowControl(target, interactiveSelector))) return true; } return interactiveTarget(event.target, node); };
  const resizeVisible = (node: WorkflowCanvasNode) => !!node.resizable && (node.resizeVisible ?? !!node.selected);
  let resizeControlKind: 'handles' | 'lines' = 'handles';
  const beginNodeResize = (node: WorkflowCanvasNode, direction: WorkflowResizeHandle, nativeEvent?: Event, kind: 'handles' | 'lines' = 'handles') => {
    const dimensions = size(node, defaultWidth()); const absolute = absoluteRects.get(node.id); const parent = node.parentId ? absoluteRects.get(node.parentId) : undefined;
    const origin = node.origin ?? defaultNodeOrigin;
    const rect = { x: absolute ? absolute.x - (parent?.x ?? 0) : node.position.x - origin[0] * dimensions.width, y: absolute ? absolute.y - (parent?.y ?? 0) : node.position.y - origin[1] * dimensions.height, ...dimensions };
    resizeControlKind = kind;
    resizeOriginalNode = { ...node, position: { ...node.position } };
    const axis = kind === 'handles' ? node.resizeAxes?.handles?.[direction] : node.resizeAxes?.lines?.[direction as 'n' | 'e' | 's' | 'w'];
    let context: import('./resize-session.js').WorkflowResizeAxisContext | undefined;
    if (axis) {
      const px = parent?.x ?? 0; const py = parent?.y ?? 0;
      const children = graph.nodes.filter(item => item.parentId === node.id && (item.extent === 'parent' || item.expandParent)).flatMap(item => { const box = absoluteRects.get(item.id); return box ? [{ ...box, x: box.x - px, y: box.y - py }] : []; });
      let current: WorkflowCanvasNode | undefined = node; let left = -Infinity; let top = -Infinity; let right = Infinity; let bottom = Infinity;
      while (current) {
        const parentRect: WorkflowHierarchyRect | undefined = current.parentId ? absoluteRects.get(current.parentId) : undefined;
        if (Array.isArray(current.extent)) { left = Math.max(left, current.extent[0][0] + (parentRect?.x ?? 0) - px); top = Math.max(top, current.extent[0][1] + (parentRect?.y ?? 0) - py); right = Math.min(right, current.extent[1][0] + (parentRect?.x ?? 0) - px); bottom = Math.min(bottom, current.extent[1][1] + (parentRect?.y ?? 0) - py); }
        if (!current.expandParent || !current.parentId) { if (current.extent === 'parent' && parentRect) { left = Math.max(left, parentRect.x - px); top = Math.max(top, parentRect.y - py); right = Math.min(right, parentRect.x + parentRect.width - px); bottom = Math.min(bottom, parentRect.y + parentRect.height - py); } break; }
        current = nodes.get(current.parentId);
      }
      context = { axis, origin, constrainedChildren: children, preserveChildren: graph.nodes.some(item => item.parentId === node.id), expandParent: !!node.parentId && !!node.expandParent, bounds: { left, top, right, bottom } };
    }
    resizeAxisDependencies = context ? resizeAxisSignature(graph.nodes, node.id) : undefined;
    if (context) resizeAxisGeneration++;
    const generation = resizeAxisGeneration;
    resizeAxisMeasured = context && resizeAxisDependencies ? new Map([...resizeAxisDependencies.keys()].filter(id => id !== node.id).flatMap(id => { const element = elements.get(id); return element ? [[id, resizeAxisMeasure(element)] as const] : []; })) : undefined;
    const targetElement = context ? elements.get(node.id) : undefined;
    resizeAxisTargetMeasured = targetElement ? { id: node.id, ...resizeAxisMeasure(targetElement) } : undefined;
    try { resizeSession.begin(node.id, rect, direction, node.resizeConstraints, nativeEvent, context); } catch (error) { if (!resizeSession.getState()) { resizeOriginalNode = undefined; resizeAxisDependencies = undefined; } throw error; }
    return generation;
  };
  const resizeDescription = (node: WorkflowCanvasNode, direction: WorkflowResizeHandle, texts: WorkflowCanvasTexts) => {
    const axis = node.resizeAxes?.handles?.[direction];
    return texts.accessibility?.resizeDescription?.(node.label, direction, axis) ?? (axis === 'horizontal'
      ? 'Use arrow keys to move the resize handle. Width can change; height stays fixed. Hold Shift for larger steps.'
      : axis === 'vertical'
        ? 'Use arrow keys to move the resize handle. Height can change; width stays fixed. Hold Shift for larger steps.'
        : 'Use arrow keys to move the resize handle and resize. Hold Shift for larger steps.');
  };
  function applyResizePosition(visual: HTMLElement, entry: { className?: string; style?: WorkflowNodeStyle } | undefined) {
    if (!entry) return;
    if (entry.className) visual.classList.add(...entry.className.split(/\s+/).filter(Boolean));
    for (const [property, value] of normalizeNodeStyle(entry.style)) applyNodeStyleEntry(visual.style, property, value);
  }
  function resizeSlotContext(fallback: WorkflowCanvasNode, slot: ResizeSlot): WorkflowResizeControlRenderContext {
    const node = nodes.get(fallback.id) ?? fallback; const rect = absoluteRects.get(node.id);
    const enabled = slot.variant === 'handle' ? node.resizeControls?.handles?.includes(slot.direction) ?? true : node.resizeControls?.lines?.includes(slot.direction as 'n' | 'e' | 's' | 'w') ?? true;
    return Object.freeze({ nodeId: node.id, control: slot.control, variant: slot.variant, direction: slot.direction, enabled, width: node.width ?? rect?.width ?? 0, height: node.height ?? rect?.height ?? 0 });
  }
  const resizeSlotKey = (context: WorkflowResizeControlRenderContext) => `${context.width}|${context.height}|${context.enabled}`;
  /** Mount host content into every resize control once; afterwards update only on a size or `enabled` change. Re-entrant safe. */
  function syncResizeSlots(node: WorkflowCanvasNode, controls: HTMLElement, lines: Map<string, HTMLElement>) {
    const render = options.renderResizeControl; if (!render) return;
    const existing = resizeSlots.get(node.id);
    if (!existing) {
      const set = { slots: [] as ResizeSlot[], disposed: false }; resizeSlots.set(node.id, set);
      const targets: [HTMLElement, ResizeSlot['control'], 'handle' | 'line', WorkflowResizeHandle][] = [];
      for (const button of controls.querySelectorAll<HTMLButtonElement>('[data-resize-handle]')) { const direction = button.dataset.resizeHandle as WorkflowResizeHandle; targets.push([button, direction, 'handle', direction]); }
      for (const [direction, line] of lines) targets.push([line, `line-${direction}` as ResizeSlot['control'], 'line', direction as WorkflowResizeHandle]);
      for (const [owner, control, variant, direction] of targets) {
        if (set.disposed || destroyed) return;
        const container = doc.createElement('span'); container.dataset.resizeSlot = control;
        Object.assign(container.style, { position: 'absolute', inset: '0', display: 'flex', alignItems: 'center', justifyContent: 'center' });
        container.style.setProperty('pointer-events', 'none', 'important'); owner.append(container);
        const slot: ResizeSlot = { control, variant, direction, container, failed: false }; set.slots.push(slot);
        const context = resizeSlotContext(node, slot); slot.delivered = resizeSlotKey(context);
        try {
          const instance = render(container, context);
          if (instance !== undefined && (instance === null || typeof instance !== 'object' || (instance.update !== undefined && typeof instance.update !== 'function') || (instance.dispose !== undefined && typeof instance.dispose !== 'function'))) throw new TypeError('A resize control renderer must return nothing or { update?, dispose? } functions.');
          slot.instance = instance ?? undefined; owner.dataset.resizeContent = '';
        } catch (error) { slot.failed = true; slot.instance = undefined; container.replaceChildren(); delete owner.dataset.resizeContent; reportResizeControl(node.id, slot, 'mount', error); continue; }
        if (set.disposed) disposeResizeSlot(node.id, slot); // the node was removed while this control rendered
      }
      return;
    }
    for (const slot of [...existing.slots]) {
      if (existing.disposed || destroyed) return;
      if (slot.failed) continue;
      const context = resizeSlotContext(node, slot); const key = resizeSlotKey(context);
      if (key === slot.delivered) continue;
      slot.delivered = key; // before the call, so a re-entrant sync does not deliver the same values twice
      if (!slot.instance?.update) continue;
      try { slot.instance.update(context); }
      catch (error) {
        if (existing.disposed) { reportResizeControl(node.id, slot, 'update', error); return; }
        const instance = slot.instance; slot.instance = undefined; slot.failed = true;
        try { instance?.dispose?.(); } catch (failure) { reportResizeControl(node.id, slot, 'dispose', failure); }
        slot.container.replaceChildren(); const owner = slot.container.parentElement; if (owner) delete owner.dataset.resizeContent; reportResizeControl(node.id, slot, 'update', error);
      }
    }
  }
  function syncResizeControls(node: WorkflowCanvasNode) {
    let controls = resizeControls.get(node.id);
    if (!node.resizable) { if (controls) { controlOcclusion.cancelOwnerPointers(node.id); for (const name of ['n','ne','e','se','s','sw','w','nw','line-n','line-e','line-s','line-w']) { const key = controlKey(node.id, name); if (clippedControls.delete(key)) controlOcclusion.remove(key); } controlsOverlay.remove(node.id, 'resize'); resizeControls.delete(node.id); resizeLines.delete(node.id); resizeAppearances.delete(node.id); disposeResizeSlots(node.id); } return; }
    if (!controls) {
      controls = doc.createElement('div'); controls.dataset.resizeControls = ''; Object.assign(controls.style, { position: 'absolute', inset: '0', pointerEvents: 'none' });
      for (const direction of ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const) {
        const button = doc.createElement('button'); button.type = 'button'; button.dataset.resizeHandle = direction;
        const vertical = direction.includes('n') ? '0%' : direction.includes('s') ? '100%' : '50%';
        const horizontal = direction.includes('w') ? '0%' : direction.includes('e') ? '100%' : '50%';
        Object.assign(button.style, { position: 'absolute', top: vertical, left: horizontal, transform: 'translate(-50%, -50%)', boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0', background: 'transparent', border: '0', zIndex: '3', cursor: `${direction}-resize`, touchAction: 'none' });
        const glyph = doc.createElement('span'); glyph.dataset.resizeGlyph = ''; glyph.setAttribute('aria-hidden', 'true'); Object.assign(glyph.style, { display: 'block', width: 'var(--bh-space-200)', height: 'var(--bh-space-200)', flex: 'none', boxSizing: 'border-box', background: 'var(--bh-diagram-node-fill)', border: 'var(--bh-border-width-default) solid var(--bh-diagram-node-border)', pointerEvents: 'none' }); button.append(glyph);
        button.addEventListener('pointerdown', (event) => { if (!canvasListenerScopeAlive || event.defaultPrevented) return;
          event.stopPropagation(); if (event.button !== 0 || resizePointer || resizeSession.getState() || drag || box) return;
          const startPane = paneMapper()?.(event.clientX, event.clientY); if (!startPane) return;
          if (destroyed || resizePointer || resizeSession.getState() || drag || box) return;
          const pointerStart = { id:event.pointerId, x:event.clientX, y:event.clientY, startPane, viewport:{...viewport} };
          const current = nodes.get(node.id); if (!current || !resizeVisible(current)) return;
          const generation = beginNodeResize(current, direction, event);
          if (!resizeSession.getState() || destroyed || generation !== resizeAxisGeneration) return;
          initialFitPending = false; resizePointer = pointerStart;
          try { root.setPointerCapture?.(event.pointerId); } catch (error) { try { cancelResize(event); } catch (failure) { throw new AggregateError([error, failure], 'Resize capture and cancellation failed.'); } throw error; }
          event.preventDefault();
        });
        button.addEventListener('keydown', (event) => { if (!canvasListenerScopeAlive) return;
          if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
          const vector = event.key === 'ArrowLeft' ? [-1, 0] : event.key === 'ArrowRight' ? [1, 0] : event.key === 'ArrowUp' ? [0, -1] : event.key === 'ArrowDown' ? [0, 1] : undefined;
          if (!vector || resizeSession.getState()) return;
          const current = nodes.get(node.id); if (!current || !resizeVisible(current)) return;
          event.preventDefault(); event.stopPropagation();
          const step = event.shiftKey ? 10 : 1;
          const generation = beginNodeResize(current, direction, event);
          if (destroyed || !resizeSession.getState() || generation !== resizeAxisGeneration) return;
          try {
            resizeSession.move({ x: vector[0]! * step, y: vector[1]! * step }, event);
            const state = resizeSession.getState();
            if (state && equivalentSelection(state.initial, state.rect)) resizeSession.cancel(event); else if (state) resizeSession.end(event);
          } catch (error) {
            if (!destroyed) { try { cancelResize(event); } catch (failure) { throw new AggregateError([error, failure], 'Resize and cancellation failed.'); } } throw error;
          } finally { restoreResizeGeometry(current.id); }
        });
        button.style.pointerEvents = 'auto'; controls.append(button);
      }
      controlsOverlay.mount(node.id, 'resize', controls, { bounds: controlBounds(node.id), zIndex: resizeStackingRank(node.id), visible: resizeVisible(node) });
      controls.style.pointerEvents = 'none'; resizeControls.set(node.id, controls);
    }
    controlsOverlay.update(node.id, 'resize', { bounds: controlBounds(node.id), zIndex: resizeStackingRank(node.id), visible: resizeVisible(node) });
    let lines = resizeLines.get(node.id);
    if (!lines) {
      lines = new Map(); resizeLines.set(node.id, lines);
      for (const direction of ['n', 'e', 's', 'w'] as const) {
        const line = doc.createElement('div'); line.dataset.resizeLine = direction; line.setAttribute('aria-hidden', 'true');
        Object.assign(line.style, { position: 'absolute', width: '100%', height: '100%', cursor: `${direction}-resize`, touchAction: 'none' });
        line.addEventListener('pointerdown', event => { if (!canvasListenerScopeAlive || event.defaultPrevented) return;
          event.stopPropagation(); if (event.button !== 0 || resizePointer || resizeSession.getState() || drag || box) return;
          const startPane = paneMapper()?.(event.clientX, event.clientY); if (!startPane) return;
          if (destroyed || resizePointer || resizeSession.getState() || drag || box) return;
          const pointerStart = { id:event.pointerId, x:event.clientX, y:event.clientY, startPane, viewport:{...viewport} };
          const current = nodes.get(node.id); if (!current || !resizeVisible(current)) return;
          const generation = beginNodeResize(current, direction, event, 'lines');
          if (!resizeSession.getState() || destroyed || generation !== resizeAxisGeneration) return;
          initialFitPending = false; resizePointer = pointerStart;
          try { root.setPointerCapture?.(event.pointerId); } catch (error) { try { cancelResize(event); } catch (failure) { throw new AggregateError([error, failure], 'Resize capture and cancellation failed.'); } throw error; }
          event.preventDefault();
        });
        lines.set(direction, line);
      }
    }
    for (const line of lines.values()) line.hidden = !resizeVisible(node);
    const active = resizeSession.getState();
    if (active?.id === node.id && !(node.resizeControls?.[resizeControlKind]?.includes(active.handle as never) ?? true)) cancelResize();
    for (const button of controls.querySelectorAll<HTMLButtonElement>('[data-resize-handle]')) {
      const direction = button.dataset.resizeHandle as WorkflowResizeHandle;
      const enabled = node.resizeControls?.handles?.includes(direction) ?? true;
      if (!enabled) {
        const key = controlKey(node.id, direction);
        if (clippedControls.delete(key)) { controlOcclusion.remove(key); controls.append(button); }
      }
      button.hidden = !enabled; button.style.display = enabled ? 'flex' : 'none';
    }
    for (const [direction, line] of lines) {
      const enabled = node.resizeControls?.lines?.includes(direction as 'n' | 'e' | 's' | 'w') ?? true;
      if (!enabled) {
        const key = controlKey(node.id, `line-${direction}`);
        if (clippedControls.delete(key)) controlOcclusion.remove(key);
      }
      line.hidden = !enabled || !resizeVisible(node);
    }
    const appearance = node.resizeAppearance;
    if (!resizeAppearances.has(node.id) || !equivalentSelection(resizeAppearances.get(node.id), appearance)) {
      for (const element of controls.querySelectorAll('[data-resize-decoration]')) element.remove();
      for (const glyph of controls.querySelectorAll<HTMLElement>('[data-resize-glyph]')) {
        glyph.style.background = appearance ? 'transparent' : 'var(--bh-diagram-node-fill)';
        glyph.style.borderColor = appearance ? 'transparent' : 'var(--bh-diagram-node-border)';
      }
      if (appearance) {
        const handleStyle = normalizeNodeStyle(appearance.handleStyle); const lineStyle = normalizeNodeStyle(appearance.lineStyle);
        for (const glyph of controls.querySelectorAll<HTMLElement>('[data-resize-glyph]')) {
          const visual = doc.createElement('span'); visual.dataset.resizeDecoration = 'handle'; visual.setAttribute('aria-hidden', 'true');
          if (appearance.handleClassName) visual.className = appearance.handleClassName;
          Object.assign(visual.style, { position: 'absolute', inset: 'calc(-1 * var(--bh-border-width-default))', boxSizing: 'border-box', display: 'block', pointerEvents: 'none' });
          if (appearance.color) visual.style.backgroundColor = appearance.color;
          for (const [property, entry] of handleStyle) applyNodeStyleEntry(visual.style, property, entry);
          applyResizePosition(visual, appearance.positions?.[glyph.parentElement!.dataset.resizeHandle as WorkflowResizeHandle]);
          visual.style.setProperty('pointer-events', 'none', 'important');
          glyph.style.position = 'relative'; glyph.append(visual);
        }
        if (appearance.color || appearance.lineClassName || appearance.lineStyle || (['n', 'e', 's', 'w'] as const).some(side => appearance.positions?.[`line-${side}`])) for (const direction of ['n', 'e', 's', 'w'] as const) {
          const visual = doc.createElement('span'); visual.dataset.resizeDecoration = 'line'; visual.dataset.resizeVisualLine = direction; visual.setAttribute('aria-hidden', 'true');
          if (appearance.lineClassName) visual.className = appearance.lineClassName;
          Object.assign(visual.style, { position: 'absolute', boxSizing: 'border-box', pointerEvents: 'none' });
          if (appearance.color) visual.style.borderColor = appearance.color;
          if (direction === 'n' || direction === 's') { visual.style.left = '0'; visual.style.width = '100%'; visual.style[direction === 'n' ? 'top' : 'bottom'] = '0'; }
          else { visual.style.top = '0'; visual.style.height = '100%'; visual.style[direction === 'w' ? 'left' : 'right'] = '0'; }
          for (const [property, entry] of lineStyle) applyNodeStyleEntry(visual.style, property, entry);
          applyResizePosition(visual, appearance.positions?.[`line-${direction}`]);
          visual.style.setProperty('pointer-events', 'none', 'important');
          controls.prepend(visual);
        }
      }
      resizeAppearances.set(node.id, snapshotWorkflowEventData(appearance));
    }
    for (const visual of controls.querySelectorAll<HTMLElement>('[data-resize-visual-line]')) {
      const direction = visual.dataset.resizeVisualLine as 'n' | 'e' | 's' | 'w';
      visual.hidden = !(node.resizeControls?.lines?.includes(direction) ?? true);
    }
    const revision = graphRevision; const textRevision = accessibilityTextRevision;
    for (const button of controls.querySelectorAll<HTMLButtonElement>('button')) {
      const direction = button.dataset.resizeHandle as WorkflowResizeHandle; const label = canvasTexts.accessibility?.resize?.(node.label, direction) ?? `Resize ${node.label} ${direction}`;
      if (destroyed || revision !== graphRevision || textRevision !== accessibilityTextRevision) return;
      const description = resizeDescription(node, direction, canvasTexts);
      if (destroyed || revision !== graphRevision || textRevision !== accessibilityTextRevision) return;
      button.setAttribute('aria-label', label); button.setAttribute('aria-description', description);
    }
    syncResizeSlots(node, controls, lines);
  }
  function cancelResize(nativeEvent?: Event, fallbackId?: string) {
    const pointer = resizePointer?.id; const id = resizeSession.getState()?.id ?? fallbackId; resizePointer = undefined;
    try { resizeSession.cancel(nativeEvent); }
    finally { if (pointer !== undefined) { if (root.hasPointerCapture?.(pointer)) root.releasePointerCapture(pointer); controlOcclusion.cancelPointer(pointer); } if (id) restoreResizeGeometry(id); }
  }
  function restoreResizeGeometry(id: string) {
    if (destroyed) return;
    if (!resizeSession.getState()) restoreResizeTargetSize(id);
    const node = graphState.getNode(id); const element = elements.get(id);
    if (!node || !element) return;
    refreshPreviewPositions(); const position = dragPosition(node);
    element.style.left = `${position.x}px`; element.style.top = `${position.y}px`;
    updateMeasurements(); renderEdges();
  }
  // A factory can call commands while mounting, before the renderer and canvas subscription exist.
  const rendererCommands = (container: Element) => {
    const lease = leaseFor(container);
    const edgeId = container.getAttribute('data-renderer-edge');
    const active = () => lease.active && !destroyed && root.contains(container);
    const run = (command: 'selectNode' | 'requestMeasurement', action: () => void) => {
      queueMicrotask(() => {
        if (!active()) return;
        try { action(); } catch {
          const elementId = container.closest('[data-node-id]')?.getAttribute('data-node-id') ?? container.getAttribute('data-renderer-edge') ?? undefined;
          lifecycle.reportError({ code: 'RENDERER_COMMAND_FAILED', message: `Renderer command '${command}' failed.`, stage: 'renderer-command', elementId });
        }
      });
    };
    return { selectNode: (id: string) => run('selectNode', () => { if (nodes.has(id)) select(id); }), requestMeasurement: () => run('requestMeasurement', () => { updateMeasurements(); scheduleRoute(); }), ...(edgeId ? { setEdgeInteractionPath: (path: string | null) => { if (!active()) return false; if (path !== null && (typeof path !== 'string' || !path.trim())) throw new TypeError('An interaction path must be a nonempty SVG path or null.'); const css = doc.defaultView?.CSS; if (path !== null && css?.supports?.('d', 'path("M0 0L1 1")') && !css.supports('d', `path(${JSON.stringify(path)})`)) throw new TypeError('Invalid SVG interaction path.'); if (path === null) { if (edgeInteractionPaths.get(edgeId)?.lease === lease) edgeInteractionPaths.delete(edgeId); } else { lease.edgeId = edgeId; edgeInteractionPaths.set(edgeId, { lease, path }); } applyEdgeInteractionPath(edgeId); return true; } } : {}), createConnectionObserver: () => { if (!lease.active || destroyed) throw new Error('Renderer is disposed.'); const observer = createConnectionObserver(); const destroyObserver = observer.destroy; const owned = { ...observer, destroy: () => { try { destroyObserver(); } finally { lease.observers.delete(owned); } } }; lease.observers.add(owned); return owned; }, createConnectionGeometryObserver: () => { if (!lease.active || destroyed) throw new Error('Renderer is disposed.'); const observer = createConnectionGeometryObserver(); const destroyObserver = observer.destroy; const owned = { ...observer, destroy: () => { try { destroyObserver(); } finally { lease.observers.delete(owned); } } }; lease.observers.add(owned); return owned; } };
  };
  let focusedNodeId: string | undefined;
  let jumpControlsDirty = false;
  let lastJumpTrace: Set<string> | undefined;
  let lastJumpEmphasis: string | null = null;
  let jumpEdgesByNode = new Map<string, { id: string; source: string; target: string }[]>();
  let suppressNodeFocusPan = 0;
  const focusWithoutNodePan = (element: HTMLElement) => {
    suppressNodeFocusPan++;
    try { element.focus(); } finally { suppressNodeFocusPan--; }
  };
  const removeNodeElement = (id: string, element: HTMLElement) => {
    if (flashedNodeId === id) clearJumpFlash();
    disposeRenderer(customNodes.get(id)?.handle); customNodes.delete(id);
    builtCards.get(id)?.handle.dispose(); builtCards.delete(id); contentHolders.delete(id); emptyBoxes.delete(id); groupHeaders.get(id)?.destroy(); groupHeaders.delete(id);
    for (const item of mountedHandles.get(id)?.values() ?? []) { observer?.unobserve(item.container); disposeRenderer(item.renderer); }
    mountedHandles.delete(id); handleIndex.removeNode(id);
    removeControlClips(id); controlsOverlay.remove(id, 'resize'); resizeControls.delete(id); resizeLines.delete(id); resizeAppearances.delete(id); disposeResizeSlots(id); controlsOverlay.remove(id, 'group'); groupToggles.delete(id);
    syncNodeHostAttributes(id, element); nodeHostAttributes.delete(id); nodeHostListeners.delete(id);
    observer?.unobserve(element); nodeElementIds.delete(element); element.remove(); unregisterWorkflowNodeWrapper(element); elements.delete(id); initialDimensionsReleased.delete(id); initialDimensionStyles.delete(id); pendingInitialDimensionReleases.delete(id); nodeLabels.delete(id); nodeShapes.delete(id); nodeStyleKeys.delete(id);
    const control = jumpControls.get(id);
    if (control) { control.controls.destroy(); control.host.remove(); jumpControls.delete(id); }
  };
  const createGraphElements = (defer = false) => {
    const passGraphRevision = graphRevision; const passTextRevision = accessibilityTextRevision;
    const current = () => !destroyed && graphRevision === passGraphRevision && accessibilityTextRevision === passTextRevision;
    if (!defer && progressivePending && !progressiveInternal) fallbackProgressive();
    culledElements.restoreAll(); culledEdges.restoreAll(); invalidateCulling();
    const visibleNodeIds = new Set(visibleNodes.map((node) => node.id));
    const groupParentIds = new Set(graph.nodes.flatMap(node => node.parentId ? [node.parentId] : []));
    const visibleEdgeIds = new Set(visibleEdges.map((edge) => edge.id));
    for (const [id, element] of elements) {
      if (visibleNodeIds.has(id)) continue;
      withFocusFallback(element, () => {
      removeNodeElement(id, element);
      }, () => root);
      if (!current()) return;
    }
    for (const [id, path] of paths) if (!visibleEdgeIds.has(id)) { path.remove(); paths.delete(id); appliedEdgeStyle.delete(id); }
    for (const [id, markers] of semanticMarkers) if (!visibleEdgeIds.has(id)) { markers.start.remove(); markers.end.remove(); semanticMarkers.delete(id); }
    for (const [id, mark] of failureMarks) if (!visibleEdgeIds.has(id)) { mark.remove(); failureMarks.delete(id); }
    for (const [id, hit] of edgeHitPaths) if (!visibleEdgeIds.has(id)) { withFocusFallback(hit, () => { hit.remove(); edgeHitPaths.delete(id); unregisterWorkflowEdgeHit(hit); }, () => root); if (!current()) return; }
    for (const [id, ring] of edgeFocusPaths) if (!visibleEdgeIds.has(id)) { ring.remove(); edgeFocusPaths.delete(id); edgeFocusMasks.get(id)?.mask.remove(); edgeFocusMasks.delete(id); }
    for (const [id, controls] of edgeControlElements) if (!visibleEdgeIds.has(id)) { controls.forEach((element) => { removePaneEdgePoint(element); element.remove(); }); edgeControlElements.delete(id); }
    for (const [id, controls] of reconnectControls) if (!visibleEdgeIds.has(id)) { controls.source.remove(); controls.target.remove(); reconnectControls.delete(id); }
    for (const [id, label] of edgeLabels) if (!visibleEdgeIds.has(id)) { edgeLabelObserver?.unobserve(label); observedEdgeLabels.delete(label); label.remove(); edgeLabels.delete(id); edgeLabelBackgrounds.get(id)?.remove(); edgeLabelBackgrounds.delete(id); edgeLabelMeasurements.delete(id); labelStyleKeys.delete(id); labelBackgroundStyleKeys.delete(id); }
    for (const [id, custom] of customEdges) if (!visibleEdgeIds.has(id)) { withFocusFallback(custom.container, () => { disposeRenderer(custom.handle); custom.container.remove(); customEdges.delete(id); }, () => root); if (!current()) return; }
    for (const [id, custom] of customEdgeLabels) if (!visibleEdgeIds.has(id)) { disposeEdgeLabel(custom.container, custom.handle, () => root); customEdgeLabels.delete(id); }
    nodes.clear();
    if (defer) for (const node of visibleNodes) nodes.set(node.id, node);
    const nodeAnchors = new Map<string, Comment>();
    if (defer) for (let index = visibleNodes.length - 1; index >= 0; index--) {
      const node = visibleNodes[index]!; const marker = doc.createComment('workflow-node');
      scene.insertBefore(marker, svg.nextSibling); nodeAnchors.set(node.id, marker);
    }
    const labels = new Map(visibleNodes.map((node) => [node.id, node.label]));
    const incoming = new Map<string, string[]>();
    const outgoing = new Map<string, string[]>();
    for (const edge of visibleEdges) {
      const from = outgoing.get(edge.source) ?? [];
      from.push(labels.get(edge.target) ?? edge.target); outgoing.set(edge.source, from);
      const to = incoming.get(edge.target) ?? [];
      to.push(labels.get(edge.source) ?? edge.source); incoming.set(edge.target, to);
    }
    const focusableNodes = visibleNodes.filter(nodeFocusable);
    if (!focusedNodeId || !focusableNodes.some(node => node.id === focusedNodeId)) focusedNodeId = focusableNodes.some(node => node.id === selected) ? selected : focusableNodes[0]?.id;
    const focused = workflowCanvasActiveElement(root);
    if (focused instanceof doc.defaultView!.Element) {
      const nodeId = focused.getAttribute('data-node-id'); const edgeId = focused.getAttribute('data-edge-hit');
      if ((nodeId && !focusableNodes.some(node => node.id === nodeId)) || (edgeId && !visibleEdges.some(edge => edge.id === edgeId && edgeFocusable(edge)))) root.focus();
    }
    const nodeKind = (node: WorkflowCanvasNode) => {
      const registeredType = node.type && options.renderers?.has('node', node.type) ? node.type : undefined;
      const builtInGroup = !!node.group && !registeredType;
      const framedGroup = builtInGroup && !!node.group?.expanded && groupParentIds.has(node.id);
      // Source (workflow-canvas group-frame.ts:160-163, lifecycle.ts:110): collapsed, a group with children is the card
      // alone when its size is the frame the layout wrote (host-given sizes are kept); the fields keep that frame and it
      // comes back on expand. No proposal is made.
      const layoutFrame = layoutFrameSizes.get(node.id);
      const cardOnlyGroup = builtInGroup && !node.group?.expanded && groupParentIds.has(node.id) && !!layoutFrame && layoutFrame.width === node.width && layoutFrame.height === node.height;
      const boxWidth = cardOnlyGroup ? undefined : node.width; const boxHeight = cardOnlyGroup ? undefined : node.height;
      const useCard = (!!node.cardLook || builtInGroup) && !registeredType;
      return { registeredType, builtInGroup, framedGroup, boxWidth, boxHeight, useCard };
    };
    /** The empty element that will hold the node's content: a renderer's container, a card's container or a group's header. */
    const holdContent = (node: WorkflowCanvasNode, element: HTMLElement) => {
      const { registeredType, builtInGroup, useCard } = nodeKind(node);
      if (registeredType || (useCard && !builtInGroup)) {
        const container = doc.createElement('div'); container.dataset.rendererNode = node.id;
        if (!registeredType) { container.dataset.builtinNodeCard = ''; container.style.minWidth = '0'; container.style.width = '100%'; }
        contentHolders.set(node.id, container); element.append(container);
      } else if (useCard) {
        const group = createWorkflowGroupHeader(doc, () => { if (!destroyed && groupHeaders.get(node.id) === group) { toggleInsets.delete(node.id); invalidateCulling(); scheduleRoute(); } });
        groupHeaders.set(node.id, group); element.append(group.header);
      }
    };
    /** The node's element with everything that decides its size. Calls no host code. */
    const syncNodeBox = (node: WorkflowCanvasNode): HTMLElement => {
      const { registeredType, builtInGroup, framedGroup, boxWidth, boxHeight, useCard } = nodeKind(node);
      const normalizedStyle = normalizeNodeStyle(node.style);
      nodes.set(node.id, node);
      let element = elements.get(node.id);
      if (!element) {
        element = doc.createElement('div');
        const mounted = element;
        const id = node.id;
        mounted.dataset.nodeId = id;
        mounted.addEventListener('pointerenter', () => { if (!canvasListenerScopeAlive) return; hoveredNode = id; renderTrace(true); });
        mounted.addEventListener('pointerleave', () => { if (!canvasListenerScopeAlive) return; if (hoveredNode === id) hoveredNode = null; renderTrace(true); });
        const label = doc.createElement('span'); label.style.position = 'relative';
        nodeLabels.set(id, label); mounted.append(label);
        mounted.setAttribute('role', 'option');
        mounted.addEventListener('focus', () => { if (!canvasListenerScopeAlive) return;
          cancelPendingNavigation();
          navigationCursor = undefined;
          if (nodeFocusable(nodes.get(id)!)) {
            if (focusedNodeId !== undefined) { const previous = elements.get(focusedNodeId); if (previous) previous.tabIndex = -1; }
            focusedNodeId = id; mounted.tabIndex = 0;
          }
          mounted.style.outline = 'var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus)';
          mounted.style.outlineOffset = 'var(--bh-state-focus-offset)';
          if (suppressNodeFocusPan || drag || accessibility.disableKeyboardA11y || accessibility.autoPanOnNodeFocus === false || !mounted.matches(':focus-visible')) return;
          const rect = absoluteRects.get(id); const width = root.clientWidth; const height = root.clientHeight;
          if (!rect || width <= 0 || height <= 0) return;
          const current = viewportController.get();
          const left = current.x + rect.x * current.zoom; const top = current.y + rect.y * current.zoom;
          if (left < width && left + rect.width * current.zoom > 0 && top < height && top + rect.height * current.zoom > 0) return;
          initialFitPending = false;
          viewport = { ...current, x: width / 2 - (rect.x + rect.width / 2) * current.zoom, y: height / 2 - (rect.y + rect.height / 2) * current.zoom };
          renderViewport();
        });
        mounted.addEventListener('blur', () => { if (!canvasListenerScopeAlive) return; const style = normalizeNodeStyle(nodes.get(id)?.style); for (const key of ['outline', 'outline-offset']) { mounted.style.removeProperty(key); const entry = style.get(key); if (entry) applyNodeStyleEntry(mounted.style, key, entry); } });
        mounted.addEventListener('pointerdown', (event) => { if (!canvasListenerScopeAlive || event.defaultPrevented) return;
          const eventPath = event.composedPath(); const ownerIndex = eventPath.indexOf(mounted);
          if (ownerIndex >= 0 && eventPath.slice(0, ownerIndex).some(item => item instanceof doc.defaultView!.Element && item.classList.contains('graphkit-canvas'))) return;
          if (workflowGestureEventExcluded(event, root, gesturePolicy.noDragClassName)) return;
          if (selectionPressed(event) && interaction.get().elementsSelectable && !workflowGestureEventExcluded(event, root, 'nokey') && !interactiveNodeEvent(event, mounted)) return;
          if (event.button !== 0 || drag || (event.pointerType === 'touch' && event.isPrimary === false)) return;
          const dragHandle = nodes.get(id)?.dragHandle;
          let matchesHandle = false;
          if (dragHandle) {
            for (const target of eventPath) {
              if (target instanceof doc.defaultView!.Element) {
                if (target.matches(dragHandle)) matchesHandle = true;
              }
              if (target === mounted) break;
            }
            if (!matchesHandle) return;
          }
          const delayedCapture = gesturePolicy.interactiveDragHandle === 'vue-flow' && !!dragHandle && matchesHandle;
          if (interactiveNodeEvent(event, mounted) && !delayedCapture) return;
          const dragStartPane = paneMapper()?.(event.clientX, event.clientY); if (!dragStartPane || destroyed || drag) return;
          const dragViewport = {...viewport};
          initialFitPending = false;
          const downNode = nodes.get(id);
          if (!delayedCapture && !sourceSelection && gesturePolicy.selectNodesOnDrag && !downNode?.selected && !multiPressed(event) && !(navigationGestures.source && downNode && !canDrag(downNode))) select(id);
          const liveElement = elements.get(id);
          const liveNode = nodes.get(id);
          if (destroyed || !liveElement || !liveNode) return;
          if (!delayedCapture && nodeFocusable(liveNode)) focusWithoutNodePan(liveElement);
          if (!canDrag(liveNode)) return;
          const chosen = liveNode.selected ? visibleNodes.filter((item) => item.selected && canDrag(item)) : [liveNode];
          const { group, visualGroup } = dragGroupFor(chosen);
          const edgePaths = options.onNodeDropOnEdge ? new Map(visibleEdges.flatMap(edge => {
            const element = edgeHitPaths.get(edge.id); if (!element || element.style.display === 'none') return [];
            const computedPath = doc.defaultView!.getComputedStyle(element).getPropertyValue('d').trim();
            const parsedPath = computedPath.match(/^path\((["'])(.*?)\1\)$/)?.[2];
            const path = computedPath === 'none' ? undefined : parsedPath ?? element.getAttribute('d');
            return path ? [[edge.id, { path, nativeLine: captureNativeLine(path, element), element, geometry: snapshotWorkflowEventData(dropEdgeGeometry(edge)) }] as const] : [];
          })) : undefined;
          drag = { pointerId: event.pointerId, node: liveNode, element: liveElement, x: event.clientX, y: event.clientY, startPane:dragStartPane, viewport:dragViewport, originX: liveNode.position.x, originY: liveNode.position.y, previewX: liveNode.position.x, previewY: liveNode.position.y, moved: false, touch:event.pointerType === 'touch', delayedCapture, interactiveHandle: delayedCapture, selectionDeferred: delayedCapture || multiPressed(event), group, visualGroup, edgePaths };
          const activeDrag = drag;
          if (!delayedCapture) { mounted.setPointerCapture?.(event.pointerId); event.stopPropagation(); } else attachPendingDragListeners();
          if (drag === activeDrag && activeDrag.touch) observeDragTouches();
          if (drag === activeDrag && gesturePolicy.nodeDragThreshold === 0) startNodeDrag(event, false);
        });
        mounted.addEventListener('click', (event) => { if (!canvasListenerScopeAlive || event.defaultPrevented) return; if (destroyed) return; const path = event.composedPath(); const ownerIndex = path.indexOf(mounted); if (ownerIndex >= 0 && path.slice(0, ownerIndex).some(item => item instanceof doc.defaultView!.Element && item.classList.contains('graphkit-canvas'))) return; if (!interactiveNodeEvent(event, mounted)) {
          const wasSelected = !!graphState.getNode(id)?.selected; const panelBefore = detailPanel?.getNode()?.id;
          if (multiPressed(event)) select(id, true); else if (!nodes.get(id)?.selected || graph.edges.some(edge => edge.selected)) select(id);
          if (!event.ctrlKey && !event.metaKey && !event.shiftKey) { pinSelectedTrace(id); if (wasSelected || !panelBefore || panelBefore === id) requestPanelNode(id); }
        } });
        mounted.addEventListener('keydown', (event) => { if (!canvasListenerScopeAlive) return;
          if (event.target !== mounted || event.defaultPrevented || event.isComposing || accessibility.disableKeyboardA11y) return;
          if(sourceSelection && ['Enter',' ','Escape'].includes(event.key)){const node=nodes.get(id);if(!node || !canSelect(node))return;event.preventDefault();event.stopPropagation();if(event.key==='Escape'){sourceSelection.removeNodes([id]);mounted.blur();}else { select(id,multiPressed(event)); if(event.key==='Enter') requestPanelNode(id,true); }return;}
          if (event.altKey && (event.key === 'ArrowLeft' || event.key === 'ArrowRight')) return;
          const keyAction = event.key === 'ArrowDown' ? 'next' : event.key === 'ArrowUp' ? 'previous' : event.key === 'ArrowLeft' ? 'prevSibling' : event.key === 'ArrowRight' ? 'nextSibling' : undefined;
          if (keyAction && keymap && !event.shiftKey && !event.altKey && !event.ctrlKey && !event.metaKey && !keymap.getKeys()[keyAction].some(binding => workflowShortcutMatches(event, binding))) return;
          if (event.key === ' ') { event.preventDefault(); select(id, multiPressed(event)); }
          if (event.altKey && !event.shiftKey && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) {
            event.preventDefault(); event.stopPropagation();
            const selectedNodes = visibleNodes.filter((item) => item.selected && canDrag(item));
            const ids = new Set(selectedNodes.map((item) => item.id));
            const movable = selectedNodes.filter((item) => { let parent = item.parentId; const seen = new Set<string>(); while (parent && !seen.has(parent)) { if (ids.has(parent)) return false; seen.add(parent); parent = nodes.get(parent)?.parentId; } return true; });
            const step = event.shiftKey ? 20 : 1; const dx = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0; const dy = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
            const limited = constrainMovement(movable.map((item) => item.id), dx, dy);
            const positions = movable.map((item) => ({ id: item.id, position: { x: item.position.x + limited.x, y: item.position.y + limited.y } }));
            if (positions.length) { const revision = graphRevision; const before = graph; const rects = absoluteRects; const policy = nodeGeometryPolicyVersion; const draggable = interaction.get().nodesDraggable; emitMove('start', positions); if (destroyed) return; if (policy !== nodeGeometryPolicyVersion || draggable !== interaction.get().nodesDraggable || (graphRevision !== revision && !movementInputsEqual(before, graph, rects, absoluteRects)) || movable.some(node => !canDrag(node))) { emitMove('cancel', positions); return; } const requests = movable.flatMap((node) => { const rect = absoluteRects.get(node.id); return rect ? [{ id: node.id, rect: { ...rect, x: rect.x + limited.x, y: rect.y + limited.y } }] : []; }); const changes = changesForAbsoluteRects(requests); graphState.proposeChanges({ nodes: changes }); const committed = nodeChangesCommitted(changes); emitMove(committed ? 'end' : 'cancel', positions); if (committed) announceMovement(movable.some(node => node.id === id) ? id : movable[0]!.id, event.key.slice(5).toLowerCase()); }
            return;
          }
          if (event.shiftKey || event.altKey || event.ctrlKey || event.metaKey) return;
          const eligible = visibleNodes.filter(nodeFocusable);
          const index = eligible.findIndex((item) => item.id === id);
          let next = index;
          if (event.key === 'Home') next = 0;
          else if (event.key === 'End') next = eligible.length - 1;
          else return;
          event.preventDefault();
          const target = eligible[next];
          if (target) { culledElements.ensureMounted(target.id); elements.get(target.id)?.focus(); }
        });
        registerWorkflowNodeWrapper(mounted); elements.set(id, mounted); emptyBoxes.add(id); nodeElementIds.set(mounted, id); scene.append(mounted); observer?.observe(mounted);
      }
      nodeLabels.get(node.id)!.textContent = node.label;
      nodeLabels.get(node.id)!.hidden = !!registeredType || useCard;
      syncNodeHostAttributes(node.id, element, node.domAttributes);
      if (node.id === previewed) element.dataset.previewed = 'true'; else delete element.dataset.previewed;
      const previousPreviewShadow = nodePreviewShadow.get(element);
      const previewShadowOwned = !!previousPreviewShadow && element.style.getPropertyValue('box-shadow') === previousPreviewShadow.applied && element.style.getPropertyPriority('box-shadow') === previousPreviewShadow.appliedPriority;
      if (previewShadowOwned) {
        element.style.removeProperty('box-shadow'); if (previousPreviewShadow.base) element.style.setProperty('box-shadow', previousPreviewShadow.base, previousPreviewShadow.priority);
      }
      nodePreviewShadow.delete(element);
      for (const key of nodeStyleKeys.get(node.id) ?? []) element.style.removeProperty(key);
      const previewShadowBase = element.style.getPropertyValue('box-shadow'); const previewShadowPriority = element.style.getPropertyPriority('box-shadow');
      element.style.boxShadow = node.selected ? '0 0 0 2px var(--graphkit-selection-ring, var(--graphkit-accent, var(--bh-diagram-selection-ring)))' : node.id === previewed ? '0 0 0 2px var(--bh-color-border-focus)' : '';
      const shaped = !builtInGroup && !!node.shape && node.shape !== 'rect';
      const annotation = registeredType === 'whiteboard-freehand' || registeredType === 'whiteboard-rectangle';
      // The default look raises a rectangular card off the canvas (`default-look.ts`); groups, outlines and annotations draw their own.
      if (!builtInGroup && !shaped && !annotation) { if (element.dataset.workflowSurface !== 'card') element.dataset.workflowSurface = 'card'; } else delete element.dataset.workflowSurface;
      const currentShape = nodeShapes.get(node.id);
      if (shaped && !currentShape) {
        const shape = doc.createElementNS(svgNamespace, 'svg');
        Object.assign(shape.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' });
        const outline = doc.createElementNS(svgNamespace, 'path'); outline.dataset.nodeShape = '';
        outline.setAttribute('fill', 'var(--graphkit-node-fill, var(--bh-diagram-node-fill))'); outline.setAttribute('stroke', 'var(--graphkit-node-stroke, var(--graphkit-contrast-node-border, var(--bh-color-border)))');
        shape.append(outline); element.prepend(shape); nodeShapes.set(node.id, shape);
      } else if (!shaped && currentShape) { currentShape.remove(); nodeShapes.delete(node.id); }
      const execution = workflowNodeExecutionPresentation(useCard ? node.cardLook?.execution?.state : undefined);
      for (const [name, value] of Object.entries({ '--graphkit-node-fill': execution.fill, '--graphkit-node-stroke': execution.stroke, '--graphkit-node-title': execution.title, '--graphkit-node-description': execution.description, '--graphkit-node-execution-ink': execution.ink })) {
        if (value) element.style.setProperty(name, value); else element.style.removeProperty(name);
      }
      const nodeOutline = nodeShapes.get(node.id)?.querySelector<SVGPathElement>('[data-node-shape]');
      if (nodeOutline) { nodeOutline.style.strokeWidth = execution.focusedWidth ? 'var(--bh-border-width-focused)' : ''; nodeOutline.style.strokeDasharray = execution.dash ?? ''; }
      // Honor explicit host dimensions. Intrinsic sizing is restricted to built-in
      // cards; width-dependent diamond/ellipse padding must not feed measurement.
      // A host style width sizes the node like a model width (Vue Flow: the host style sizes the node); the token
      // default limits apply only to intrinsic sizing.
      const hostStyleWidth = normalizedStyle.get('width')?.declarations.some(declaration => declaration.value !== null && declaration.value !== '') ?? false;
      const stadiumIntrinsic = useCard && node.width === undefined && !hostStyleWidth && node.shape === 'stadium';
      const contentIntrinsic = useCard && node.width === undefined && !hostStyleWidth && node.cardLook?.sizing === 'content' && !['stadium', 'diamond', 'ellipse'].includes(node.shape ?? 'rect');
      Object.assign(element.style, {
        position: 'absolute', left: `${dragPosition(node).x}px`, top: `${dragPosition(node).y}px`,
        width: boxWidth === undefined ? (stadiumIntrinsic || contentIntrinsic || (builtInGroup && !framedGroup) ? 'max-content' : 'var(--bh-diagram-card-width, 15rem)') : `${boxWidth}px`,
        minWidth: stadiumIntrinsic ? '112px' : contentIntrinsic ? 'var(--bh-diagram-card-width, 15rem)' : '',
        maxWidth: stadiumIntrinsic ? 'var(--bh-diagram-card-width, 15rem)' : contentIntrinsic ? 'calc(2 * var(--bh-diagram-card-width, 15rem))' : '',
        height: boxHeight === undefined && (registeredType || useCard) ? 'auto' : `${boxHeight ?? 48}px`, minHeight: (registeredType || useCard) && boxHeight === undefined ? '48px' : '', boxSizing: 'border-box', display: builtInGroup ? 'block' : 'flex', alignItems: 'center', padding: annotation || (builtInGroup && !framedGroup) ? '0' : framedGroup ? 'var(--bh-space-stack)' : shaped && useCard && node.width !== undefined && node.height !== undefined ? 'var(--bh-diagram-padding) 0px' : 'var(--bh-diagram-padding)',
        background: builtInGroup ? (framedGroup ? (node.parentId ? 'var(--bh-color-background-neutral)' : 'var(--bh-color-surface-subtle)') : 'transparent') : shaped || annotation ? 'transparent' : 'var(--graphkit-node-fill, var(--bh-diagram-node-fill))', border: builtInGroup ? (framedGroup ? 'var(--bh-border-width-default) solid var(--graphkit-contrast-node-border, var(--bh-color-border))' : 'none') : shaped || annotation ? 'none' : `${execution.focusedWidth ? 'var(--bh-border-width-focused)' : 'var(--bh-border-width-default)'} ${execution.dash ? 'dashed' : 'solid'} var(--graphkit-node-stroke, var(--graphkit-contrast-node-border, var(--bh-color-border)))`,
        borderRadius: 'var(--bh-radius-card)',
      });
      const initialStyle = { element, baseWidth: element.style.width, baseHeight: element.style.height, baseMinWidth: element.style.minWidth, baseMinHeight: element.style.minHeight } as { element: HTMLElement; width?: string; height?: string; baseWidth: string; baseHeight: string; baseMinWidth: string; baseMinHeight: string };
      if (node.width === undefined && initialWidth(node) !== undefined && !normalizedStyle.has('width')) { initialStyle.width = `${initialWidth(node)}px`; element.style.width = initialStyle.width; if (!normalizedStyle.has('min-width')) element.style.minWidth = '0px'; }
      if (node.height === undefined && initialHeight(node) !== undefined && !normalizedStyle.has('height')) { initialStyle.height = `${initialHeight(node)}px`; element.style.height = initialStyle.height; if (!normalizedStyle.has('min-height')) element.style.minHeight = '0px'; }
      if (initialStyle.width !== undefined || initialStyle.height !== undefined) initialDimensionStyles.set(node.id, initialStyle); else initialDimensionStyles.delete(node.id);
      const nodeKeys: string[] = [];
      for (const [property, style] of normalizedStyle) { nodeKeys.push(property); applyNodeStyleEntry(element.style, property, style); }
      // A graph style that writes or removes opacity sets the authored base, which can equal the trace dimming value.
      // An empty or rejected entry changes nothing, so the trace keeps the base it saved.
      const graphOpacity = normalizedStyle.get('opacity');
      if (graphOpacity) {
        const probe = doc.createElement('span').style; applyNodeStyleEntry(probe, 'opacity', graphOpacity);
        if (probe.getPropertyValue('opacity') || (graphOpacity.fallback && graphOpacity.declarations.some(declaration => declaration.value === null))) nodeTraceOpacity.delete(element);
      }
      nodeStyleKeys.set(node.id, nodeKeys);
      const hostShadow = normalizedStyle.get('box-shadow');
      if (((node.id === previewed && !node.selected) || (previewShadowOwned && node.selected)) && (!hostShadow || (!hostShadow.fallback && hostShadow.declarations.at(-1)?.value == null))) {
        nodePreviewShadow.set(element, { base: previewShadowBase, priority: previewShadowPriority, applied: element.style.getPropertyValue('box-shadow'), appliedPriority: element.style.getPropertyPriority('box-shadow') });
      }
      const activeResize = resizeSession.getState();
      const renderedResizeTarget = resizeTargetPreview?.element === element;
      if (renderedResizeTarget) resizeTargetPreview = undefined;
      if (activeResize?.id === node.id && (activeResize.axisPlan || renderedResizeTarget)) {
        applyResizeTargetSize(node.id, element, activeResize.rect);
      }
      // What will hold the content takes part in the size, so it is there before the size is read.
      const held = customNodes.has(node.id) || builtCards.has(node.id);
      if (!held) {
        // A pass that host code ended early can leave a holder of another kind.
        contentHolders.get(node.id)?.remove(); contentHolders.delete(node.id); groupHeaders.get(node.id)?.destroy(); groupHeaders.delete(node.id);
        holdContent(node, element);
      }
      return element;
    };
    /** The holder from the box step, placed after the controls that were added since. */
    const takeContentHolder = (node: WorkflowCanvasNode, element: HTMLElement): HTMLElement => {
      if (!contentHolders.has(node.id)) holdContent(node, element);
      const container = contentHolders.get(node.id)!; contentHolders.delete(node.id); element.append(container); return container;
    };
    /** What is drawn in the node's element, and everything that can call host code, in node order. */
    /** Host renderer calls of the current pass, made after its cards; undefined when they run at once. */
    let hostCalls: (() => void)[] | undefined;
    const syncNodeContent = (node: WorkflowCanvasNode, sizes?: ReadonlyMap<string, { width: number; height: number }>) => {
      const element = elements.get(node.id)!; if (!nodeKind(node).registeredType) emptyBoxes.delete(node.id);
      let toggle = groupToggles.get(node.id);
      if (node.group && node.group.collapsible !== false) {
        if (!toggle) {
          toggle = doc.createElement('button'); toggle.type = 'button'; toggle.dataset.groupToggle = node.id; toggle.dataset.noDrag = ''; Object.assign(toggle.style, { position: 'absolute', left: 'var(--bh-space-100)', top: 'var(--bh-space-100)', zIndex: '4' });
          toggle.addEventListener('focus', () => { if (!canvasListenerScopeAlive) return; culledElements.ensureMounted(node.id); });
          toggle.addEventListener('click', (event) => { if (!canvasListenerScopeAlive || event.defaultPrevented) return; event.stopPropagation(); requestGroupToggle(node.id); }); controlsOverlay.mount(node.id, 'group', toggle, { bounds: controlBounds(node.id), zIndex: groupStackingRank(node.id) }); groupToggles.set(node.id, toggle); observer?.observe(toggle);
        }
        updateGroupToggleText(toggle, node);
        toggle.setAttribute('aria-expanded', String(node.group.expanded)); { const icon = node.group.expanded ? 'groupCollapse' : 'groupExpand'; if (toggle.firstElementChild?.getAttribute('data-graphkit-icon') !== icon || toggle.childNodes.length !== 1) toggle.replaceChildren(createWorkflowDefaultIcon(doc, icon, 'var(--graphkit-group-toggle-icon-size, var(--bh-size-icon-default))')); }
      } else if (toggle) { observer?.unobserve(toggle); controlOcclusion.cancelOwnerPointers(node.id); const key = controlKey(node.id, 'group'); if (clippedControls.delete(key)) controlOcclusion.remove(key); toggleInsets.delete(node.id); controlsOverlay.remove(node.id, 'group'); groupToggles.delete(node.id); }

      syncResizeControls(node);
      if (!current()) return;
      const { registeredType, builtInGroup, framedGroup, useCard } = nodeKind(node);
      let custom = customNodes.get(node.id);
      if (custom && custom.type !== registeredType) { disposeRenderer(custom.handle); custom.container.remove(); customNodes.delete(node.id); custom = undefined; }
      let card = builtCards.get(node.id);
      if (card && (!useCard || (!!groupHeaders.get(node.id) !== builtInGroup))) { card.handle.dispose(); card.container.remove(); builtCards.delete(node.id); groupHeaders.get(node.id)?.destroy(); groupHeaders.delete(node.id); card = undefined; }
      element.setAttribute('role', node.ariaRole ?? 'option');
      element.tabIndex = nodeFocusable(node) && node.id === focusedNodeId ? 0 : -1;
      syncNodeDescription(node, element);
      const labelGraphRevision = graphRevision; const labelTextRevision = accessibilityTextRevision;
      const relationLabel = node.ariaLabel === null ? null : node.ariaLabel ?? (useCard ? node.label : nodeRelationLabel(node.label, incoming.get(node.id) ?? [], outgoing.get(node.id) ?? []));
      if (destroyed || graphRevision !== labelGraphRevision || accessibilityTextRevision !== labelTextRevision || elements.get(node.id) !== element) return;
      if (relationLabel === null) element.removeAttribute('aria-label'); else element.setAttribute('aria-label', relationLabel);
      element.setAttribute('aria-selected', String(!!node.selected));
      element.setAttribute('aria-disabled', String(!canSelect(node)));
      if (useCard) {
        if (!card) {
          let container: HTMLElement;
          if (builtInGroup) {
            if (!groupHeaders.has(node.id)) holdContent(node, element);
            const group = groupHeaders.get(node.id)!; element.append(group.header); container = group.content; container.dataset.rendererNode = node.id;
          } else container = takeContentHolder(node, element);
          const context = nodeRendererContext(node, 'builtin-card', container, sizes?.get(node.id));
          card = { container, handle: nodeCardRenderer.factory(container, context) }; builtCards.set(node.id, card);
        } else card.handle.update(nodeRendererContext(node, 'builtin-card', card.container, sizes?.get(node.id)));
        if (builtInGroup) { const group = groupHeaders.get(node.id)!; group.update(node, framedGroup, workflowSourceToneColor(node.cardLook?.tone, 'bg', resolveWorkflowNodeCardTone(node.cardLook?.tone, options.cardTones)?.background ?? 'var(--bh-diagram-tile-bg)', options.cardTones)); }
        const label = card.container.querySelector('[data-workflow-node-card]')?.getAttribute('aria-label');
        if (label && node.ariaLabel === undefined) { const nextLabel = nodeRelationLabel(label, incoming.get(node.id) ?? [], outgoing.get(node.id) ?? []); if (destroyed || graphRevision !== labelGraphRevision || accessibilityTextRevision !== labelTextRevision || elements.get(node.id) !== element) return; element.setAttribute('aria-label', nextLabel); }
      }
      // Host renderers run after all built-in cards of a pass are drawn and fitted, in node order, so a host sees complete
      // cards and the cards are fitted together.
      const hostPart = () => {
        custom = customNodes.get(node.id);
        if (registeredType) {
          if (!custom) {
            const container = takeContentHolder(node, element);
            const context = nodeRendererContext(node, registeredType, container, sizes?.get(node.id));
            custom = { type: registeredType, container, handle: mountRenderer('node', registeredType, container, context), geometry: context.geometry };
            customNodes.set(node.id, custom);
          } else if (!custom.handle.failed) { const context = nodeRendererContext(node, registeredType, custom.container, sizes?.get(node.id)); custom.geometry = context.geometry; updateRenderer(custom.handle, context); }
        }
        if (registeredType) emptyBoxes.delete(node.id);
        let renderedHandles = mountedHandles.get(node.id);
        if (!renderedHandles) { renderedHandles = new Map(); mountedHandles.set(node.id, renderedHandles); }
        const wantedHandles = new Set((canvasNodeHandles(node)).map(handleKey));
        for (const [key, item] of renderedHandles) if (!wantedHandles.has(key)) {
          observer?.unobserve(item.container); disposeRenderer(item.renderer); item.container.remove(); renderedHandles.delete(key);
        }
        for (const descriptor of canvasNodeHandles(node)) {
          const key = handleKey(descriptor);
          const rendererType = descriptor.type && options.renderers?.has('handle', descriptor.type) ? descriptor.type : undefined;
          let item = renderedHandles.get(key);
          if (item && item.type !== rendererType) { observer?.unobserve(item.container); disposeRenderer(item.renderer); item.container.remove(); renderedHandles.delete(key); item = undefined; }
          if (!item) {
            const container = doc.createElement('div');
            container.dataset.handleId = descriptor.id ?? ''; container.dataset.handleKind = descriptor.kind; container.dataset.noDrag = '';
            container.setAttribute('role', 'button'); container.tabIndex = 0;
            const nodeId = node.id; const kind = descriptor.kind; const handleId = descriptor.id;
            container.addEventListener('pointerdown', (event) => { if (!canvasListenerScopeAlive || event.defaultPrevented) return;
              if (connectionSession.getState()?.input === 'click') { event.stopPropagation(); return; }
              const handle = connectionHandle(nodeId, kind, handleId);
              if (handle) startPointerConnection(event, handle);
            });
            const activate = (x: number, y: number, event: Event) => {
              if (isSuppressedConnectionClick(event)) { suppressedConnectionClick = undefined; return; }
              if (options.connection?.connectOnClick === false) return;
              const handle = connectionHandle(nodeId, kind, handleId);
              if (handle) connectionSession.click(handle, { x, y }, connectionMetadata(event));
            };
            container.addEventListener('click', (event) => { if (!canvasListenerScopeAlive || event.defaultPrevented) return; event.stopPropagation(); activate(event.clientX, event.clientY, event); });
            container.addEventListener('keydown', (event) => { if (!canvasListenerScopeAlive) return;
              if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
              if (event.key !== 'Enter' && event.key !== ' ') return;
              event.preventDefault(); event.stopPropagation();
              const rect = container.getBoundingClientRect(); activate(rect.left + rect.width / 2, rect.top + rect.height / 2, event);
            });
            Object.assign(container.style, { position: 'absolute', transform: 'translate(-50%, -50%)', minWidth: 'var(--bh-space-100)', minHeight: 'var(--bh-space-100)', zIndex: '1' });
            element.append(container); handleElementNodeIds.set(container, node.id); observer?.observe(container);
            item = { container, type: rendererType }; renderedHandles.set(key, item);
            if (!rendererType) container.dataset.handleDefault = '';
            if (!rendererType) Object.assign(container.style, { width: 'var(--bh-space-100)', height: 'var(--bh-space-100)', background: 'var(--bh-flow-edge-handle)', borderRadius: '50%' });
          }
          item.descriptor = descriptor;
          applyHandleConnectionState(item.container, node, descriptor);
          const pos = descriptor.position;
          const handleLabel = canvasTexts.accessibility?.handle?.(descriptor.kind, descriptor.id) ?? accessibility.ariaLabelConfig?.['handle.ariaLabel'] ?? `${descriptor.kind} handle ${descriptor.id ?? 'default'}`;
          if (!current()) return;
          item.container.setAttribute('aria-label', handleLabel);
          item.container.setAttribute('aria-disabled', String(handleDisabled(node, descriptor)));
          item.container.style.left = pos ? `${pos.x}px` : descriptor.side === 'left' ? '0' : descriptor.side === 'right' ? '100%' : '50%';
          item.container.style.top = pos ? `${pos.y}px` : descriptor.side === 'top' ? '0' : descriptor.side === 'bottom' ? '100%' : '50%';
          if (rendererType) {
            const bounds = handleIndex.get(node.id, descriptor.kind, descriptor.id);
            const context = handleRendererContext(node, descriptor, rendererType, item.container, bounds ? { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height } : { x: node.position.x, y: node.position.y, width: 0, height: 0 });
            if (!item.renderer) item.renderer = mountRenderer('handle', rendererType, item.container, context);
            else if (!item.renderer.failed) updateRenderer(item.renderer, context);
            item.geometry = context.geometry;
          }
        }
      };
      if (hostCalls) hostCalls.push(() => { if (current() && elements.get(node.id) === element) hostPart(); }); else hostPart();
    };
    const syncNodeElement = (node: WorkflowCanvasNode) => { syncNodeBox(node); syncNodeContent(node); };
    /**
     * All nodes in three steps: every box, then every size, then every content. Reading a size after each write would
     * make the browser compute a layout of the whole scene for each node. The boxes do not affect each other, so the
     * sizes are those each node has when it is drawn alone.
     */
    const syncNodeElements = () => {
      // Content that is replaced by another kind leaves its element first, which its host sees, so such a pass goes node by node.
      const replaced = visibleNodes.some(node => {
        const { registeredType, builtInGroup, useCard } = nodeKind(node); const custom = customNodes.get(node.id); const header = groupHeaders.has(node.id);
        return (!!custom && custom.type !== registeredType) || (builtCards.has(node.id) && (!useCard || header !== builtInGroup));
      });
      if (replaced) { for (const node of visibleNodes) { if (!current()) break; syncNodeElement(node); } return; }
      for (const node of visibleNodes) syncNodeBox(node);
      const sizes = new Map<string, { width: number; height: number }>(); const heights: Parameters<typeof cardBatch.run>[0] = new Map(); const width = defaultWidth();
      for (const node of visibleNodes) {
        const { registeredType, builtInGroup, useCard } = nodeKind(node); if (!registeredType && !useCard) continue;
        const element = elements.get(node.id)!; sizes.set(node.id, size(node, width));
        if (useCard && !builtInGroup && (!node.shape || node.shape === 'rect')) heights.set(element, readWorkflowNodeCardHeight(element, node));
      }
      try {
        const calls: (() => void)[] = []; hostCalls = calls;
        try { cardBatch.run(heights, () => { for (const node of visibleNodes) { if (!current()) break; syncNodeContent(node, sizes); } }); }
        finally { hostCalls = undefined; }
        for (const call of calls) { if (!current()) break; call(); }
      }
      catch (error) {
        // A failure ends the pass, as when host code rethrows a renderer error. A box without content would show an empty
        // node, so it goes; the next pass makes it again.
        for (const id of emptyBoxes) { const element = elements.get(id); if (element) removeNodeElement(id, element); nodes.delete(id); }
        emptyBoxes.clear();
        for (const [id, holder] of contentHolders) { holder.remove(); contentHolders.delete(id); }
        for (const [id, header] of groupHeaders) if (!builtCards.has(id)) { header.destroy(); groupHeaders.delete(id); }
        throw error;
      }
    };
    if (!defer) {
      syncNodeElements();
      // Reorder only when necessary. Moving a focused element is followed by focus restoration in the caller.
      let nextNode: ChildNode | null = svg.nextSibling;
      for (const node of visibleNodes) {
        if (!current()) break;
        const element = elements.get(node.id)!;
        if (element !== nextNode) scene.insertBefore(element, nextNode);
        nextNode = element.nextSibling;
      }
    }
    const syncEdgeElement = (edge: WorkflowCanvasEdge) => {
      let path = paths.get(edge.id);
      if (!path) {
        path = doc.createElementNS(svgNamespace, 'path'); path.dataset.edgeId = edge.id;
        path.setAttribute('fill', 'none'); path.setAttribute('stroke-width', '2');
        paths.set(edge.id, path); edgeElementIds.set(path, edge.id);
      }
      path.setAttribute('stroke', edge.selected ? 'var(--graphkit-selection-ring, var(--graphkit-accent, var(--bh-diagram-selection-ring)))' : edge.variant === 'failure' ? 'var(--bh-color-text-danger)' : workflowDefaultEdgeInk);
      path.setAttribute('stroke-width', edge.selected ? '4' : '2');
      if (edge.variant === 'failure') path.setAttribute('stroke-dasharray', '5 4'); else path.removeAttribute('stroke-dasharray');
      path.setAttribute('marker-end', `url(#${edge.variant === 'failure' ? failureMarkerId : markerId})`);
      if (!path.isConnected) svg.append(path);
      let hit = edgeHitPaths.get(edge.id);
      if (!hit) {
        hit = doc.createElementNS(svgNamespace, 'path'); hit.dataset.edgeHit = edge.id; hit.setAttribute('fill', 'none'); hit.setAttribute('stroke', 'transparent'); hit.setAttribute('stroke-width', '20'); hit.style.pointerEvents = 'stroke';
        hit.setAttribute('role', 'button'); hit.setAttribute('tabindex', '0');
        const id = edge.id;
        hit.addEventListener('focus', () => { if (!canvasListenerScopeAlive) return; return renderTrace(); });
        hit.addEventListener('blur', () => { if (!canvasListenerScopeAlive) return; return renderTrace(); });
        hit.addEventListener('click', event => { if (!canvasListenerScopeAlive || event.defaultPrevented) return; event.stopPropagation(); selectEdge(id, multiPressed(event)); });
        hit.addEventListener('keydown', event => { if (!canvasListenerScopeAlive) return; if(event.defaultPrevented || event.isComposing || accessibility.disableKeyboardA11y)return;if(sourceSelection && ['Enter',' ','Escape'].includes(event.key)){const edge=graphState.getEdge(id);if(!edge||!canSelect(edge))return;event.preventDefault();event.stopPropagation();if(event.key==='Escape'){sourceSelection.removeEdges([id]);(event.currentTarget as SVGElement).blur();}else sourceSelection.selectEdges([id],multiPressed(event));return;}if(event.key === 'Enter' || event.key === ' ') { event.preventDefault(); event.stopPropagation(); selectEdge(id, multiPressed(event)); } });
        edgeHitPaths.set(edge.id, hit); edgeElementIds.set(hit, edge.id); registerWorkflowEdgeHit(hit, root);
      }
      hit.setAttribute('tabindex', edgeFocusable(edge) ? '0' : '-1');
      if (accessibility.disableKeyboardA11y) hit.removeAttribute('aria-describedby'); else hit.setAttribute('aria-describedby', edgeDescription.id);
      if (edge.ariaLabel === null) hit.removeAttribute('aria-label'); else hit.setAttribute('aria-label', edge.ariaLabel ?? `Select connection ${edge.label ?? edge.id}`);
      hit.setAttribute('aria-pressed', String(!!edge.selected));
      hit.setAttribute('aria-disabled', String(!canSelect(edge)));
      hit.setAttribute('stroke-width', String(edge.interactionWidth ?? 20)); hit.style.pointerEvents = edge.interactionWidth === 0 ? 'none' : 'stroke';
      if (!hit.isConnected) svg.append(hit);
      let text = edgeLabels.get(edge.id);
      const edgeLabel = normalizeWorkflowEdgeSemantics(edge).label;
      if (edgeLabel) {
        if (!text) {
          text = doc.createElementNS(svgNamespace, 'text'); text.dataset.edgeLabel = edge.id;
          text.addEventListener('click', event => { if (!canvasListenerScopeAlive || event.defaultPrevented) return; event.stopPropagation(); selectEdge(edge.id, multiPressed(event)); });
          text.setAttribute('text-anchor', 'middle'); text.setAttribute('dominant-baseline', 'central');
          text.setAttribute('fill', 'var(--graphkit-contrast-label, var(--graphkit-label-fg, var(--bh-diagram-edge-label-text)))'); text.setAttribute('stroke', 'var(--graphkit-label-bg, var(--bh-diagram-edge-label-bg))');
          text.setAttribute('stroke-width', '4'); text.setAttribute('stroke-linejoin', 'round'); text.setAttribute('paint-order', 'stroke');
          edgeLabels.set(edge.id, text); edgeElementIds.set(text, edge.id);
        }
        text.textContent = edgeLabel; applyLabelStyle(text, edge.labelStyle, labelStyleKeys, edge.id); if (!text.isConnected) svg.append(text);
        if (edge.labelShowBg !== false) {
          let bg = edgeLabelBackgrounds.get(edge.id);
          if (!bg) { bg = doc.createElementNS(svgNamespace, 'rect'); bg.dataset.edgeLabelBackground = edge.id; bg.addEventListener('click', event => { if (!canvasListenerScopeAlive || event.defaultPrevented) return; event.stopPropagation(); selectEdge(edge.id, multiPressed(event)); }); bg.setAttribute('fill', 'var(--graphkit-label-bg, var(--bh-diagram-edge-label-bg))'); bg.setAttribute('stroke', 'var(--graphkit-contrast-label, var(--graphkit-label-border, var(--bh-color-border)))'); edgeLabelBackgrounds.set(edge.id, bg); edgeElementIds.set(bg, edge.id); text.parentNode!.insertBefore(bg, text); }
          if (edgeLabelObserver && !observedEdgeLabels.has(text)) { edgeLabelObserver.observe(text); observedEdgeLabels.add(text); }
          if (edge.labelBgBorderRadius === undefined) { bg.dataset.edgeLabelPill = ''; const height = Number(bg.getAttribute('height')); const radius = String(Number.isFinite(height) && height > 0 ? height / 2 : 0); bg.setAttribute('rx', radius); bg.setAttribute('ry', radius); } else { delete bg.dataset.edgeLabelPill; bg.setAttribute('rx', String(edge.labelBgBorderRadius)); bg.setAttribute('ry', String(edge.labelBgBorderRadius)); } applyLabelStyle(bg, edge.labelBgStyle, labelBackgroundStyleKeys, edge.id);
        } else { edgeLabelObserver?.unobserve(text); observedEdgeLabels.delete(text); edgeLabelBackgrounds.get(edge.id)?.remove(); edgeLabelBackgrounds.delete(edge.id); edgeLabelMeasurements.delete(edge.id); labelBackgroundStyleKeys.delete(edge.id); }
      } else if (text) { edgeLabelObserver?.unobserve(text); observedEdgeLabels.delete(text); text.remove(); edgeLabels.delete(edge.id); edgeLabelBackgrounds.get(edge.id)?.remove(); edgeLabelBackgrounds.delete(edge.id); edgeLabelMeasurements.delete(edge.id); labelStyleKeys.delete(edge.id); labelBackgroundStyleKeys.delete(edge.id); }
    };
    if (!defer && current()) for (const edge of visibleEdges) { if (!current()) break; syncEdgeElement(edge); }
    return {
      mountNode(node: WorkflowCanvasNode) {
        syncNodeElement(node);
        const anchor = nodeAnchors.get(node.id); const element = elements.get(node.id);
        if (anchor?.parentNode === scene && element) scene.insertBefore(element, anchor);
      },
      mountEdge: syncEdgeElement,
      cleanup() { for (const anchor of nodeAnchors.values()) anchor.remove(); nodeAnchors.clear(); },
    };
  };
  // The measured border box is in unscaled layout pixels; fallback is the design token's 15rem.
  const size = (node: WorkflowCanvasNode, defaultWidth: number) => {
    const preview = layoutPreview?.frame.get(node.id); if (preview) return { width: preview.width, height: preview.height };
    const resizing = resizeSession.getState();
    if (resizing?.id === node.id) { const resolved = absoluteRects.get(node.id); return { width: resolved?.width ?? resizing.rect.width, height: resolved?.height ?? resizing.rect.height }; }
    const element = elements.get(node.id);
    const restored = restoredNodeSize(node.id, element);
    return { width: restored?.width || element?.offsetWidth || (node.width ?? initialWidth(node) ?? defaultWidth), height: restored?.height || element?.offsetHeight || (node.height ?? initialHeight(node) ?? 48) };
  };
  let rendererStackCache: { nodes: typeof visibleNodes; edges: typeof visibleEdges; diagnostics: typeof hierarchyDiagnostics; value: ReturnType<typeof resolveWorkflowStacking> } | undefined;
  const rendererStacking = () => {
    if (rendererStackCache?.nodes === visibleNodes && rendererStackCache.edges === visibleEdges && rendererStackCache.diagnostics === hierarchyDiagnostics) return rendererStackCache.value;
    const visibleIds = new Set(visibleNodes.map(node => node.id)); const invalid = new Set(hierarchyDiagnostics.map(issue => issue.id));
    const value = resolveWorkflowStacking(visibleNodes.map(node => ({ ...node, parentId: node.parentId && visibleIds.has(node.parentId) && !invalid.has(node.id) ? node.parentId : undefined })), visibleEdges, { mode: options.zIndexMode, elevateNodesOnSelect: options.elevateNodesOnSelect, elevateEdgesOnSelect: options.elevateEdgesOnSelect });
    rendererStackCache = { nodes: visibleNodes, edges: visibleEdges, diagnostics: hierarchyDiagnostics, value }; return value;
  };
  function nodeRendererContext(node: WorkflowCanvasNode, type: string, container: Element, measured?: { width: number; height: number }): WorkflowCanvasRendererContext {
    const state = graphState.getNode(node.id) ?? node;
    const box = measured ?? size(node, defaultWidth());
    return { id: node.id, type, state, geometry: Object.freeze({ ...dragPosition(node), ...box }), commands: rendererCommands(container), stackingLevel: rendererStacking().nodes.get(node.id), deletable: state.deletable !== false, dragging: drag?.node.id === node.id && !drag.selectionOrigin && drag.nodeDragStarted === true, interaction: Object.freeze({ draggable: canDrag(state), connectable: canConnect(state), selectable: canSelect(state) }) };
  }
  function handleConnectionState(node: WorkflowCanvasNode, descriptor: WorkflowCanvasHandle, session = connectionSession.getState()) {
    const active = session?.started ? session : null;
    const matches = (handle: WorkflowConnectionHandle | null | undefined) => !!handle && handle.nodeId === node.id && handle.kind === descriptor.kind && handle.id === descriptor.id;
    const connectingFrom = matches(active?.start);
    const connectingTo = matches(active?.target);
    const connectable = canConnect(node) && descriptor.connectable !== false;
    const possibleEnd = !active || (options.connection?.mode === 'loose' ? !connectingFrom : active.start.kind !== descriptor.kind);
    return Object.freeze({ connectingFrom, connectingTo, valid: connectingTo ? active?.isValid ?? null : null, indicator: connectable && possibleEnd && (active ? descriptor.canEnd !== false : descriptor.canStart !== false) });
  }
  function applyHandleConnectionState(container: HTMLElement, node: WorkflowCanvasNode, descriptor: WorkflowCanvasHandle, session = connectionSession.getState()) {
    const state = handleConnectionState(node, descriptor, session);
    container.toggleAttribute('data-connection-from', state.connectingFrom);
    if (state.connectingFrom) container.dataset.connectionFrom = 'true';
    container.toggleAttribute('data-connection-to', state.connectingTo);
    if (state.connectingTo) container.dataset.connectionTo = 'true';
    if (state.valid === null) delete container.dataset.connectionValid; else container.dataset.connectionValid = String(state.valid);
    container.dataset.connectionIndicator = String(state.indicator);
  }
  function refreshHandleConnection() {
    const revision = ++handleConnectionRevision;
    const before = previousHandleConnection;
    const now = connectionSession.getState();
    const active = now?.started ? now : null;
    previousHandleConnection = active;
    const oldActive = before?.started ? before : null;
    const all = !oldActive !== !active || (!!oldActive && !!active && (oldActive.start.nodeId !== active.start.nodeId || oldActive.start.id !== active.start.id || oldActive.start.kind !== active.start.kind));
    const affected = new Map<string, Set<string>>();
    const add = (handle: WorkflowConnectionHandle | null | undefined) => { if (!handle) return; let keys = affected.get(handle.nodeId); if (!keys) affected.set(handle.nodeId, keys = new Set()); keys.add(JSON.stringify([handle.kind, handle.id])); };
    if (all) for (const [nodeId, handles] of mountedHandles) affected.set(nodeId, new Set(handles.keys()));
    else { add(oldActive?.start); add(oldActive?.target); add(active?.start); add(active?.target); }
    for (const [nodeId, keys] of affected) {
      const node = nodes.get(nodeId); if (!node) continue;
      for (const key of keys) {
        if (destroyed || revision !== handleConnectionRevision) return false;
        const item = mountedHandles.get(nodeId)?.get(key), descriptor = item?.descriptor;
        if (!item || !descriptor) continue;
        const previous = item.container.dataset.connectionFrom + '|' + item.container.dataset.connectionTo + '|' + item.container.dataset.connectionValid + '|' + item.container.dataset.connectionIndicator;
        applyHandleConnectionState(item.container, node, descriptor, now);
        const next = item.container.dataset.connectionFrom + '|' + item.container.dataset.connectionTo + '|' + item.container.dataset.connectionValid + '|' + item.container.dataset.connectionIndicator;
        if (previous !== next && item.type && item.renderer && !item.renderer.failed && item.geometry) updateRenderer(item.renderer, handleRendererContext(node, descriptor, item.type, item.container, item.geometry, now));
      }
    }
    return !destroyed && revision === handleConnectionRevision;
  }
  function handleRendererContext(node: WorkflowCanvasNode, descriptor: WorkflowCanvasHandle, type: string, container: Element, geometry: { x: number; y: number; width: number; height: number }, session = connectionSession.getState()): WorkflowCanvasRendererContext {
    const connectable = canConnect(node) && descriptor.connectable !== false;
    const source = { ...descriptor };
    const state = copyValue(source, new WeakMap());
    const position = source.position;
    if (position && state.position === position) state.position = { ...position, x: position.x, y: position.y };
    return { id: JSON.stringify([node.id, descriptor.kind, descriptor.id]), type, state: Object.freeze(state), geometry: Object.freeze({ ...geometry }), commands: rendererCommands(container), handleInteraction: Object.freeze({ connectable, canStart: connectable && descriptor.canStart !== false, canEnd: connectable && descriptor.canEnd !== false }), handleConnection: handleConnectionState(node, descriptor, session) };
  }
  function edgeRendererContext(edge: WorkflowCanvasEdge, type: string, container: Element, route: Route, getTrace: () => ReadonlySet<string> | null): WorkflowCanvasRendererContext {
    const geometry = Object.freeze({ x: route.label.x, y: route.label.y, width: 0, height: 0, path: route.path, source: Object.freeze({ ...route.source }), target: Object.freeze({ ...route.target }), sourceSide: route.sourceSide, targetSide: route.targetSide });
    const trace = getTrace(); const included = trace?.has(edge.id) === true;
    const emphasized = previewed ?? hoveredNode;
    const active = emphasized != null && (edge.source === emphasized || edge.target === emphasized);
    const dimmed = trace ? !(included || active || edge.selected) : emphasized != null && !active;
    const semantics = Object.freeze(normalizeWorkflowEdgeSemantics({ ...edge, active: active || edge.active, traced: included, dimmed }));
    const { name: _name, ...appearance } = options.edgePresentation ?? {};
    const { accessibleName: _accessibleName, ...resolved } = resolveWorkflowEdgePresentation(semantics, appearance);
    const obstacle = !route.clear && !!(edge.controlPoints?.length || edgeEdit?.edgeId === edge.id);
    const protectedState = obstacle || !!(semantics.selected || semantics.active || semantics.traced || semantics.failure || semantics.execution);
    const requestedStroke = edge.style?.stroke;
    const stroke = obstacle ? 'var(--bh-color-text-danger)' : !protectedState && typeof requestedStroke === 'string' ? requestedStroke : resolved.stroke;
    const markerStroke = defaultMarkerColor && !obstacle && !semantics.selected && !semantics.active && !semantics.traced && !semantics.failure && !semantics.execution && !semantics.tone ? defaultMarkerColor : stroke;
    const presentation = Object.freeze({ ...resolved, stroke, markerStroke, markerFill: semantics.context ? 'none' : markerStroke });
    const markerUrl = (descriptor: WorkflowCanvasEdge['markerStart'], side: 'start' | 'end') => {
      const marker = resolveWorkflowMarker(descriptor);
      if (marker.kind === 'reference') return marker.cssUrl;
      if (marker.kind === 'builtin') {
        const color = marker.color ?? markerStroke; const element = markersFor(edge.id)[side]; const shape = element.querySelector('path')!;
        defaultSizedMarkers.delete(element); element.setAttribute('markerWidth', String(marker.width)); element.setAttribute('markerHeight', String(marker.height));
        element.setAttribute('orient', marker.orient);
        element.setAttribute('markerUnits', marker.markerUnits); shape.setAttribute('stroke-width', String(marker.strokeWidth));
        markerGeometry(element, shape, side, marker.type === 'arrow' ? 'open' : 'closed', true);
        shape.setAttribute('fill', marker.type === 'arrowclosed' ? color : 'none'); shape.setAttribute('stroke', color);
        return `url(#${element.id})`;
      }
      return undefined;
    };
    const start = markerUrl(edge.markerStart, 'start'); const end = markerUrl(edge.markerEnd, 'end');
    const markers = Object.freeze({ ...(start && { start }), ...(end && { end }) });
    return { id: edge.id, type, state: snapshotWorkflowEventData(edge), geometry, commands: rendererCommands(container), deletable: (edge.deletable ?? defaultEdgeOptions?.deletable) !== false, markers, edgeSemantics: semantics, edgePresentation: presentation, edgeInteraction: Object.freeze({ selectable: canSelect(edge), reconnectable: effectiveEdge(edge).reconnectable ?? edgesReconnectable }) };
  }
  const transformedNodes = new WeakSet<HTMLElement>();
  /** Host CSS transform of a node, from its layout box to pane coordinates relative to its position; undefined when none applies. */
  const nodeTransform = (element: HTMLElement | undefined): DOMMatrix | undefined => {
    const view = doc.defaultView; if (!element || !view || !transformedNodes.has(element) || typeof view.DOMMatrix !== 'function') return undefined;
    const style = view.getComputedStyle(element); const [x = 0, y = 0] = style.transformOrigin.split(/\s+/).map(value => Number.parseFloat(value) || 0);
    const part = (name: string, value: string) => value && value !== 'none' ? `${name}(${value.split(/\s+/).join(', ')}) ` : '';
    try {
      const matrix = new view.DOMMatrix(`translate(${x}px, ${y}px) ${part('translate', style.translate)}${part('rotate', style.rotate)}${part('scale', style.scale)}${style.transform && style.transform !== 'none' ? `${style.transform} ` : ''}translate(${-x}px, ${-y}px)`);
      return matrix.is2D && !matrix.isIdentity && matrix.a * matrix.d !== matrix.b * matrix.c ? matrix : undefined;
    } catch { return undefined; /* An unsupported transform keeps the untransformed box. */ }
  };
  /** The size of each node when its ResizeObserver last reported it. The observer stays silent when a node returns to that size. */
  const observedNodeSizes = new WeakMap<Element, { width: number; height: number }>();
  let measurementPass = 0;
  const updateMeasurements = (changedIds?: readonly string[]) => {
    if (sourceSelection) sourceSpatialDirty = true;
    const visibleIds = measurementVisibleIds;
    if (!changedIds) {
      for (const id of measuredNodeSizes.keys()) if (!visibleIds.has(id)) measuredNodeSizes.delete(id);
      for (const [id, cached] of restoredNodeSizes) if (elements.get(id) !== cached.element) restoredNodeSizes.delete(id);
    }
    const sceneRect = scene.getBoundingClientRect();
    // A renderer may write when it learns its new size, so all sizes are read before the first renderer runs: one browser
    // layout for any number of nodes. A renderer can also change the graph, the canvas or other nodes, so each update is
    // checked against the current state when its turn comes, and only then counts as told.
    const pass = ++measurementPass; const passRevision = graphRevision;
    const undisturbed = () => !destroyed && measurementPass === pass && graphRevision === passRevision;
    type Told = { node: WorkflowCanvasNode; key?: string; renderer: WorkflowRendererHandle<WorkflowCanvasRendererContext>; geometry: { x: number; y: number; width: number; height: number } };
    const updates: Told[] = []; const read: { node: WorkflowCanvasNode; element: HTMLElement; updated: boolean; result: { width: number; height: number } }[] = [];
    let fallback: number | undefined; const nodeSize = (node: WorkflowCanvasNode) => size(node, fallback ??= defaultWidth());
    const tell = ({ node: measuredNode, key, renderer, geometry }: Told) => {
      const { id } = measuredNode; const fresh = undisturbed(); const node = fresh ? measuredNode : nodes.get(id);
      if (destroyed || !node || renderer.failed) return;
      if (key === undefined) {
        const custom = customNodes.get(id); if (custom?.handle !== renderer) return;
        const context = nodeRendererContext(node, custom.type, custom.container, fresh ? { width: geometry.width, height: geometry.height } : undefined);
        if (equivalentSelection(custom.geometry, context.geometry)) return;
        custom.geometry = context.geometry; updateRenderer(renderer, context); return;
      }
      const item = mountedHandles.get(id)?.get(key); if (item?.renderer !== renderer || !item.type || !item.descriptor) return;
      const bounds = fresh ? geometry : handleIndex.get(id, item.descriptor.kind, item.descriptor.id); if (!bounds) return;
      const current = Object.freeze({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height });
      if (equivalentSelection(item.geometry, current)) return;
      item.geometry = current; updateRenderer(renderer, handleRendererContext(node, item.descriptor, item.type, item.container, current));
    };
    /** Tells the renderers what was measured; false when `stop` ended it. */
    const runUpdates = (stop: () => boolean) => {
      if (!updates.length) return true;
      for (const update of updates.splice(0)) { tell(update); if (stop()) return false; }
      if (!undisturbed()) return true;
      // The final sizes, read together. A node that another node's renderer changed is told now. One that changed itself
      // is told by its ResizeObserver, unless that has nothing to report.
      for (const { node, element, updated, result } of read) {
        result.width = element.offsetWidth; result.height = element.offsetHeight;
        const custom = customNodes.get(node.id); if (!custom || custom.handle.failed) continue;
        const now = nodeSize(node); if (custom.geometry.width === now.width && custom.geometry.height === now.height) continue;
        const observed = observedNodeSizes.get(element);
        if (!updated || !doc.defaultView?.ResizeObserver || (observed?.width === result.width && observed.height === result.height)) updates.push({ node, renderer: custom.handle, geometry: { ...dragPosition(node), ...now } });
      }
      for (const update of updates.splice(0)) { tell(update); if (stop()) return false; }
      return true;
    };
    const measureNode = (node: WorkflowCanvasNode) => {
      const before = updates.length; const element = elements.get(node.id);
      if (!element) return { id: node.id, hidden: !visibleIds.has(node.id) };
      const restored = restoredNodeSize(node.id, element);
      if (restored && visibleIds.has(node.id)) measuredNodeSizes.set(node.id, { width: restored.width, height: restored.height });
      if (culledElements.has(node.id)) {
        const measured = measuredNodeSizes.get(node.id);
        return { id: node.id, hidden: !visibleIds.has(node.id), width: measured?.width ?? 0, height: measured?.height ?? 0, handleBoundsResolved: handleIndex.list(node.id).length === canvasNodeHandles(node).length };
      }
      if (!layoutPreview?.frame.has(node.id) && visibleIds.has(node.id) && !measuredNodeSizes.has(node.id) && element.offsetWidth > 0 && element.offsetHeight > 0) measuredNodeSizes.set(node.id, { width: element.offsetWidth, height: element.offsetHeight });
      const nodeRect = element.getBoundingClientRect();
      const measured: WorkflowHandleBounds[] = []; const elementWidth = element.offsetWidth; const elementHeight = element.offsetHeight;
      // D8/D9: a uniform host scale divides client deltas; a rotated or skewed host maps each handle centre through the
      // browser-composed pane map instead (its client rect is only a bounding box there).
      const hostScale = paneHostScale(); const hostMap = hostScale === undefined ? paneMapper() : undefined;
      // Only a host transform makes the client box differ from the untransformed layout box.
      const boxScale = viewport.zoom * (hostScale ?? 1); const boxTolerance = Math.max(1, boxScale); const layoutPosition = dragPosition(node);
      if (nodeRect.width > 0 && nodeRect.height > 0 && (hostScale === undefined || Math.abs(nodeRect.width - elementWidth * boxScale) > boxTolerance || Math.abs(nodeRect.height - elementHeight * boxScale) > boxTolerance || Math.abs(nodeRect.left - sceneRect.left - layoutPosition.x * boxScale) > boxTolerance || Math.abs(nodeRect.top - sceneRect.top - layoutPosition.y * boxScale) > boxTolerance)) transformedNodes.add(element); else transformedNodes.delete(element);
      for (const descriptor of canvasNodeHandles(node)) {
        const item = mountedHandles.get(node.id)?.get(handleKey(descriptor));
        if (!item) continue;
        const rect = item.container.getBoundingClientRect();
        if (!(rect.width > 0 && rect.height > 0 && nodeRect.width > 0 && nodeRect.height > 0)) continue;
        // A host may rotate a custom node. Its screen bounding box no longer starts
        // at the untransformed node position, so measure relative to the scene.
        // Client rects include a uniform host (ancestor) scale as well as the viewport zoom (D9); divide by both.
        const clientScale = viewport.zoom * (hostScale ?? 1);
        const identity = { nodeId: node.id, id: descriptor.id, type: descriptor.kind, side: descriptor.side };
        const width = item.container.offsetWidth; const height = item.container.offsetHeight;
        const centre = hostMap && width > 0 && height > 0 ? hostMap(rect.left + rect.width / 2, rect.top + rect.height / 2) : undefined;
        const nodePosition = centre ? { x: (centre.x - viewport.x) / viewport.zoom - width / 2, y: (centre.y - viewport.y) / viewport.zoom - height / 2 } : sceneRect.width > 0 || sceneRect.height > 0
          ? { x: (nodeRect.left - sceneRect.left) / clientScale, y: (nodeRect.top - sceneRect.top) / clientScale }
          : dragPosition(node);
        const bounds = centre
          ? measureWorkflowHandle(identity, nodePosition, { left: 0, top: 0, width, height }, { left: 0, top: 0, width, height }, 1)
          : measureWorkflowHandle(identity, nodePosition, nodeRect, rect, clientScale);
        measured.push(bounds);
        const geometry = Object.freeze({ x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height });
        if (item.renderer && !item.renderer.failed && !equivalentSelection(item.geometry, geometry)) {
          updates.push({ node, key: handleKey(descriptor), renderer: item.renderer, geometry });
        }
      }
      handleIndex.updateNode(node.id, measured);
      if (initialDimensionStyles.has(node.id) && element.offsetWidth > 0 && element.offsetHeight > 0 && measured.length === canvasNodeHandles(node).length) {
        pendingInitialDimensionReleases.add(node.id);
        if (!initialDimensionReleaseScheduled) {
          initialDimensionReleaseScheduled = true;
          queueMicrotask(() => {
            initialDimensionReleaseScheduled = false; if (destroyed) { pendingInitialDimensionReleases.clear(); return; }
            const released: string[] = [];
            for (const id of pendingInitialDimensionReleases) {
              const entry = initialDimensionStyles.get(id); const live = nodes.get(id);
              if (!entry || !live || elements.get(id) !== entry.element || !measurementVisibleIds.has(id)) continue;
              initialDimensionsReleased.add(id); initialDimensionStyles.delete(id);
              if (entry.width !== undefined && live.width === undefined && entry.element.style.width === entry.width) { entry.element.style.width = entry.baseWidth; if (!normalizeNodeStyle(live.style).has('min-width') && entry.element.style.minWidth === '0px') entry.element.style.minWidth = entry.baseMinWidth; }
              if (entry.height !== undefined && live.height === undefined && entry.element.style.height === entry.height) { entry.element.style.height = entry.baseHeight; if (!normalizeNodeStyle(live.style).has('min-height') && entry.element.style.minHeight === '0px') entry.element.style.minHeight = entry.baseMinHeight; }
              released.push(id);
            }
            nodeCardRenderer.refreshShapePadding(released);
            for (const id of released) {
              const element = elements.get(id)!; const width = element.offsetWidth; const height = element.offsetHeight;
              if (width > 0 && height > 0) measuredNodeSizes.set(id, { width, height }); else measuredNodeSizes.delete(id);
            }
            pendingInitialDimensionReleases.clear();
            if (released.length) {
              try { updateMeasurements(released); if (!destroyed) { refreshPreviewPositions(); updateSelectionOverlayGeometry(released); scheduleRoute(); } }
              catch (error) { if (!destroyed) lifecycle.reportError({ code: 'INITIAL_SIZE_RELEASE_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'measurement' }); }
            }
          });
        }
      }
      const custom = customNodes.get(node.id);
      if (custom && !custom.handle.failed) {
        const geometry = { ...dragPosition(node), ...nodeSize(node) };
        if (!equivalentSelection(custom.geometry, geometry)) updates.push({ node, renderer: custom.handle, geometry });
      }
      const result = { id: node.id, hidden: !visibleIds.has(node.id), width: elementWidth, height: elementHeight, handleBoundsResolved: measured.length === canvasNodeHandles(node).length };
      if (custom || updates.length > before) read.push({ node, element, updated: updates.length > before, result });
      return result;
    };
    const incremental = !!changedIds && measurementLedgerSynchronized && changedIds.every(id => measurementNodes.has(id));
    if (incremental && changedIds) {
      const revision = graphRevision;
      const changedNodes = [...new Set(changedIds)].map(id => measurementNodes.get(id)!);
      const measurements: ReturnType<typeof measureNode>[] = [];
      for (const node of changedNodes) {
        measurements.push(measureNode(node));
        if (destroyed || graphRevision !== revision) return;
      }
      if (!runUpdates(() => destroyed || graphRevision !== revision)) return;
      updateWorkflowLifecycleMeasurements(lifecycle, measurementLedger.update(measurements));
    } else {
      const revision = graphRevision;
      let measurements = graph.nodes.map(measureNode); runUpdates(() => false);
      // A renderer that changed the graph or the canvas has already caused its own measurement; this one reports the result.
      if (!destroyed && !undisturbed()) measurements = graph.nodes.map(measureNode);
      measurementLedgerSynchronized = false;
      measurementLedger.replace(measurements);
      lifecycle.setNodeMeasurements(measurements);
      measurementLedgerSynchronized = !destroyed && graphRevision === revision;
    }
    notifyConnectionGeometry();
    scheduleConnectionPreview();
    if (incremental && changedIds) scheduleOverflowNodes(changedIds); else scheduleOverflowMeasurement();
  };
  let cullingIndex: ReturnType<typeof createWorkflowCullingIndex> | undefined;
  let cullingNodeBounds = new Map<string, WorkflowCullingBounds>(); let cullingEdgeBounds = new Map<string, WorkflowCullingBounds>();
  let customCullingCapabilities = new Map<string, WorkflowCustomCullingCapability>();
  let customEdgeCullingCapabilities = new Map<string, WorkflowCustomCullingCapability<SVGElement>>();
  const cullingEdgeParts = (id: string, capabilities = customEdgeCullingCapabilities): WorkflowCulledEdgePart[] => {
    const reconnect = reconnectControls.get(id);
    const parts: { name: string; element: SVGElement | undefined }[] = [
      { name: 'path', element: paths.get(id) }, { name: 'hit', element: edgeHitPaths.get(id) },
      { name: 'label', element: edgeLabels.get(id) }, { name: 'label-background', element: edgeLabelBackgrounds.get(id) },
      { name: 'failure', element: failureMarks.get(id) }, { name: 'reconnect-source', element: reconnect?.source }, { name: 'reconnect-target', element: reconnect?.target },
      ...(edgeControlElements.get(id) ?? []).map((element, index) => ({ name: `control-${index}`, element })),
    ];
    const result: WorkflowCulledEdgePart[] = parts.filter((item): item is WorkflowCulledEdgePart => !!item.element);
    const custom = customEdges.get(id)?.container ?? customEdgeLabels.get(id)?.container; const lease = capabilities.get(id);
    if (custom && lease) result.push({ name: customEdges.has(id) ? 'custom-edge' : 'custom-label', element: custom, custom: lease });
    return result;
  };
  let fontCullingPass = false; let fontRouteRunning = false; let fontExpected = new Map<string, { width: number; height: number }>(); let fontCommit: WorkflowCanvasGraph | undefined;
  let cullingDirty = true; let cullingFrame: number | undefined;
  let cullingToken: string | number | symbol | undefined; let cullingZoom = NaN; let cullingFallbackReported = false;
  const fallbackCulling = () => {
    culledElements.restoreAll(); culledEdges.restoreAll(); cullingIndex = undefined; customCullingCapabilities.clear(); customEdgeCullingCapabilities.clear(); cullingDirty = true;
    if (!cullingFallbackReported) { cullingFallbackReported = true; if (options.culling?.onFallback) options.culling.onFallback(); else options.onDiagnostic?.({ code: 'CULLING_UNAVAILABLE', message: 'Viewport culling is unavailable; the full scene remains connected.', stage: 'render' }); }
  };
  invalidateCulling = () => { cullingDirty = true; scheduleCulling(); };
  scheduleCulling = () => {
    if (!options.onlyRenderVisibleElements || destroyed || cullingFrame !== undefined) return;
    const view = doc.defaultView; if (!view?.requestAnimationFrame) return;
    cullingFrame = view.requestAnimationFrame(() => {
      cullingFrame = undefined; if (destroyed || internalLayoutPending) return;
      try {
        const capability = options.culling;
        if (!capability || !capability.canCapture() || (customNodes.size && !capability.customNode) || ((customEdges.size || customEdgeLabels.size) && !capability.canStageCustomScene?.()) || hostOverlays.size || options.backgroundRenderers || layoutPreview || activeTrace || drag || edgeEdit || connectionSession.getState()) { fallbackCulling(); return; }
        const currentToken = capability.revision();
        if (!Object.is(cullingToken, currentToken) || cullingZoom !== viewport.zoom) { culledElements.restoreAll(); culledEdges.restoreAll(); cullingDirty = true; cullingToken = currentToken; cullingZoom = viewport.zoom; }
        if (cullingDirty || !cullingIndex) {
          culledElements.restoreAll(); culledEdges.restoreAll();
          const revision = graphRevision;
          const nodeBounds = new Map<string, WorkflowCullingBounds>(); const edgeBounds = new Map<string, WorkflowCullingBounds>();
          const customCapabilities = new Map<string, WorkflowCustomCullingCapability>();
          const records = visibleNodes.map(node => {
            const element = elements.get(node.id);
            const measurement = measuredNodeSizes.get(node.id);
            const custom = element && customNodes.has(node.id) ? capability.customNode?.(snapshotWorkflowEventData(node), element) : undefined;
            if (custom) customCapabilities.set(node.id, custom);
            const eligible = !!element && !options.routing?.requireMeasured && (!node.cardLook || !options.cardIconRenderer) && handleIndex.list(node.id).length === canvasNodeHandles(node).length && !(canvasNodeHandles(node)).some(handle => handle.type && options.renderers?.has('handle', handle.type)) && (!customNodes.has(node.id) || !!custom) && !node.selected && !jumpControls.has(node.id) && typeof node.width === 'number' && typeof node.height === 'number' && measurement?.width === node.width && measurement?.height === node.height && node.width > 0 && node.height > 0;
            const bounds = eligible ? capability.nodeBounds(snapshotWorkflowEventData(node), element!) : null;
            if (bounds) nodeBounds.set(node.id, { ...bounds });
            return { id: node.id, kind: 'node' as const, cullSafe: eligible, bounds };
          });
          const customEdgeCapabilities = new Map<string, WorkflowCustomCullingCapability<SVGElement>>();
          const edgeRecords = visibleEdges.map(edge => {
            const edgeRenderer = customEdges.get(edge.id)?.container; const labelRenderer = customEdgeLabels.get(edge.id)?.container;
            const renderer = edgeRenderer ?? labelRenderer;
            const custom = renderer ? capability.customEdge?.(snapshotWorkflowEventData(edge), edgeRenderer ? 'edge' : 'label', renderer) : undefined;
            if (custom?.snapshotForExport) customEdgeCapabilities.set(edge.id, custom);
            const route = currentRoutes.get(edge.id); const parts = cullingEdgeParts(edge.id, customEdgeCapabilities);
            const eligible = !!capability.edgeBounds && !!route && !!parts.length && parts.every(item => item.element.isConnected) && !edge.selected && !jumpIds.has(edge.id) && (!renderer || customEdgeCapabilities.has(edge.id));
            const bounds = eligible ? capability.edgeBounds!(snapshotWorkflowEventData(edge), snapshotWorkflowEventData(route!.geometry), parts) : null;
            if (bounds) edgeBounds.set(edge.id, { ...bounds });
            return { id: edge.id, kind: 'edge' as const, cullSafe: eligible, bounds };
          });
          if (destroyed || graphRevision !== revision || !Object.is(currentToken, capability.revision()) || !capability.canCapture() || [...customNodes.keys()].some(id => !customCapabilities.has(id))) { fallbackCulling(); return; }
          cullingIndex = createWorkflowCullingIndex([...records, ...edgeRecords]); cullingNodeBounds = nodeBounds; cullingEdgeBounds = edgeBounds; customCullingCapabilities = customCapabilities; customEdgeCullingCapabilities = customEdgeCapabilities; cullingRendered = new Set(visibleNodes.map(node => node.id)); cullingRenderedEdges = new Set(visibleEdges.map(edge => edge.id)); cullingDirty = false;
        }
        const viewportBounds = root.clientWidth > 0 && root.clientHeight > 0 ? { x: -viewport.x / viewport.zoom, y: -viewport.y / viewport.zoom, width: root.clientWidth / viewport.zoom, height: root.clientHeight / viewport.zoom } : null;
        const retain = new Set<string>();
        const tree = root.getRootNode();
        const focused = 'activeElement' in tree ? (tree as Document | ShadowRoot).activeElement : doc.activeElement;
        const activeElement = focused instanceof doc.defaultView!.Element ? focused : null;
        const active = activeElement?.closest<HTMLElement>('[data-node-id]');
        if (active?.dataset.nodeId && elements.get(active.dataset.nodeId) === active) retain.add(active.dataset.nodeId);
        const toggle = activeElement?.closest<HTMLButtonElement>('[data-group-toggle]');
        const groupId = toggle?.dataset.groupToggle;
        if (groupId && groupToggles.get(groupId) === toggle) retain.add(groupId);
        const activeEdge = activeElement?.closest<SVGElement>('[data-edge-hit]')?.dataset.edgeHit;
        const result = cullingIndex.query(viewportBounds, { nodeIds: retain, ...(activeEdge ? { edgeIds: new Set([activeEdge]) } : {}) });
        const visible = new Set(result.nodeIds); const visibleEdgeSet = new Set(result.edgeIds);
        const passRevision = graphRevision; const passIndex = cullingIndex;
        const staleAfterCustom = (id: string) => {
          if (destroyed || graphRevision !== passRevision || cullingDirty || cullingIndex !== passIndex) return true;
          if (!customCullingCapabilities.has(id)) return false;
          const current = capability.revision(); return destroyed || graphRevision !== passRevision || cullingDirty || cullingIndex !== passIndex || !Object.is(currentToken, current);
        };
        for (const id of visible) if (!cullingRendered.has(id)) {
          culledElements.ensureMounted(id);
          if (staleAfterCustom(id)) { if (!destroyed) fallbackCulling(); return; }
        }
        for (const id of [...cullingRendered]) if (!visible.has(id)) {
          const element = elements.get(id); if (element) culledElements.suspend(id, element, { preserveCardSemantics: !!(nodes.get(id)?.cardLook || nodes.get(id)?.group) && !customNodes.has(id), custom: customCullingCapabilities.get(id) });
          if (staleAfterCustom(id)) { if (!destroyed) fallbackCulling(); return; }
        }
        const staleAfterEdge = (id: string) => {
          if (destroyed || graphRevision !== passRevision || cullingDirty || cullingIndex !== passIndex) return true;
          if (!customEdgeCullingCapabilities.has(id)) return false;
          const current = capability.revision(); return destroyed || graphRevision !== passRevision || cullingDirty || cullingIndex !== passIndex || !Object.is(currentToken, current);
        };
        for (const id of visibleEdgeSet) if (!cullingRenderedEdges.has(id)) {
          culledEdges.ensureMounted(id); if (staleAfterEdge(id)) { if (!destroyed) fallbackCulling(); return; }
        }
        for (const id of [...cullingRenderedEdges]) if (!visibleEdgeSet.has(id)) {
          culledEdges.suspend(id, cullingEdgeParts(id)); if (staleAfterEdge(id)) { if (!destroyed) fallbackCulling(); return; }
        }
        cullingFallbackReported = false;
      } catch (error) {
        try { fallbackCulling(); } finally { if (!destroyed) lifecycle.reportError({ code: 'CULLING_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'render' }); }
      }
    });
  };
  let stopCullingInvalidation: (() => void) | undefined;
  const nodeDimensionChanges = (updates: readonly { id: string; nodeElement: HTMLElement; forceUpdate?: boolean }[]): GraphChange<WorkflowCanvasNode>[] => {
    const requested = new Map<string, { id: string; nodeElement: HTMLElement; forceUpdate?: boolean }>();
    for (const update of updates) {
      if (!update || typeof update.id !== 'string' || !update.nodeElement || (update.forceUpdate !== undefined && typeof update.forceUpdate !== 'boolean')) throw new TypeError('Invalid node dimension update.');
      requested.set(update.id, update);
    }
    const visible = new Set(visibleNodes.map(node => node.id));
    const changes: GraphChange<WorkflowCanvasNode>[] = [];
    const resizeTarget = resizeSession.getState()?.id;
    for (const [id, update] of requested) {
      if (id === resizeTarget || layoutPreview?.frame.has(id) || !visible.has(id) || elements.get(id) !== update.nodeElement) continue;
      const width = update.nodeElement.offsetWidth; const height = update.nodeElement.offsetHeight;
      if (!(width > 0 && height > 0)) continue;
      const prior = measuredNodeSizes.get(id);
      if (!prior || prior.width !== width || prior.height !== height) changes.push({ type: 'dimensions', id, dimensions: { width, height } });
    }
    return changes;
  };
  const defaultWidth = () => 15 * (Number.parseFloat(doc.defaultView?.getComputedStyle(doc.documentElement).fontSize ?? '') || 16);
  let edgeBounds: { left: number; top: number; right: number; bottom: number } | undefined;
  let unresolvedHandleEdges = new Set<string>();
  let reportedHandleEdges = new Set<string>();
  const prepareJumpVisibility = () => {
    const traced = activeTrace ? traceCanvas(visibleNodes, visibleEdges, activeTrace.id, activeTrace.options)?.edges : undefined;
    const visible = revealedJumpLinks(visibleEdges, jumpIds, previewed ?? hoveredNode, traced);
    const edgesById = new Map(visibleEdges.map(edge => [edge.id, edge]));
    const updateEdgeJumpVisibility = (id: string, path: SVGPathElement, unmeasured: EdgeLabelPlacement[]) => {
      const display = unresolvedHandleEdges.has(id) || (jumpIds.has(id) && !visible.has(id)) ? 'none' : '';
      path.style.display = customEdges.has(id) ? 'none' : display;
      const hit = edgeHitPaths.get(id); if (hit) hit.style.display = display;
      const focusPath = edgeFocusPaths.get(id); if (focusPath) focusPath.style.display = display;
      for (const control of edgeControlElements.get(id) ?? []) control.style.display = display;
      const label = edgeLabels.get(id); if (label) label.style.display = customEdges.has(id) || customEdgeLabels.has(id) ? 'none' : display;
      const labelBackground = edgeLabelBackgrounds.get(id); if (labelBackground) labelBackground.style.display = customEdges.has(id) || customEdgeLabels.has(id) ? 'none' : display;
      const customLabel = customEdgeLabels.get(id); if (customLabel) customLabel.container.style.display = display;
      if (labelBackground && !labelBackground.style.display && !edgeLabelMeasurements.has(id)) { const edge = edgesById.get(id); const route = currentRoutes.get(id); if (edge && route) unmeasured.push({ edge, point: route.label }); }
      const failureMark = failureMarks.get(id); if (failureMark) failureMark.style.display = customEdges.has(id) ? 'none' : display;
      const custom = customEdges.get(id); if (custom) custom.container.style.display = display;
      const controls = reconnectControls.get(id);
      if (controls) {
        // Jump arrows may disappear when hover leaves the node; reconnect controls must remain reachable.
        const state = graphState.getEdge(id);
        controls.source.style.display = unresolvedHandleEdges.has(id) || !reconnectStart(id, 'source', state) ? 'none' : '';
        controls.target.style.display = unresolvedHandleEdges.has(id) || !reconnectStart(id, 'target', state) ? 'none' : '';
      }
    };
    return (entries: Iterable<readonly [string, SVGPathElement]>) => {
      const revision = graphRevision; const unmeasured: EdgeLabelPlacement[] = [];
      for (const [id, path] of entries) updateEdgeJumpVisibility(id, path, unmeasured);
      placeEdgeLabels(unmeasured, () => !destroyed && graphRevision === revision, false);
    };
  };
  const updateJumpVisibility = () => prepareJumpVisibility()(paths);
  const syncJumpControls = (next: Set<string>, sizes: Map<string, { width: number; height: number }>, defer = false) => {
    const changed = next.size !== jumpIds.size || [...next].some((id) => !jumpIds.has(id));
    jumpIds = next;
    const groups = changed || jumpControlsDirty || !jumpControls.size || defer ? groupJumpLinks(visibleEdges, jumpIds) : undefined;
    jumpControlsDirty = false;
    if (groups) {
      lastJumpTrace = undefined;
      const byNode = new Map<string, { id: string; source: string; target: string }[]>();
      for (const edges of groups.outgoing.values()) for (const edge of edges) {
        for (const id of edge.source === edge.target ? [edge.source] : [edge.source, edge.target]) {
          const list = byNode.get(id); if (list) list.push(edge); else byNode.set(id, [edge]);
        }
      }
      jumpEdgesByNode = byNode;
    }
    const syncNodeJumpControl = (node: WorkflowCanvasNode) => {
      const nodeSize = sizes.get(node.id)!;
      const current = jumpControls.get(node.id);
      if (current) {
        if (!node.selected) current.controls.closeLists();
        current.host.style.left = `${dragPosition(node).x}px`;
        current.host.style.top = `${(dragPosition(node).y) + nodeSize.height}px`;
      }
      if (!groups) return;
      if (!groups.incoming.has(node.id) && !groups.outgoing.has(node.id)) {
        if (current) { current.controls.destroy(); current.host.remove(); jumpControls.delete(node.id); }
        return;
      }
      if (current) {
        current.options = { ...current.options, edges: visibleEdges, jumps: jumpIds, groups, maxChips: jumpMaxChips, emphasizedNode: previewed ?? hoveredNode };
        current.controls.update(current.options);
        return;
      }
      const host = doc.createElement('div');
      host.dataset.workflowJumpHost = '';
      Object.assign(host.style, { position: 'absolute', left: `${dragPosition(node).x}px`, top: `${dragPosition(node).y + nodeSize.height}px`, transformOrigin: '0 0', transform: `scale(${1 / viewport.zoom})` });
      scene.append(host); host.style.zIndex = String(resizeStackingRank(node.id));
      const controlOptions: JumpControlOptions = {
        nodeId: node.id, edges: visibleEdges, jumps: jumpIds, groups, maxChips: jumpMaxChips, emphasizedNode: previewed ?? hoveredNode, edgePresentation: options.edgePresentation, texts: canvasTexts.jumps,
        getListPlacement: () => ({ x: viewport.x + (parseFloat(host.style.left) || 0) * viewport.zoom, y: viewport.y + (parseFloat(host.style.top) || 0) * viewport.zoom, zoom: viewport.zoom, canvas: root, scene: svg }),
        onJump: (id) => {
          const target = nodes.get(id);
          if (!target) return;
          const targetSize = size(target, defaultWidth());
          const policy = viewportController.getPolicy();
          const targetViewport = jumpViewport({ id, x: dragPosition(target).x, y: dragPosition(target).y, w: targetSize.width, h: targetSize.height }, viewport, { width: root.clientWidth, height: root.clientHeight }, policy);
          navigateWithHistory('jump', targetViewport, id);
          culledElements.ensureMounted(id); const jumpNode = elements.get(id); if (jumpNode) focusWithoutNodePan(jumpNode);
        },
        onReveal: (id) => { hoveredNode = id; renderTrace(true); },
        onOpenList: () => {
          if (!graphState.getNode(node.id)?.selected) select(node.id);
          if (destroyed || !nodes.has(node.id) || !graphState.getNode(node.id)?.selected) return false;
          for (const [id, current] of jumpControls) if (id !== node.id) current.controls.closeLists();
          openJumpNodeId = node.id;
          return !destroyed && nodes.has(node.id) && !!graphState.getNode(node.id)?.selected;
        },
      };
      const instance = createJumpControls(host, controlOptions);
      jumpControls.set(node.id, { host, controls: instance, options: controlOptions });
    };
    for (const node of visibleNodes) if (!defer || elements.has(node.id)) syncNodeJumpControl(node);
    updateJumpVisibility();
    return syncNodeJumpControl;
  };
  let currentRoutes: ReturnType<typeof routeEdgesFromSnapshot> = new Map();
  const refreshEdgeLabels = (ids?: readonly string[]) => {
    if (destroyed) return;
    const revision = graphRevision;
    const placements: EdgeLabelPlacement[] = [];
    for (const id of new Set(ids ?? edgeLabelBackgrounds.keys())) {
      edgeLabelMeasurements.delete(id);
      const edge = graphState.getEdge(id); const route = currentRoutes.get(id);
      if (edge && route && edgeLabelBackgrounds.has(id)) placements.push({ edge: effectiveEdge(edge), point: route.label });
    }
    placeEdgeLabels(placements, () => !destroyed && graphRevision === revision);
  };
  let fullDragRouting: { routes: ReturnType<typeof routeEdgesFromSnapshot>; rects: typeof cachedRoutingRects; rectsById: ReadonlyMap<string, Rect>; edges: typeof cachedRoutingEdges; hovered: string | null; previewed: string | undefined; trace: unknown; jumps: string[] } | undefined;
  let cachedRoutingRects: Rect[] = [];
  let lastRoutedEdges = new Map<string, WorkflowCanvasEdge & { sourceAnchor?: Point; targetAnchor?: Point }>();
  let cachedRoutingEdges: WorkflowCanvasEdge[] = [];
  const routeListeners = new Set<(routes: Map<string, Readonly<Route>>) => void>();
  const pendingRoutes: Map<string, Route>[] = []; let notifyingRoutes = false;
  const notifyRoutes = () => {
    if (!routeListeners.size) return;
    pendingRoutes.push(new Map(currentRoutes)); if (notifyingRoutes) return; notifyingRoutes = true; let failure: unknown; let failed = false;
    try { for (let i = 0; i < pendingRoutes.length; i++) for (const listener of [...routeListeners]) if (!destroyed && routeListeners.has(listener)) { try { listener(new Map([...pendingRoutes[i]!].map(([id, route]) => [id, snapshotWorkflowEventData(route)]))); } catch (error) { if (!failed) { failure = error; failed = true; } } } }
    finally { pendingRoutes.length = 0; notifyingRoutes = false; }
    if (failed) throw failure;
  };
  let routingMeasurementActive = false; let routingVisualActive = false;
  let conservativeRoutingNodes = new Set<string>();
  let visualGeometryRevision = -1; let visualGeometry = new Map<string, WorkflowVisualNodeGeometry>(); let failedVisualNodes = new Set<string>();
  const markCurrentRoutesUnreliable = () => { visualGeometryRevision = -1; conservativeRoutingNodes.clear(); currentRoutes = new Map([...currentRoutes].map(([id, route]) => [id, { ...route, clear: false }])); for (const path of paths.values()) path.dataset.routeClear = 'false'; fullDragRouting = undefined; };
  const routeCache = createWorkflowRouteCache();
  let routeRenderGeneration = 0;
  const renderEdges = (captureStacking = false, prepared?: { geometry: WorkflowProgressiveGeometrySnapshot; routes: ReadonlyMap<string, Route> }): { mountNode(node: WorkflowCanvasNode): boolean; mountEdge(id: string): boolean; validateNode(id: string): boolean; validateEdge(id: string): boolean; stacking?: { mountNode(id: string): boolean; mountEdge(id: string): boolean } } | undefined => {
    const fontReroute = fontCullingPass && !fontRouteRunning; if (fontReroute) fontRouteRunning = true;
    try {
    // Toggle-reserve pre-pass: size every group toggle from this frame's zoom before the routing envelope is read.
    const toggleSizes = [...groupToggles].flatMap(([id, toggle]) => { const header = groupHeaders.get(id); return header && toggle.isConnected ? [{ header, width: (toggle.offsetWidth || 24) / viewport.zoom, height: (toggle.offsetHeight || 24) / viewport.zoom }] : []; });
    for (const { header, width, height } of toggleSizes) header.setToggleSize(width, height);
    { const size = resolveDefaultMarkerSize(); if (size !== defaultMarkerSize) { defaultMarkerSize = size; for (const item of [...defaultSizedMarkers]) { if (item.isConnected || item === marker || item === failureMarker) applyDefaultMarkerSize(item); else defaultSizedMarkers.delete(item); } } }
    if (progressivePending && !progressiveInternal) fallbackProgressive();
    if (!fontReroute && culledEdges.ids().length) culledEdges.restoreAll();
    for (const id of groupHeaders.keys()) if (culledElements.has(id)) culledElements.ensureMounted(id);
    if (!fontReroute) invalidateCulling();
    if (routingVisualActive) return;
    const renderGeneration = ++routeRenderGeneration;
    edgeBounds = undefined;
    const resizing = resizeSession.getState();
    if (!resizing && resizePreviewOriginals.size) {
      for (const [id, original] of resizePreviewOriginals) { const element = elements.get(id); const node = nodes.get(id); if (!element || !node) continue; element.style.width = node.width !== original.explicitWidth && node.width !== undefined ? `${node.width}px` : original.widthStyle; element.style.height = node.height !== original.explicitHeight && node.height !== undefined ? `${node.height}px` : original.heightStyle; }
      resizePreviewOriginals.clear();
    }
    if (!layoutPreview && layoutPreviewStyles.size) { for (const original of layoutPreviewStyles.values()) { original.element.style.width = original.width; original.element.style.height = original.height; } layoutPreviewStyles.clear(); }
    if (layoutPreview) for (const [id, geometry] of layoutPreview.frame) { const element = elements.get(id); if (!element) continue; if (!layoutPreviewStyles.has(id)) layoutPreviewStyles.set(id, { element, width: element.style.width, height: element.style.height }); element.style.width = `${geometry.width}px`; element.style.height = `${geometry.height}px`; }
    refreshPreviewPositions();
    if (resizing) for (const node of visibleNodes) {
      if (node.id === resizing.id) continue;
      const element = elements.get(node.id); const rect = absoluteRects.get(node.id); if (!element || !rect) continue;
      const prior = resizePreviewOriginals.get(node.id); const width = prior?.width ?? (element.offsetWidth || (node.width ?? initialWidth(node) ?? 240)); const height = prior?.height ?? (element.offsetHeight || (node.height ?? initialHeight(node) ?? 48));
      if (rect.width !== width || rect.height !== height || prior) {
        if (!prior) resizePreviewOriginals.set(node.id, { widthStyle: element.style.width, heightStyle: element.style.height, width, height, explicitWidth: node.width, explicitHeight: node.height });
        element.style.width = `${rect.width}px`; element.style.height = `${rect.height}px`;
      }
    }
    for (const node of visibleNodes) { const element = elements.get(node.id); if (element) { const position = restingPlacement(node, element, dragPosition(node)); element.style.left = `${position.x}px`; element.style.top = `${position.y}px`; restingPlaced(node, element, position); } if (resizeControls.has(node.id)) controlsOverlay.update(node.id, 'resize', { bounds: controlBounds(node.id), zIndex: resizeStackingRank(node.id), visible: resizeVisible(node) }); if (groupToggles.has(node.id)) controlsOverlay.update(node.id, 'group', { bounds: controlBounds(node.id), zIndex: groupStackingRank(node.id) }); }
    for (const write of [...groupHeaders.values()].map(header => header.read())) write();
    updateMeasurements();
    if (drag && !layoutPreview && restoredNodeSizes.size) {
      // Applying a preview can itself change a host's CSS sizing. Reconcile once
      // after measurement callbacks without writing position styles again here.
      let changed = false;
      for (const [id] of restoredNodeSizes) {
        const measured = restoredNodeSize(id, elements.get(id)); const rect = absoluteRects.get(id);
        if (measured && rect && (measured.width !== rect.width || measured.height !== rect.height)) { changed = true; break; }
      }
      if (changed) { refreshPreviewPositions(); if (selectionOverlay) updateSelectionOverlay(); }
    }
    const width = defaultWidth();
    const preparedRects = prepared ? new Map(prepared.geometry.rects.map(rect => [rect.id, rect])) : undefined;
    const sizes = new Map(visibleNodes.map((node) => { const rect = preparedRects?.get(node.id); return [node.id, rect ? { width: rect.w, height: rect.h } : size(node, width)]; }));
    const frameIds = new Set(visibleNodes.flatMap(node => node.parentId ? [node.parentId] : []));
    const routingRevision = graphRevision;
    let geometryFailed = false; const failedGeometry = new Set<string>();
    const rects: Rect[] = prepared ? [...prepared.geometry.rects] : [];
    if (!prepared) for (const node of visibleNodes) {
      const dimensions = sizes.get(node.id)!; const geometry = { x: dragPosition(node).x, y: dragPosition(node).y, ...dimensions };
      const base = { id: node.id, ...geometry, shape: node.shape, parent: node.parentId, frame: frameIds.has(node.id) };
      let measurement: WorkflowRoutingMeasurement | undefined;
      try {
        if (!routingMeasurementActive && options.routing?.measureNodeGeometry) {
          routingMeasurementActive = true;
          try { measurement = options.routing.measureNodeGeometry(snapshotWorkflowEventData(node), Object.freeze({ ...geometry })); }
          finally { routingMeasurementActive = false; }
        }
        const header = groupHeaders.get(node.id);
        if (!measurement && header && !base.frame && header.card.offsetWidth > 0 && header.card.offsetHeight > 0) {
          const x = header.header.offsetLeft + header.card.offsetLeft; const y = header.header.offsetTop + header.card.offsetTop;
          const outline = { x, y, width: header.card.offsetWidth, height: header.card.offsetHeight };
          const envelope = { x: Math.min(0, x), y: Math.min(0, y), width: Math.max(geometry.width, x + outline.width, header.header.offsetLeft + header.header.offsetWidth) - Math.min(0, x), height: Math.max(geometry.height, y + outline.height, header.header.offsetTop + header.header.offsetHeight) - Math.min(0, y) };
          measurement = { outline, envelope };
        }
        const rect = resolveWorkflowRoutingGeometry(base, measurement);
        if (rect.visual) {
          const visual = rect.visual;
          const wrap = (region: typeof visual.inner) => ({ bounds: { ...region.bounds }, intersects: (value: Parameters<typeof region.intersects>[0]) => { if (routingVisualActive) throw new Error('Reentrant routing visual predicate.'); const revision = graphRevision; routingVisualActive = true; try { const result = region.intersects(value); if (graphRevision !== revision) throw new Error('Graph changed during routing visual predicate.'); return result; } finally { routingVisualActive = false; } } });
          rect.visual = { ...visual, ...(visual.geometry ? { geometry: snapshotWorkflowEventData(visual.geometry) } : {}), ...(visual.extras ? { extras: visual.extras.map(extra => ({ ...extra, clearance: wrap(extra.clearance), own: wrap(extra.own) })) } : {}), inner: wrap(visual.inner), clearance: wrap(visual.clearance) };
        }
        rects.push(rect);
      } catch (error) { if (destroyed) return; if (graphRevision !== routingRevision) { renderEdges(); return; } geometryFailed = true; failedGeometry.add(node.id); markCurrentRoutesUnreliable(); lifecycle.reportError({ code: 'ROUTING_GEOMETRY_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'routing', elementId: node.id }); rects.push(resolveWorkflowRoutingGeometry(base)); }
      if (destroyed) return;
      if (graphRevision !== routingRevision) { renderEdges(); return; }
    }
    const nextConservative = new Set(rects.filter(rect => rect.visual && (rect.visual.clearanceExact !== true || (!!rect.envelope && !rect.visual.extras) || !!rect.visual.extras?.some(extra => extra.exact !== true))).map(rect => rect.id));
    const advisory = options.routing?.onPrecisionAdvisory;
    if (advisory) for (const id of nextConservative) if (!conservativeRoutingNodes.has(id)) {
      queueMicrotask(() => { if (destroyed || graphRevision !== routingRevision || !conservativeRoutingNodes.has(id)) return; Promise.resolve().then(() => advisory({ nodeId: id, message: 'Visual routing clearance or its host envelope is conservative; valid paths may be reported blocked.' })).catch(error => { if (!destroyed) lifecycle.reportError({ code: 'ROUTING_ADVISORY_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'routing', elementId: id }); }); });
    }
    conservativeRoutingNodes = nextConservative;
    const routingHeld = layoutPending || (!!options.routing?.requireMeasured && visibleNodes.some(node => { const el = elements.get(node.id); return !el || !(el.offsetWidth > 0 && el.offsetHeight > 0); }));
    const unresolved = new Set<string>();
    const defaultSources = new Map<string, WorkflowCanvasHandle>();
    const defaultTargets = new Map<string, WorkflowCanvasHandle>();
    const descriptors = { source: new Map<string, Map<string | null, WorkflowCanvasHandle>>(), target: new Map<string, Map<string | null, WorkflowCanvasHandle>>() };
    for (const node of visibleNodes) for (const handle of canvasNodeHandles(node)) {
      const defaults = handle.kind === 'source' ? defaultSources : defaultTargets;
      if (!defaults.has(node.id)) defaults.set(node.id, handle);
      const byNode = descriptors[handle.kind]; const entries = byNode.get(node.id) ?? new Map<string | null, WorkflowCanvasHandle>(); entries.set(handle.id, handle); byNode.set(node.id, entries);
    }
    const descriptorFor = (nodeId: string, kind: WorkflowHandleType, id: string | null | undefined): WorkflowCanvasHandle | undefined => {
      const opposite = kind === 'source' ? 'target' : 'source'; const loose = options.connection?.mode === 'loose';
      const find = (type: WorkflowHandleType) => id ? descriptors[type].get(nodeId)?.get(id) : (type === 'source' ? defaultSources : defaultTargets).get(nodeId);
      return find(kind) ?? (loose ? find(opposite) : undefined);
    };
    const resolveHandle = (nodeId: string, descriptor: WorkflowCanvasHandle | undefined) => {
      if (!descriptor) return undefined;
      const measured = handleIndex.get(nodeId, descriptor.kind, descriptor.id);
      return measured?.id === descriptor.id ? measured : undefined;
    };
    const routable = prepared ? visibleEdges.map((edge, index) => ({ ...edge, ...prepared.geometry.edges[index]! })) : visibleEdges.flatMap((edge) => {
      const sourceDescriptor = descriptorFor(edge.source, 'source', edge.sourceHandle); const targetDescriptor = descriptorFor(edge.target, 'target', edge.targetHandle);
      const source = resolveHandle(edge.source, sourceDescriptor); const target = resolveHandle(edge.target, targetDescriptor);
      if (((!!edge.sourceHandle || !!sourceDescriptor) && !source) || ((!!edge.targetHandle || !!targetDescriptor) && !target)) {
        unresolved.add(edge.id);
        return [];
      }
      return [{ ...edge, sourcePort: source?.side ?? edge.sourcePort, targetPort: target?.side ?? edge.targetPort, ...(source ? { sourceAnchor: { ...workflowHandleAnchor(source), side: source.side } } : {}), ...(target ? { targetAnchor: { ...workflowHandleAnchor(target), side: target.side } } : {}) }];
    });
    const hasDescriptor = (id: string, kind: WorkflowHandleType, handle: string | null | undefined) => !!descriptorFor(id, kind, handle);
    const retained = new Set<string>();
    if (routingHeld) for (const edge of visibleEdges) {
      const previous = lastRoutedEdges.get(edge.id);
      if (!previous || !currentRoutes.has(edge.id) || edge.source !== previous.source || edge.target !== previous.target || (edge.sourceHandle ?? null) !== (previous.sourceHandle ?? null) || (edge.targetHandle ?? null) !== (previous.targetHandle ?? null)) continue;
      if ((previous.sourceAnchor && !hasDescriptor(edge.source, 'source', edge.sourceHandle)) || (previous.targetAnchor && !hasDescriptor(edge.target, 'target', edge.targetHandle))) continue;
      retained.add(edge.id); unresolved.delete(edge.id);
    }
    for (const id of unresolved) if (!reportedHandleEdges.has(id)) lifecycle.reportError({ code: 'HANDLE_NOT_RESOLVED', message: `Edge '${id}' references a handle that is missing or not measured.`, stage: 'routing', elementId: id });
    unresolvedHandleEdges = unresolved; reportedHandleEdges = new Set(unresolved);
    const currentEdgeIds = new Set([...routable.map(edge => edge.id), ...retained]);
    const moving = new Set<string>(drag?.moved ? drag.group.keys() : []);
    if (moving.size) {
      const movingParents = new Map<string, boolean>(); const parentIds = new Map(visibleNodes.map(node => [node.id, node.parentId]));
      for (const node of visibleNodes) {
        const chain: string[] = []; let at: string | undefined = node.id;
        while (at && !movingParents.has(at) && !moving.has(at)) { chain.push(at); at = parentIds.get(at); }
        const moved = !!at && (moving.has(at) || movingParents.get(at) === true);
        for (const id of chain) movingParents.set(id, moved);
        if (moved) moving.add(node.id);
      }
    }
    const comparableEdges = (edges: typeof routable) => edges.map(edge => {
      const { sourceAnchor, targetAnchor, ...rest } = edge;
      return { ...rest, ...(!moving.has(edge.source) && sourceAnchor ? { sourceAnchor } : {}), ...(!moving.has(edge.target) && targetAnchor ? { targetAnchor } : {}) };
    });
    const oldRects = fullDragRouting?.rectsById;
    const canReuse = !!(!rects.some(rect => rect.visual) && moving.size && fullDragRouting && !fullDragRouting.rects.some(rect => rect.visual) && !forceJumpDecision && fullDragRouting.hovered === hoveredNode && fullDragRouting.previewed === previewed && equivalentSelection(fullDragRouting.trace, activeTrace) && equivalentSelection(fullDragRouting.jumps, [...jumpIds]) && equivalentSelection(comparableEdges(routable), comparableEdges(fullDragRouting.edges as typeof routable)) && rects.length === fullDragRouting.rects.length && rects.every(rect => { const old = oldRects?.get(rect.id); return old && rect.shape === old.shape && rect.parent === old.parent && equivalentSelection(rect.envelope, old.envelope) && (moving.has(rect.id) || (rect.x === old.x && rect.y === old.y && rect.w === old.w && rect.h === old.h)); }));
    const rerouted = canReuse ? routable.filter(edge => moving.has(edge.source) || moving.has(edge.target) || (jumpIds.has(edge.id) && (edge.source === hoveredNode || edge.target === hoveredNode))) : routable;
    const reroutedIds = new Set(rerouted.map(edge => edge.id));
    const candidates = routingHeld ? currentRoutes : canReuse ? new Map([...fullDragRouting!.routes].filter(([id]) => !reroutedIds.has(id))) : new Map<string, Route>();
    const preparedGeometry = prepared;
    const computeCoreRoutes = () => {
      let prepared: ReturnType<typeof routeCache.prepare> | undefined;
      try {
        prepared = !routingHeld && !canReuse && !preparedGeometry ? routeCache.prepare(rects, rerouted) : undefined;
        if (!routingHeld) for (const [id, route] of preparedGeometry?.routes ?? prepared?.routes ?? routeEdgesFromSnapshot(rects, rerouted)) candidates.set(id, route);
      } catch (error) { markCurrentRoutesUnreliable(); throw error; }
      return prepared;
    };
    const preparedCore = computeCoreRoutes();
    if (destroyed || graphRevision !== routingRevision) { if (!destroyed) scheduleRoute(); return; }
    const routes = new Map(visibleEdges.flatMap(edge => { if (!currentEdgeIds.has(edge.id)) return []; const route = candidates.get(edge.id); return route ? [[edge.id, route] as const] : []; }));
    let builtinRoute: ReturnType<typeof createWorkflowBuiltinRouteResolver> | undefined;
    const builtinTypes = new Set<string>(['straight', 'bezier', 'simplebezier', 'step', 'smoothstep']);
    const computeBuiltinRoute = (edge: WorkflowCanvasEdge) => {
      const route = routes.get(edge.id);
      if (!routingHeld && (!canReuse || reroutedIds.has(edge.id)) && route && edge.type && builtinTypes.has(edge.type)) {
        const geometryOptions = options.edgeGeometry || edge.pathOptions ? { compatibility: 'vue-flow' as const, ...options.edgeGeometry, ...edge.pathOptions } : undefined;
        routes.set(edge.id, (builtinRoute ??= createWorkflowBuiltinRouteResolver(rects))(edge.type as WorkflowBuiltinEdgeType, route, edge.source, edge.target, geometryOptions));
      }
    };
    try { for (const edge of visibleEdges) computeBuiltinRoute(edge); } catch (error) { markCurrentRoutesUnreliable(); throw error; }
    let customRoute: ReturnType<typeof createCustomRouteResolver> | undefined;
    const computeCustomRoute = (edge: WorkflowCanvasEdge) => {
      const route = routes.get(edge.id); const points = edgeEdit?.edgeId === edge.id ? edgeEdit.points : edge.controlPoints;
      if (!routingHeld && (!canReuse || reroutedIds.has(edge.id)) && route && points?.length) routes.set(edge.id, (customRoute ??= createCustomRouteResolver(rects))(route, points, edge.source, edge.target));
    };
    try { for (const edge of visibleEdges) computeCustomRoute(edge); } catch (error) { markCurrentRoutesUnreliable(); throw error; }
    if (geometryFailed) for (const [id, route] of routes) routes.set(id, { ...route, clear: false });
    if (destroyed || graphRevision !== routingRevision) { if (!destroyed) scheduleRoute(); return; }
    if (fontReroute) for (const id of culledEdges.ids()) {
      if (!equivalentSelection(currentRoutes.get(id), routes.get(id))) culledEdges.ensureMounted(id);
      if (destroyed || graphRevision !== routingRevision) return;
    }
    currentRoutes = routes;
    visualGeometry = new Map(rects.flatMap(rect => rect.visual?.geometry ? [[rect.id, { id: rect.id, ...rect.visual.geometry }] as const] : []));
    failedVisualNodes = failedGeometry; visualGeometryRevision = routingRevision;
    const edgesById = new Map(visibleEdges.map((edge) => [edge.id, edge]));
    // Transforms are read before the first edge write, so they add no browser layout per edge.
    const gripTransforms = new Map<string, DOMMatrix | undefined>();
    for (const id of routes.keys()) { const edge = edgesById.get(id)!; if (canReconnectEdge(edge)) for (const nodeId of [edge.source, edge.target]) if (!gripTransforms.has(nodeId)) gripTransforms.set(nodeId, nodeTransform(elements.get(nodeId))); }
    const gripCovered = (edge: WorkflowCanvasEdge, point: Point) => {
      const stack = rendererStacking(); const edgeLevel = stack.edges.get(edge.id) ?? 0;
      return [edge.source, edge.target].some(nodeId => {
        // Nodes paint above edges of the same level; an edge inside a group paints above the group's frame.
        const rect = absoluteRects.get(nodeId); if (!rect || (stack.nodes.get(nodeId) ?? 0) < edgeLevel) return false;
        const inverse = gripTransforms.get(nodeId)?.inverse(); const local = { x: point.x - rect.x, y: point.y - rect.y };
        const x = inverse ? inverse.a * local.x + inverse.c * local.y + inverse.e : local.x; const y = inverse ? inverse.b * local.x + inverse.d * local.y + inverse.f : local.y;
        return x > 0 && x < rect.width && y > 0 && y < rect.height;
      });
    };
    /** A route that turns back over its own node would hide the default grip, so that grip moves straight out of the port. */
    const reconnectGrip = (edge: WorkflowCanvasEdge, nodeId: string, sampled: Point, anchor: Point, side: Side): Point => {
      if (!gripCovered(edge, sampled)) return sampled;
      const normal = { x: side === 'left' ? -1 : side === 'right' ? 1 : 0, y: side === 'top' ? -1 : side === 'bottom' ? 1 : 0 };
      const matrix = gripTransforms.get(nodeId); const dx = matrix ? matrix.a * normal.x + matrix.c * normal.y : normal.x; const dy = matrix ? matrix.b * normal.x + matrix.d * normal.y : normal.y; const length = Math.hypot(dx, dy) || 1;
      // The opposite direction serves a half turn or mirror, which leaves the node's box, and so its recorded transform, unchanged.
      const far = Math.max(reconnectGripDistance, reconnectRadius); for (const distance of [far, reconnectRadius, -far, -reconnectRadius]) { const point = { x: anchor.x + dx / length * distance, y: anchor.y + dy / length * distance }; if (!gripCovered(edge, point)) return point; }
      return sampled;
    };
    for (const id of unresolved) paths.get(id)?.removeAttribute('d');
    let markerTrace: ReadonlySet<string> | null | undefined;
    const getMarkerTrace = () => { if (markerTrace === undefined) markerTrace = activeTrace ? traceCanvas(visibleNodes, visibleEdges, activeTrace.id, activeTrace.options)?.edges ?? null : null; return markerTrace; };
    const drawCurrent = () => !destroyed && graphRevision === routingRevision && routeRenderGeneration === renderGeneration;
    const renderEdgeRoute = (id: string, route: Route, placements: EdgeLabelPlacement[]) => {
      const path = paths.get(id);
      if (!path) return;
      path.setAttribute('d', route.path);
      applyEdgeInteractionPath(id);
      const edge = edgesById.get(id)!; const edgeTextRevision = accessibilityTextRevision;
      const currentEdge = () => !destroyed && graphRevision === routingRevision && edgeTextRevision === accessibilityTextRevision;
      syncEdgeControlPoints(edge);
      if (!currentEdge()) return;
      let controls = reconnectControls.get(id);
      if (!controls && canReconnectEdge(edge)) {
        const source = createReconnectControl(id, 'source'); if (!currentEdge()) return;
        const target = createReconnectControl(id, 'target'); if (!currentEdge()) return;
        controls = { source, target };
        reconnectControls.set(id, controls); svg.append(controls.source, controls.target);
      }
      if (controls) {
        // Place reconnect controls along the path so node handle elements do not cover them.
        const samples = sampleGeometry(route.geometry, 16);
        const away = (points: typeof samples) => points.find((point) => Math.hypot(point.x - points[0]!.x, point.y - points[0]!.y) >= reconnectGripDistance) ?? points.at(-1)!;
        const shifted = (point: Point, side: Side): Point => ({ x: point.x + (side === 'left' ? -reconnectRadius : side === 'right' ? reconnectRadius : 0), y: point.y + (side === 'top' ? -reconnectRadius : side === 'bottom' ? reconnectRadius : 0) });
        const sourceControl = reconnectAnchorMode === 'vue-flow' ? shifted(route.source, route.sourceSide) : reconnectGrip(edge, edge.source, away(samples), route.source, route.sourceSide); const targetControl = reconnectAnchorMode === 'vue-flow' ? shifted(route.target, route.targetSide) : reconnectGrip(edge, edge.target, away([...samples].reverse()), route.target, route.targetSide);
        controls.source.setAttribute('cx', String(sourceControl.x)); controls.source.setAttribute('cy', String(sourceControl.y));
        controls.target.setAttribute('cx', String(targetControl.x)); controls.target.setAttribute('cy', String(targetControl.y));
        if (!canReconnectEdge(edge)) { if (controls.source === workflowCanvasActiveElement(root) || controls.target === workflowCanvasActiveElement(root)) (edgeHitPaths.get(id) ?? root).focus({ preventScroll: true }); controls.source.remove(); controls.target.remove(); reconnectControls.delete(id); }
        else { for (const endpoint of ['source','target'] as const) { const control=controls[endpoint]; const enabled=canReconnectEdge(edge,endpoint); if (!enabled && workflowCanvasActiveElement(root) === control) (edgeHitPaths.get(id) ?? root).focus({ preventScroll: true }); control.style.display=enabled ? '' : 'none'; control.setAttribute('r', String(reconnectRadius)); control.setAttribute('fill', reconnectPresentation === 'vue-flow' ? 'transparent' : 'var(--bh-diagram-node-fill)'); control.setAttribute('stroke', reconnectPresentation === 'vue-flow' ? 'transparent' : workflowDefaultEdgeInk); } }
      }
      const registeredType = edge.type && options.renderers?.has('edge', edge.type) ? edge.type : undefined;
      let custom = customEdges.get(id);
      if (custom && custom.type !== registeredType) { disposeRenderer(custom.handle); custom.container.remove(); customEdges.delete(id); custom = undefined; }
      if (registeredType) {
        if (!custom) {
          const container = doc.createElementNS(svgNamespace, 'g'); container.dataset.rendererEdge = id; container.style.pointerEvents = 'auto';
          container.addEventListener('click', event => { if (!canvasListenerScopeAlive || event.defaultPrevented) return; if (!interactiveTarget(event.target)) { event.stopPropagation(); selectEdge(id, multiPressed(event)); } });
          svg.append(container);
          const context = edgeRendererContext(edge, registeredType, container, route, getMarkerTrace);
          edgeElementIds.set(container, id); mountingEdgeElements.add(container);
          try { custom = { type: registeredType, container, handle: mountRenderer('edge', registeredType, container, context) }; customEdges.set(id, custom); }
          finally { mountingEdgeElements.delete(container); }
        } else if (!custom.handle.failed) updateRenderer(custom.handle, edgeRendererContext(edge, registeredType, custom.container, route, getMarkerTrace));
      }
      const labelType = !registeredType && edge.labelType && options.renderers?.has('edge-label', edge.labelType) ? edge.labelType : undefined;
      let customLabel = customEdgeLabels.get(id);
      if (customLabel && customLabel.type !== labelType) {
        disposeEdgeLabel(customLabel.container, customLabel.handle, () => edgeFocusable(edge) ? edgeHitPaths.get(id) ?? root : root); customEdgeLabels.delete(id); customLabel = undefined;
      }
      if (labelType) {
        if (!customLabel) {
          const container = doc.createElementNS(svgNamespace, 'g'); container.dataset.rendererEdgeLabel = id; container.style.pointerEvents = 'auto';
          container.addEventListener('click', event => { if (!canvasListenerScopeAlive || event.defaultPrevented) return; const path = event.composedPath(); const end = path.indexOf(container); if (!path.slice(0, end).some(part => part instanceof doc.defaultView!.Element && matchesWorkflowControl(part, interactiveSelector))) { event.stopPropagation(); selectEdge(id, multiPressed(event)); } });
          svg.append(container);
          const context: WorkflowCanvasRendererContext = { id, type: labelType, state: snapshotWorkflowEventData(edge), geometry: { x: route.label.x, y: route.label.y, width: 0, height: 0, path: route.path }, commands: rendererCommands(container) };
          edgeElementIds.set(container, id); mountingEdgeElements.add(container); mountingEdgeLabels.add(container);
          try { customLabel = { type: labelType, container, handle: mountRenderer('edge-label', labelType, container, context) }; customEdgeLabels.set(id, customLabel); }
          finally { mountingEdgeElements.delete(container); mountingEdgeLabels.delete(container); }
        } else if (!customLabel.handle.failed) updateRenderer(customLabel.handle, { id, type: labelType, state: snapshotWorkflowEventData(edge), geometry: { x: route.label.x, y: route.label.y, width: 0, height: 0, path: route.path }, commands: rendererCommands(customLabel.container) });
        customLabel.container.setAttribute('transform', `translate(${route.label.x} ${route.label.y})`);
      }
      const label = edgeLabels.get(id);
      if (label) { label.setAttribute('x', String(route.label.x)); label.setAttribute('y', String(route.label.y)); }
      if (label || failureMarks.has(id)) placements.push({ edge, point: route.label });
      path.dataset.routeClear = String(route.clear);
      // The trace step owns the stroke and repeats the obstacle colour; a route without it only marks or unmarks an obstacle,
      // so a stroke from the trace step (failure, selection, execution) stays when the edges are routed again.
      if (!route.clear && (edge.controlPoints?.length || edgeEdit?.edgeId === id)) path.style.stroke = 'var(--bh-color-text-danger)';
      else if (path.style.stroke === 'var(--bh-color-text-danger)') path.style.stroke = '';
      const accessibleName = resolveWorkflowEdgePresentation(normalizeWorkflowEdgeSemantics(edge), options.edgePresentation).accessibleName;
      path.setAttribute('aria-label', `${accessibleName}${!route.clear && (edge.controlPoints?.length || edgeEdit?.edgeId === id) ? `: ${canvasTexts.edgeGeometry?.intersectsObstacle ?? 'intersects an obstacle'}` : ''}`);
      // Every Bézier segment is contained in the hull of its controls and endpoints.
      const points = [route.geometry.start];
      for (const segment of route.geometry.segments) {
        points.push(segment.to);
        if (segment.type === 'Q') points.push(segment.control);
        if (segment.type === 'C') points.push(segment.control1, segment.control2);
      }
      for (const point of points) {
        if (!edgeBounds) edgeBounds = { left: point.x, top: point.y, right: point.x, bottom: point.y };
        else {
          edgeBounds.left = Math.min(edgeBounds.left, point.x); edgeBounds.top = Math.min(edgeBounds.top, point.y);
          edgeBounds.right = Math.max(edgeBounds.right, point.x); edgeBounds.bottom = Math.max(edgeBounds.bottom, point.y);
        }
      }
    };
    // Labels are placed even when a host callback throws, so edges drawn before the failure stay complete.
    const renderEdgeRoutes = (entries: Iterable<readonly [string, Route]>) => {
      const placements: EdgeLabelPlacement[] = [];
      try { for (const [id, route] of entries) { if (!drawCurrent()) return; if (!fontReroute || !culledEdges.has(id)) renderEdgeRoute(id, route, placements); } }
      finally { placeEdgeLabels(placements, drawCurrent); }
    };
    const renderNodeShape = (node: WorkflowCanvasNode) => {
      const shapePath = elements.get(node.id)?.querySelector<SVGPathElement>('[data-node-shape]');
      if (!shapePath) return;
      const box = sizes.get(node.id)!;
      const outline = shapeOutline(node.shape, 0, 0, box.width, box.height, 0);
      shapePath.setAttribute('d', outline);
      const svg = shapePath.parentElement!;
      if (node.shape === 'subroutine') {
        const path = (attribute: string) => {
          let element = svg.querySelector<SVGPathElement>(`[${attribute}]`);
          if (!element) { element = doc.createElementNS(svgNamespace, 'path'); element.setAttribute(attribute, ''); svg.append(element); }
          return element;
        };
        const geometry = shapeBands(node.shape, 0, 0, box.width, box.height, 0);
        const bands = path('data-node-shape-bands'); bands.setAttribute('d', geometry.bands);
        bands.setAttribute('fill', workflowSourceToneColor(node.cardLook?.tone, 'bg', resolveWorkflowNodeCardTone(node.cardLook?.tone, options.cardTones)?.background ?? 'var(--bh-diagram-tile-bg)', options.cardTones));
        const dividers = path('data-node-shape-dividers'); dividers.setAttribute('d', geometry.dividers); dividers.setAttribute('fill', 'none'); dividers.setAttribute('stroke', 'var(--graphkit-node-stroke, var(--graphkit-contrast-node-border, var(--bh-color-border)))');
        const edge = path('data-node-shape-edge'); edge.setAttribute('d', outline); edge.setAttribute('fill', 'none'); edge.setAttribute('stroke', 'var(--graphkit-node-stroke, var(--graphkit-contrast-node-border, var(--bh-color-border)))');
        const execution = workflowNodeExecutionPresentation(!customNodes.has(node.id) ? node.cardLook?.execution?.state : undefined); edge.style.strokeWidth = execution.focusedWidth ? 'var(--bh-border-width-focused)' : ''; edge.style.strokeDasharray = execution.dash === '4 3' ? execution.dash : '';
      } else {
        svg.querySelectorAll('[data-node-shape-bands], [data-node-shape-dividers], [data-node-shape-edge]').forEach(element => element.remove());
      }
    };
    renderEdgeRoutes(routes);
    if (!drawCurrent()) return;
    for (const node of visibleNodes) renderNodeShape(node);
    let syncDeferredJump: ((node: WorkflowCanvasNode) => void) | undefined;
    if (jumpsEnabled) {
      let jumps: Set<string>;
      if (routingHeld) jumps = new Set([...jumpIds].filter(id => currentEdgeIds.has(id)));
      else if (drag?.moved && !forceJumpDecision) {
        const protectedEdges = mainArrows(visibleNodes, routable);
        for (const edge of routable) if (edge.jump === false) protectedEdges.add(edge.id);
        jumpDistance = decideJumps(rects, routable.filter(edge => !protectedEdges.has(edge.id)), jumpThreshold, jumpDistance);
        jumps = new Set([...jumpDistance, ...jumpClearness.pass1, ...jumpClearness.pass2].filter(id => currentEdgeIds.has(id) && !protectedEdges.has(id)));
      } else {
        let classification: ReturnType<typeof classifyJumpsFromSnapshot>;
        try { classification = classifyJumpsFromSnapshot(visibleNodes, rects, routable, jumpThreshold, jumpDistance, routes, preparedCore?.passes); } catch (error) { markCurrentRoutesUnreliable(); throw error; }
        forceJumpDecision = false;
        jumpDistance = classification.distance;
        jumpClearness = { pass1: classification.pass1, pass2: classification.pass2 };
        jumps = classification.jumps;
      }
      if (destroyed || graphRevision !== routingRevision) { if (!destroyed) scheduleRoute(); return; }
      for (const edge of visibleEdges) if (edge.controlPoints?.length || edgeEdit?.edgeId === edge.id) jumps.delete(edge.id);
      syncDeferredJump = syncJumpControls(jumps, sizes, captureStacking);
    } else {
      jumpDistance = new Set(); jumpClearness = { pass1: new Set(), pass2: new Set() };
      syncDeferredJump = syncJumpControls(new Set(), sizes, captureStacking);
    }
    if (!routingHeld) lastRoutedEdges = new Map(routable.map(edge => [edge.id, snapshotWorkflowEventData(edge)]));
    if (!routingHeld && !drag?.moved) {
      cachedRoutingRects = rects.map(rect => ({ ...rect }));
      cachedRoutingEdges = [...lastRoutedEdges.values()];
      fullDragRouting = { routes: new Map(routes), rects: cachedRoutingRects, rectsById: new Map(cachedRoutingRects.map(rect => [rect.id, rect])), edges: cachedRoutingEdges, hovered: hoveredNode, previewed, trace: snapshotWorkflowEventData(activeTrace), jumps: [...jumpIds] };
    }
    if (fontReroute && options.culling) {
      const capability = options.culling; const token = capability.revision();
      const indexCurrent = () => { const canCapture = capability.canCapture(); const currentToken = capability.revision(); return !destroyed && graphRevision === routingRevision && renderGeneration === routeRenderGeneration && !cullingDirty && viewport.zoom === cullingZoom && Object.is(token, cullingToken) && canCapture && Object.is(token, currentToken); };
      if (!indexCurrent()) { invalidateCulling(); return; }
      const records = visibleNodes.map(node => {
        if (!fontExpected.has(node.id)) return { id: node.id, kind: 'node' as const, cullSafe: cullingNodeBounds.has(node.id), bounds: cullingNodeBounds.get(node.id) ?? null };
        const element = elements.get(node.id); const native = doc.defaultView?.HTMLElement.prototype; const widthGetter = native && Object.getOwnPropertyDescriptor(native, 'offsetWidth')?.get; const heightGetter = native && Object.getOwnPropertyDescriptor(native, 'offsetHeight')?.get; const actualWidth = element && widthGetter?.call(element); const actualHeight = element && heightGetter?.call(element);
        const eligible = !!element && element.isConnected && !options.routing?.requireMeasured && (!node.cardLook || !options.cardIconRenderer) && handleIndex.list(node.id).length === canvasNodeHandles(node).length && !canvasNodeHandles(node).some(handle => handle.type && options.renderers?.has('handle', handle.type)) && !customNodes.has(node.id) && !node.selected && !jumpControls.has(node.id) && typeof node.width === 'number' && typeof node.height === 'number' && actualWidth === node.width && actualHeight === node.height && node.width > 0 && node.height > 0;
        let bounds = eligible ? capability.nodeBounds(snapshotWorkflowEventData(node), element!) : null; if (bounds && (widthGetter?.call(element) !== actualWidth || heightGetter?.call(element) !== actualHeight)) bounds = null;
        if (bounds) cullingNodeBounds.set(node.id, { ...bounds }); else cullingNodeBounds.delete(node.id);
        return { id: node.id, kind: 'node' as const, cullSafe: !!bounds, bounds };
      });
      const edgeRecords = visibleEdges.map(edge => {
        if (culledEdges.has(edge.id)) return { id: edge.id, kind: 'edge' as const, cullSafe: cullingEdgeBounds.has(edge.id), bounds: cullingEdgeBounds.get(edge.id) ?? null };
        const route = routes.get(edge.id); const parts = cullingEdgeParts(edge.id);
        const renderer = customEdges.get(edge.id)?.container ?? customEdgeLabels.get(edge.id)?.container;
        const eligible = !!capability.edgeBounds && !!route && !!parts.length && parts.every(part => part.element.isConnected) && !edge.selected && !jumpIds.has(edge.id) && (!renderer || customEdgeCullingCapabilities.has(edge.id));
        const bounds = eligible ? capability.edgeBounds!(snapshotWorkflowEventData(edge), snapshotWorkflowEventData(route!.geometry), parts) : null;
        if (bounds) cullingEdgeBounds.set(edge.id, { ...bounds }); else cullingEdgeBounds.delete(edge.id);
        return { id: edge.id, kind: 'edge' as const, cullSafe: !!bounds, bounds };
      });
      if (!indexCurrent()) { invalidateCulling(); return; }
      cullingIndex = createWorkflowCullingIndex([...records, ...edgeRecords]); scheduleCulling();
    }
    updateOverview();
    updateLegend();
    const stacking = syncStacking(captureStacking);
    notifyRoutes();
    if (!geometryFailed && !destroyed && graphRevision === routingRevision && renderGeneration === routeRenderGeneration) preparedCore?.commit();
    const preparedEdgeById = prepared ? new Map(prepared.geometry.edges.map(edge => [edge.id, edge])) : undefined;
    const routedEdgeById = prepared ? new Map(routable.map(edge => [edge.id, edge])) : undefined;
    const validateDeferredEdge = (id: string) => {
      if (!preparedEdgeById) return false;
      const expected = preparedEdgeById.get(id); const edge = edgesById.get(id);
      if (!expected || !edge) return false;
      const checkEndpoint = (kind: WorkflowHandleType, nodeId: string, handle: string | null | undefined) => {
        const descriptor = descriptorFor(nodeId, kind, handle); const measured = resolveHandle(nodeId, descriptor);
        const anchor = kind === 'source' ? expected.sourceAnchor : expected.targetAnchor;
        const port = kind === 'source' ? expected.sourcePort : expected.targetPort;
        const originalPort = kind === 'source' ? edge.sourcePort : edge.targetPort;
        if ((!!handle || !!descriptor) && !measured) return false;
        if (!measured) {
          const routed = routedEdgeById?.get(id);
          const inheritedAnchor = kind === 'source' ? routed?.sourceAnchor : routed?.targetAnchor;
          return anchor === undefined && inheritedAnchor === undefined && port === originalPort;
        }
        const point = workflowHandleAnchor(measured);
        return !!anchor && anchor.x === point.x && anchor.y === point.y && anchor.side === measured.side && port === measured.side;
      };
      return checkEndpoint('source', edge.source, edge.sourceHandle) && checkEndpoint('target', edge.target, edge.targetHandle);
    };
    const current = drawCurrent;
    const updateDeferredJump = captureStacking ? prepareJumpVisibility() : undefined;
    return {
      stacking,
      validateNode(id) {
        const rect = preparedRects?.get(id); const node = nodes.get(id); const element = elements.get(id);
        if (!current() || !rect || !node || !element || rect.visual || rect.envelope) return false;
        const position = dragPosition(node);
        return element.offsetWidth === rect.w && element.offsetHeight === rect.h && position.x === rect.x && position.y === rect.y && rect.shape === node.shape && rect.parent === node.parentId;
      },
      validateEdge(id) { return current() && validateDeferredEdge(id); },
      mountNode(node) { if (!current() || !sizes.has(node.id)) return false; renderNodeShape(node); syncDeferredJump?.(node); return current(); },
      mountEdge(id) { const route = routes.get(id); if (!current() || !route || !edgesById.has(id)) return false; renderEdgeRoutes([[id, route]]); const path = paths.get(id); if (path) updateDeferredJump?.([[id, path]]); return current(); },
    };
    } finally { if (fontReroute) fontRouteRunning = false; }
  };
  let edgeStackingLevels = new Map<string, number>(); let nodeStackingLevels = new Map<string, number>();
  const edgeLayers = new Map<number, SVGSVGElement>();
  const edgeGroups = new Map<string, SVGGElement>();
  let stackingSyncing = false; let stackingDirty = false; let stackingGeneration = 0;
  const syncStacking = (capture = false): { mountNode(id: string): boolean; mountEdge(id: string): boolean } | undefined => {
    if (stackingSyncing) { stackingDirty = true; return; }
    stackingSyncing = true;
    let result: { mountNode(id: string): boolean; mountEdge(id: string): boolean } | undefined;
    try { do {
    stackingDirty = false;
    const revision = graphRevision; const generation = ++stackingGeneration;
    const visibleIds = new Set(visibleNodes.map(node => node.id));
    const invalidParents = new Set(hierarchyDiagnostics.map(issue => issue.id));
    const stack = rendererStacking();
    controlOcclusion.setNodes(visibleNodes.flatMap(node => { const rect = absoluteRects.get(node.id); const zIndex = stack.nodes.get(node.id); return rect && zIndex !== undefined ? [{ id: node.id, parentId: node.parentId && visibleIds.has(node.parentId) && !invalidParents.has(node.id) ? node.parentId : undefined, x: rect.x, y: rect.y, width: rect.width, height: rect.height, zIndex }] : []; }));
    const ensureClip = (node: WorkflowCanvasNode, name: string, button: HTMLButtonElement, parent: HTMLElement, spec: WorkflowClippedControl) => {
      const key = controlKey(node.id, name);
      if (clippedControls.has(key)) { controlOcclusion.update(key, spec); return; }
      Object.assign(button.style, { left: '0', top: '0', transform: '' });
      controlOcclusion.mount(key, button, spec, parent); clippedControls.add(key);
    };
    const resizeTargetScreenSize = () => {
      const coarse = doc.defaultView?.matchMedia?.('(any-pointer: coarse)').matches ?? false;
      const minimum = coarse ? 44 : 24;
      const measured = Number.parseFloat(doc.defaultView!.getComputedStyle(resizeSizingProbe).width);
      return Math.max(minimum, Number.isFinite(measured) ? measured : minimum);
    };
    /** Yields at each change between writing and reading, so that the controls of all nodes are measured together. */
    function* nodeControlSteps(node: WorkflowCanvasNode, resizeOnly: boolean, targetSize?: number): Generator<void> {
      const rect = absoluteRects.get(node.id); if (!rect) return;
      const origin = { x: rect.x, y: rect.y }; const controls = resizeControls.get(node.id);
      let measured: { button: HTMLButtonElement; width: number; height: number }[] = [];
      if (controls) {
        const buttons = [...controls.querySelectorAll<HTMLButtonElement>('[data-resize-handle]')].filter(button => !button.hidden);
        const scale = node.resizeAutoScale === false ? 1 : Math.max(1, 1 / viewport.zoom); const target = `max(calc(var(--graphkit-resize-target, 1.5rem) * ${1 / viewport.zoom}), calc(var(--bh-space-200) * ${scale}))`;
        for (const button of buttons) { button.style.width = target; button.style.height = target; const glyph = button.querySelector<HTMLElement>('[data-resize-glyph]'); if (glyph) glyph.style.transform = `scale(${scale})`; }
        yield;
        measured = buttons.map(button => { const computed = doc.defaultView!.getComputedStyle(button); return { button, width: Number.parseFloat(computed.width) || button.offsetWidth || 8, height: Number.parseFloat(computed.height) || button.offsetHeight || 8 }; });
      } else yield;
      const toggle = resizeOnly ? undefined : groupToggles.get(node.id); const header = groupHeaders.get(node.id);
      let inset: { x: number; y: number } | undefined; let width = 0; let height = 0; let besideCard = false;
      if (toggle) {
        inset = toggleInsets.get(node.id); if (!inset) { const style = doc.defaultView!.getComputedStyle(toggle); inset = { x: Number.parseFloat(style.left) || 0, y: Number.parseFloat(style.top) || 0 }; toggleInsets.set(node.id, inset); }
        width = (toggle.offsetWidth || 24) / viewport.zoom; height = (toggle.offsetHeight || 24) / viewport.zoom;
      }
      yield;
      // The header reserves the toggle's size, so its own geometry is read after that write.
      if (toggle && header && header.setToggleSize(width, height) && !inRoutePass) scheduleRoute();
      yield;
      if (toggle && header && header.header.offsetWidth > 0 && header.card.offsetWidth > 0) {
        const gap = Number.parseFloat(doc.defaultView!.getComputedStyle(header.header).columnGap) || 0;
        inset = { x: header.header.offsetLeft + header.card.offsetLeft + header.card.offsetWidth + gap, y: header.header.offsetTop + Math.max(0, (header.header.offsetHeight - height) / 2) }; besideCard = true;
      }
      yield;
      for (const { button, width, height } of measured) {
        const direction = button.dataset.resizeHandle!;
        const x = rect.x + rect.width * (direction.includes('w') ? 0 : direction.includes('e') ? 1 : .5) - width / 2;
        const y = rect.y + rect.height * (direction.includes('n') ? 0 : direction.includes('s') ? 1 : .5) - height / 2;
        ensureClip(node, direction, button, controls!, { ownerId: node.id, kind: 'resize', bounds: { x, y, width, height }, origin, zIndex: 3 });
      }
      const lines = resizeLines.get(node.id); const nodeElement = elements.get(node.id);
      if (lines && nodeElement) {
        // Extend the target outwards so node content and connection handles
        // remain above it. The observed probe follows theme and pointer media.
        const thickness = (targetSize ?? resizeTargetScreenSize()) / viewport.zoom;
        const hairline = 1 / viewport.zoom;
        for (const [direction, line] of lines) {
          if (line.hidden) continue;
          const horizontal = direction === 'n' || direction === 's';
          const bounds = horizontal
            ? { x: rect.x, y: rect.y + (direction === 's' ? rect.height - hairline : -thickness + hairline), width: rect.width, height: thickness }
            : { x: rect.x + (direction === 'e' ? rect.width - hairline : -thickness + hairline), y: rect.y, width: thickness, height: rect.height };
          ensureClip(node, `line-${direction}`, line as HTMLButtonElement, nodeElement, { ownerId: node.id, kind: 'resize', bounds, origin, zIndex: -1 });
        }
      }
      if (toggle && inset) {
        if (besideCard) {
          if (!clippedControls.has(controlKey(node.id, 'group'))) { toggle.style.left = `${inset.x}px`; toggle.style.top = `${inset.y}px`; } else { toggle.style.left = '0'; toggle.style.top = '0'; } toggleInsets.set(node.id, inset);
        }
        const parent = clippedControls.has(controlKey(node.id, 'group')) ? toggle.closest<HTMLElement>('[data-workflow-control-owner]')! : toggle.parentElement!;
        ensureClip(node, 'group', toggle, parent, { ownerId: node.id, kind: 'group-toggle', bounds: { x: rect.x + inset.x, y: rect.y + inset.y, width, height }, origin, zIndex: 4 });
        toggle.style.transformOrigin = 'top left'; toggle.style.transform = `scale(${1 / viewport.zoom})`;
      }
    }
    const syncNodeControls = (list: readonly WorkflowCanvasNode[], resizeOnly = false, targetSize?: number) => { for (let open = list.map(node => nodeControlSteps(node, resizeOnly, targetSize)); open.length;) open = open.filter(steps => !steps.next().done); };
    const targetSize = resizeControls.size ? resizeTargetScreenSize() : undefined;
    syncNodeControls(visibleNodes, false, targetSize);
    resyncResizeControls = () => { if (!destroyed && resizeControls.size) { const size = resizeTargetScreenSize(); syncNodeControls([...resizeControls.keys()].flatMap(id => nodes.get(id) ?? []), true, size); } };
    edgeStackingLevels = new Map(stack.edges); nodeStackingLevels = new Map(stack.nodes);
    const projection = createWorkflowStackingProjection(stack, [...hostOverlays].flatMap(overlay => overlay.getStackingLevels()));
    resizeStackingRanks = new Map([...stack.nodes.keys()].map(id => [id, projection.nodeRank(id)!]));
    const parentsWithVisibleChildren = new Set(visibleNodes.flatMap(node => node.parentId && visibleIds.has(node.parentId) && !invalidParents.has(node.id) ? [node.parentId] : []));
    groupStackingRanks = new Map([...stack.nodes.keys()].map(id => [id, parentsWithVisibleChildren.has(id) ? 2147483646 : projection.nodeRank(id)!]));
    for (const overlay of hostOverlays) overlay.applyStackingRanks(projection.ranks);
    const syncStackedNode = (id: string) => { const rank = projection.nodeRank(id)!; const element = elements.get(id); if (element) element.style.zIndex = String(rank); const jump = jumpControls.get(id); if (jump) jump.host.style.zIndex = String(rank); const control = resizeControls.get(id); const wrapper = control?.closest<HTMLElement>('[data-workflow-control-owner]'); if (wrapper) wrapper.style.zIndex = String(rank); const toggle = groupToggles.get(id); const groupWrapper = toggle?.closest<HTMLElement>('[data-workflow-control-owner]'); if (groupWrapper) groupWrapper.style.zIndex = String(groupStackingRank(id)); };
    for (const [id] of stack.nodes) syncStackedNode(id);
    const used = new Set<number>();
    const currentIds = new Set<string>();
    const syncStackedEdge = (edge: WorkflowCanvasEdge) => {
      const rank = projection.edgeRank(edge.id)!; used.add(rank); currentIds.add(edge.id);
      let layer = edgeLayers.get(rank);
      if (!layer) { layer = doc.createElementNS(svgNamespace, 'svg'); layer.dataset.workflowEdgeLayer = String(rank); layer.setAttribute('role', 'group'); layer.setAttribute('aria-label', composition.labels.connections); Object.assign(layer.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none', zIndex: String(rank) }); scene.append(layer); edgeLayers.set(rank, layer); }
      let group = edgeGroups.get(edge.id);
      if (!group) { group = doc.createElementNS(svgNamespace, 'g'); edgeGroups.set(edge.id, group); }
      syncHostAttributes('edge', edge.id, group, edge.domAttributes);
      const hit = edgeHitPaths.get(edge.id); const labelledby = edgeHostAttributes.get(edge.id)?.get('aria-labelledby');
      if (labelledby === undefined) hit?.removeAttribute('aria-labelledby'); else hit?.setAttribute('aria-labelledby', labelledby);
      const active = workflowCanvasActiveElement(root);
      const focused = active && group.contains(active) ? active as SVGElement : null;
      if (group.parentNode !== layer) {
        layer.append(group);
        const current = workflowCanvasActiveElement(root);
        if (focused?.isConnected && (current === focused || (!current && doc.activeElement === doc.body) || (current === doc.body && current === doc.activeElement))) focused.focus({ preventScroll: true });
      }
      const reconnect = reconnectControls.get(edge.id);
      const children = [edgeFocusPaths.get(edge.id), paths.get(edge.id), edgeHitPaths.get(edge.id), customEdges.get(edge.id)?.container, edgeLabelBackgrounds.get(edge.id), edgeLabels.get(edge.id), customEdgeLabels.get(edge.id)?.container, failureMarks.get(edge.id), reconnect?.source, reconnect?.target, ...(edgeControlElements.get(edge.id) ?? [])];
      for (const child of children) if (child && child.parentNode !== group) group.append(child);
      const label = edgeLabels.get(edge.id); const bg = edgeLabelBackgrounds.get(edge.id); if (label && bg && bg.nextSibling !== label) group.insertBefore(bg, label);
    };
    for (const edge of visibleEdges) syncStackedEdge(edge);
    for (const [id, group] of edgeGroups) if (!currentIds.has(id)) { syncHostAttributes('edge', id, group); edgeHostAttributes.delete(id); edgeHostListeners.delete(id); group.remove(); edgeGroups.delete(id); }
    for (const [rank, layer] of edgeLayers) if (!used.has(rank)) { layer.remove(); edgeLayers.delete(rank); }
    if (capture) {
      const snapshotNodes = new Map(visibleNodes.map(node => [node.id, node]));
      const snapshotEdges = new Map(visibleEdges.map(edge => [edge.id, edge]));
      const current = () => !destroyed && graphRevision === revision && stackingGeneration === generation && !stackingDirty;
      result = {
        mountNode(id) { const node = snapshotNodes.get(id); if (!current() || !node) return false; syncNodeControls([node]); syncStackedNode(id); return current(); },
        mountEdge(id) { const edge = snapshotEdges.get(id); if (!current() || !edge) return false; syncStackedEdge(edge); return current(); },
      };
    }
    } while (stackingDirty); return result; } finally { stackingSyncing = false; }
  };
  updateEdgeFocusZoom = () => {
    const setChangedAttribute = (element: Element, name: string, value: string) => { if (element.getAttribute(name) !== value) element.setAttribute(name, value); };
    for (const [id, focusPath] of edgeFocusPaths) {
      const mask = edgeFocusMasks.get(id); if (!mask) continue;
      const width = focusPath.dataset.semanticWidth ?? '0px'; const focusScale = 2 / viewport.zoom;
      setChangedAttribute(focusPath, 'stroke-width', `calc(${width} + ${focusScale} * (var(--bh-state-focus-offset, 2px) + var(--graphkit-contrast-focus-width, var(--bh-border-width-focused, 2px))))`);
      setChangedAttribute(mask.cutout, 'stroke-width', `calc(${width} + ${focusScale} * var(--bh-state-focus-offset, 2px))`);
      const geometry = currentRoutes.get(id)?.geometry; let points = geometry ? [geometry.start, ...geometry.segments.flatMap(segment => segment.type === 'L' ? [segment.to] : segment.type === 'Q' ? [segment.control, segment.to] : [segment.control1, segment.control2, segment.to])] : [];
      if (edgeInteractionPaths.has(id)) {
        try { const box = focusPath.getBBox(); points = [{ x: box.x, y: box.y }, { x: box.x + box.width, y: box.y + box.height }]; }
        catch { points = []; }
      }
      const strokeWidth = Number.parseFloat(doc.defaultView?.getComputedStyle(focusPath).strokeWidth ?? '');
      const pad = strokeWidth > 0 && Number.isFinite(strokeWidth) ? strokeWidth + 1 : 0;
      if (points.length && pad > 0) {
        let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
        for (const point of points) { left = Math.min(left, point.x); top = Math.min(top, point.y); right = Math.max(right, point.x); bottom = Math.max(bottom, point.y); }
        const x = left - pad; const y = top - pad; const boundsWidth = right - x + pad; const boundsHeight = bottom - y + pad;
        if ([x, y, boundsWidth, boundsHeight].every(Number.isFinite)) {
          for (const element of [mask.mask, mask.white]) { setChangedAttribute(element, 'x', String(x)); setChangedAttribute(element, 'y', String(y)); setChangedAttribute(element, 'width', String(boundsWidth)); setChangedAttribute(element, 'height', String(boundsHeight)); }
          setChangedAttribute(focusPath, 'mask', `url(#${mask.mask.id})`); continue;
        }
      }
      if (focusPath.hasAttribute('mask')) focusPath.removeAttribute('mask');
    }
  };
  const applyCustomTraceOpacity = (custom: SVGElement, dimmed: boolean) => {
    const previous = customEdgeOpacity.get(custom); const value = custom.style.getPropertyValue('opacity'); const priority = custom.style.getPropertyPriority('opacity');
    const unchanged = previous && value === previous.applied && priority === previous.appliedPriority;
    const base = unchanged ? previous.base : value; const basePriority = unchanged ? previous.basePriority : priority;
    const applied = dimmed ? '0.2' : base; const appliedPriority = dimmed ? 'important' : basePriority;
    if (applied) custom.style.setProperty('opacity', applied, appliedPriority); else custom.style.removeProperty('opacity');
    customEdgeOpacity.set(custom, { base, basePriority, applied, appliedPriority });
  };
  let traceRenderGeneration = 0;
  let explicitTraceClearGeneration = 0;
  const prepareTraceRender = (hoverOnly = false) => {
    const generation = ++traceRenderGeneration;
    if (progressivePending && !progressiveInternal) fallbackProgressive();
    const restoreNodes = !hoverOnly || !!activeTrace;
    if ((restoreNodes && culledElements.ids().length) || culledEdges.ids().length) { if (restoreNodes) culledElements.restoreAll(); culledEdges.restoreAll(); invalidateCulling(); }
    if (activeTrace) lastTraceOptions = { ...activeTrace.options };
    updateEdgeAnimationControl();
    const trace = activeTrace ? traceCanvas(visibleNodes, visibleEdges, activeTrace.id, activeTrace.options) : null;
    const edgesById = new Map(visibleEdges.map(edge => [edge.id, edge]));
    const hoverKept = new Set<string>();
    if (trace && hoveredNode !== null) {
      hoverKept.add(hoveredNode);
      for (const edge of visibleIncidentEdges(hoveredNode)) hoverKept.add(edge.source === hoveredNode ? edge.target : edge.source);
    }
    if (activeTrace && !trace && !drawnNodeIds.has(activeTrace.id)) activeTrace = undefined;
    const renderNodeTrace = (id: string, element: HTMLElement) => {
      const previous = nodeTraceOpacity.get(element);
      const current = element.style.getPropertyValue('opacity'); const priority = element.style.getPropertyPriority('opacity');
      const owned = !!previous && current === previous.applied && priority === previous.appliedPriority;
      const base = owned ? previous.base : current; const basePriority = owned ? previous.priority : priority;
      const restoreOpacity = () => { if (owned) { element.style.removeProperty('opacity'); if (base) element.style.setProperty('opacity', base, basePriority); } nodeTraceOpacity.delete(element); };
      if (!trace) { delete element.dataset.traced; restoreOpacity(); const description = nodeHostAttributes.get(id)?.get('aria-description'); if (description === undefined) element.removeAttribute('aria-description'); else element.setAttribute('aria-description', description); return; }
      const included = trace.nodes.has(id);
      element.dataset.traced = String(included);
      element.setAttribute('aria-description', included ? canvasTexts.accessibility?.traceIncluded ?? 'Included in trace' : canvasTexts.accessibility?.traceOutside ?? 'Outside trace');
      if (included || hoverKept.has(id)) restoreOpacity(); else {
        element.style.opacity = '0.35';
        nodeTraceOpacity.set(element, { base, priority: basePriority, applied: element.style.getPropertyValue('opacity'), appliedPriority: element.style.getPropertyPriority('opacity') });
      }
    };
    const renderEdgeTrace = (id: string, path: SVGPathElement, marks: string[]) => {
      const edge = edgesById.get(id); if (!edge) return;
      for (const key of appliedEdgeStyle.get(id) ?? []) path.style.removeProperty(key);
      for (const key of ['stroke', 'stroke-width', 'stroke-dasharray', 'opacity', '--graphkit-internal-animated-tone-dash']) path.style.removeProperty(key);
      const applied: string[] = [];
      for (const [property, value] of Object.entries(edge.style ?? {})) {
        if (value === undefined || value === null || (typeof value !== 'string' && typeof value !== 'number')) continue;
        const key = property.startsWith('--') ? property : property.replace(/[A-Z]/g, letter => `-${letter.toLowerCase()}`);
        path.style.setProperty(key, String(value)); applied.push(key);
      }
      appliedEdgeStyle.set(id, applied);
      if (edge.animated || edge.style?.animation || edge.style?.animationName || edge.style?.['animation-name']) path.dataset.workflowAnimated = 'true'; else delete path.dataset.workflowAnimated;
      const focused = workflowCanvasActiveElement(root) === edgeHitPaths.get(id);
      const included = trace ? trace.edges.has(id) : undefined;
      const emphasized = previewed ?? hoveredNode;
      const active = emphasized !== null && emphasized !== undefined && (edge.source === emphasized || edge.target === emphasized);
      const dimmed = trace ? !(included || active || edge.selected) : emphasized != null && !active;
      const semantics = normalizeWorkflowEdgeSemantics({ ...edge, active: active || edge.active, traced: included === true, dimmed });
      path.dataset.workflowForcedEdge = edge.selected ? 'selected' : 'normal';
      const presentation = resolveWorkflowEdgePresentation(semantics, options.edgePresentation);
      if (semantics.execution) path.dataset.execution = semantics.execution; else delete path.dataset.execution;
      const obstacle = path.getAttribute('data-route-clear') === 'false' && !!(edge.controlPoints?.length || edgeEdit?.edgeId === id);
      const protectedState = obstacle || !!(semantics.selected || semantics.active || semantics.traced || semantics.failure || semantics.execution);
      const requestedStroke = edge.style?.stroke;
      const stroke = obstacle ? 'var(--bh-color-text-danger)' : !protectedState && typeof requestedStroke === 'string' ? requestedStroke : presentation.stroke;
      if (protectedState) { path.style.stroke = stroke; path.style.strokeWidth = presentation.cssWidth ?? String(presentation.width); path.style.strokeDasharray = path.dataset.workflowAnimated === 'true' && presentation.cssAnimatedDash ? presentation.cssAnimatedDash : presentation.cssDash ?? (presentation.dash === 'none' ? '' : presentation.dash); }
      if (presentation.dash === 'none') delete path.dataset.workflowSemanticDash; else path.dataset.workflowSemanticDash = 'true';
      if (presentation.cssAnimatedDash) { path.dataset.workflowToneAnimation = 'true'; if (!path.style.getPropertyValue('--graphkit-internal-animated-tone-dash')) path.style.setProperty('--graphkit-internal-animated-tone-dash', presentation.cssAnimatedDash); } else delete path.dataset.workflowToneAnimation;
      let focusPath = edgeFocusPaths.get(id);
      if (focused && !focusPath) {
        focusPath = doc.createElementNS(svgNamespace, 'path'); focusPath.dataset.edgeFocus = id;
        focusPath.setAttribute('aria-hidden', 'true'); focusPath.setAttribute('fill', 'none'); focusPath.setAttribute('stroke', 'var(--bh-color-border-focus)');
        focusPath.style.pointerEvents = 'none';
        const mask = doc.createElementNS(svgNamespace, 'mask'); mask.dataset.edgeFocusMask = id; mask.id = `${markerId}-focus-${++edgeFocusSerial}`;
        mask.setAttribute('maskUnits', 'userSpaceOnUse'); mask.style.maskType = 'luminance';
        const white = doc.createElementNS(svgNamespace, 'rect'); white.setAttribute('fill', 'white');
        const cutout = doc.createElementNS(svgNamespace, 'path'); cutout.setAttribute('fill', 'none'); cutout.setAttribute('stroke', 'black'); mask.append(white, cutout);
        path.parentNode?.insertBefore(mask, path); path.parentNode?.insertBefore(focusPath, path);
        edgeFocusPaths.set(id, focusPath); edgeFocusMasks.set(id, { mask, white, cutout });
      } else if (!focused && focusPath) { focusPath.remove(); edgeFocusPaths.delete(id); edgeFocusMasks.get(id)?.mask.remove(); edgeFocusMasks.delete(id); focusPath = undefined; }
      if (focusPath) {
        const d = edgeHitPaths.get(id)?.getAttribute('d') ?? path.getAttribute('d') ?? ''; focusPath.setAttribute('d', d); focusPath.dataset.semanticWidth = presentation.cssWidth ?? `${presentation.width}px`;
        focusPath.style.display = edgeHitPaths.get(id)?.style.display ?? '';
        edgeFocusMasks.get(id)!.cutout.setAttribute('d', d); updateEdgeFocusZoom();
      }
      const markers = markersFor(id); const end = markers.end.querySelector('path')!;
      markers.start.dataset.workflowForcedMarker = markers.end.dataset.workflowForcedMarker = edge.selected ? 'selected' : 'normal';
      const markerStroke = defaultMarkerColor && !obstacle && !semantics.selected && !semantics.active && !semantics.traced && !semantics.failure && !semantics.execution && !semantics.tone ? defaultMarkerColor : stroke;
      const start = markers.start.querySelector('path')!;
      const configure = (element: SVGMarkerElement, shape: SVGPathElement, descriptor: WorkflowEdgeMarker | string | null | undefined, fallback: 'open' | 'closed' | 'diamond', suffix: 'start' | 'end') => {
        if (typeof descriptor === 'string') {
          const resolved = resolveWorkflowMarker(descriptor);
          if (resolved.kind === 'reference') path.setAttribute(`marker-${suffix}`, resolved.cssUrl); else path.removeAttribute(`marker-${suffix}`);
          return;
        }
        const kind = descriptor?.type === 'arrow' ? 'open' : descriptor?.type === 'arrowclosed' ? 'closed' : fallback;
        const normalized = descriptor ? resolveWorkflowMarker(descriptor) : undefined;
        const builtin = normalized?.kind === 'builtin' ? normalized : undefined;
        const color = builtin?.color ?? markerStroke;
        if (builtin) { defaultSizedMarkers.delete(element); element.setAttribute('markerWidth', String(builtin.width)); element.setAttribute('markerHeight', String(builtin.height)); element.setAttribute('markerUnits', builtin.markerUnits); }
        else applyDefaultMarkerSize(element);
        element.setAttribute('orient', builtin?.orient ?? 'auto');
        shape.setAttribute('stroke-width', String(builtin?.strokeWidth ?? 1));
        markerGeometry(element, shape, suffix, kind, !!builtin);
        shape.setAttribute('fill', kind === 'closed' ? color : 'none'); shape.setAttribute('stroke', color);
        if (descriptor === null || (suffix === 'start' && descriptor === undefined && !presentation.startMarker)) path.removeAttribute(`marker-${suffix}`);
        else path.setAttribute(`marker-${suffix}`, `url(#${element.id})`);
      };
      configure(markers.end, end, edge.markerEnd, presentation.endMarker, 'end');
      configure(markers.start, start, edge.markerStart, 'diamond', 'start');
      path.setAttribute('stroke', stroke); path.setAttribute('stroke-width', presentation.cssWidth ?? String(presentation.width));
      if (presentation.dash === 'none' && !presentation.cssDash) path.removeAttribute('stroke-dasharray'); else path.setAttribute('stroke-dasharray', presentation.cssDash ?? presentation.dash);
      if (presentation.opacity !== 1 || (protectedState && edge.style?.opacity != null)) path.style.opacity = String(presentation.opacity); else if (edge.style?.opacity == null) path.style.opacity = '';
      const namingGraphRevision = graphRevision; const namingTextRevision = accessibilityTextRevision;
      const edgeName = edge.ariaLabel === null ? null : edge.ariaLabel ?? (options.edgePresentation?.name ? presentation.accessibleName : canvasTexts.accessibility?.edgeName?.(snapshotWorkflowEventData(edge), presentation.accessibleName) ?? presentation.accessibleName);
      if (destroyed || graphRevision !== namingGraphRevision || accessibilityTextRevision !== namingTextRevision) return;
      if (edgeName === null) { edgeHitPaths.get(id)?.removeAttribute('aria-label'); path.removeAttribute('aria-label'); }
      else {
        const accessibleEdgeName = `${edgeName}${obstacle ? `: ${canvasTexts.edgeGeometry?.intersectsObstacle ?? 'intersects an obstacle'}` : ''}`;
        edgeHitPaths.get(id)?.setAttribute('aria-label', accessibleEdgeName); path.setAttribute('aria-label', accessibleEdgeName);
      }
      let failureMark = failureMarks.get(id);
      if (presentation.failureMark && !failureMark) {
        failureMark = doc.createElementNS(svgNamespace, 'g'); failureMark.dataset.edgeFailure = id; failureMark.setAttribute('aria-hidden', 'true'); failureMark.setAttribute('fill', 'none'); failureMark.setAttribute('stroke', 'var(--graphkit-edge-failure-icon, var(--bh-color-icon-danger))'); failureMark.setAttribute('stroke-width', '2'); failureMark.setAttribute('stroke-linecap', 'round'); failureMark.setAttribute('stroke-linejoin', 'round'); failureMark.style.pointerEvents = 'none';
        const circle = doc.createElementNS(svgNamespace, 'circle'); circle.setAttribute('cx', '12'); circle.setAttribute('cy', '12'); circle.setAttribute('r', '10'); circle.setAttribute('fill', 'var(--graphkit-label-bg, var(--bh-diagram-edge-label-bg))');
        const cross = doc.createElementNS(svgNamespace, 'path'); cross.setAttribute('d', 'M15 9 9 15 M9 9 15 15'); failureMark.append(circle, cross);
        failureMarks.set(id, failureMark); (edgeGroups.get(id) ?? svg).append(failureMark);
      }
      if (!presentation.failureMark && failureMark) { failureMark.remove(); failureMarks.delete(id); failureMark = undefined; }
      if (failureMark) { marks.push(id); failureMark.style.opacity = dimmed ? '0.18' : ''; }
      const label = edgeLabels.get(id);
      const custom = customEdges.get(id)?.container;
      const customLabel = customEdgeLabels.get(id)?.container;
      const labelBackground = edgeLabelBackgrounds.get(id);
      const semanticOpacity = presentation.opacity === 1 ? undefined : String(presentation.opacity);
      if (label) label.style.opacity = semanticOpacity ?? String(edge.labelStyle?.opacity ?? '');
      if (labelBackground) labelBackground.style.opacity = semanticOpacity ?? String(edge.labelBgStyle?.opacity ?? '');
      if (customLabel) {
        const previous = customLabelOpacity.get(customLabel);
        const base = !previous || customLabel.style.opacity !== previous.applied ? customLabel.style.opacity : previous.base;
        const applied = semanticOpacity ?? base; customLabel.style.opacity = applied;
        customLabelOpacity.set(customLabel, { base, applied });
      }
      if (custom) applyCustomTraceOpacity(custom, !!trace && !included);
      if (!trace) { delete path.dataset.traced; if (custom) { delete custom.dataset.traced; custom.removeAttribute('aria-description'); } }
      else { path.dataset.traced = String(included); if (custom) { custom.dataset.traced = String(included); custom.setAttribute('aria-description', included ? canvasTexts.accessibility?.traceIncluded ?? 'Included in trace' : canvasTexts.accessibility?.traceOutside ?? 'Outside trace'); } }
      const renderer = customEdges.get(id); const route = currentRoutes.get(id);
      if (renderer && custom === renderer.container && !renderer.handle.failed && route && generation === traceRenderGeneration && !destroyed) {
        const context = edgeRendererContext(edge, renderer.type, renderer.container, route, () => trace?.edges ?? null);
        const previous = rendererEdgePresentation.get(renderer.handle);
        if (!previous || !equivalentSelection(previous.semantics, context.edgeSemantics) || !equivalentSelection(previous.presentation, context.edgePresentation)) {
          updateRenderer(renderer.handle, context);
          if (!destroyed && generation === traceRenderGeneration && customEdges.get(id) === renderer) applyCustomTraceOpacity(renderer.container, !!trace && !included);
        }
      }
    };
    const finishTraceRender = () => {
      const tracedJumps = trace ? new Set([...jumpIds].filter(id => trace.edges.has(id))) : new Set<string>();
      const traceChanged = !lastJumpTrace || tracedJumps.size !== lastJumpTrace.size || [...tracedJumps].some(id => !lastJumpTrace!.has(id));
      const emphasis = previewed ?? hoveredNode ?? null;
      if (jumpControls.size && traceChanged) {
        lastJumpTrace = tracedJumps; lastJumpEmphasis = emphasis;
        const semanticEdges = visibleEdges.map(edge => ({ ...edge, traced: trace?.edges.has(edge.id) === true }));
        const groups = groupJumpLinks(semanticEdges, jumpIds);
        for (const item of jumpControls.values()) { item.options = { ...item.options, edges: semanticEdges, groups, jumps: jumpIds, emphasizedNode: emphasis }; item.controls.update(item.options); if (destroyed || generation !== traceRenderGeneration) return trace; }
      } else if (jumpControls.size && lastJumpEmphasis !== emphasis) {
        const previous = lastJumpEmphasis; lastJumpEmphasis = emphasis;
        const affected = new Map<string, { id: string; source: string; target: string }>();
        for (const node of [previous, emphasis]) if (node !== null) for (const edge of jumpEdgesByNode.get(node) ?? []) affected.set(edge.id, edge);
        for (const edge of affected.values()) {
          const active = emphasis !== null && (edge.source === emphasis || edge.target === emphasis);
          const sourceControl = jumpControls.get(edge.source);
          if (sourceControl) { sourceControl.options = { ...sourceControl.options, emphasizedNode: emphasis }; sourceControl.controls.setEdgeActive?.(edge.id, active); }
          if (destroyed || generation !== traceRenderGeneration) return trace;
          const targetControl = edge.target !== edge.source ? jumpControls.get(edge.target) : undefined;
          if (targetControl) { targetControl.options = { ...targetControl.options, emphasizedNode: emphasis }; targetControl.controls.setEdgeActive?.(edge.id, active); }
          if (destroyed || generation !== traceRenderGeneration) return trace;
        }
      }
      updateJumpVisibility();
      updateOverview();
      updateLegend();
      updateTraceControl(trace);
      return trace;
    };
    const renderEdgeTraces = (entries: Iterable<readonly [string, SVGPathElement]>, current: () => boolean) => {
      const marks: string[] = [];
      try { for (const [id, path] of entries) { if (!current()) return; renderEdgeTrace(id, path, marks); } }
      finally { if (!destroyed) positionFailureMarks(marks); }
    };
    return { renderNodeTrace, renderEdgeTraces, finishTraceRender, isCurrent: () => generation === traceRenderGeneration };
  };
  const renderTrace = (hoverOnly = false) => {
    const revision = graphRevision; const textRevision = accessibilityTextRevision;
    const render = prepareTraceRender(hoverOnly);
    const current = () => !destroyed && revision === graphRevision && textRevision === accessibilityTextRevision && render.isCurrent();
    for (const [id, element] of elements) { if (!current()) return null; render.renderNodeTrace(id, element); }
    render.renderEdgeTraces(paths, current);
    return current() ? render.finishTraceRender() : null;
  };
  const pinSelectedTrace = (id: string) => {
    if (!(options.traceOnSelect ?? true) || destroyed || !nodes.get(id)?.selected || !elements.has(id)) return;
    activeTrace = { id, options: { ...lastTraceOptions } }; renderTrace();
  };
  let pendingRoute: number | undefined;
  let scheduledRouteFailure: unknown; let scheduledRouteFailureVersion = 0;
  const pendingExportFrames = new Set<(reason: unknown) => void>();
  const pendingExportControllers = new Set<AbortController>();
  const cancelRoute = () => {
    if (pendingRoute !== undefined) doc.defaultView?.cancelAnimationFrame(pendingRoute);
    pendingRoute = undefined;
  };
  const scheduleRoute = () => {
    if (pendingRoute !== undefined) return;
    const view = doc.defaultView;
    if (!view || typeof view.requestAnimationFrame !== 'function') { renderEdges(); return; }
    pendingRoute = view.requestAnimationFrame(() => {
      pendingRoute = undefined; if (destroyed) return;
      let failure: { error: unknown } | undefined;
      inRoutePass = true;
      try { renderEdges(); } catch (error) { scheduledRouteFailure = error; scheduledRouteFailureVersion++; failure = { error }; } finally { inRoutePass = false; }
      // Route-frame end: the DOM, routes, toggle reserves and viewport are consistent when no route is pending (decision 5).
      for (const waiter of [...routeFrameEndWaiters]) waiter(failure);
      if (failure) throw failure.error;
    });
  };
  const includeVisualBounds = (bounds: { left: number; top: number; right: number; bottom: number }, includeHostOverlays = false) => {
    const sceneRect = scene.getBoundingClientRect();
    const include = (element: Element) => {
      const rect = element.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      bounds.left = Math.min(bounds.left, (rect.left - sceneRect.left) / viewport.zoom);
      bounds.top = Math.min(bounds.top, (rect.top - sceneRect.top) / viewport.zoom);
      bounds.right = Math.max(bounds.right, (rect.right - sceneRect.left) / viewport.zoom);
      bounds.bottom = Math.max(bounds.bottom, (rect.bottom - sceneRect.top) / viewport.zoom);
    };
    for (const element of elements.values()) for (const visual of [element, ...element.querySelectorAll('*')]) include(visual);
    if (includeHostOverlays) for (const overlay of hostOverlays) for (const element of overlay.getVisibleElements()) for (const visual of [element, ...element.querySelectorAll('*')]) include(visual);
    for (const { host } of jumpControls.values()) for (const visual of [host, ...host.querySelectorAll('*')]) include(visual);
    // Reveal every hidden piece, read all bounds, then restore: one browser layout for any number of edges.
    const hidden: { element: HTMLElement | SVGElement; display: string }[] = [];
    const reveal = (element: HTMLElement | SVGElement) => { if (element.style.display) { hidden.push({ element, display: element.style.display }); element.style.display = ''; } };
    try {
      const containers = [...customEdges, ...customEdgeLabels].filter(([id]) => !unresolvedHandleEdges.has(id)).map(([, { container }]) => container);
      const pieces = [...edgeLabels.values(), ...[...edgeLabels.keys()].flatMap(id => edgeLabelBackgrounds.get(id) ?? []), ...failureMarks.values()];
      for (const element of [...containers, ...pieces]) reveal(element);
      positionFailureMarks(edgeLabels.keys());
      for (const container of containers) for (const visual of [container, ...container.querySelectorAll('*')]) include(visual);
      for (const piece of pieces) include(piece);
    } finally { for (const { element, display } of hidden) element.style.display = display; }
    return bounds;
  };
  const includeVisibleExportBounds = (bounds: { left: number; top: number; right: number; bottom: number }) => {
    const origin = scene.getBoundingClientRect();
    const include = (element: Element) => { const rect = element.getBoundingClientRect(); if (!(rect.width > 0 && rect.height > 0)) return; bounds.left = Math.min(bounds.left, (rect.left - origin.left) / viewport.zoom); bounds.top = Math.min(bounds.top, (rect.top - origin.top) / viewport.zoom); bounds.right = Math.max(bounds.right, (rect.right - origin.left) / viewport.zoom); bounds.bottom = Math.max(bounds.bottom, (rect.bottom - origin.top) / viewport.zoom); };
    // Built-in group headers have zoom-dependent spacer geometry. Their clone is
    // measured after normalization, so including the live descendants here would
    // permanently inflate the export bounds at small zoom levels.
    const includeTree = (element: Element) => { include(element); for (const child of element.querySelectorAll('*')) if (!child.closest('[data-workflow-group-header]')) include(child); };
    for (const element of elements.values()) includeTree(element);
    for (const overlay of hostOverlays) for (const element of overlay.getVisibleElements()) if (!element.matches('[data-freehand-point-editor], [data-node-rotation-control]') && (visibleNodes.length > 0 || hasWorkflowExportOverlayContent(element))) includeTree(element);
    for (const { host } of jumpControls.values()) includeTree(host);
    for (const { container } of customEdges.values()) includeTree(container);
    for (const { container } of customEdgeLabels.values()) includeTree(container);
    for (const label of edgeLabels.values()) include(label);
    for (const bg of edgeLabelBackgrounds.values()) include(bg);
    for (const mark of failureMarks.values()) include(mark);
    return bounds;
  };
  // Measurements are in viewport pixels and read at the time a fit is applied.
  // A host-provided height, including zero, retains the documented fixed-height policy.
  const navigationClearance = () => {
    const topInset = options.navigation?.topInset ?? 0;
    const override = options.navigation?.traceBarHeight;
    if (override !== undefined) return { topInset, traceBarHeight: override, traceBarMargin: 15, traceBarGap: 8 };
    const bar = traceHost?.querySelector<HTMLElement>('[data-workflow-trace]');
    if (!traceHost || traceHost.hidden || !bar || bar.hidden) return { topInset, traceBarHeight: 0, traceBarMargin: 0, traceBarGap: 0 };
    const style = doc.defaultView!.getComputedStyle(bar);
    if (style.display === 'none' || style.visibility === 'hidden') return { topInset, traceBarHeight: 0, traceBarMargin: 0, traceBarGap: 0 };
    const paneRect = root.getBoundingClientRect(); const barRect = bar.getBoundingClientRect();
    if (!(barRect.width > 0 && barRect.height > 0)) return { topInset, traceBarHeight: 0, traceBarMargin: 0, traceBarGap: 0 };
    const gap = Number.parseFloat(style.rowGap); const bottom = barRect.bottom - paneRect.top;
    const clearance = Number.isFinite(bottom) ? Math.max(0, bottom + (Number.isFinite(gap) ? Math.max(0, gap) : 0) - topInset) : 0;
    return { topInset, traceBarHeight: clearance, traceBarMargin: 0, traceBarGap: 0 };
  };
  // During a drag, host CSS can make dimensions depend on the applied left/top.
  // For a restored node with ordinary absolute positioning, fit the rendered
  // position rather than a recomputed origin position that may have no CSS fixed point.
  function fitNodeRect(node: WorkflowCanvasNode, rect: { x: number; y: number; width: number; height: number }) {
    if (!drag || !restoredNodeSizes.has(node.id)) return rect;
    const element = elements.get(node.id);
    if (!element?.isConnected || element.parentElement !== scene) return rect;
    const style = doc.defaultView!.getComputedStyle(element);
    if (style.position !== 'absolute' || (style.transform && style.transform !== 'none') || (style.translate && style.translate !== 'none') || (style.rotate && style.rotate !== 'none') || (style.scale && style.scale !== 'none') || (style.zoom && style.zoom !== '1' && style.zoom !== 'normal')) return rect;
    const pixels = (value: string) => /^-?(?:\d+\.?\d*|\.\d+)px$/.test(value) ? Number.parseFloat(value) : NaN;
    const x = pixels(style.left); const y = pixels(style.top);
    return Number.isFinite(x) && Number.isFinite(y) ? { ...rect, x, y } : rect;
  }
  const fitTransform = (): WorkflowViewport | undefined => {
    if (restoredNodeSizes.size) refreshPreviewPositions();
    // Like the source navigation, an unrendered root (display:none, hidden, content-visibility:hidden) has no size to fit;
    // Chromium still reports a stale client size inside content-visibility:hidden.
    let rendered = true; try { rendered = typeof root.checkVisibility !== 'function' || root.checkVisibility(); } catch { /* unresolved: use the client size */ }
    if (!rendered) return undefined;
    const width = root.clientWidth;
    const height = root.clientHeight;
    if (!width || !height || !visibleNodes.length) return undefined;
    let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
    const fallbackWidth = defaultWidth();
    for (const node of visibleNodes) {
      const box = size(node, fallbackWidth);
      const position = dragPosition(node); const rect = fitNodeRect(node, { x: position.x, y: position.y, ...box });
      left = Math.min(left, rect.x); top = Math.min(top, rect.y);
      right = Math.max(right, rect.x + rect.width); bottom = Math.max(bottom, rect.y + rect.height);
    }
    if (edgeBounds) {
      left = Math.min(left, edgeBounds.left); top = Math.min(top, edgeBounds.top);
      right = Math.max(right, edgeBounds.right); bottom = Math.max(bottom, edgeBounds.bottom);
    }
    ({ left, top, right, bottom } = includeVisualBounds({ left, top, right, bottom }));
    const clearance = navigationClearance();
    if (clearance.topInset || clearance.traceBarHeight) {
      const plan = planWorkflowViewportFit({ left, top, right, bottom }, { width, height }, clearance);
      if (!plan) return undefined;
      if (hasZoomPolicy) {
        const zoom = Math.max(minimumZoom, Math.min(maximumZoom, plan.zoom));
        return { x: plan.padding.left + (width - plan.padding.left - plan.padding.right) / 2 - (left / 2 + right / 2) * zoom, y: plan.padding.top + (height - plan.padding.top - plan.padding.bottom) / 2 - (top / 2 + bottom / 2) * zoom, zoom };
      }
      return { x: plan.x, y: plan.y, zoom: plan.zoom };
    }
    // Halving before subtraction avoids overflowing a finite graph span.
    const halfWidth = Math.max(0.5, right / 2 - left / 2);
    const halfHeight = Math.max(0.5, bottom / 2 - top / 2);
    const fitZoom = Math.min(1, (width / 2 / 1.12) / halfWidth, (height / 2 / 1.12) / halfHeight);
    const zoom = hasZoomPolicy ? Math.max(minimumZoom, Math.min(maximumZoom, fitZoom)) : fitZoom;
    const next = { x: width / 2 - (left / 2 + right / 2) * zoom, y: height / 2 - (top / 2 + bottom / 2) * zoom, zoom };
    if (!Number.isFinite(next.x) || !Number.isFinite(next.y) || !Number.isFinite(zoom) || zoom <= 0) return undefined;
    return next;
  };
  const fitOptionsTransform = (settings: WorkflowCanvasFitViewOptions): WorkflowViewport | undefined => {
      if (!settings || typeof settings !== 'object' || (settings.includeHiddenNodes !== undefined && typeof settings.includeHiddenNodes !== 'boolean') || (settings.includeComputedEdgeRoutes !== undefined && typeof settings.includeComputedEdgeRoutes !== 'boolean') || (settings.nodes !== undefined && (!Array.isArray(settings.nodes) || settings.nodes.some(node => !node || typeof node.id !== 'string' || !node.id)))) throw new TypeError('Invalid fit view options.');
      if (restoredNodeSizes.size) refreshPreviewPositions();
      const minZoom = settings.minZoom ?? minimumZoom; const maxZoom = settings.maxZoom ?? maximumZoom;
      if (!Number.isFinite(minZoom) || !Number.isFinite(maxZoom) || minZoom <= 0 || maxZoom < minZoom) throw new TypeError('Invalid fit zoom bounds.');
      const ids = settings.nodes?.length ? new Set(settings.nodes.map(node => node.id)) : undefined;
      const candidates = settings.includeHiddenNodes ? graph.nodes : visibleNodes;
      const selected = candidates.filter(node => (!ids || ids.has(node.id)) && absoluteRects.has(node.id));
      if (!root.clientWidth || !root.clientHeight || !selected.length) return undefined;
      let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
      for (const node of selected) { const rect = fitNodeRect(node, absoluteRects.get(node.id)!); left = Math.min(left, rect.x); top = Math.min(top, rect.y); right = Math.max(right, rect.x + rect.width); bottom = Math.max(bottom, rect.y + rect.height); }
      if (settings.includeComputedEdgeRoutes && edgeBounds) { left = Math.min(left, edgeBounds.left); top = Math.min(top, edgeBounds.top); right = Math.max(right, edgeBounds.right); bottom = Math.max(bottom, edgeBounds.bottom); }
      if (right <= left || bottom <= top) return undefined;
      const effectiveMin = Math.max(minimumZoom, Math.min(maximumZoom, minZoom)); const effectiveMax = Math.max(minimumZoom, Math.min(maximumZoom, maxZoom));
      const clearance = navigationClearance();
      const traceHeight = clearance.traceBarHeight;
      const topClearance = clearance.topInset + (traceHeight > 0 ? clearance.traceBarMargin + traceHeight + clearance.traceBarGap : 0);
      const availableHeight = root.clientHeight - topClearance; if (availableHeight <= 0) return undefined;
      const next = getViewportForBounds({ x: left, y: top, width: right - left, height: bottom - top }, root.clientWidth, availableHeight, effectiveMin, effectiveMax, settings.padding ?? '5%');
      next.y += topClearance;
      return next;
  };
  const fit = (settings?: WorkflowCanvasFitViewOptions) => {
    if (destroyed) throw new Error('Workflow canvas has been destroyed.');
    cancelAsyncFit();
    const next = settings === undefined ? fitTransform() : fitOptionsTransform(settings);
    if (!next) return false;
    initialFitPending = false; viewport = next;
    return renderViewport();
  };
  let pendingAsyncFit: { cancel: () => void; refresh: () => void; join: (settings: WorkflowCanvasFitViewAsyncOptions) => Promise<'committed' | 'proposed' | 'cancelled'> | undefined } | undefined;
  const cancelAsyncFit = () => pendingAsyncFit?.cancel();
  const fitViewAsync = (settings: WorkflowCanvasFitViewAsyncOptions = {}): Promise<'committed' | 'proposed' | 'cancelled'> => {
    if (destroyed) throw new Error('Workflow canvas has been destroyed.');
    const timeoutMs = settings.timeoutMs;
    if (timeoutMs !== undefined && (!Number.isFinite(timeoutMs) || timeoutMs <= 0 || timeoutMs > 2147483647)) throw new TypeError('Invalid fit view timeout.');
    if (settings.signal !== undefined && (!settings.signal || typeof settings.signal.addEventListener !== 'function' || typeof settings.signal.removeEventListener !== 'function')) throw new TypeError('Invalid fit view signal.');
    if ((settings.settle !== undefined && typeof settings.settle !== 'boolean') || (settings.duration !== undefined && (!Number.isFinite(settings.duration) || settings.duration < 0)) || (settings.ease !== undefined && typeof settings.ease !== 'function') || (settings.interpolate !== undefined && typeof settings.interpolate !== 'function' && settings.interpolate !== 'smooth' && settings.interpolate !== 'linear')) throw new TypeError('Invalid viewport transition options.');
    // Validate fit options before replacing an existing request, even if the pane is hidden.
    fitOptionsTransform(settings);
    if (settings.signal?.aborted || drag?.moved || (box && !box.pendingThreshold && (box.currentX !== box.x || box.currentY !== box.y))) return Promise.resolve('cancelled');
    const snapshot = (value: WorkflowCanvasFitViewAsyncOptions) => ({ ...value, nodes: value.nodes?.map(node => ({ id: node.id })), padding: value.padding && typeof value.padding === 'object' ? { ...value.padding } : value.padding });
    const nextSettings = snapshot(settings);
    const joined = pendingAsyncFit?.join(nextSettings); if (joined) return joined;
    cancelAsyncFit();
    let fitSettings: WorkflowCanvasFitViewAsyncOptions = nextSettings;
    initialFitPending = false;
    {
      let settled = false; let transitioning = false; let queued = false;
      let resize: ResizeObserver | undefined; let fitMutation: MutationObserver | undefined; let fitIntersection: IntersectionObserver | undefined; let offFitResize: (() => void) | undefined; let offFitEvents: (() => void) | undefined; let offGraph: (() => void) | undefined; let offViewport: (() => void) | undefined;
      let settleFrame: number | undefined; let settleSize: { width: number; height: number } | undefined; let stillFrames = 0; let elapsedFrames = 0;
      type Waiter = { settings: WorkflowCanvasFitViewAsyncOptions; resolve: (outcome: 'committed' | 'proposed' | 'cancelled') => void; reject: (error: unknown) => void; abort: () => void; timer?: ReturnType<typeof setTimeout> };
      const waiters = new Set<Waiter>();
      const removeWaiter = (waiter: Waiter): unknown[] => {
        waiters.delete(waiter); const errors: unknown[] = [];
        try { if (waiter.timer !== undefined) clearTimeout(waiter.timer); } catch (error) { errors.push(error); }
        try { waiter.settings.signal?.removeEventListener('abort', waiter.abort); } catch (error) { errors.push(error); }
        return errors;
      };
      const rejectErrors = (reject: (error: unknown) => void, errors: unknown[]) => reject(errors.length === 1 ? errors[0] : new AggregateError(errors, 'Fit view and cleanup failed.'));
      const finish = (outcome: 'committed' | 'proposed' | 'cancelled', failure?: unknown, failed = false) => {
        if (settled) return; settled = true;
        if (pendingAsyncFit === job) pendingAsyncFit = undefined;
        const errors: unknown[] = failed ? [failure] : [];
        for (const cleanup of [() => { if (settleFrame !== undefined) doc.defaultView?.cancelAnimationFrame(settleFrame); }, () => resize?.disconnect(), () => fitMutation?.disconnect(), () => fitIntersection?.disconnect(), () => offFitResize?.(), () => offFitEvents?.(), () => offGraph?.(), () => offViewport?.()]) {
          try { cleanup(); } catch (error) { errors.push(error); }
        }
        for (const waiter of [...waiters]) {
          const failures = [...errors, ...removeWaiter(waiter)];
          if (failures.length) rejectErrors(waiter.reject, failures); else waiter.resolve(outcome);
        }
      };
      const abort = () => { try { if (transitioning) viewportTransition.cancel(); } catch (error) { finish('cancelled', error, true); return; } finish('cancelled'); };
      const join = (value: WorkflowCanvasFitViewAsyncOptions) => {
        if (settled || transitioning) return undefined;
        return new Promise<'committed' | 'proposed' | 'cancelled'>((resolve, reject) => {
          const resumeOthers = () => {
            if (!waiters.size) { abort(); return; }
            if (fitSettings === value) { fitSettings = [...waiters].at(-1)!.settings; settleSize = undefined; stillFrames = 0; elapsedFrames = 0; schedule(); }
          };
          const waiter: Waiter = { settings: value, resolve, reject, abort: () => {
            if (!waiters.has(waiter)) return;
            const errors = removeWaiter(waiter); if (errors.length) rejectErrors(reject, errors); else resolve('cancelled');
            resumeOthers();
          } };
          waiters.add(waiter); fitSettings = value; settleSize = undefined; stillFrames = 0; elapsedFrames = 0;
          try { value.signal?.addEventListener('abort', waiter.abort, { once: true }); }
          catch (error) { const failures = [error, ...removeWaiter(waiter)]; rejectErrors(reject, failures); resumeOthers(); return; }
          if (!waiters.has(waiter)) return;
          if (value.timeoutMs !== undefined) waiter.timer = setTimeout(waiter.abort, value.timeoutMs);
          if (value.signal?.aborted) waiter.abort(); else schedule();
        });
      };
      const job = { cancel: abort, refresh: () => schedule(), join }; pendingAsyncFit = job;
      const schedule = () => { if (queued || settled) return; queued = true; queueMicrotask(() => { queued = false; attempt(); }); };
      const attempt = (frame = false) => {
        if (settled || transitioning || destroyed) return;
        try {
          const wanted = fitSettings.nodes?.length ? new Set(fitSettings.nodes.map(node => node.id)) : undefined;
          const candidates = fitSettings.includeHiddenNodes ? graph.nodes : visibleNodes;
          const selected = candidates.filter(node => (!wanted || wanted.has(node.id)) && absoluteRects.has(node.id));
          if (!root.clientWidth || !root.clientHeight) { settleSize = undefined; stillFrames = 0; elapsedFrames = 0; return; }
          // A measurable empty view has no geometry to fit. An explicit ID list
          // can still be waiting for its nodes to arrive, so retain that request.
          if (!wanted && candidates.length === 0) { finish('committed'); return; }
          if (!selected.length) { settleSize = undefined; stillFrames = 0; elapsedFrames = 0; return; }
          for (const node of selected) {
            const element = elements.get(node.id);
            if (element) { const cached = culledElements.has(node.id) ? measuredNodeSizes.get(node.id) : undefined; if (!((element.offsetWidth || cached?.width || 0) > 0 && (element.offsetHeight || cached?.height || 0) > 0)) return; }
            else if (!(node.width && node.width > 0 && node.height && node.height > 0)) return;
          }
          if (fitSettings.settle && doc.defaultView?.requestAnimationFrame) {
            if (frame) {
              const width = root.clientWidth, height = root.clientHeight;
              stillFrames = settleSize?.width === width && settleSize.height === height ? stillFrames + 1 : 0;
              settleSize = { width, height }; elapsedFrames++;
            }
            if (!frame || (stillFrames < 2 && elapsedFrames < 30)) {
              if (settleFrame === undefined) settleFrame = doc.defaultView.requestAnimationFrame(() => { settleFrame = undefined; attempt(true); });
              return;
            }
          }
          updateVisibility();
          const target = fitOptionsTransform(fitSettings); if (!target) return;
          initialFitPending = false;
          const reducedMotion = fitSettings.reducedMotion === true || readReducedMotion();
          const previousLaunchingTransition = launchingViewportTransition;
          transitioning = true; launchingViewportTransition = true; fullscreenFitLaunch = !!fullscreenFitSignal && fitSettings.signal === fullscreenFitSignal;
          let transition: Promise<'committed' | 'proposed' | 'cancelled'>;
          try { transition = viewportTransition.start(target, { duration: fitSettings.duration, ease: fitSettings.ease, interpolate: fitSettings.interpolate, reducedMotion, pane: { width: root.clientWidth, height: root.clientHeight } }); }
          finally { launchingViewportTransition = previousLaunchingTransition; fullscreenFitLaunch = false; }
          transition.then(outcome => finish(outcome), error => finish('cancelled', error, true));
        } catch (error) { finish('cancelled', error, true); }
      };
      const result = join(fitSettings)!;
      if (settled) return result;
      const FitObserver = doc.defaultView?.ResizeObserver;
      const observe = () => {
        if (resize) { resize.disconnect(); resize.observe(root); for (const element of elements.values()) resize.observe(element); }
        if (!fitMutation) return;
        fitMutation.disconnect(); const seen = new Set<Node>(); const pending: Node[] = [root];
        while (pending.length) {
          const node = pending.pop()!; if (seen.has(node)) continue; seen.add(node);
          if (node.nodeType === 1) { fitMutation.observe(node, { attributes: true, childList: true }); const slot = (node as Element).assignedSlot; if (slot) pending.push(slot); }
          else if (node.nodeType === 9 || node.nodeType === 11) fitMutation.observe(node, { childList: true, ...(node === doc && !root.isConnected ? { subtree: true } : {}) });
          if (node.parentNode) pending.push(node.parentNode); else if (node.nodeType === 11 && 'host' in node) pending.push((node as ShadowRoot).host);
        }
        if (!root.isConnected && !seen.has(doc)) fitMutation.observe(doc, { childList: true, subtree: true });
        for (const element of elements.values()) fitMutation.observe(element, { attributes: true, childList: true, characterData: true, subtree: true });
      };
      try {
        if (FitObserver) { resize = new FitObserver(schedule); observe(); }
        else if (doc.defaultView) {
          const view = doc.defaultView;
          if (view.MutationObserver) fitMutation = new view.MutationObserver(() => { if (!settled) try { observe(); schedule(); } catch (error) { finish('cancelled', error, true); } });
          if (view.IntersectionObserver) { fitIntersection = new view.IntersectionObserver(schedule); fitIntersection.observe(root); }
          view.addEventListener('resize', schedule); offFitResize = () => view.removeEventListener('resize', schedule); observe();
          const eventTypes = ['animationend', 'animationcancel', 'transitionend', 'transitioncancel', 'load', 'error'];
          const onLayoutEvent = (event: Event) => { const target = event.target; if (event.composedPath().includes(root) || (target instanceof view.Node && target.contains(root))) schedule(); };
          const fonts = doc.fonts;
          offFitEvents = () => { for (const type of eventTypes) { root.removeEventListener(type, onLayoutEvent, true); doc.removeEventListener(type, onLayoutEvent, true); } fonts?.removeEventListener('loadingdone', schedule); };
          for (const type of eventTypes) { root.addEventListener(type, onLayoutEvent, true); doc.addEventListener(type, onLayoutEvent, true); }
          fonts?.addEventListener('loadingdone', schedule);
        }
        offGraph = graphState.subscribe(snapshot => snapshot, () => { try { observe(); schedule(); } catch (error) { finish('cancelled', error, true); } });
        offViewport = viewportController.subscribe(event => { if (!transitioning && event.type === 'start') abort(); });
        schedule();
      } catch (error) { finish('cancelled', error, true); }
      return result;
    }
  };
  const resetView = () => {
    const next = fitTransform();
    if (!next) return false;
    const first = visibleNodes.find(node => node.id === options.navigation?.entryNode) ?? visibleNodes[0]!;
    const zoom = Math.max(minimumZoom, Math.min(maximumZoom, 1));
    if (next.zoom < 1) {
      const position = dragPosition(first); const dimensions = size(first, defaultWidth());
      next.x = root.clientWidth / 2 - (position.x + dimensions.width / 2) * zoom;
      const clearance = navigationClearance();
      const bar = clearance.traceBarHeight > 0 ? clearance.traceBarMargin + clearance.traceBarHeight + clearance.traceBarGap : 0;
      next.y = clearance.topInset + Math.max(64, bar) - position.y * zoom;
      next.zoom = zoom;
    }
    if (!Number.isFinite(next.x) || !Number.isFinite(next.y)) return false;
    viewport = next;
    const committed = renderViewport();
    if (committed) { pendingNavigation = undefined; navigationRevision++; jumpHistory.clear(); }
    return committed;
  };
  const zoomAt = (factor: number, x: number, y: number, nativeEvent: Event | null = null) => {
    initialFitPending = false;
    const zoom = Math.max(minimumZoom, Math.min(maximumZoom, viewport.zoom * factor));
    const ratio = zoom / viewport.zoom;
    const next = { x: x - (x - viewport.x) * ratio, y: y - (y - viewport.y) * ratio, zoom };
    if (!Number.isFinite(next.x) || !Number.isFinite(next.y) || !Number.isFinite(ratio)) return;
    viewport = next;
    renderViewport(nativeEvent);
  };
  const controls = doc.createElement('div');
  controls.addEventListener('wheel', event => { if (!event.ctrlKey && !event.metaKey && controls.scrollHeight > controls.clientHeight) event.stopPropagation(); }, { signal: canvasListenerController.signal });
  controls.className = 'graphkit-dock'; applyWorkflowCanvasPlacement(controls, composition.controls.placement); Object.assign(controls.style, { display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', maxWidth: 'calc(100% - var(--bh-space-200))', maxHeight: 'calc(100% - var(--bh-space-200))', overflowY: 'auto' });
  const controlLabels = new WeakMap<HTMLButtonElement, HTMLElement>();
  const setControlText = (element: HTMLButtonElement, text: string) => { controlLabels.get(element)!.textContent = text; };
  /** The accessible name, also shown as the tooltip: with the default look a dock button shows only its icon. */
  const labelDockButton = (element: HTMLButtonElement, label: string) => { element.setAttribute('aria-label', label); element.title = label; };
  const button = (label: string, text: string, action: () => void) => {
    const el = doc.createElement('button'); const content = doc.createElement('span'); content.dataset.workflowControlLabel = ''; content.textContent = text; el.append(content); controlLabels.set(el, content);
    el.type = 'button'; el.className = 'graphkit-dock-button'; labelDockButton(el, label);
    el.addEventListener('click', event => { if (!event.defaultPrevented) action(); }, { signal: canvasListenerController.signal }); controls.append(el); return el;
  };
  const overviewHost = doc.createElement('div');
  applyWorkflowCanvasPlacement(overviewHost, composition.minimap.placement); Object.assign(overviewHost.style, { maxWidth: 'calc(100% - 2 * var(--bh-space-100))', maxHeight: 'calc(100% - 2 * var(--bh-space-100))', boxSizing: 'border-box' });
  if (composition.minimap.visible) root.append(overviewHost);
  const legendHost = doc.createElement('div');
  applyWorkflowCanvasPlacement(legendHost, composition.legend.placement); Object.assign(legendHost.style, { maxWidth: 'calc(100% - 2 * var(--bh-space-100))', maxHeight: 'calc(100% - 2 * var(--bh-space-100))', overflow: 'auto', boxSizing: 'border-box' });
  legendHost.addEventListener('wheel', event => { if (legendHost.scrollHeight > legendHost.clientHeight || legendHost.scrollWidth > legendHost.clientWidth) event.stopPropagation(); }, { signal: canvasListenerController.signal });
  if (composition.legend.visible) root.append(legendHost);
  let legendOpen = false;
  const helpButton = button(canvasTexts.shortcuts?.title ?? 'Keyboard shortcuts', '?', () => { if (shortcuts) shortcuts.setOpen(!shortcuts.isOpen()); });
  const findButton = button(canvasTexts.find?.label ?? 'Find a node', canvasTexts.find?.label ?? 'Find', () => { if (find) find.setOpen(!find.isOpen()); });
  helpButton.setAttribute('aria-expanded', 'false'); findButton.setAttribute('aria-expanded', 'false');
  helpButton.hidden = !composition.help.visible; findButton.hidden = !composition.find.visible;
  const legendButton = button(composition.labels.legend, composition.labels.legend, () => { legendOpen = !legendOpen; legend?.setOpen(legendOpen); }); legendButton.hidden = !composition.legend.visible; legendButton.setAttribute('aria-pressed', 'false');
  const animationButton = button('Pause edge animation', 'Pause motion', () => { edgeAnimationPaused = !edgeAnimationPaused; updateEdgeAnimationControl(); });
  animationButton.dataset.workflowAnimationPause = '';
  updateEdgeAnimationControl = () => {
    const hasAnimation = visibleEdges.some(edge => edge.animated === true || !!edge.style?.animation || !!edge.style?.animationName || !!edge.style?.['animation-name']);
    animationButton.hidden = !hasAnimation || staticEdges;
    const paused = edgeAnimationPaused || !composition.controls.visible;
    root.dataset.edgeAnimationPaused = String(paused);
    const label = edgeAnimationPaused ? canvasTexts.edgeAnimation?.resume ?? 'Resume edge animation' : canvasTexts.edgeAnimation?.pause ?? 'Pause edge animation';
    setControlText(animationButton, label); labelDockButton(animationButton, label); animationButton.setAttribute('aria-pressed', String(edgeAnimationPaused)); dockIcons?.setMotionPaused(edgeAnimationPaused);
  };
  updateEdgeAnimationControl();
  const zoomOutButton = button(composition.labels.zoomOut, '−', () => { zoomAt(1 / 1.2, root.clientWidth / 2, root.clientHeight / 2); if (!destroyed) options.onControlAction?.({ type: 'zoomOut' }); });
  const zoomMenuOptions = (): WorkflowZoomMenuOptions => ({
    fallbackSurface: root,
    zoom: viewportController.get().zoom, minZoom: minimumZoom, maxZoom: maximumZoom,
    onZoomTo: async (zoom, settings) => { await canvasApi.zoomToAsync(zoom, settings); },
    onFit: async settings => { await fitViewAsync({ ...controlsFitViewOptions, ...settings }); },
    onError: error => { if (!destroyed) lifecycle.reportError({ code: 'ZOOM_MENU_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'interaction' }); },
    texts: { fit: composition.labels.fitView, ...canvasTexts.zoomMenu },
  });
  zoomMenu = createWorkflowZoomMenu(controls, zoomMenuOptions());
  controls.querySelector<HTMLButtonElement>(':scope > [data-workflow-zoom-menu] > button')?.classList.add('graphkit-dock-button');
  updateZoomMenu = () => zoomMenu?.update(zoomMenuOptions());
  const zoomInButton = button(composition.labels.zoomIn, '+', () => { zoomAt(1.2, root.clientWidth / 2, root.clientHeight / 2); if (!destroyed) options.onControlAction?.({ type: 'zoomIn' }); });
  const fitButton = button(composition.labels.fitView, composition.labels.fitView === 'Fit view' ? 'Fit' : composition.labels.fitView, () => {
    if (controlsFitViewOptions?.settle || (controlsFitViewOptions?.duration ?? 0) > 0) void fitViewAsync(controlsFitViewOptions).catch(() => { if (!destroyed) lifecycle.reportError({ code: 'CONTROL_FIT_FAILED', message: 'The fit view control failed.', stage: 'interaction' }); });
    else fit(controlsFitViewOptions);
    if (!destroyed) options.onControlAction?.({ type: 'fitView' });
  });
  const backButton = button(composition.labels.back, composition.labels.back, () => { const previous = jumpHistory.peek(); if (previous) navigateWithHistory('back', previous); });
  const interactiveButton = button('Toggle interactivity', 'Interactions', () => {
    const flags = interaction.get(); const enabled = !(flags.nodesDraggable || flags.nodesConnectable || flags.elementsSelectable); interaction.setInteractive(enabled); if (!destroyed) options.onControlAction?.({ type: 'interactionChange', enabled });
  });
  interactiveButton.dataset.workflowInteractiveControl = '';
  const legacyInteractiveMarker = doc.createComment('workflow-controls-order'); controls.append(legacyInteractiveMarker);
  let sourceControlsOrder = false; let controlsPolicyRevision = 0; let controlsOrderDepth = 0; let controlsOrderFocus: HTMLElement | undefined;
  const orderControls = (source: boolean, revision: number) => {
    if (sourceControlsOrder === source && controlsOrderDepth === 0) return;
    sourceControlsOrder = source;
    const focused = workflowCanvasActiveElement(root);
    if (controlsOrderDepth === 0) controlsOrderFocus = focused instanceof doc.defaultView!.HTMLElement && controls.contains(focused) ? focused : undefined;
    const slots = viewerActions?.getControlSlots();
    const move = (nodes: (HTMLElement | undefined)[], before: Node) => {
      const present = nodes.filter((node): node is HTMLElement => !!node);
      if (present.every((node, index) => node.nextSibling === (present[index + 1] ?? before))) return true;
      for (const node of present) {
        controls.insertBefore(node, before);
        if (destroyed || revision !== controlsPolicyRevision) return false;
      }
      return true;
    };
    controlsOrderDepth++;
    try {
      if (!move([slots?.top, slots?.zoomIn, zoomInButton], source ? (slots?.zoomOut ?? zoomOutButton) : (slots?.fitView ?? fitButton))) return;
      if (!move([slots?.interactive, interactiveButton], source ? backButton : legacyInteractiveMarker)) return;
      const current = workflowCanvasActiveElement(root);
      if (controlsOrderFocus?.isConnected && (!current || current === doc.body)) controlsOrderFocus.focus({ preventScroll: true });
    } finally { controlsOrderDepth--; if (controlsOrderDepth === 0) controlsOrderFocus = undefined; }
  };
  updateControlsPolicy = () => {
    const revision = ++controlsPolicyRevision;
    updateZoomMenu();
    if (destroyed || revision !== controlsPolicyRevision) return;
    const { sourceDefaults, ...overrides } = controlsPolicyOptions;
    const policy = resolveWorkflowControlsPolicy({ ...overrides, showInteractive: overrides.showInteractive ?? (sourceDefaults ? true : accessibility.showInteractiveControl === true) }, sourceDefaults ?? false);
    orderControls(sourceDefaults ?? false, revision);
    if (destroyed || revision !== controlsPolicyRevision) return;
    const labels = accessibility.ariaLabelConfig; const flags = interaction.get();
    applyWorkflowControlsPolicy({ container: controls, zoomIn: zoomInButton, zoomOut: zoomOutButton, fitView: fitButton, interactive: interactiveButton, focusFallback: root }, policy, { zoom: viewportController.get().zoom, minZoom: minimumZoom, maxZoom: maximumZoom, ...flags }, { zoomIn: labels?.['controls.zoomIn.ariaLabel'] ?? composition.labels.zoomIn, zoomOut: labels?.['controls.zoomOut.ariaLabel'] ?? composition.labels.zoomOut, fitView: labels?.['controls.fitView.ariaLabel'] ?? composition.labels.fitView, interactive: labels?.['controls.interactive.ariaLabel'] ?? 'Toggle interactivity' });
    if (destroyed || revision !== controlsPolicyRevision) return;
    viewerActions?.setActionVisibility({ resetView: policy.showResetView !== false, relayout: policy.showRelayout !== false, fullscreen: policy.showFullscreen !== false, exportPng: policy.showExport !== false });
    if (destroyed || revision !== controlsPolicyRevision) return;
    viewerActions?.setControlSlotVisibility(policy);
  };
  const updateInteractiveControl = () => {
    updateControlsPolicy();
    const flags = interaction.get();
    dockIcons?.setInteractive(flags.nodesDraggable || flags.nodesConnectable || flags.elementsSelectable);
  };
  updateInteractiveControl();
  const updateMinimapLabel = () => minimap?.setLabel(accessibility.ariaLabelConfig?.['minimap.ariaLabel'] ?? minimapExplicitLabel ?? canvasTexts.minimap);
  const updateAccessibilityLabels = () => {
    const labels = accessibility.ariaLabelConfig;
    updateInteractiveControl();
    if (labels?.['controls.ariaLabel']) { controls.setAttribute('role', 'group'); controls.setAttribute('aria-label', labels['controls.ariaLabel']); }
    else { controls.removeAttribute('role'); controls.removeAttribute('aria-label'); }
    labelDockButton(zoomInButton, labels?.['controls.zoomIn.ariaLabel'] ?? composition.labels.zoomIn);
    labelDockButton(zoomOutButton, labels?.['controls.zoomOut.ariaLabel'] ?? composition.labels.zoomOut);
    labelDockButton(fitButton, labels?.['controls.fitView.ariaLabel'] ?? composition.labels.fitView);
    updateMinimapLabel();
  };
  updateAccessibilityLabels();
  if (composition.controls.visible) root.append(controls);
  root.addEventListener('wheel', (event) => {
    if (event.defaultPrevented || isNestedCanvasInput(event) || event.composedPath().includes(overviewHost) || (navigationGestures.source && box?.selectionActive)) return;
    const panDelta = () => {
      const sourcePan = navigationGestures.source || navigationGestureOptions.panOnScroll !== undefined || navigationGestureOptions.panOnScrollSpeed !== undefined || navigationGestureOptions.panOnScrollMode !== undefined;
      const scale = sourcePan && event.deltaMode === 1 ? 20 : 1;
      let dx = navigationGestures.panOnScrollMode === 'vertical' ? 0 : event.deltaX * scale;
      let dy = navigationGestures.panOnScrollMode === 'horizontal' ? 0 : event.deltaY * scale;
      if (sourcePan && event.shiftKey && navigationGestures.panOnScrollMode !== 'vertical' && !/Mac|iPhone|iPad/.test(doc.defaultView?.navigator.platform ?? '')) { dx = event.deltaY * scale; dy = 0; }
      return { dx, dy };
    };
    if (workflowGestureEventExcluded(event, root, gesturePolicy.noWheelClassName)) { if (navigationGestures.source && event.ctrlKey) event.preventDefault(); return; }
    if (!navigationGestures.source && options.navigation?.wheel === 'none' && navigationGestureOptions.zoomOnPinch === undefined && navigationGestureOptions.zoomOnScroll === undefined && navigationGestureOptions.panOnScroll === undefined) return;
    if (event.ctrlKey && !navigationGestures.zoomOnPinch) return;
    let zoomKey = gestureKeys.matches(gesturePolicy.zoomActivationKey, event);
    let panRequested = navigationGestures.panOnScroll || (navigationGestures.source && gestureKeys.matches(gesturePolicy.panActivationKey, event));
    if (navigationGestures.source && panRequested && !zoomKey && workflowGestureEventExcluded(event, root, gesturePolicy.noPanClassName)) return;
    let panScroll = panRequested && !zoomKey && !(event.ctrlKey && navigationGestures.zoomOnPinch);
    if (!panScroll && !navigationGestures.zoomOnScroll && !zoomKey && !(event.ctrlKey && navigationGestures.zoomOnPinch)) return;
    if (!panScroll && !navigationGestures.preventScrolling && !event.ctrlKey) return;
    if (!panScroll && event.deltaY === 0 && (!navigationGestures.source || wheelSession === undefined)) return;
    if (panScroll) { const { dx, dy } = panDelta(); if (dx === 0 && dy === 0) return; }
    cancelLayoutPreviewInput(event);
    if (destroyed || event.defaultPrevented || (navigationGestures.source && box?.selectionActive) || workflowGestureEventExcluded(event, root, gesturePolicy.noWheelClassName)) return;
    if (!navigationGestures.source && options.navigation?.wheel === 'none' && navigationGestureOptions.zoomOnPinch === undefined && navigationGestureOptions.zoomOnScroll === undefined && navigationGestureOptions.panOnScroll === undefined) return;
    if (event.ctrlKey && !navigationGestures.zoomOnPinch) return;
    zoomKey = gestureKeys.matches(gesturePolicy.zoomActivationKey, event);
    panRequested = navigationGestures.panOnScroll || (navigationGestures.source && gestureKeys.matches(gesturePolicy.panActivationKey, event));
    if (navigationGestures.source && panRequested && !zoomKey && workflowGestureEventExcluded(event, root, gesturePolicy.noPanClassName)) return;
    panScroll = panRequested && !zoomKey && !(event.ctrlKey && navigationGestures.zoomOnPinch);
    if (!panScroll && !navigationGestures.zoomOnScroll && !zoomKey && !(event.ctrlKey && navigationGestures.zoomOnPinch)) return;
    if (!panScroll && !navigationGestures.preventScrolling && !event.ctrlKey) return;
    if (!panScroll && event.deltaY === 0 && (!navigationGestures.source || wheelSession === undefined)) return;
    const panMovement = panScroll ? panDelta() : undefined;
    if (panMovement && panMovement.dx === 0 && panMovement.dy === 0) return;
    event.preventDefault();
    if (navigationGestures.source) event.stopPropagation();
    if (panScroll) {
      const { dx, dy } = panMovement!;
      initialFitPending = false; viewport = { ...viewport, x: viewport.x - dx * navigationGestures.panOnScrollSpeed, y: viewport.y - dy * navigationGestures.panOnScrollSpeed }; renderViewport(event); return;
    }
    const wheelFactor = navigationGestures.source
      ? 2 ** (-event.deltaY * (event.deltaMode === 1 ? .05 : event.deltaMode ? 1 : .002) * (event.ctrlKey && /Mac/.test(doc.defaultView?.navigator.userAgent ?? '') ? 10 : 1))
      : Math.exp(-event.deltaY * .001);
    const toPane = paneMapper(); if (!toPane) return; const pane = toPane(event.clientX, event.clientY);
    zoomAt(wheelFactor, pane.x, pane.y, event);
  }, { ...({ passive: false }), signal: canvasListenerController.signal });
  root.addEventListener('dblclick', event => {
    if (destroyed || event.defaultPrevented || !navigationGestures.zoomOnDoubleClick || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.target !== root && event.target !== scene) {
      if (!navigationGestures.source || workflowGestureEventExcluded(event, root, gesturePolicy.noPanClassName)) return;
      let targetNode: HTMLElement | undefined;
      for (const item of event.composedPath()) {
        if (item === root) break;
        if (!(item instanceof doc.defaultView!.Element)) continue;
        if (item.classList.contains('graphkit-canvas')) return;
        if (nodeElementIds.has(item) && item instanceof doc.defaultView!.HTMLElement) { targetNode = item; break; }
      }
      const id = targetNode && nodeElementIds.get(targetNode); const node = id && nodes.get(id);
      if (!targetNode || !node || canDrag(node) || interactiveNodeEvent(event, targetNode)) return;
    }
    event.preventDefault(); const toPane = paneMapper(); if (!toPane) return; const pane = toPane(event.clientX, event.clientY);
    const x = pane.x; const y = pane.y; const factor = event.shiftKey ? .5 : 2;
    if (!navigationGestures.source || !root.clientWidth || !root.clientHeight) { zoomAt(factor, x, y, event); return; }
    const current = viewportController.get(); const zoom = Math.max(minimumZoom, Math.min(maximumZoom, current.zoom * factor));
    const anchorX = (x - current.x) / current.zoom; const anchorY = (y - current.y) / current.zoom;
    const target = { x: x - anchorX * zoom, y: y - anchorY * zoom, zoom };
    void canvasApi.animateViewport(target, { duration: 250, interpolate: (from, to, progress) => {
      const nextZoom = from.zoom * (to.zoom / from.zoom) ** progress;
      return { x: x - anchorX * nextZoom, y: y - anchorY * nextZoom, zoom: nextZoom };
    } }).catch(error => { if (!destroyed) lifecycle.reportError({ code: 'VIEWPORT_ZOOM_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'viewport' }); });
  }, { signal: canvasListenerController.signal });
  type PaneResizeCandidate = { event: PointerEvent; id: string; direction: WorkflowResizeHandle; line: HTMLElement; revision: number };
  let pendingPaneResize: PaneResizeCandidate | undefined;
  let pendingPaneCleanup: (() => void) | undefined;
  const paneResizeEligible = (candidate: { id: string; line: HTMLElement; spec: WorkflowClippedControl }) => {
    const view = doc.defaultView!;
    const noTransform = (style: CSSStyleDeclaration) => style.transform === 'none' && style.translate === 'none' && style.rotate === 'none' && style.scale === 'none' && style.offsetPath === 'none' && style.zoom === '1';
    for (let element: Element | null = root; element;) {
      if (!noTransform(view.getComputedStyle(element))) return false;
      const tree = element.getRootNode(); element = element.parentElement ?? (tree instanceof view.ShadowRoot ? tree.host : null);
    }
    const owner = elements.get(candidate.id); if (!owner || !root.contains(owner) || !owner.contains(candidate.line)) return false;
    const style = view.getComputedStyle(owner);
    if (!['hidden', 'clip'].includes(style.overflowX) || !['hidden', 'clip'].includes(style.overflowY) || style.pointerEvents !== 'auto' || style.clipPath !== 'none' || !noTransform(style)) return false;
    for (let element: Element | null = candidate.line; element && element !== owner; element = element.parentElement) {
      const value = view.getComputedStyle(element);
      if (value.clipPath !== 'none' || !noTransform(value) || value.visibility !== 'visible' || (element === candidate.line && value.pointerEvents !== 'auto')) return false;
    }
    return controlOcclusion.snapshotProjection()(candidate.spec).length === 0;
  };
  const paneResizeStillEligible = (candidate: PaneResizeCandidate) => {
    const pane = paneMapper()?.(candidate.event.clientX, candidate.event.clientY) ?? { x: NaN, y: NaN }; const size = 1 / viewport.zoom;
    const x = (pane.x - viewport.x) / viewport.zoom;
    const y = (pane.y - viewport.y) / viewport.zoom;
    if (![x, y, size].every(Number.isFinite) || size <= 0) return false;
    const current = controlOcclusion.queryControls({ x: x - size / 2, y: y - size / 2, width: size, height: size }).find(entry => entry.element === candidate.line);
    const rect = candidate.line.getBoundingClientRect();
    if (candidate.event.clientX < rect.left || candidate.event.clientX > rect.right || candidate.event.clientY < rect.top || candidate.event.clientY > rect.bottom) return false;
    const tree = root.getRootNode(); const hitRoot = tree instanceof doc.defaultView!.ShadowRoot ? tree : doc;
    return !!current && typeof hitRoot.elementFromPoint === 'function' && hitRoot.elementFromPoint(candidate.event.clientX, candidate.event.clientY) === scene && paneResizeEligible({ id: candidate.id, line: candidate.line, spec: current.spec });
  };
  type PaneEdgeCandidate = { event: PointerEvent; id: string; index: number; control: SVGCircleElement; revision: number };
  let activePaneEdgeTouch: { pointer: number; x: number; y: number } | undefined;
  let paneEdgeSecondary: number | undefined;
  let paneEdgeStartLease: Map<number, Point> | undefined;
  const paneEdgeDeliveredAtRoot = new WeakSet<Event>();
  let pendingPaneEdge: PaneEdgeCandidate | undefined;
  let pendingPaneEdgeCleanup: (() => void) | undefined;
  const paneEdgeFloatBits = new DataView(new ArrayBuffer(8));
  const paneEdgeUp = (value: number) => {
    if (value === Infinity) return value;
    if (value === 0) return Number.MIN_VALUE;
    paneEdgeFloatBits.setFloat64(0, value);
    const bits = paneEdgeFloatBits.getBigUint64(0);
    paneEdgeFloatBits.setBigUint64(0, value > 0 ? bits + 1n : bits - 1n);
    return paneEdgeFloatBits.getFloat64(0);
  };
  const paneEdgeDown = (value: number) => -paneEdgeUp(-value);
  // Round broad-phase bounds outwards; invalid bounds use the conservative scan.
  const paneEdgeRect = (left: number, top: number, right: number, bottom: number) => {
    const width = paneEdgeUp(right - left); const height = paneEdgeUp(bottom - top);
    if (![left, top, right, bottom, width, height, left + width, top + height].every(Number.isFinite) || width <= 0 || height <= 0 || left + width < right || top + height < bottom) return undefined;
    return { x: left, y: top, width, height };
  };
  let paneEdgeUnindexed: string[] = [];
  const paneEdgeRadius = (touch = false) => {
    const view = doc.defaultView!; const coarse = touch || !!view.matchMedia?.('(any-pointer: coarse)').matches;
    const token = view.getComputedStyle(root).getPropertyValue(coarse ? '--bh-size-target-touch' : '--bh-size-target-minimum').trim();
    if (!token) return coarse ? 22 : 12;
    const match = /^(\d+(?:\.\d+)?)(px|rem)$/.exec(token); if (!match) return undefined;
    const font = match[2] === 'rem' ? parseFloat(view.getComputedStyle(doc.documentElement).fontSize) : 1;
    if (!Number.isFinite(font) || font <= 0) return undefined;
    const size = Number(match[1]) * font;
    return Number.isFinite(size) ? Math.max(coarse ? 44 : 24, size) / 2 : undefined;
  };
  const paneEdgeEligible = (candidate: PaneEdgeCandidate) => {
    if (edgeControlElements.get(candidate.id)?.[candidate.index] !== candidate.control || !root.contains(candidate.control)) return false;
    const view = doc.defaultView!; const rect = candidate.control.getBoundingClientRect();
    const x = rect.left + rect.width / 2; const y = rect.top + rect.height / 2;
    const radius = paneEdgeRadius(candidate.event.pointerType === 'touch'); if (radius === undefined || rect.width <= 0 || rect.height <= 0) return false;
    if (Math.abs(candidate.event.clientX - x) > radius || Math.abs(candidate.event.clientY - y) > radius) return false;
    const ctm = candidate.control.getScreenCTM?.(); const base = svg.getScreenCTM?.();
    if (!ctm || !base || ![base.a, base.d, base.e, base.f].every(Number.isFinite) || base.a <= 0 || base.a !== base.d || base.b !== 0 || base.c !== 0 || ctm.a !== base.a || ctm.b !== base.b || ctm.c !== base.c || ctm.d !== base.d || ctm.e !== base.e || ctm.f !== base.f) return false;
    const noTransform = (style: CSSStyleDeclaration) => style.transform === 'none' && style.translate === 'none' && style.rotate === 'none' && style.scale === 'none' && style.offsetPath === 'none' && style.zoom === '1';
    for (let element: Element | null = root; element;) {
      if (!noTransform(view.getComputedStyle(element))) return false;
      const tree = element.getRootNode(); element = element.parentElement ?? (tree instanceof view.ShadowRoot ? tree.host : null);
    }
    for (let element: Element | null = candidate.control; element; element = element.parentElement) {
      const style = view.getComputedStyle(element);
      if (style.display === 'none' || style.visibility !== 'visible' || style.clipPath !== 'none' || (element === candidate.control && style.pointerEvents !== 'all') || (element !== scene && !noTransform(style))) return false;
      if (element !== candidate.control && element !== scene && element instanceof view.SVGElement && style.overflow !== 'visible') return false;
      if (element === root) break;
    }
    const tree = root.getRootNode(); const hitRoot = tree instanceof view.ShadowRoot ? tree : doc;
    return typeof hitRoot.elementFromPoint === 'function' && hitRoot.elementFromPoint(x, y) === candidate.control && hitRoot.elementFromPoint(candidate.event.clientX, candidate.event.clientY) === scene;
  };
  root.addEventListener('pointerdown', (event) => {
    if (event.defaultPrevented || event.composedPath().includes(overviewHost)) return;
    if (paneEdgePoints.size && (event.pointerType !== 'touch' || (event.isPrimary !== false && activeTouchPointers.size === 1)) && event.button===0 && event.target===scene && !drag && !box && !resizePointer && !edgeEdit && !connectionSession.getState()) {
      const radius=paneEdgeRadius(event.pointerType === 'touch');const matrix=svg.getScreenCTM?.();const zoom=matrix?.a??NaN;
      const axis=(client:number,translation:number)=>{const low=paneEdgeDown(client-translation),high=paneEdgeUp(client-translation);const extent=radius===undefined?NaN:paneEdgeUp(radius/zoom);return [paneEdgeDown(paneEdgeDown(low/zoom)-extent),paneEdgeUp(paneEdgeUp(high/zoom)+extent)] as const;};
      const [left,right]=axis(event.clientX,matrix?.e??NaN),[top,bottom]=axis(event.clientY,matrix?.f??NaN);const query=zoom>0&&matrix?.a===matrix?.d&&matrix?.b===0&&matrix?.c===0?paneEdgeRect(left,top,right,bottom):undefined;
      const candidates: PaneEdgeCandidate[]=[];
      if(radius!==undefined && matrix && paneEdgePoints.size){
        if(!paneEdgeIndex||paneEdgeDirty){const rows:{id:string;x:number;y:number;width:number;height:number}[]=[];paneEdgeUnindexed=[];for(const [key,p] of paneEdgePoints){const box=paneEdgeRect(paneEdgeDown(p.x-6),paneEdgeDown(p.y-6),paneEdgeUp(p.x+6),paneEdgeUp(p.y+6));if(box)rows.push({id:key,...box});else paneEdgeUnindexed.push(key)}paneEdgeIndex=createWorkflowControlOccluderIndex(rows);paneEdgeDirty=false;}
        const keys=query?[...paneEdgeIndex.query(query),...paneEdgeUnindexed]:paneEdgePoints.keys();
        for(const key of keys){const point=paneEdgePoints.get(key);if(!point)continue;const candidate={event,id:point.id,index:point.index,control:point.control,revision:graphRevision};if(paneEdgeEligible(candidate))candidates.push(candidate)}
      }
      candidates.sort((a,b)=>{const level=(edgeStackingLevels.get(b.id)??0)-(edgeStackingLevels.get(a.id)??0);if(level)return level;const order=a.control.compareDocumentPosition(b.control);return order & 4 ? 1 : order & 2 ? -1 : 0});const candidate=candidates[0];
      if(candidate){ const after=(native:PointerEvent)=>{if(native!==event)return;doc.defaultView!.removeEventListener('pointerdown',after);if(event.defaultPrevented||destroyed||pendingPaneResize||graphRevision!==candidate.revision||!((pan && pan.pointerId===event.pointerId&&pointers.size===1)||(!pan&&!box&&pointers.size===0)))return;
        pendingPaneEdgeCleanup?.();pendingPaneEdge=candidate;
        const clean=()=>{doc.defaultView!.removeEventListener('pointermove',outside);doc.defaultView!.removeEventListener('pointerup',end,true);doc.defaultView!.removeEventListener('pointercancel',end,true);doc.defaultView!.removeEventListener('blur',blur);if(pendingPaneEdge===candidate)pendingPaneEdge=undefined;if(pendingPaneEdgeCleanup===clean)pendingPaneEdgeCleanup=undefined};
        const outside=(move:PointerEvent)=>{if(pendingPaneEdge===candidate&&move.pointerId===event.pointerId&&!move.composedPath().includes(root))handlePointerMove(move)};const end=(up:PointerEvent)=>{if(up.pointerId===event.pointerId)clean()};const blur=()=>clean();pendingPaneEdgeCleanup=clean;doc.defaultView!.addEventListener('pointermove',outside);doc.defaultView!.addEventListener('pointerup',end,true);doc.defaultView!.addEventListener('pointercancel',end,true);doc.defaultView!.addEventListener('blur',blur);
      };doc.defaultView!.addEventListener('pointerdown',after);doc.defaultView!.setTimeout(()=>doc.defaultView!.removeEventListener('pointerdown',after),0);}
    }
    // Only supplement a clipped line over the native empty scene. Host content,
    // nodes and edges retain their native event target and precedence.
    if (resizeLines.size && event.button === 0 && event.target === scene && !drag && !box && !resizePointer && !resizeSession.getState()) {
      const pane = paneMapper()?.(event.clientX, event.clientY) ?? { x: NaN, y: NaN }; const size = 1 / viewport.zoom;
      const x = (pane.x - viewport.x) / viewport.zoom; const y = (pane.y - viewport.y) / viewport.zoom;
      if ([x, y, size].every(Number.isFinite) && size > 0) {
        const found = controlOcclusion.queryControls({ x: x - size / 2, y: y - size / 2, width: size, height: size }).flatMap(entry => {
          const id = entry.spec.ownerId; const direction = entry.element.dataset.resizeLine as WorkflowResizeHandle;
          const line = resizeLines.get(id)?.get(direction);
          if (!line || line !== entry.element) return [];
          const rect = line.getBoundingClientRect();
          return event.clientX >= rect.left && event.clientX <= rect.right && event.clientY >= rect.top && event.clientY <= rect.bottom ? [{ id, direction, line, spec: entry.spec, order: entry.order }] : [];
        });
        const eligible = found.filter(paneResizeEligible);
        eligible.sort((a, b) => resizeStackingRank(b.id) - resizeStackingRank(a.id) || (a.order < b.order ? 1 : a.order > b.order ? -1 : 0));
        const winner = eligible[0]; const node = winner && nodes.get(winner.id);
        if (winner && node && resizeVisible(node)) {
          const revision = graphRevision; const view = doc.defaultView!;
          // Wait until existing host bubble listeners have had the opportunity to cancel.
          const after = (nativeEvent: PointerEvent) => {
            if (nativeEvent !== event) return;
            view.removeEventListener('pointerdown', after);
            if (event.defaultPrevented || destroyed || graphRevision !== revision || !((pan?.pointerId === event.pointerId && pointers.size === 1) || (!pan && !box && pointers.size === 0))) return;
            pendingPaneCleanup?.();
            const token: PaneResizeCandidate = { event, id: winner.id, direction: winner.direction, line: winner.line, revision };
            pendingPaneResize = token;
            const clean = () => {
              view.removeEventListener('pointermove', outside); view.removeEventListener('pointerup', end, true); view.removeEventListener('pointercancel', end, true); view.removeEventListener('blur', blur);
              if (pendingPaneResize === token) pendingPaneResize = undefined;
              if (pendingPaneCleanup === clean) pendingPaneCleanup = undefined;
            };
            const outside = (move: PointerEvent) => { if (pendingPaneResize === token && move.pointerId === event.pointerId && !move.composedPath().includes(root)) handlePointerMove(move); };
            const end = (up: PointerEvent) => { if (up.pointerId === event.pointerId) clean(); };
            const blur = () => clean();
            pendingPaneCleanup = clean;
            view.addEventListener('pointermove', outside, { signal: canvasListenerController.signal });
            view.addEventListener('pointerup', end, { capture: true, signal: canvasListenerController.signal });
            view.addEventListener('pointercancel', end, { capture: true, signal: canvasListenerController.signal });
            view.addEventListener('blur', blur, { signal: canvasListenerController.signal });
          };
          view.addEventListener('pointerdown', after, { signal: canvasListenerController.signal });
          view.setTimeout(() => view.removeEventListener('pointerdown', after), 0);
        }
      }
    }
    initialFitPending = false;
    if (box) return;
    if (drag) {
      const owner = drag;
      const pane = event.target === root || event.target === scene;
      if (!nodePinch && pointers.size === 0 && viewportGesture === undefined && navigationGestures.source && navigationGestures.zoomOnPinch && owner.touch && !owner.delayedCapture && event.pointerType === 'touch' && event.isPrimary === false && event.button === 0 && pane && !workflowGestureEventExcluded(event, root, gesturePolicy.noPanClassName) && activeTouchPointers.has(owner.pointerId)) {
        const first = owner.lastTouch ?? { x: owner.x, y: owner.y };
        const pinch = { drag: owner, primary: owner.pointerId, secondary: event.pointerId };
        nodePinch = pinch;
        pointers.set(owner.pointerId, { ...first }); pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
        pan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, originX: event.clientX, originY: event.clientY, moved: false };
        let session: number | undefined;
        try {
          session = viewportController.begin(event);
          if (!destroyed && drag === owner && nodePinch === pinch && pointers.has(event.pointerId) && viewportGesture === undefined) {
            viewportGesture = session;
            root.setPointerCapture?.(event.pointerId);
          } else if (!destroyed) viewportController.cancel(session, event);
        } catch (error) {
          if (nodePinch === pinch) {
            nodePinch = undefined; pointers.delete(pinch.primary); pointers.delete(pinch.secondary); pan = undefined;
          }
          if (session !== undefined && viewportGesture === session) viewportGesture = undefined;
          if (session !== undefined && !destroyed) {
            try { viewportController.cancel(session, event); } catch (cleanupError) { throw new AggregateError([error, cleanupError], 'Pinch start and cleanup failed.'); }
          }
          throw error;
        }
      }
      return;
    }
    const target = event.target instanceof doc.defaultView!.Element ? event.target : null;
    const groupNode = target?.closest<HTMLElement>('[data-node-id]');
    const selectionObject = !!groupNode || !!target?.closest('[data-edge-id], [data-edge-hit], [data-renderer-edge], [data-edge-label], [data-edge-label-background], [data-renderer-edge-label]');
    const onPane = event.target === root || event.target === scene || event.target === selectionOverlay;
    const selectionKey = selectionPressed(event);
    const path = event.composedPath(); const rootIndex = path.indexOf(root);
    const localPath = rootIndex < 0 ? [] : path.slice(0, rootIndex);
    const nestedCanvas = localPath.some(item => item instanceof doc.defaultView!.Element && item.classList.contains('graphkit-canvas'));
    const middleAllowed = gesturePolicy.panOnDrag === true || (Array.isArray(gesturePolicy.panOnDrag) && gesturePolicy.panOnDrag.includes(1));
    // Vue Flow permits middle-button pan over nodes/edges, even through nopan.
    const middleInput = navigationGestures.source && !nestedCanvas && event.pointerType !== 'touch' && event.isPrimary !== false && event.button === 1 && middleAllowed;
    const middleObjectPan = middleInput && localPath.some(item => item instanceof doc.defaultView!.Element && item.matches('[data-node-id], [data-edge-id], [data-edge-hit], [data-renderer-edge], [data-edge-label], [data-edge-label-background], [data-renderer-edge-label]'));
    const middlePan = middleObjectPan || (middleInput && onPane);
    const secondaryTouch = event.pointerType === 'touch' && event.isPrimary === false && pointers.size === 1 && navigationGestures.zoomOnPinch;
    const panKey = gestureKeys.matches(gesturePolicy.panActivationKey, event);
    const panButton = gesturePolicy.panOnDrag === true ? event.button === 0 : Array.isArray(gesturePolicy.panOnDrag) && gesturePolicy.panOnDrag.includes(event.button);
    const ownedNode = localPath.find(item => item instanceof doc.defaultView!.Element && nodeElementIds.has(item));
    const lockedElement = ownedNode instanceof doc.defaultView!.HTMLElement ? ownedNode : undefined;
    const lockedId = lockedElement && nodeElementIds.get(lockedElement); const lockedNode = lockedId && nodes.get(lockedId);
    const lockedPan = navigationGestures.source && !event.defaultPrevented && !nestedCanvas && !selectionKey && !!lockedElement && !!lockedNode && !canDrag(lockedNode)
      && !interactiveNodeEvent(event, lockedElement) && !workflowGestureEventExcluded(event, root, gesturePolicy.noPanClassName)
      && (event.isPrimary !== false || secondaryTouch) && (!event.ctrlKey || panKey) && (panKey ? event.button === 0 : panButton);
    if (!onPane && !lockedPan && !(selectionKey && selectionObject && !nestedCanvas && (!interactiveTarget(event.target) || target?.matches('[data-edge-hit]')) && !workflowGestureEventExcluded(event, root, 'nokey')) && !middlePan) return;
    // A second touch pointer is non-primary in browsers, but participates in an existing pinch.
    if (onPane && event.button === 0 && !selectionKey && (selectionOverlayActive || selectionOverlayPending)) { selectionOverlayActive = false; selectionOverlayPending = undefined; updateSelectionOverlay(); }
    const kind = middlePan || lockedPan ? 'pan' : chooseWorkflowPaneGesture(gesturePolicy, { button: event.button, pointerType: event.pointerType || 'mouse', primary: event.isPrimary !== false || secondaryTouch, onPane, selectionPressed: selectionKey, panPressed: gestureKeys.matches(gesturePolicy.panActivationKey, event), selectable: interaction.get().elementsSelectable });
    if (!kind) return;
    if (kind === 'pan' && !middleObjectPan && workflowGestureEventExcluded(event, root, gesturePolicy.noPanClassName)) return;
    if (middlePan) { event.preventDefault(); event.stopPropagation(); }
    if (kind === 'selection') {
      if (!interaction.get().elementsSelectable) return;
      if (selectionOverlayActive || selectionOverlayPending) { selectionOverlayActive = false; selectionOverlayPending = undefined; updateSelectionOverlay(); }
      const element = doc.createElement('div');
      Object.assign(element.style, { position: 'absolute', border: '1px dashed var(--bh-color-border-focus)', pointerEvents: 'none', zIndex: '2' });
      root.append(element);
      const boxPane = paneMapper()?.(event.clientX, event.clientY); if (!boxPane) { element.remove(); return; }
      box = { pointerId: event.pointerId, x: boxPane.x, y: boxPane.y, flowX: (boxPane.x - viewport.x) / viewport.zoom, flowY: (boxPane.y - viewport.y) / viewport.zoom, currentX: boxPane.x, currentY: boxPane.y, startClientX:event.clientX, startClientY:event.clientY, currentClientX:event.clientX, currentClientY:event.clientY, additive: multiPressed(event), element, captureTarget: target ?? root, pendingThreshold: !!sourceSelection || gesturePolicy.selectionThresholdMode === 'vue-flow' || (gesturePolicy.selectionOnDrag && !selectionKey), ...(sourceSelection ? {sourceNodes:new Set<string>(),sourceEdges:new Set<string>()} : {}) };
      const activeBox = box;
      try {
        const token = activeBox.pendingThreshold ? undefined : selectionGestures.start('box', selectedSnapshot(), event);
        if (box === activeBox) activeBox.selectionToken = token;
        else if (token && !destroyed) selectionGestures.end(token, selectedSnapshot(), 'cancelled', null);
      } catch (error) { if (box === activeBox) { box = undefined; element.remove(); } throw error; }
      if (destroyed || box !== activeBox) return;
      activeBox.captureTarget.setPointerCapture?.(event.pointerId); return;
    }
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, originX: event.clientX, originY: event.clientY, moved: false };
    if (lockedPan) {
      pendingLockedPanPointers.set(event.pointerId, Symbol('locked-node-pan')); attachLockedPanListeners();
      // Capture the original target, keeping a stationary click on host content.
      // Synthetic pointers cannot acquire browser capture; window remains the fallback.
      if (event.isTrusted && target?.isConnected && typeof target.setPointerCapture === 'function') {
        const hostCapture = path.some(item => item instanceof doc.defaultView!.Element && item.hasPointerCapture?.(event.pointerId));
        if (!hostCapture) {
          try { target.setPointerCapture(event.pointerId); lockedPanCaptures.set(event.pointerId, target); }
          catch (error) { if (!(error instanceof doc.defaultView!.DOMException && error.name === 'NotFoundError')) { stopPan({ pointerId: event.pointerId, type: 'pointercancel' } as PointerEvent); throw error; } }
        }
      }
    }
    if (viewportGesture === undefined && (!lockedPan || gesturePolicy.paneDragThreshold === 0)) viewportGesture = viewportController.begin(event);
    if (destroyed || !pointers.has(event.pointerId)) return;
    if (!lockedPan) root.setPointerCapture?.(event.pointerId);
  }, { signal: canvasListenerController.signal });
  const pendingNodeDragEvents: { type: WorkflowNodeDragEventType; nativeEvent: Event | null; node: WorkflowCanvasNode; nodes: WorkflowCanvasNode[]; outcome?: WorkflowNodeDragEvent['outcome'] }[] = [];
  let dispatchingNodeDrag = false;
  const emitNodeDrag = (type: WorkflowNodeDragEventType, value: NonNullable<typeof drag>, nativeEvent: Event | null, outcome?: WorkflowNodeDragEvent['outcome']) => {
    if (destroyed || (type !== 'nodeDragStart' && !value.nodeDragStarted)) return;
    if (type === 'nodeDragStart') value.nodeDragStarted = true;
    const positions = new Map(dragPositions(value).map(item => [item.id, item.position]));
    const moved = [...positions].flatMap(([id, position]) => { const node = graphState.getNode(id) ?? (id === value.node.id ? value.node : undefined); return node ? [{ ...node, position }] : []; });
    const active = moved.find(node => node.id === value.node.id) ?? { ...value.node, position: { x: value.previewX, y: value.previewY } };
    const snapshot = snapshotWorkflowEventData({ node: active, nodes: moved });
    pendingNodeDragEvents.push({ type, nativeEvent, ...snapshot, ...(outcome ? { outcome } : {}) });
    if (dispatchingNodeDrag) return;
    dispatchingNodeDrag = true;
    let failure: unknown; let failed = false;
    try {
      for (let i = 0; i < pendingNodeDragEvents.length; i++) {
        const event = pendingNodeDragEvents[i]!;
        if ((event.type === 'nodeDragStart' || event.type === 'nodeDragStop') && !destroyed) {
          const custom = customNodes.get(event.node.id); const node = nodes.get(event.node.id);
          if (custom && node && !custom.handle.failed) updateRenderer(custom.handle, nodeRendererContext(node, custom.type, custom.container));
        }
        const listeners = nodeDragListeners.get(event.type);
        if (!listeners) continue;
        for (const listener of [...listeners]) if (listeners.has(listener) && !destroyed) {
          try { const data = snapshotWorkflowEventData({ node: event.node, nodes: event.nodes }); listener(Object.freeze({ ...event, ...data, instance: interactionEvents.instance })); }
          catch (error) { if (!failed) { failed = true; failure = error; } }
        }
      }
    } finally { pendingNodeDragEvents.length = 0; dispatchingNodeDrag = false; }
    if (failed) throw failure;
  };
  const startNodeDrag = (input: Event | null, moving: boolean) => {
    if (!drag || drag.nodeDragStarted || drag.multiTouchAborted) return;
    const activeDrag = drag; cancelAsyncFit();
    if (destroyed || drag !== activeDrag) return;
    const active = drag;
    const modifierEvent = input instanceof doc.defaultView!.MouseEvent ? input : undefined;
    const multi = gestureKeys.matches(gesturePolicy.multiSelectionKey, modifierEvent);
    const node = nodes.get(active.node.id);
    if (multi) {
      if (gesturePolicy.selectNodesOnDrag && node && canSelect(node)) select(active.node.id, true);
      if (destroyed || drag !== active) return;
      const grabbed = nodes.get(active.node.id);
      if (!grabbed || !canDrag(grabbed)) return;
      const chosen = visibleNodes.filter(item => (item.selected || item.id === grabbed.id) && canDrag(item));
      const groups = dragGroupFor(chosen);
      active.group = groups.group; active.visualGroup = groups.visualGroup;
      active.node = grabbed; active.originX = grabbed.position.x; active.originY = grabbed.position.y;
      active.previewX = active.originX; active.previewY = active.originY;
    } else if (!node?.selected) {
      if (!gesturePolicy.selectNodesOnDrag) select();
      else if (sourceSelection || active.selectionDeferred) select(active.node.id);
      if (destroyed || drag !== active) return;
    }
    if (options.multiDragSnapReference === 'selection' && drag.group.size > 1) {
      const firstId = drag.group.keys().next().value;
      const rect = firstId === undefined ? undefined : absoluteRects.get(firstId);
      if (rect) {
        drag.snapReference = { x: rect.x, y: rect.y };
        drag.snapAbsolute = new Map([...drag.group.keys()].flatMap(id => { const item = absoluteRects.get(id); return item ? [[id, { x: item.x, y: item.y }] as const] : []; }));
      }
    }
    if (active.delayedCapture && moving) {
      detachPendingDragListeners();
      active.delayedCapture = false;
      try { active.element.setPointerCapture?.(active.pointerId); }
      catch (error) { try { stopPan({ pointerId: active.pointerId, type: 'pointercancel' } as PointerEvent); } catch (failure) { throw new AggregateError([error, failure], 'Drag capture and cancellation failed.'); } throw error; }
    }
    active.lastPositions = new Map(dragPositions(active).filter(item => active.group.has(item.id)).map(item => [item.id, item.position]));
    drag.moved = moving; if (moving) { emitMove('start', dragPositions(drag)); if (drag !== active || destroyed) return; }
    emitNodeDrag('nodeDragStart', drag, input); if (drag !== active || destroyed) return;
    if (drag.group.size > 1 || graph.nodes.filter(node => node.selected).length > 1) {
      const activeDrag = drag; const token = selectionGestures.start('drag', selectedSnapshot(), input);
      if (drag === activeDrag) activeDrag.selectionToken = token;
      else if (token && !destroyed) selectionGestures.end(token, selectedSnapshot(), 'cancelled', null);
      if (!drag || destroyed) return;
    }
  };
  // `parentElement`: a 'parent' extent measured against the parent's rendered box when that parent moves in the drag.
  type AlignmentPreviewNode = { id: string; element: HTMLElement; position: Point; extents: WorkflowCoordinateExtent[]; parentElement?: HTMLElement };
  const captureUnalignedPositions = (active: NonNullable<typeof drag>): AlignmentPreviewNode[] | undefined => {
    if (!restoredNodeSizes.size || layoutPreview || resizeSession.getState() || hierarchyOptions.parentPolicy === 'any-node') return;
    const positions: AlignmentPreviewNode[] = [];
    let hasRestoredExtent = false;
    for (const id of active.group.keys()) {
      const node = nodes.get(id); const element = elements.get(id); const position = absoluteRects.get(id);
      // Groups and custom renderers are measured through their wrapper, which carries `data-node-id` and the preview `left`/`top`.
      if (!node || !element || !position) return;
      // Absolute rendered boxes already include the node origin. Mirror the
      // extents applied by `constrainMovement`, in absolute coordinates.
      const extents: WorkflowCoordinateExtent[] = [];
      const parentRect = node.parentId ? absoluteRects.get(node.parentId) : undefined;
      if (node.parentId && !parentRect) return;
      // A descendant of a dragged node moves rigidly with it; only its rendered box is reconciled, its own extents do not apply.
      if (node.parentId && active.group.has(node.parentId)) {
        const parentElement = node.extent === 'parent' && !node.expandParent ? elements.get(node.parentId) : undefined;
        positions.push({ id, element, position, extents: [], ...(parentElement ? { parentElement } : {}) }); continue;
      }
      if (nodeExtent && (node.parentId || !Array.isArray(node.extent))) extents.push(nodeExtent);
      if (parentRect && node.extent === 'parent' && !node.expandParent) extents.push([[parentRect.x, parentRect.y], [parentRect.x + parentRect.width, parentRect.y + parentRect.height]]);
      if (Array.isArray(node.extent)) {
        const box = node.extent as WorkflowCoordinateExtent; const x = parentRect?.x ?? 0, y = parentRect?.y ?? 0;
        extents.push([[x + box[0][0], y + box[0][1]], [x + box[1][0], y + box[1][1]]]);
      }
      positions.push({ id, element, position, extents });
      if (extents.length && restoredNodeSizes.has(id)) hasRestoredExtent = true;
    }
    if (!hasRestoredExtent) return undefined;
    // Decision 8 (F14-A): a snap can resize nodes that are not dragged (host CSS keyed on another node's position), so
    // verify every visible extent-bound node, with a live parent box when its parent moves in this drag.
    const included = new Set(positions.map(item => item.id));
    for (const node of visibleNodes) {
      if (included.has(node.id) || !node.extent || !node.parentId) continue;
      const element = elements.get(node.id); const position = absoluteRects.get(node.id); if (!element || !position) continue;
      const parentMoves = active.group.has(node.parentId); const parentRect = absoluteRects.get(node.parentId);
      if (node.extent === 'parent') {
        if (node.expandParent) continue;
        if (parentMoves) { const parentElement = elements.get(node.parentId); if (!parentElement) return undefined; positions.push({ id: node.id, element, position, extents: [], parentElement }); }
        else if (parentRect) positions.push({ id: node.id, element, position, extents: [[[parentRect.x, parentRect.y], [parentRect.x + parentRect.width, parentRect.y + parentRect.height]]] });
      } else if (Array.isArray(node.extent) && parentRect && !parentMoves) {
        const box = node.extent as WorkflowCoordinateExtent; positions.push({ id: node.id, element, position, extents: [[[parentRect.x + box[0][0], parentRect.y + box[0][1]], [parentRect.x + box[1][0], parentRect.y + box[1][1]]]] });
      }
    }
    return positions;
  };
  const renderedDragFitsExtents = (preview: readonly AlignmentPreviewNode[]): boolean | undefined => {
    const view = doc.defaultView; if (!view) return undefined;
    const ordinaryAxes = (style: CSSStyleDeclaration) =>
      (!style.translate || style.translate === 'none') && (!style.rotate || style.rotate === 'none') &&
      (!style.scale || style.scale === 'none') && (!style.offsetPath || style.offsetPath === 'none') &&
      (!style.zoom || style.zoom === '1' || style.zoom === 'normal');
    // Use native rendered edges. CSSOM serializes used widths with insufficient
    // precision for an edge close to a coordinate limit. At non-unit zoom the
    // scene must be an axis-aligned uniform scale about its origin; rendered
    // client offsets are then divided by that scale.
    const zoom = viewport.zoom;
    if (!(zoom > 0) || !Number.isFinite(zoom) || scene.scrollLeft || scene.scrollTop) return;
    const sceneScaleOnly = (style: CSSStyleDeclaration) => {
      if (zoom === 1) return !!transformTranslation(scene);
      if ((style.translate && style.translate !== 'none') || style.transformOrigin.split(/\s+/).slice(0, 2).some(part => part !== '0px')) return false;
      try {
        const matrix = new view.DOMMatrixReadOnly(style.transform);
        return matrix.is2D && matrix.b === 0 && matrix.c === 0 && Math.abs(matrix.a - zoom) <= zoom * 1e-6 && Math.abs(matrix.d - zoom) <= zoom * 1e-6;
      } catch { return false; }
    };
    const sceneStyle = view.getComputedStyle(scene);
    if (!ordinaryAxes(sceneStyle) || sceneStyle.borderLeftWidth !== '0px' || sceneStyle.borderTopWidth !== '0px' || !sceneScaleOnly(sceneStyle)) return;
    // D9: the host chain (root and every ancestor: transforms, CSS zoom, shadow hosts) is the browser-composed pane
    // map. A uniform axis-aligned scale divides relative scene offsets; rotation, skew and singular maps stay fail-closed.
    const ancestorScale = paneHostScale(); if (ancestorScale === undefined) return;
    const sceneBox = scene.getBoundingClientRect();
    let fits = true;
    for (const { element, extents: staticExtents, parentElement } of preview) {
      if (!staticExtents.length && !parentElement) continue;
      const extents = [...staticExtents];
      if (parentElement) {
        if (parentElement.parentElement !== scene) return;
        const parentBox = parentElement.getBoundingClientRect(); const scale = zoom * ancestorScale;
        extents.push([[(parentBox.left - sceneBox.left) / scale, (parentBox.top - sceneBox.top) / scale], [(parentBox.right - sceneBox.left) / scale, (parentBox.bottom - sceneBox.top) / scale]]);
      }
      if (element.parentElement !== scene || element.offsetParent !== scene) return;
      const style = view.getComputedStyle(element);
      if (!ordinaryAxes(style) || style.transform !== 'none' || style.position !== 'absolute' ||
        style.left !== element.style.left || style.top !== element.style.top) return;
      const box = element.getBoundingClientRect();
      if (!(box.width > 0 && box.height > 0)) return;
      const scale = zoom * ancestorScale;
      for (const extent of extents) {
        if (scale === 1) {
          if (box.left - sceneBox.left < extent[0][0] || box.top - sceneBox.top < extent[0][1] ||
            box.right - sceneBox.left > extent[1][0] || box.bottom - sceneBox.top > extent[1][1]) fits = false;
          continue;
        }
        // Division by the scale adds only floating-point error; ignore error far
        // below one layout unit so an exactly touching edge still fits.
        const epsilon = 1e-7;
        if ((box.left - sceneBox.left) / scale < extent[0][0] - epsilon || (box.top - sceneBox.top) / scale < extent[0][1] - epsilon ||
          (box.right - sceneBox.left) / scale > extent[1][0] + epsilon || (box.bottom - sceneBox.top) / scale > extent[1][1] + epsilon) fits = false;
      }
    }
    return fits;
  };
  const updateDrag = (x: number, y: number, input: Event | null = null) => {
    if (!drag || drag.multiTouchAborted) return;
    const dx = x - drag.x;
    const dy = y - drag.y;
    if (!drag.nodeDragStarted) {
      if (Math.hypot(dx, dy) <= gesturePolicy.nodeDragThreshold) return;
      startNodeDrag(input, true);
      if (!drag || destroyed) return;
    } else if (!drag.moved) {
      if (dx === 0 && dy === 0) return;
      const active = drag;
      if (active.delayedCapture) {
        detachPendingDragListeners(); active.delayedCapture = false;
        try { active.element.setPointerCapture?.(active.pointerId); }
        catch (error) { try { stopPan({ pointerId: active.pointerId, type: 'pointercancel' } as PointerEvent); } catch (failure) { throw new AggregateError([error, failure], 'Drag capture and cancellation failed.'); } throw error; }
      }
      if (drag !== active || destroyed) return;
      active.moved = true; emitMove('start', dragPositions(active)); if (drag !== active || destroyed) return;
    }
      const moved = paneGestureDelta(drag, x, y); if (!moved) return;
      const flowX = moved.x; const flowY = moved.y;
      drag.previewX = drag.originX + flowX;
      drag.previewY = drag.originY + flowY;
      const grid = canvasSnapToGrid ? (canvasSnapGrid ?? [15, 15]) : undefined;
      if (grid && grid[0] > 0 && grid[1] > 0 && grid.every(Number.isFinite)) {
        if (drag.snapReference) {
          const refX = drag.snapReference.x + flowX; const refY = drag.snapReference.y + flowY;
          drag.previewX += snapWorkflowCoordinate(refX, grid[0]) - refX;
          drag.previewY += snapWorkflowCoordinate(refY, grid[1]) - refY;
        } else { drag.previewX = snapWorkflowCoordinate(drag.previewX, grid[0]); drag.previewY = snapWorkflowCoordinate(drag.previewY, grid[1]); }
      }
      // Extent constraints use committed geometry. Without any extent, constraining is
      // the identity operation, so the second preview resolve below is sufficient.
      const previousX = drag.previewX; const previousY = drag.previewY;
      const needsBaseline = !!nodeExtent || !!layoutPreview || !!resizeSession.getState() || [...drag.group.keys()].some(id => { const node = nodes.get(id); return !node || node.extent !== undefined; });
      let limited = { x: previousX - drag.originX, y: previousY - drag.originY };
      if (needsBaseline) {
        drag.previewX = drag.originX; drag.previewY = drag.originY; drag.snapApplied = false; refreshPreviewPositions();
        limited = constrainMovement(drag.group.keys(), limited.x, limited.y);
      }
      drag.previewX = drag.originX + limited.x; drag.previewY = drag.originY + limited.y;
      drag.snapApplied = !!grid && !!drag.snapReference;
      refreshPreviewPositions();
      let candidateGuides: WorkflowAlignment | undefined;
      let unsnappedNodes: AlignmentPreviewNode[] | undefined;
      if (options.alignment && (options.alignment.snap !== false || !restoredNodeSizes.size)) {
        // Decision 8 (i-b): guides and snap use the measured box. Write the unsnapped preview, then re-read sizes, so host
        // CSS that depends on the new position is reflected before alignment.
        for (const id of drag.group.keys()) { const element = elements.get(id); const rect = absoluteRects.get(id); if (element && rect) { element.style.left = `${rect.x}px`; element.style.top = `${rect.y}px`; } }
        refreshPreviewPositions();
        const moving = absoluteRects.get(drag.node.id);
        if (moving) {
          const candidates = alignmentCandidates(drag, false);
          const guides = findWorkflowAlignment(moving, candidates, { tolerance: options.alignment.tolerance ?? 5, zoom: viewport.zoom });
          if (options.alignment.snap !== false) {
            if (guides.x?.delta || guides.y?.delta) unsnappedNodes = captureUnalignedPositions(drag);
            // `absoluteRects` already reflects the limited drag preview. Only
            // constrain the additional snap adjustment against that geometry.
            const adjustment = constrainMovement(drag.group.keys(), guides.x?.delta ?? 0, guides.y?.delta ?? 0);
            const snapped = { x: limited.x + adjustment.x, y: limited.y + adjustment.y };
            if (guides.x && adjustment.x !== guides.x.delta) delete guides.x;
            if (guides.y && adjustment.y !== guides.y.delta) delete guides.y;
            drag.previewX = drag.originX + snapped.x; drag.previewY = drag.originY + snapped.y;
            refreshPreviewPositions();
            // Selection-grid rounding can change the actual snap result. Keep
            // the grid preview on any axis that cannot reach its guide exactly.
            for (let pass = 0; pass < 2; pass++) {
              const rect = absoluteRects.get(drag.node.id); let changed = false;
              for (const axis of ['x', 'y'] as const) {
                const guide = guides[axis]; if (!guide) continue;
                const size = axis === 'x' ? 'width' : 'height';
                // The preview is converted through the node origin (position − origin × fractional size), which can leave a
                // floating-point remainder far below one layout unit; that remainder is not a missed guide.
                if (rect && [rect[axis], rect[axis] + rect[size] / 2, rect[axis] + rect[size]].some(edge => Math.abs(edge - guide.coordinate) <= 1e-7)) continue;
                delete guides[axis]; changed = true;
                if (axis === 'x') drag.previewX = drag.originX + limited.x;
                else drag.previewY = drag.originY + limited.y;
              }
              if (!changed) break;
              refreshPreviewPositions();
            }
            const actual = absoluteRects.get(drag.node.id);
            for (const axis of ['x', 'y'] as const) {
              const guide = guides[axis]; if (!guide) continue;
              const target = absoluteRects.get(guide.targetId);
              if (!actual || !target) { delete guides[axis]; continue; }
              const start = axis === 'x' ? 'y' : 'x'; const size = axis === 'x' ? 'height' : 'width';
              guide.from = Math.min(actual[start], target[start]);
              guide.to = Math.max(actual[start] + actual[size], target[start] + target[size]);
            }
          }
          candidateGuides = guides; showAlignmentGuides(guides);
        } else clearAlignmentGuides();
      }
      let overlayLeft = Infinity, overlayTop = Infinity, overlayRight = -Infinity, overlayBottom = -Infinity;
      for (const item of visibleNodes) {
        const element = elements.get(item.id); const position = dragPosition(item);
        if (element) { element.style.left = `${position.x}px`; element.style.top = `${position.y}px`; }
        const rect = selectionOverlay && item.selected ? absoluteRects.get(item.id) : undefined;
        if (rect) { overlayLeft = Math.min(overlayLeft, rect.x); overlayTop = Math.min(overlayTop, rect.y); overlayRight = Math.max(overlayRight, rect.x + rect.width); overlayBottom = Math.max(overlayBottom, rect.y + rect.height); }
      }
      if (unsnappedNodes && candidateGuides && (candidateGuides.x || candidateGuides.y)) {
        const moved = unsnappedNodes.flatMap(({ id, element, position }) => {
          const aligned = absoluteRects.get(id);
          return aligned && (aligned.x !== position.x || aligned.y !== position.y) ? [{ element, position, aligned }] : [];
        });
        // Reconcile the optional snap before publishing drag progress. Check the
        // fallback too, since its position and guide styles can also affect CSS.
        // The optional snap is kept only when its rendered box is proven to fit; an unverifiable snap falls back to the
        // constrained, unsnapped preview. The snap is restored only when both positions are proven not to fit.
        const alignedFits = moved.length ? renderedDragFitsExtents(unsnappedNodes) : true;
        if (alignedFits !== true) {
          clearAlignmentGuides();
          for (const { element, position } of moved) { element.style.left = `${position.x}px`; element.style.top = `${position.y}px`; }
          if (alignedFits === undefined || renderedDragFitsExtents(unsnappedNodes) !== false) {
            drag.previewX = drag.originX + limited.x; drag.previewY = drag.originY + limited.y;
            // Descendants follow their parent's preview, so re-place every visible node from the reverted preview.
            refreshPreviewPositions();
            for (const item of visibleNodes) { const element = elements.get(item.id); if (!element) continue; const position = dragPosition(item); element.style.left = `${position.x}px`; element.style.top = `${position.y}px`; }
          } else {
            for (const { element, aligned } of moved) { element.style.left = `${aligned.x}px`; element.style.top = `${aligned.y}px`; }
            showAlignmentGuides(candidateGuides);
          }
        }
      }
      // Decision 8 (i-b): verify a snap after render. If host CSS resizes the node at the snapped position so that its
      // measured box no longer meets the guide, drop that axis and keep the unsnapped preview for it.
      if (options.alignment && options.alignment.snap !== false && candidateGuides && (candidateGuides.x || candidateGuides.y)) {
        refreshPreviewPositions(); const rendered = absoluteRects.get(drag.node.id); let missed = false;
        for (const axis of ['x', 'y'] as const) {
          const guide = candidateGuides[axis]; if (!guide || !guide.delta) continue;
          const size = axis === 'x' ? 'width' : 'height';
          if (rendered && [rendered[axis], rendered[axis] + rendered[size] / 2, rendered[axis] + rendered[size]].some(edge => Math.abs(edge - guide.coordinate) <= 1e-7)) continue;
          delete candidateGuides[axis]; missed = true;
          if (axis === 'x') drag.previewX = drag.originX + limited.x; else drag.previewY = drag.originY + limited.y;
        }
        if (missed) {
          refreshPreviewPositions();
          for (const item of visibleNodes) { const element = elements.get(item.id); if (!element) continue; const position = dragPosition(item); element.style.left = `${position.x}px`; element.style.top = `${position.y}px`; }
          clearAlignmentGuides(); if (candidateGuides.x || candidateGuides.y) showAlignmentGuides(candidateGuides);
        }
      }
      if (restoredNodeSizes.size) {
        // Host CSS may use the position style to change a restored node's size.
        // Resolve again after applying the preview so synchronous queries and Fit
        // observe that size before the scheduled routing frame.
        refreshPreviewPositions();
        if (selectionOverlay) {
          overlayLeft = Infinity; overlayTop = Infinity; overlayRight = -Infinity; overlayBottom = -Infinity;
          for (const item of visibleNodes) if (item.selected) {
            const modelRect = absoluteRects.get(item.id); if (!modelRect) continue;
            const rect = fitNodeRect(item, modelRect);
            overlayLeft = Math.min(overlayLeft, rect.x); overlayTop = Math.min(overlayTop, rect.y); overlayRight = Math.max(overlayRight, rect.x + rect.width); overlayBottom = Math.max(overlayBottom, rect.y + rect.height);
          }
        }
        if (options.alignment?.snap === false) {
          const moving = absoluteRects.get(drag.node.id);
          if (moving) showAlignmentGuides(findWorkflowAlignment(fitNodeRect(drag.node, moving), alignmentCandidates(drag, true), { tolerance: options.alignment.tolerance ?? 5, zoom: viewport.zoom }));
          else clearAlignmentGuides();
        }
      }
      if (selectionOverlay && Number.isFinite(overlayLeft)) { Object.assign(selectionOverlay.style, { left: `${overlayLeft}px`, top: `${overlayTop}px`, width: `${overlayRight - overlayLeft}px`, height: `${overlayBottom - overlayTop}px`, transform: '' }); }
      const active = drag; const positions = dragPositions(active);
      let changed = false;
      for (const item of positions) if (active.group.has(item.id)) {
        const previous = active.lastPositions?.get(item.id);
        if (!previous || previous.x !== item.position.x || previous.y !== item.position.y) changed = true;
        active.lastPositions?.set(item.id, item.position);
      }
      if (changed) active.positionChanged = true;
      emitMove('progress', positions);
      if (drag === active && !destroyed && changed) emitNodeDrag('nodeDrag', active, input);
      if (drag === active && active.selectionToken && !destroyed && !(selectionGestures.canSkipUnobservedProgress() && graphState.canSkipSnapshotRead?.())) selectionGestures.progress(active.selectionToken, selectedSnapshot(), input);
      if (drag === active && !destroyed) scheduleRoute();
  };
  const scheduleMovePan = (point: { x: number; y: number }) => {
    latestMovePanPoint = { ...point };
    const view = doc.defaultView; const speed = autoPanPolicy.node.speed;
    if (!autoPanPolicy.node.enabled || speed === 0 || !view?.requestAnimationFrame || movePanFrame !== undefined || (drag?.touch && activeTouchPointers.size > 1)) return;
    const initialRect = root.getBoundingClientRect();
    const band = autoPanPolicy.node.acceleration === 'vue-flow' ? 40 : 32;
    if (initialRect.width <= 0 || initialRect.height <= 0 || (point.x >= initialRect.left + band && point.x <= initialRect.right - band && point.y >= initialRect.top + band && point.y <= initialRect.bottom - band)) return;
    const tick = () => {
      movePanFrame = undefined;
      const owner = drag; if (!owner || destroyed) return;
      const rect = root.getBoundingClientRect(); if (rect.width <= 0 || rect.height <= 0) return;
      const sourceAcceleration = autoPanPolicy.node.acceleration === 'vue-flow';
      const dx = sourceAcceleration ? workflowAutoPanVelocity(point.x - rect.left, rect.width, speed) : point.x < rect.left + 32 ? speed : point.x > rect.right - 32 ? -speed : 0;
      const dy = sourceAcceleration ? workflowAutoPanVelocity(point.y - rect.top, rect.height, speed) : point.y < rect.top + 32 ? speed : point.y > rect.bottom - 32 ? -speed : 0;
      if (!dx && !dy) return;
      const before = { ...viewport }; const target = viewportController.normalize({ ...viewport, x: viewport.x + dx, y: viewport.y + dy });
      pendingMovePan = { owner, point: { ...point }, before, target };
      try {
        movePanOutcome = undefined; movePanInFlight = true;
        try { viewport = { ...target }; renderViewport(); } finally { movePanInFlight = false; }
        if (drag !== owner || destroyed) { pendingMovePan = undefined; return; }
        const movedX = viewport.x - before.x, movedY = viewport.y - before.y;
        if (movedX || movedY) {
          pendingMovePan = undefined; updateDrag(point.x, point.y);
          if (drag === owner && !destroyed && equivalentSelection(viewport, target)) scheduleMovePan(point);
        } else if (movePanOutcome !== 'proposed') pendingMovePan = undefined;
      } catch (error) { try { if (drag === owner) stopPan({ pointerId: owner.pointerId, type: 'pointercancel' } as PointerEvent); } finally { stopMovePan(); if (!destroyed) lifecycle.reportError({ code: 'MOVE_AUTOPAN_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'movement' }); } }
    };
    movePanFrame = view.requestAnimationFrame(tick);
  };
  resumeMovePan = (proposalId) => {
    if (movePanInFlight || !pendingMovePan) return;
    const pending = pendingMovePan; pendingMovePan = undefined;
    if (destroyed || drag !== pending.owner || (proposalId !== undefined && proposalId !== pending.proposalId) || !equivalentSelection(viewport, pending.target)) return;
    const dx = viewport.x - pending.before.x, dy = viewport.y - pending.before.y;
    if (!dx && !dy) return;
    updateDrag(pending.point.x, pending.point.y);
    if (!destroyed && drag === pending.owner) scheduleMovePan(pending.point);
  };
  const sourceBoxSelection = (value: NonNullable<typeof box>) => {
    const left=(Math.min(value.x,value.currentX)-viewport.x)/viewport.zoom,right=(Math.max(value.x,value.currentX)-viewport.x)/viewport.zoom,top=(Math.min(value.y,value.currentY)-viewport.y)/viewport.zoom,bottom=(Math.max(value.y,value.currentY)-viewport.y)/viewport.zoom;
    if(sourceSpatialDirty||!sourceSpatialIndex){sourceSpatialNodes=new Map(visibleNodes.map(node=>[node.id,node]));const rectangles=visibleNodes.flatMap(node=>{const dimensions=size(node,defaultWidth()),position=dragPosition(node);return dimensions.width>0&&dimensions.height>0?[{id:node.id,x:position.x,y:position.y,...dimensions}]:[];});sourceSpatialIndex=createWorkflowControlOccluderIndex(rectangles);sourceSpatialDirty=false;}
    const ids=new Set<string>();for(const id of sourceSpatialIndex.query({x:left,y:top,width:right-left,height:bottom-top})){const node=sourceSpatialNodes.get(id);if(!node||!canSelect(node))continue;const dimensions=size(node,defaultWidth()),position=dragPosition(node);const inside=gesturePolicy.selectionMode==='full'?position.x>=left&&position.x+dimensions.width<=right&&position.y>=top&&position.y+dimensions.height<=bottom:position.x<right&&position.x+dimensions.width>left&&position.y<bottom&&position.y+dimensions.height>top;if(inside)ids.add(node.id);}
    const edges=sourceSelectionEdges!.select(ids,canSelect,`${String(defaultEdgeOptions?.selectable)}:${String(interaction.get().elementsSelectable)}`);return {ids,edges};
  };
  const cancelSourceBox = (current:NonNullable<typeof box>,event:Event | null) => { if(box!==current)return;box=undefined;stopSelectionPan();current.element.remove();try{if(current.captureTarget.hasPointerCapture?.(current.pointerId))current.captureTarget.releasePointerCapture(current.pointerId);}finally{if(!destroyed&&current.selectionToken)selectionGestures.end(current.selectionToken,selectedSnapshot(),'cancelled',event);} };
  const renderSelectionBox = (current: NonNullable<typeof box>, event: Event | null) => {
    if (box !== current || current.pendingThreshold || destroyed) return;
      Object.assign(current.element.style, { left: `${Math.min(current.x, current.currentX)}px`, top: `${Math.min(current.y, current.currentY)}px`, width: `${Math.abs(current.currentX - current.x)}px`, height: `${Math.abs(current.currentY - current.y)}px` });
      if(sourceSelection){const {ids,edges}=sourceBoxSelection(current);const same=(a:Set<string>,b:Set<string>)=>a.size===b.size&&[...a].every(id=>b.has(id));const nodesChanged=!same(current.sourceNodes!,ids),edgesChanged=!same(current.sourceEdges!,edges);current.sourceNodes=ids;current.sourceEdges=edges;if(nodesChanged||edgesChanged){let outcome:SourceChangesDispatchResult,proposed=false;const off=graphState.subscribeProposals(()=>{proposed=true;});try{outcome=sourceSelection.replaceBox([...ids],[...edges],nodesChanged,edgesChanged);}catch(error){cancelSourceBox(current,event);throw error;}finally{off();}current.sourceProposed=current.sourceProposed||proposed||!!(nodesChanged&&sourceSelectionOptions?.managed.nodes===false&&sourceSelectionOptions.onNodesChange)||!!(edgesChanged&&sourceSelectionOptions?.managed.edges===false&&sourceSelectionOptions.onEdgesChange);if(outcome==='superseded'||box!==current||destroyed){cancelSourceBox(current,event);return;}}}
      if (box !== current || destroyed) return;
      current.selectionActive = true;
      if (current.selectionToken && !(selectionGestures.canSkipUnobservedProgress() && graphState.canSkipSnapshotRead?.())) selectionGestures.progress(current.selectionToken, selectedSnapshot(), event);
  };
  let synchronizingSelection = false; let selectionSyncQueued = false;
  syncSelectionViewport = () => {
    if (!box || destroyed) return;
    if (synchronizingSelection) { selectionSyncQueued = true; return; }
    synchronizingSelection = true;
    try {
      do {
        selectionSyncQueued = false; const current: NonNullable<typeof box> | undefined = box; if (!current || destroyed) break;
        const x = current.flowX * viewport.zoom + viewport.x; const y = current.flowY * viewport.zoom + viewport.y;
        if (x === current.x && y === current.y) continue;
        current.x = x; current.y = y;
        if (!current.pendingThreshold) { renderSelectionBox(current, null); if (box === current && !destroyed) scheduleSelectionPan(); }
      } while (selectionSyncQueued);
    } finally { synchronizingSelection = false; }
  };
  scheduleSelectionPan = () => {
    const view = doc.defaultView; const speed = autoPanPolicy.selection.speed;
    if (!box || box.pendingThreshold || !autoPanPolicy.selection.enabled || speed === 0 || !view?.requestAnimationFrame || selectionPanFrame !== undefined) return;
    const movement = (value: number, size: number) => workflowAutoPanVelocity(value, size, speed);
    const rect = root.getBoundingClientRect(); if (!(rect.width > 0 && rect.height > 0)) return;
    if (!movement(box.currentX, rect.width) && !movement(box.currentY, rect.height)) return;
    const current = box;
    selectionPanFrame = view.requestAnimationFrame(() => {
      selectionPanFrame = undefined; if (destroyed || box !== current) return;
      const bounds = root.getBoundingClientRect(); if (!(bounds.width > 0 && bounds.height > 0)) return;
      const dx = movement(current.currentX, bounds.width); const dy = movement(current.currentY, bounds.height); if (!dx && !dy) return;
      const before = { ...viewport };
      try {
        viewport = { ...viewport, x: viewport.x + dx, y: viewport.y + dy }; renderViewport();
        // Controlled/deferred, rejected and clamped viewports must not generate an endless proposal loop.
        if (box === current && !destroyed && (viewport.x !== before.x || viewport.y !== before.y)) scheduleSelectionPan();
      } catch (error) {
        try { cancelSourceBox(current, null); } finally { if (!destroyed) lifecycle.reportError({ code:'SELECTION_AUTOPAN_FAILED', message:error instanceof Error ? error.message : String(error), stage:'viewport' }); }
      }
    });
  };
  // A native text drag would cancel the active pane pointer gesture.
  // Other host drag-and-drop interactions remain untouched.
  root.addEventListener('dragstart', event => { if (pan) event.preventDefault(); }, { capture: true, signal: canvasListenerController.signal });
  doc.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    activeTouchPointers.add(event.pointerId);
    if (pendingPaneResize && pendingPaneResize.event.pointerId !== event.pointerId) pendingPaneCleanup?.(); if (pendingPaneEdge && pendingPaneEdge.event.pointerId !== event.pointerId) pendingPaneEdgeCleanup?.();
    if (drag?.touch && activeTouchPointers.size > 1) stopMovePan();
  }, { capture:true, passive:true, signal:canvasListenerController.signal });
  root.addEventListener('pointerdown', event => {
    if (event.pointerType !== 'touch') return;
    const edgeTouch=activePaneEdgeTouch;
    if (edgeTouch && edgeTouch.pointer !== event.pointerId && (event.target === scene || event.target === root) && navigationGestures.zoomOnPinch && edgeEdit?.pointerId === edgeTouch.pointer) {
      const currentEdit = edgeEdit;
      const after = (native: PointerEvent) => {
        if (native !== event) return;
        doc.defaultView!.removeEventListener('pointerdown', after);
        if (event.defaultPrevented || destroyed || activePaneEdgeTouch !== edgeTouch || edgeEdit !== currentEdit || !activeTouchPointers.has(edgeTouch.pointer) || !activeTouchPointers.has(event.pointerId)) return;
        activePaneEdgeTouch = undefined;
        const revision = graphRevision; const oldViewport = { ...viewport };
        try { cancelEdgeEdit(true); }
        catch (error) {
          if (!destroyed && !edgeEdit && !drag && !box && !pan && !resizePointer && !connectionSession.getState() && root.hasPointerCapture?.(edgeTouch.pointer)) root.releasePointerCapture(edgeTouch.pointer);
          throw error;
        }
        if (destroyed || edgeEdit || drag || box || pan || resizePointer || connectionSession.getState() || viewportGesture !== undefined || graphRevision !== revision || oldViewport.x !== viewport.x || oldViewport.y !== viewport.y || oldViewport.zoom !== viewport.zoom || !root.hasPointerCapture?.(edgeTouch.pointer)) {
          if (!destroyed && !edgeEdit && !drag && !box && !pan && !resizePointer && !connectionSession.getState() && root.hasPointerCapture?.(edgeTouch.pointer)) root.releasePointerCapture(edgeTouch.pointer);
          return;
        }
        const primaryPoint = { x: edgeTouch.x, y: edgeTouch.y };
        const secondaryPoint = { x: event.clientX, y: event.clientY };
        const ownedPan = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, originX: event.clientX, originY: event.clientY, moved: false };
        pointers.set(edgeTouch.pointer, primaryPoint);
        pointers.set(event.pointerId, secondaryPoint);
        pan = ownedPan;
        // Keep each point's identity through reentrant moves. A new pointerdown
        // replaces the map value and remains owned by the replacement gesture.
        const lease = new Map([[edgeTouch.pointer, primaryPoint], [event.pointerId, secondaryPoint]]);
        paneEdgeStartLease = lease;
        let observedSession: number | undefined; let stale = false;
        const unsubscribe = viewportController.subscribe(change => {
          if (change.type === 'start' && observedSession === undefined && change.nativeEvent === event) observedSession = change.session;
          else if (change.type === 'start' && observedSession !== undefined && change.session !== observedSession) stale = true;
          if ((change.type === 'cancel' || change.type === 'end') && change.session === observedSession) stale = true;
        });
        const cleanup = () => {
          if (pointers.get(edgeTouch.pointer) === primaryPoint) pointers.delete(edgeTouch.pointer);
          if (pointers.get(event.pointerId) === secondaryPoint) pointers.delete(event.pointerId);
          if (pan === ownedPan) pan = undefined;
          // Another gesture may have acquired the root capture in a callback.
          // In that case retain it until the native pointerup/cancel.
          if (!destroyed && !pan && !box && !drag && !edgeEdit && !resizePointer && !connectionSession.getState() && root.hasPointerCapture?.(edgeTouch.pointer)) root.releasePointerCapture(edgeTouch.pointer);
        };
        let session: number;
        try { session = viewportController.begin(event); }
        catch (error) {
          unsubscribe();
          if (paneEdgeStartLease === lease) paneEdgeStartLease = undefined;
          try { cleanup(); } catch (cleanupError) { throw new AggregateError([error, cleanupError], 'Pinch start and cleanup failed.'); }
          throw error;
        }
        unsubscribe();
        if (paneEdgeStartLease === lease) paneEdgeStartLease = undefined;
        if (!destroyed && !stale && observedSession === session && pan === ownedPan && viewportGesture === undefined && pointers.get(edgeTouch.pointer) === primaryPoint && pointers.get(event.pointerId) === secondaryPoint && graphRevision === revision && oldViewport.x === viewport.x && oldViewport.y === viewport.y && oldViewport.zoom === viewport.zoom && root.hasPointerCapture?.(edgeTouch.pointer)) {
          viewportGesture = session;
          paneEdgeSecondary = event.pointerId;
        } else {
          cleanup();
          if (!destroyed) viewportController.cancel(session, event);
        }
      };
      doc.defaultView!.addEventListener('pointerdown', after);
      doc.defaultView!.setTimeout(() => doc.defaultView!.removeEventListener('pointerdown', after), 0);
    }
  }, { capture: true, signal: canvasListenerController.signal });
  const releaseTouchPointer = (event: PointerEvent) => {
    if (activePaneEdgeTouch?.pointer === event.pointerId) activePaneEdgeTouch = undefined;
    const previous = activeTouchPointers.size; activeTouchPointers.delete(event.pointerId); const token = sourceTouchCleanup; if (token && !activeTouchPointers.size) doc.defaultView!.setTimeout(() => { if (sourceTouchCleanup === token && !activeTouchPointers.size) cancelActiveConnection(event); }, 0);
    if (previous > 1 && activeTouchPointers.size === 1 && drag?.touch && !drag.multiTouchAborted && drag.moved && activeTouchPointers.has(drag.pointerId) && latestMovePanPoint) scheduleMovePan(latestMovePanPoint);
  };
  for (const type of ['pointerup','pointercancel'] as const) doc.addEventListener(type, releaseTouchPointer, { capture:true, passive:true, signal:canvasListenerController.signal });
  // Long-press cancellation can be a non-composed event inside a shadow root.
  for (const type of ['pointerup','pointercancel'] as const) root.addEventListener(type, releaseTouchPointer, { capture:true, passive:true, signal:canvasListenerController.signal });
  const handlePointerMove = (event: PointerEvent) => {
    if (activePaneEdgeTouch && activePaneEdgeTouch.pointer === event.pointerId) { activePaneEdgeTouch.x = event.clientX; activePaneEdgeTouch.y = event.clientY; }
    const edgeCandidate=pendingPaneEdge;
    if(edgeCandidate && edgeCandidate.event.pointerId===event.pointerId && (event.clientX!==edgeCandidate.event.clientX || event.clientY!==edgeCandidate.event.clientY)) {
      pendingPaneEdgeCleanup?.();
      if(!event.defaultPrevented && !destroyed && !pendingPaneResize && !drag && !box && !edgeEdit && !resizePointer && !connectionSession.getState() && graphRevision===edgeCandidate.revision && ((pan && pan.pointerId===event.pointerId && pointers.size===1)||(!pan && pointers.size===0)) && paneEdgeEligible(edgeCandidate) && !event.defaultPrevented && !destroyed && !pendingPaneResize && !drag && !box && !edgeEdit && !resizePointer && !connectionSession.getState() && graphRevision===edgeCandidate.revision && ((pan && pan.pointerId===event.pointerId && pointers.size===1)||(!pan && pointers.size===0))) {
        const old=viewportGesture;viewportGesture=undefined;pan=undefined;pointers.delete(event.pointerId);viewportProposal=undefined;
        try {
          if(old!==undefined)viewportController.cancel(old,event);const checked={...viewport};
          if(destroyed||pan||box||drag||edgeEdit||resizePointer||connectionSession.getState()||graphRevision!==edgeCandidate.revision||!paneEdgeEligible(edgeCandidate)||destroyed||pan||box||drag||edgeEdit||resizePointer||connectionSession.getState()||graphRevision!==edgeCandidate.revision||checked.x!==viewport.x||checked.y!==viewport.y||checked.zoom!==viewport.zoom){
            if(!pan&&!box&&!drag&&!edgeEdit&&!resizePointer&&!connectionSession.getState()&&root.hasPointerCapture?.(event.pointerId))root.releasePointerCapture(event.pointerId);return;
          }
          const started = edgeControlStarts.get(edgeCandidate.control)?.(edgeCandidate.event, true);
          if (!started || edgeEdit !== started) {
            if (!pan && !box && !drag && !edgeEdit && !resizePointer && !connectionSession.getState() && root.hasPointerCapture?.(event.pointerId)) root.releasePointerCapture(event.pointerId);
            return;
          }
          if (edgeCandidate.event.pointerType === 'touch') activePaneEdgeTouch = { pointer: event.pointerId, x: event.clientX, y: event.clientY };
        } catch(error) { try { if(!pan&&!box&&!drag&&!edgeEdit&&!resizePointer&&!connectionSession.getState()&&root.hasPointerCapture?.(event.pointerId))root.releasePointerCapture(event.pointerId); } catch(cleanup) { throw new AggregateError([error,cleanup],'Pane edge edit and cleanup failed.'); } throw error; }
      }
    }
    const candidate = pendingPaneResize;
    if (candidate && candidate.event.pointerId === event.pointerId && (event.clientX !== candidate.event.clientX || event.clientY !== candidate.event.clientY)) {
      pendingPaneCleanup?.();
      if (!event.defaultPrevented && ((pointers.size === 1 && pan && pan.pointerId === event.pointerId && !pan.moved) || (!pan && pointers.size === 0)) && !drag && !box && !resizePointer && !resizeSession.getState() && graphRevision === candidate.revision) {
        const node = nodes.get(candidate.id); const original = candidate.event;
        if (node && resizeVisible(node) && paneResizeStillEligible(candidate) && !destroyed && graphRevision === candidate.revision) {
          const old = viewportGesture; viewportGesture = undefined; pan = undefined; pointers.delete(event.pointerId); viewportProposal = undefined;
          try {
            if (old !== undefined) viewportController.cancel(old, event);
            const checkedViewport = { ...viewport };
            if (destroyed || pan || box || drag || resizePointer || resizeSession.getState() || graphRevision !== candidate.revision || !paneResizeStillEligible(candidate) || destroyed || pan || box || drag || resizePointer || resizeSession.getState() || graphRevision !== candidate.revision || checkedViewport.x !== viewport.x || checkedViewport.y !== viewport.y || checkedViewport.zoom !== viewport.zoom) {
              if (!pan && !box && !drag && !resizePointer && !resizeSession.getState() && root.hasPointerCapture?.(event.pointerId)) root.releasePointerCapture(event.pointerId);
              return;
            }
            const startPane = paneMapper()?.(original.clientX, original.clientY); if (!startPane) return;
            const start = { id: event.pointerId, x: original.clientX, y: original.clientY, startPane, viewport: { ...viewport } };
            const generation = beginNodeResize(node, candidate.direction, original, 'lines');
            if (!destroyed && resizeSession.getState() && generation === resizeAxisGeneration) {
              resizePointer = start;
              if (!root.hasPointerCapture?.(event.pointerId)) root.setPointerCapture?.(event.pointerId);
              const delta = paneGestureDelta(start, event.clientX, event.clientY);
              if (delta) resizeSession.move(delta, event);
            }
          } catch (error) {
            try {
              if (resizePointer?.id === event.pointerId || resizeSession.getState()?.id === candidate.id) cancelResize(event, candidate.id);
              else if (!pan && !box && !drag && root.hasPointerCapture?.(event.pointerId)) root.releasePointerCapture(event.pointerId);
            } catch (failure) { throw new AggregateError([error, failure], 'Pane resize and cleanup failed.'); }
            throw error;
          }
          return;
        }
      }
    }
    if (edgeEdit && edgeEdit.pointerId === event.pointerId) {
      const edit = edgeEdit; const original = edit.initial[edit.index]!;
      const moved = paneGestureDelta({ x: edit.originX, y: edit.originY, startPane: edit.startPane, viewport: edit.viewport }, event.clientX, event.clientY); if (!moved) return;
      const dx = moved.x; const dy = moved.y;
      edit.points[edit.index] = { x: original.x + dx, y: original.y + dy }; edit.moved = true;
      try { renderEdges(); emitEdgeGeometry('progress', edit.edgeId, edit.points); } catch (error) { try { cancelEdgeEdit(); } catch (failure) { throw new AggregateError([error, failure], 'Edge edit and cleanup failed.'); } throw error; }
      return;
    }
    if (resizePointer && resizePointer.id === event.pointerId) {
      const resizeNodeId = resizeSession.getState()?.id;
      const delta = paneGestureDelta(resizePointer, event.clientX, event.clientY); if (!delta) return;
      try { resizeSession.move(delta, event); }
      catch (error) { try { cancelResize(event, resizeNodeId); } catch (failure) { throw new AggregateError([error, failure], 'Resize and cancellation failed.'); } throw error; }
      return;
    }
    if (box && box.pointerId === event.pointerId) {
      const boxPane = paneMapper()?.(event.clientX, event.clientY); if (!boxPane) return; box.currentX = boxPane.x; box.currentY = boxPane.y; box.currentClientX = event.clientX; box.currentClientY = event.clientY;
      if (box.pendingThreshold) {
        const threshold = (sourceSelection || gesturePolicy.selectionThresholdMode === 'vue-flow') && selectionPressed(event) ? 0 : gesturePolicy.paneDragThreshold;
        if (Math.hypot(box.currentClientX - box.startClientX, box.currentClientY - box.startClientY) <= threshold) return;
        const current = box; current.pendingThreshold = false;
        cancelAsyncFit();
        if (destroyed || box !== current) return;
        if(sourceSelection){const selectedNodes=graph.nodes.some(node=>node.selected),selectedEdges=graph.edges.some(edge=>edge.selected);let outcome:SourceChangesDispatchResult,proposed=false;const off=graphState.subscribeProposals(()=>{proposed=true;});try{outcome=sourceSelection.clear();}catch(error){cancelSourceBox(current,event);throw error;}finally{off();}current.sourceProposed=proposed||!!(selectedNodes&&sourceSelectionOptions?.managed.nodes===false&&sourceSelectionOptions.onNodesChange)||!!(selectedEdges&&sourceSelectionOptions?.managed.edges===false&&sourceSelectionOptions.onEdgesChange);if(outcome==='superseded'||box!==current||destroyed){cancelSourceBox(current,event);return;}}
        let token: symbol | undefined;try{token=selectionGestures.start('box', selectedSnapshot(), event);}catch(error){if(sourceSelection)cancelSourceBox(current,event);throw error;}
        if (box !== current || destroyed) { if (token && !destroyed) selectionGestures.end(token, selectedSnapshot(), 'cancelled', event); return; }
        current.selectionToken = token;
      }
      const current = box;
      if (current.currentX !== current.x || current.currentY !== current.y) cancelAsyncFit();
      if (destroyed || box !== current) return;
      // Keep an unmoved click on its original target; once selecting, keep capture on the
      // stable canvas so removal of that target cannot strand the gesture.
      if (current.captureTarget !== root && root.setPointerCapture && (current.currentX !== current.x || current.currentY !== current.y)) {
        current.captureTarget = root;
        root.setPointerCapture(event.pointerId);
      }
      stopSelectionPan(); renderSelectionBox(current, event); if (box === current && !destroyed) scheduleSelectionPan();
      return;
    }
    if (connectionPointer === undefined && connectionSession.getState()?.input === 'click') {
      try { connectionSession.movePointer({ x: event.clientX, y: event.clientY }, handleAt(event.clientX, event.clientY, event.target), { nativeEvent: nativeInput(event) }); }
      catch (error) { cancelActiveConnection(); throw error; }
      return;
    }
    if (connectionPointer !== undefined && connectionPointer === event.pointerId) {
      if (sourceTouchCleanup) return;
      // The release can be lost (another document, a host that stops it): a mouse that returns unpressed must not start.
      if (event.isTrusted && event.pointerType === 'mouse' && !(event.buttons & 1) && !connectionSession.getState()?.started) { cancelActiveConnection(event); return; }
      try { connectionSession.movePointer({ x: event.clientX, y: event.clientY }, handleAt(event.clientX, event.clientY, event.target), { nativeEvent: nativeInput(event) }); if (connectionSession.getState()?.started) { captureStartedConnection(event.pointerId); scheduleConnectionPan({ x: event.clientX, y: event.clientY }); } }
      catch (error) { cancelActiveConnection(); throw error; }
      return;
    }
    if (drag && drag.pointerId === event.pointerId && nodePinch?.drag !== drag) { if (drag.touch && activeTouchPointers.size > 1) drag.multiTouchAborted = true; stopMovePan(); updateDrag(event.clientX, event.clientY, event); if (drag?.moved && !drag.multiTouchAborted) scheduleMovePan({ x: event.clientX, y: event.clientY }); return; }
    const previous = pointers.get(event.pointerId);
    if (!previous) return;
    if (viewportGesture !== undefined && viewportProposal) viewport = { ...viewportProposal };
    if (pointers.size === 2) {
      if (viewportGesture === undefined && pendingLockedPanPointers.size) {
        const activePan = pan; viewportGesture = viewportController.begin(event);
        if (destroyed || pan !== activePan || !pointers.has(event.pointerId)) return;
      }
      const other = [...pointers].find(([id]) => id !== event.pointerId)?.[1];
      if (!other) return;
      const oldDistance = Math.hypot(previous.x - other.x, previous.y - other.y);
      const newDistance = Math.hypot(event.clientX - other.x, event.clientY - other.y);
      const center = paneMapper()?.((previous.x + other.x) / 2, (previous.y + other.y) / 2); if (!center) return;
      const centerX = center.x;
      const centerY = center.y;
      const zoom = oldDistance > 0 && newDistance > 0 ? Math.max(minimumZoom, Math.min(maximumZoom, viewport.zoom * newDistance / oldDistance)) : viewport.zoom;
      const ratio = zoom / viewport.zoom;
      viewport = { x: centerX - (centerX - viewport.x) * ratio + (event.clientX - previous.x) / 2, y: centerY - (centerY - viewport.y) * ratio + (event.clientY - previous.y) / 2, zoom };
      const leased = paneEdgeStartLease?.get(event.pointerId);
      if (leased && pointers.get(event.pointerId) === leased) { leased.x = event.clientX; leased.y = event.clientY; }
      else pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
      renderViewport(event);
      return;
    }
    if (!pan || pan.pointerId !== event.pointerId) return;
    const panDistance = Math.hypot(event.clientX - pan.originX, event.clientY - pan.originY);
    if (pendingLockedPanPointers.has(event.pointerId) && !pan.moved && panDistance <= gesturePolicy.paneDragThreshold) return;
    if (pendingLockedPanPointers.has(event.pointerId) && viewportGesture === undefined) {
      const activePan = pan; viewportGesture = viewportController.begin(event);
      if (destroyed || pan !== activePan || !pointers.has(event.pointerId)) return;
    }
    if (panDistance > gesturePolicy.paneDragThreshold) pan.moved = true;
    { const toPane = paneMapper(); if (!toPane) return; const moved = toPane.delta(event.clientX - pan.x, event.clientY - pan.y);
      viewport.x += moved.x; viewport.y += moved.y; }
    pan.x = event.clientX; pan.y = event.clientY;
    const leased = paneEdgeStartLease?.get(event.pointerId);
    if (leased && pointers.get(event.pointerId) === leased) { leased.x = event.clientX; leased.y = event.clientY; }
    else pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    renderViewport(event);
  };
  const flushLockedPanMoves = () => {
    const moves = pendingLockedPanMoves.splice(0);
    for (const move of moves) if (!move.seenAtRoot && !destroyed && pendingLockedPanPointers.get(move.event.pointerId) === move.token) {
      // Trusted native dispatch can run a microtask checkpoint before reaching root.
      // Redispatch through dispatchEvent is untrusted and is never claimed here.
      if (move.event.isTrusted) handledTrustedLockedPanEvents.add(move.event);
      if (move.kind === 'move') handlePointerMove(move.event); else stopPan(move.event);
    }
  };
  const markLockedPanEventAtRoot = (event: PointerEvent) => {
    for (let i = pendingLockedPanMoves.length - 1; i >= 0; i--) if (pendingLockedPanMoves[i]!.event === event && !pendingLockedPanMoves[i]!.seenAtRoot) { pendingLockedPanMoves[i]!.seenAtRoot = true; break; }
  };
  root.addEventListener('pointermove', event => {
    const token = pendingLockedPanPointers.get(event.pointerId);
    const handled = event.isTrusted && handledTrustedLockedPanEvents.delete(event);
    markLockedPanEventAtRoot(event); flushLockedPanMoves();
    if (!handled && !destroyed && (!token || pendingLockedPanPointers.get(event.pointerId) === token)) handlePointerMove(event);
  }, { signal: canvasListenerController.signal });
  const stopPan = (event: PointerEvent) => {
    if (edgeEdit && edgeEdit.pointerId === event.pointerId) {
      if (event.type === 'pointercancel') { cancelEdgeEdit(); return; }
      const edit = edgeEdit; edgeEdit = undefined; suppressNodeClick(event.pointerId, true); let outcome: 'committed' | 'proposed' | 'cancelled' = 'cancelled';
      try { if (edit.moved) outcome = commitEdgePoints(edit.edgeId, edit.points); }
      finally { if (root.hasPointerCapture?.(edit.pointerId)) root.releasePointerCapture(edit.pointerId); if (!destroyed) renderEdges(); }
      emitEdgeGeometry(outcome === 'cancelled' ? 'cancel' : 'end', edit.edgeId, edit.points, outcome); return;
    }
    if (resizePointer && resizePointer.id === event.pointerId) {
      const id = resizeSession.getState()?.id; resizePointer = undefined;
      if (event.type !== 'pointercancel') { suppressNodeClick(event.pointerId, true); }
      try { if (event.type === 'pointercancel') resizeSession.cancel(event); else resizeSession.end(event); }
      finally { if (root.hasPointerCapture?.(event.pointerId)) root.releasePointerCapture(event.pointerId); if (id) restoreResizeGeometry(id); }
      return;
    }
    if (box && box.pointerId === event.pointerId) {
      const completed = box; const selectionRevision = graphRevision; const stateRevision = graphState.getRevision?.(); box = undefined; stopSelectionPan(); completed.element.remove(); if (completed.captureTarget.hasPointerCapture?.(event.pointerId)) completed.captureTarget.releasePointerCapture(event.pointerId); if (!completed.pendingThreshold && (completed.currentClientX !== completed.startClientX || completed.currentClientY !== completed.startClientY)) suppressNodeClick(event.pointerId, true); suppressBoxClick = true; setTimeout(() => { suppressBoxClick = false; }, 0);
      let outcome: 'committed' | 'proposed' | 'cancelled' = 'cancelled';
      let proposal: ReturnType<typeof selectedSnapshot> | undefined;
      try {
      if(sourceSelection && !completed.pendingThreshold && event.type!=='pointercancel'){
        const before=graphState.getSnapshot();proposal={nodes:before.nodes.filter(node=>completed.sourceNodes?.has(node.id)).map(node=>({...node,selected:true})),edges:before.edges.filter(edge=>completed.sourceEdges?.has(edge.id)).map(edge=>({...edge,selected:true}))};outcome=equivalentSelection(selectedSnapshot(),proposal)?'committed':completed.sourceProposed?'proposed':'cancelled';
      } else if (!sourceSelection && !completed.pendingThreshold && event.type !== 'pointercancel' && (gesturePolicy.selectionThresholdMode === 'vue-flow' || Math.hypot(completed.currentClientX - completed.startClientX, completed.currentClientY - completed.startClientY) >= gesturePolicy.paneDragThreshold)) {
        const left = (Math.min(completed.x, completed.currentX) - viewport.x) / viewport.zoom; const right = (Math.max(completed.x, completed.currentX) - viewport.x) / viewport.zoom;
        const top = (Math.min(completed.y, completed.currentY) - viewport.y) / viewport.zoom; const bottom = (Math.max(completed.y, completed.currentY) - viewport.y) / viewport.zoom;
        const ids = completed.additive ? new Set(graph.nodes.filter((node) => node.selected).map((node) => node.id)) : new Set<string>();
        const frames = new Set(visibleNodes.flatMap((node) => node.parentId ? [node.parentId] : []));
        for (const node of visibleNodes) {
          if (!canSelect(node)) continue; const dimensions = size(node, defaultWidth()); const position = dragPosition(node);
          if (!(dimensions.width > 0 && dimensions.height > 0)) continue;
          if ((gestureOptions.selectionMode === 'full' || (gestureOptions.selectionMode === undefined && frames.has(node.id))) ? position.x >= left && position.x + dimensions.width <= right && position.y >= top && position.y + dimensions.height <= bottom : position.x < right && position.x + dimensions.width > left && position.y < bottom && position.y + dimensions.height > top) ids.add(node.id);
        }
        const before = graphState.getSnapshot();
        proposal = { nodes: before.nodes.filter(node => ids.has(node.id)).map(node => ({ ...node, selected: true })), edges: completed.additive ? before.edges.filter(edge => edge.selected) : [] };
        let proposed = false; const off = graphState.subscribeProposals(() => { proposed = true; });
        try { selectMany(ids, completed.additive); } finally { off(); }
        if (!destroyed) outcome = equivalentSelection(selectedSnapshot(), proposal) ? 'committed' : proposed ? 'proposed' : 'cancelled';
      }
      } finally { if (!destroyed && completed.selectionToken) selectionGestures.end(completed.selectionToken, selectedSnapshot(), outcome, nativeInput(event), proposal); }
      if (!destroyed && !completed.pendingThreshold && event.type !== 'pointercancel' && outcome !== 'cancelled' && proposal) {
        const expected = { nodes: new Set(proposal.nodes.map(node => node.id)), edges: new Set(proposal.edges.map(edge => edge.id)) };
        const matches = selectionOverlayMatches(expected, graphState.getSnapshot());
        selectionOverlayActive = matches;
        selectionOverlayPending = !matches && outcome === 'proposed' && graphRevision === selectionRevision && graphState.getRevision?.() === stateRevision ? expected : undefined;
        updateSelectionOverlay();
        const active = workflowCanvasActiveElement(root); if (selectionOverlay && !accessibility.disableKeyboardA11y && (active === root || active === completed.captureTarget || active === doc.body)) selectionOverlay.focus({ preventScroll: true });
      }
      return;
    }
    if (connectionPointer !== undefined && connectionPointer === event.pointerId) {
      if (sourceTouchCleanup) return;
      releaseConnectionPointer();
      const gesture = connectionSession.getState();
      try {
        if (event.type === 'pointercancel') connectionSession.cancel({ nativeEvent: nativeInput(event) });
        else {
          connectionSession.endPointer({ x: event.clientX, y: event.clientY }, handleAt(event.clientX, event.clientY, event.target), { nativeEvent: nativeInput(event) });
        }
      } finally {
        stopConnectionPan();
        connectionPreview.style.display = 'none';
        if (root.hasPointerCapture?.(event.pointerId)) root.releasePointerCapture(event.pointerId);
        if (event.type !== 'pointercancel' && gesture?.started) { const record = { pointerId: event.pointerId }; suppressedConnectionClick = record; setTimeout(() => { if (suppressedConnectionClick === record) suppressedConnectionClick = undefined; }, 0); }
      }
      return;
    }
    if (drag && drag.pointerId === event.pointerId) {
      const completed = drag;
      const pinch = nodePinch?.drag === completed ? nodePinch : undefined;
      const pinchSession = pinch ? viewportGesture : undefined;
      if (pinch) { pointers.delete(completed.pointerId); if (event.type === 'pointercancel') pointers.delete(pinch.secondary); nodePinch = undefined; const remaining = pointers.entries().next().value as [number, Point] | undefined; pan = remaining ? { pointerId: remaining[0], ...remaining[1], originX: remaining[1].x, originY: remaining[1].y, moved: false } : undefined; }
      let dragFailed = false; let dragFailure: unknown;
      try {
      stopObservingDragTouches();
      if (completed.delayedCapture) detachPendingDragListeners();
      drag = undefined; stopMovePan(); latestMovePanPoint = undefined; clearAlignmentGuides();
      const captured = completed.element.hasPointerCapture?.(event.pointerId) === true;
      if (captured) completed.element.releasePointerCapture(event.pointerId);
      if (event.type !== 'pointercancel') {
        // Pointer capture retargets pointerup to the node even when released elsewhere.
        const tree = completed.element.getRootNode();
        const hitRoot = (tree.nodeType === 9 || tree.nodeType === 11) && 'elementFromPoint' in tree && typeof tree.elementFromPoint === 'function' ? tree as Document | ShadowRoot : doc;
        const releaseTarget = captured && typeof hitRoot.elementFromPoint === 'function' ? hitRoot.elementFromPoint(event.clientX, event.clientY) : event.target;
        const releasedOutside = !(releaseTarget instanceof doc.defaultView!.Node) || !completed.element.contains(releaseTarget);
        suppressNodeClick(event.pointerId, !!completed.positionChanged || releasedOutside);
      }
      cancelRoute();
      if (event.type !== 'pointercancel' && completed.moved && completed.positionChanged) {
        let desiredRects: { id: string; rect: WorkflowHierarchyRect }[] = [];
        let proposedChanges: GraphChange<WorkflowCanvasNode>[] = [];
        let selectionProposal: ReturnType<typeof selectedSnapshot> | undefined;
        let selectionOutcome: 'committed' | 'proposed' | 'cancelled' = 'cancelled';
        let proposed = false;
        try {
          const dx = completed.previewX - completed.originX; const dy = completed.previewY - completed.originY;
          const initialRects = canvasHierarchy(graph.nodes.map((node) => { const element = elements.get(node.id); return { ...node, origin: node.origin ?? defaultNodeOrigin, width: element?.offsetWidth || (node.width ?? initialWidth(node) ?? 240), height: element?.offsetHeight || (node.height ?? initialHeight(node) ?? 48) }; })).rects;
          // Decision 8 (i-b): the drag moved the rendered left/top from the drag-start box, so start from that box (the
          // anchor converted with the drag-start size); the rect keeps the size rendered now for the anchor conversion.
          const startSizes = dragStartSizes.get(completed.visualGroup);
          desiredRects = [...completed.group.keys()].flatMap((id) => { const rect = initialRects.get(id); const rounding = dragRounding(completed, id); const start = startSizes?.get(id); const origin = nodes.get(id)?.origin ?? defaultNodeOrigin; return rect ? [{ id, rect: { ...rect, x: rect.x + (start ? origin[0] * (rect.width - start.width) : 0) + dx + rounding.x, y: rect.y + (start ? origin[1] * (rect.height - start.height) : 0) + dy + rounding.y } }] : []; });
          committedAnchorSizes.clear();
          proposedChanges = changesForAbsoluteRects(desiredRects).map((change): GraphChange<WorkflowCanvasNode> => change.type === 'update' && change.patch.position && Object.keys(change.patch).length === 1 ? { type: 'position', id: change.id, position: change.patch.position, dragging: false } : change);
          for (const change of proposedChanges) { const position = change.type === 'position' ? change.position : change.type === 'update' ? change.patch.position : undefined; if (!('id' in change)) continue; const desired = desiredRects.find(item => item.id === change.id)?.rect; const origin = nodes.get(change.id)?.origin ?? defaultNodeOrigin; if (position && desired && (origin[0] !== 0 || origin[1] !== 0)) committedAnchorSizes.set(change.id, { x: position.x, y: position.y, width: desired.width, height: desired.height }); }
          if (options.onNodeDropOnEdge && !completed.multiTouchAborted && completed.group.size === 1) {
            const eligible = new Map(visibleEdges.filter(item => item.source !== completed.node.id && item.target !== completed.node.id).map(item => [item.id, item]));
            const tree = root.getRootNode();
            const hitRoot = (tree.nodeType === 9 || tree.nodeType === 11) && 'elementsFromPoint' in tree && typeof tree.elementsFromPoint === 'function' ? tree as Document | ShadowRoot : doc;
            const nativeStack = hitRoot.elementsFromPoint?.(event.clientX, event.clientY);
            const hit = nativeStack?.find(element => { const id = element.getAttribute('data-edge-hit'); return id !== null && eligible.has(id) && root.contains(element); });
            let edgeId = hit?.getAttribute('data-edge-hit'); let usedCapturedPath = false;
            // A drag can reroute an edge. Retain the starting path only while the
            // same hit element and the edge's geometry contract still exist.
            if (!edgeId && completed.edgePaths?.size) {
              // For an axis-aligned HTML scene, the native hit stack can prove
              // that a point inside its box is excluded by scene/ancestor clipping.
              // A point outside the box may still hit overflow-visible SVG paths.
              const sceneExcluded = () => {
                if (!nativeStack || nativeStack.includes(scene)) return false;
                const view = doc.defaultView!; const style = view.getComputedStyle(scene); const rect = scene.getBoundingClientRect();
                if (style.pointerEvents !== 'auto' || style.visibility !== 'visible' || style.translate !== 'none' || style.rotate !== 'none' || style.scale !== 'none' || style.offsetPath !== 'none' || style.zoom !== '1' ||
                  event.clientX <= rect.left || event.clientX >= rect.right || event.clientY <= rect.top || event.clientY >= rect.bottom) return false;
                try {
                  const transform = scene.computedStyleMap().get('transform') as CSSTransformValue;
                  const matrix = transform.toMatrix();
                  if (!matrix.is2D || matrix.a <= 0 || matrix.d <= 0 || matrix.b !== 0 || matrix.c !== 0) return false;
                } catch { return false; }
                for (let ancestor: Element | null = scene.parentElement; ancestor;) {
                  const value = view.getComputedStyle(ancestor);
                  if (value.transform !== 'none' || value.translate !== 'none' || value.rotate !== 'none' || value.scale !== 'none' || value.offsetPath !== 'none' || value.zoom !== '1') return false;
                  const tree = ancestor.getRootNode(); ancestor = ancestor.parentElement ?? (tree instanceof view.ShadowRoot ? tree.host : null);
                }
                return true;
              };
              if (!sceneExcluded()) {
                // A fully inset clip has no hit region. Native hit testing above
                // handles visible paths; the captured-path fallback must not
                // revive a path clipped to an empty region. Cache shared ancestors
                // so a large set of edges does not repeatedly walk the same tree.
                const emptyClips = new Map<Element, boolean>();
                const hasEmptyClip = (element: Element): boolean => {
                  const pending: Element[] = []; let current: Element | null = element; let empty = false;
                  while (current) {
                    const cached = emptyClips.get(current); if (cached !== undefined) { empty = cached; break; }
                    pending.push(current);
                    if (/^inset\(\s*100(?:\.0+)?%\s*\)$/i.test(doc.defaultView!.getComputedStyle(current).clipPath)) { empty = true; break; }
                    if (current === root) break;
                    current = current.parentElement;
                  }
                  for (const item of pending) emptyClips.set(item, empty);
                  return empty;
                };
                const candidates = [...completed.edgePaths].flatMap(([id, saved]) => {
                  const edge = eligible.get(id); const element = edgeHitPaths.get(id);
                  if (!edge || element !== saved.element || !equivalentSelection(saved.geometry, dropEdgeGeometry(edge))) return [];
                  const style = doc.defaultView!.getComputedStyle(element);
                  const width = style.strokeWidth || element.getAttribute('stroke-width') || '0';
                  if (style.display === 'none' || style.visibility === 'hidden' || style.pointerEvents === 'none' || Number.parseFloat(width) === 0 || hasEmptyClip(element)) return [];
                  const layer = element.closest<SVGElement>('[data-workflow-edge-layer]');
                  const z = layer ? Number.parseFloat(doc.defaultView!.getComputedStyle(layer).zIndex) || 0 : 0;
                  return [{ id, saved, element, style, width, z }];
                });
                candidates.sort((a, b) => b.z - a.z || (a.element.compareDocumentPosition(b.element) & 4 ? 1 : -1));
                const view = doc.defaultView!; const Path = view.Path2D;
                let context: CanvasRenderingContext2D | null = null;
                if (Path) try { context = doc.createElement('canvas').getContext('2d'); } catch { /* Use SVG fallback when canvas is unavailable. */ }
                let probe: SVGPathElement | undefined;
                try {
                  for (const candidate of candidates) {
                    const matrix = candidate.element.getScreenCTM?.() ?? svg.getScreenCTM(); if (!matrix) continue;
                    // Curved, dashed or self-transformed (clipped or not): the engine answers for the captured geometry (F33). A
                    // plain straight line keeps its certified path below, including its hit tolerance near a clip edge.
                    const plainLine = !!candidate.saved.nativeLine && (!candidate.style.strokeDasharray || candidate.style.strokeDasharray === 'none') && ['transform', 'translate', 'rotate', 'scale'].every(name => { const value = candidate.style.getPropertyValue(name); return !value || value === 'none'; });
                    const native = plainLine ? undefined : capturedPathHit({ path: candidate.saved.path, element: candidate.element, scene, hitRoot, clientX: event.clientX, clientY: event.clientY });
                    if (native !== undefined) { if (native) { edgeId = candidate.id; usedCapturedPath = true; break; } continue; }
                    const dash = candidate.style.strokeDasharray;
                    const dashParts = !dash || dash === 'none' ? [] : dash.split(/[\s,]+/).filter(Boolean);
                    const lengths = [candidate.width, ...dashParts, candidate.style.strokeDashoffset || '0', candidate.style.strokeMiterlimit || '4'];
                    const canvasLengths = lengths.every(value => /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:px)?$/.test(value));
                    if (context && Path && canvasLengths) {
                      const shape = new Path(candidate.saved.path); let path = shape;
                      if (candidate.style.vectorEffect === 'non-scaling-stroke') { path = new Path(); path.addPath(shape, matrix); context.setTransform(1, 0, 0, 1, 0, 0); }
                      else context.setTransform(matrix);
                      context.lineWidth = Number.parseFloat(candidate.width); context.setLineDash(dashParts.map(Number.parseFloat));
                      context.lineDashOffset = Number.parseFloat(candidate.style.strokeDashoffset) || 0;
                      context.lineCap = (candidate.style.strokeLinecap || 'butt') as CanvasLineCap;
                      context.lineJoin = (candidate.style.strokeLinejoin || 'miter') as CanvasLineJoin;
                      context.miterLimit = Number.parseFloat(candidate.style.strokeMiterlimit) || 4;
                      if (context.isPointInStroke(path, event.clientX, event.clientY)) {
                        if (candidate.saved.nativeLine && excludesTranslatedLineHit({ saved: candidate.saved.nativeLine, element: candidate.element, style: candidate.style, scene, hitRoot, matrix, clientX: event.clientX, clientY: event.clientY })) continue;
                        edgeId = candidate.id; usedCapturedPath = true; break;
                      }
                      continue;
                    }
                    // Some hosts lack Path2D or expose SVG percentages unresolved by CSSOM.
                    // Keep the native SVG path fallback for those cases.
                    if (!probe) { probe = markHitProbe(doc.createElementNS(svgNamespace, 'path')); probe.setAttribute('fill', 'none'); probe.setAttribute('stroke', 'transparent'); probe.style.pointerEvents = 'none'; svg.append(probe); }
                    if (typeof probe.isPointInStroke !== 'function' || typeof svg.createSVGPoint !== 'function') continue;
                    const point = svg.createSVGPoint(); point.x = event.clientX; point.y = event.clientY;
                    const local = point.matrixTransform(matrix.inverse());
                    probe.setAttribute('d', candidate.saved.path); probe.style.strokeWidth = candidate.width;
                    probe.style.strokeDasharray = dash; probe.style.strokeDashoffset = candidate.style.strokeDashoffset;
                    probe.style.strokeLinecap = candidate.style.strokeLinecap; probe.style.strokeLinejoin = candidate.style.strokeLinejoin; probe.style.strokeMiterlimit = candidate.style.strokeMiterlimit;
                    if (probe.isPointInStroke(local)) {
                      if (candidate.saved.nativeLine && excludesTranslatedLineHit({ saved: candidate.saved.nativeLine, element: candidate.element, style: candidate.style, scene, hitRoot, matrix, clientX: event.clientX, clientY: event.clientY })) continue;
                      edgeId = candidate.id; usedCapturedPath = true; break;
                    }
                  }
                } finally { probe?.remove(); }
              }
            }
            const lookedUp = edgeId ? eligible.get(edgeId) : undefined;
            const currentEdge = edgeId ? visibleEdges.find(item => item.id === edgeId) : undefined;
            const saved = edgeId ? completed.edgePaths?.get(edgeId) : undefined;
            const stable = !!lookedUp && !!currentEdge && equivalentSelection(dropEdgeGeometry(lookedUp), dropEdgeGeometry(currentEdge)) && (usedCapturedPath ? !!saved && edgeHitPaths.get(edgeId!) === saved.element && equivalentSelection(saved.geometry, dropEdgeGeometry(currentEdge)) : edgeHitPaths.get(edgeId!) === hit);
            const edge = stable && edgeId ? graph.edges.find(item => item.id === edgeId) : undefined;
            if (edge && edge.source !== completed.node.id && edge.target !== completed.node.id) {
              const before = graphState.getSnapshot(); const temporary = createGraphState(before);
              let outcome: 'committed' | 'proposed' | 'cancelled';
              try {
                temporary.proposeChanges({ nodes: proposedChanges }); const afterMove = temporary.getSnapshot();
                outcome = options.onNodeDropOnEdge({ nodeId: completed.node.id, edgeId: edge.id, before, afterMove });
                if (!['committed', 'proposed', 'cancelled'].includes(outcome)) throw new TypeError('Invalid node drop outcome.');
                const actual = graphState.getSnapshot();
                if (outcome === 'committed') {
                  const moved = actual.nodes.find(item => item.id === completed.node.id); const expected = afterMove.nodes.find(item => item.id === completed.node.id);
                  const incoming = actual.edges.find(item => item.id === edge.id);
                  const oldIds = new Set(before.edges.map(item => item.id));
                  const outgoing = actual.edges.find(item => !oldIds.has(item.id) && item.source === completed.node.id && item.target === edge.target);
                  if (!moved || !expected || !equivalentSelection(moved.position, expected.position) || !incoming || incoming.source !== edge.source || incoming.target !== completed.node.id || !outgoing) throw new Error('Node drop reported a commit without applying the edge split and move.');
                } else if (!equivalentSelection(actual, before)) throw new Error('Graph changed during an uncommitted node drop.');
              } catch (error) { emitMove('cancel', dragPositions(completed)); emitNodeDrag('nodeDragStop', completed, nativeInput(event), 'cancelled'); throw error; }
              finally { temporary.destroy(); }
              emitMove(outcome === 'committed' ? 'end' : 'cancel', dragPositions(completed));
              emitNodeDrag('nodeDragStop', completed, nativeInput(event), outcome);
              updateOverview(); return;
            }
          }
          if (completed.selectionToken) {
            const temporary = createGraphState(graphState.getSnapshot());
            try { temporary.proposeChanges({ nodes: proposedChanges }); selectionProposal = selectedSnapshot(temporary.getSnapshot()); } finally { temporary.destroy(); }
          }
          const off = graphState.subscribeProposals((proposal) => { if (proposal.collection === 'nodes') proposed = true; });
          try { graphState.proposeChanges({ nodes: proposedChanges }); } finally { off(); }
          if (!destroyed && completed.selectionToken) selectionOutcome = nodeChangesCommitted(proposedChanges) ? 'committed' : proposed ? 'proposed' : 'cancelled';
        } finally {
          for (const id of completed.group.keys()) { const item = graphState.getNode(id); const element = elements.get(id); if (item && element?.isConnected) { const position = dragPosition(item); element.style.left = `${position.x}px`; element.style.top = `${position.y}px`; } }
          renderEdges();
          if (!destroyed && selectionOverlayActive) updateSelectionOverlay();
          if (!destroyed && completed.selectionToken) selectionGestures.end(completed.selectionToken, selectedSnapshot(), selectionOutcome, nativeInput(event), selectionProposal);
        }
        const finalPositions = dragPositions(completed);
        const committed = nodeChangesCommitted(proposedChanges);
        emitMove(committed ? 'end' : 'cancel', finalPositions);
        emitNodeDrag('nodeDragStop', completed, nativeInput(event), committed ? 'committed' : proposed ? 'proposed' : 'cancelled');
      } else {
        for (const [id, origin] of completed.group) { const element = elements.get(id); if (element?.isConnected) { const item = nodes.get(id); const position = item ? dragPosition(item) : origin; element.style.left = `${position.x}px`; element.style.top = `${position.y}px`; } }
        renderEdges();
        if (!destroyed && selectionOverlayActive) updateSelectionOverlay();
        if (completed.moved) emitMove('cancel', dragPositions(completed));
        if (completed.nodeDragStarted) emitNodeDrag('nodeDragStop', completed, nativeInput(event), 'cancelled');
        if (!destroyed && completed.selectionToken) selectionGestures.end(completed.selectionToken, selectedSnapshot(), 'cancelled', nativeInput(event));
      }
      } catch (error) { dragFailed = true; dragFailure = error; }
      if (pinch && event.type === 'pointercancel' && root.hasPointerCapture?.(pinch.secondary)) {
        try { root.releasePointerCapture(pinch.secondary); }
        catch (error) { if (dragFailed) dragFailure = new AggregateError([dragFailure, error], 'Drag and pointer cleanup failed.'); else { dragFailed = true; dragFailure = error; } }
      }
      if (pinch && pinchSession !== undefined && viewportGesture === pinchSession && (event.type === 'pointercancel' || pointers.size === 0)) {
        viewportGesture = undefined; viewportProposal = undefined;
        if (!destroyed) try { if (event.type === 'pointercancel') viewportController.cancel(pinchSession, event); else viewportController.end(pinchSession, event); }
        catch (error) { if (dragFailed) throw new AggregateError([dragFailure, error], 'Drag and pinch cleanup failed.'); throw error; }
      }
      if (dragFailed) throw dragFailure;
      return;
    }
    if (nodePinch && event.pointerId === nodePinch.secondary && (event.type === 'pointercancel' || !nodePinch.drag.multiTouchAborted)) {
      pointers.delete(nodePinch.primary);
      nodePinch = undefined;
    }
    if (event.type !== 'pointercancel' && pan && pan.pointerId === event.pointerId && pan.moved) suppressNodeClick(event.pointerId, true, true);
    pendingLockedPanPointers.delete(event.pointerId); if (!pendingLockedPanPointers.size) detachLockedPanListeners();
    const capturedTarget = lockedPanCaptures.get(event.pointerId); lockedPanCaptures.delete(event.pointerId);
    pointers.delete(event.pointerId);
    if (capturedTarget?.hasPointerCapture?.(event.pointerId)) capturedTarget.releasePointerCapture(event.pointerId);
    const remaining = pointers.entries().next().value as [number, { x: number; y: number }] | undefined;
    pan = remaining ? { pointerId: remaining[0], ...remaining[1], originX: remaining[1].x, originY: remaining[1].y, moved: false } : undefined;
    if (viewportGesture !== undefined && (!remaining || event.type === 'pointercancel')) {
      const session = viewportGesture; viewportGesture = undefined;
      viewportProposal = undefined;
      if (event.type === 'pointercancel') viewportController.cancel(session, event); else viewportController.end(session, event);
    }
  };
  const ambiguousLockedPanPath = (path: EventTarget[]) => {
    let current: Node = root;
    while (true) {
      const tree = current.getRootNode();
      if (!(tree instanceof doc.defaultView!.ShadowRoot)) return false;
      if (tree.mode === 'closed' && path.includes(tree.host)) return true;
      current = tree.host;
    }
  };
  const lockedPanOutside = (event: PointerEvent, kind: 'move' | 'end') => {
    const token = pendingLockedPanPointers.get(event.pointerId); if (!token) return;
    const capturedTarget = lockedPanCaptures.get(event.pointerId);
    if (capturedTarget?.isConnected && capturedTarget.hasPointerCapture?.(event.pointerId)) return;
    const path = event.composedPath(); if (path.includes(root)) return;
    // Closed shadow ancestors hide the target from window's event path. Defer
    // until the root has had its normal chance to receive this same event.
    if (ambiguousLockedPanPath(path)) {
      pendingLockedPanMoves.push({ event, seenAtRoot: false, kind, token }); queueMicrotask(flushLockedPanMoves);
    } else if (kind === 'move') handlePointerMove(event);
    else { flushLockedPanMoves(); if (pendingLockedPanPointers.get(event.pointerId) === token) stopPan(event); }
  };
  const lockedPanOutsideMove = (event: PointerEvent) => lockedPanOutside(event, 'move');
  const lockedPanOutsideEnd = (event: PointerEvent) => lockedPanOutside(event, 'end');
  function attachLockedPanListeners() {
    if (lockedPanListenersAttached) return; lockedPanListenersAttached = true;
    doc.defaultView?.addEventListener('pointermove', lockedPanOutsideMove, true);
    doc.defaultView?.addEventListener('pointerup', lockedPanOutsideEnd, true);
    doc.defaultView?.addEventListener('pointercancel', lockedPanOutsideEnd, true);
  }
  function detachLockedPanListeners() {
    if (!lockedPanListenersAttached) return; lockedPanListenersAttached = false;
    doc.defaultView?.removeEventListener('pointermove', lockedPanOutsideMove, true);
    doc.defaultView?.removeEventListener('pointerup', lockedPanOutsideEnd, true);
    doc.defaultView?.removeEventListener('pointercancel', lockedPanOutsideEnd, true);
  }
  const pendingDragOutsideMove = (event: PointerEvent) => { if (drag?.delayedCapture && drag.pointerId === event.pointerId && !event.composedPath().includes(root)) handlePointerMove(event); };
  const pendingDragOutsideEnd = (event: PointerEvent) => { if (drag?.delayedCapture && drag.pointerId === event.pointerId && !event.composedPath().includes(root)) stopPan(event); };
  let pendingDragListenersAttached = false;
  const attachPendingDragListeners = () => {
    if (pendingDragListenersAttached) return; pendingDragListenersAttached = true;
    doc.defaultView?.addEventListener('pointermove', pendingDragOutsideMove, true);
    doc.defaultView?.addEventListener('pointerup', pendingDragOutsideEnd, true);
    doc.defaultView?.addEventListener('pointercancel', pendingDragOutsideEnd, true);
  };
  const detachPendingDragListeners = () => {
    if (!pendingDragListenersAttached) return; pendingDragListenersAttached = false;
    doc.defaultView?.removeEventListener('pointermove', pendingDragOutsideMove, true);
    doc.defaultView?.removeEventListener('pointerup', pendingDragOutsideEnd, true);
    doc.defaultView?.removeEventListener('pointercancel', pendingDragOutsideEnd, true);
  };
  // A pressed connection has no capture until the drag threshold (R15), so events outside the canvas reach only the window.
  const isPendingConnectionOutside = (event: PointerEvent) => connectionPointer !== undefined && connectionPointer === event.pointerId && !sourceTouchCleanup && !root.hasPointerCapture?.(event.pointerId) && !event.composedPath().includes(root);
  const pendingConnectionOutsideMove = (event: PointerEvent) => { if (isPendingConnectionOutside(event)) handlePointerMove(event); };
  const pendingConnectionOutsideEnd = (event: PointerEvent) => { if (isPendingConnectionOutside(event)) stopPan(event); };
  function attachPendingConnectionListeners() {
    if (pendingConnectionListenersAttached) return; pendingConnectionListenersAttached = true;
    doc.defaultView?.addEventListener('pointermove', pendingConnectionOutsideMove, true);
    doc.defaultView?.addEventListener('pointerup', pendingConnectionOutsideEnd, true);
    doc.defaultView?.addEventListener('pointercancel', pendingConnectionOutsideEnd, true);
  }
  function detachPendingConnectionListeners() {
    if (!pendingConnectionListenersAttached) return; pendingConnectionListenersAttached = false;
    doc.defaultView?.removeEventListener('pointermove', pendingConnectionOutsideMove, true);
    doc.defaultView?.removeEventListener('pointerup', pendingConnectionOutsideEnd, true);
    doc.defaultView?.removeEventListener('pointercancel', pendingConnectionOutsideEnd, true);
  }
  const finishPointer = (event: PointerEvent) => {
    if (pendingPaneResize?.event.pointerId === event.pointerId) pendingPaneCleanup?.(); if (pendingPaneEdge?.event.pointerId===event.pointerId) pendingPaneEdgeCleanup?.();
    const token = pendingLockedPanPointers.get(event.pointerId);
    const handled = event.isTrusted && handledTrustedLockedPanEvents.delete(event);
    markLockedPanEventAtRoot(event); flushLockedPanMoves();
    if (!handled && !destroyed && (!token || pendingLockedPanPointers.get(event.pointerId) === token)) stopPan(event);
  };
  for (const type of ['pointermove', 'pointerup', 'pointercancel'] as const) root.addEventListener(type, event => {
    if (paneEdgeSecondary !== undefined && paneEdgeSecondary === event.pointerId) paneEdgeDeliveredAtRoot.add(event);
  }, { capture: true, signal: canvasListenerController.signal });
  doc.defaultView!.addEventListener('pointermove', event => {
    if (paneEdgeSecondary !== undefined && paneEdgeSecondary === event.pointerId && !event.defaultPrevented && !paneEdgeDeliveredAtRoot.has(event)) handlePointerMove(event);
  }, { signal: canvasListenerController.signal });
  for (const type of ['pointerup', 'pointercancel'] as const) doc.addEventListener(type, event => {
    if (paneEdgeSecondary === undefined || paneEdgeSecondary !== event.pointerId) return;
    queueMicrotask(() => {
      if (paneEdgeSecondary === undefined || paneEdgeSecondary !== event.pointerId) return;
      paneEdgeSecondary = undefined;
      if (!paneEdgeDeliveredAtRoot.has(event)) finishPointer(event);
    });
  }, { capture: true, signal: canvasListenerController.signal });
  root.addEventListener('pointerup', finishPointer, { signal: canvasListenerController.signal });
  root.addEventListener('pointercancel', finishPointer, { signal: canvasListenerController.signal });
  root.addEventListener('lostpointercapture', (event) => {
    if (edgeEdit && edgeEdit.pointerId === event.pointerId) cancelEdgeEdit();
    if (resizePointer && resizePointer.id === event.pointerId) { const id = resizeSession.getState()?.id; resizePointer = undefined; try { resizeSession.cancel(event); } finally { if (id) restoreResizeGeometry(id); } }
    // Only the root's own capture: taking it after the drag threshold (R15) releases a touch pointer's implicit capture
    // on the handle, which also bubbles here and must not cancel the connection it hands over to.
    if (!sourceTouchCleanup && connectionPointer !== undefined && connectionPointer === event.pointerId && event.target === root) cancelActiveConnection();
    if ((drag && drag.pointerId === event.pointerId && (!drag.interactiveHandle || event.target === drag.element || event.target === root)) || (box && box.pointerId === event.pointerId && event.target === box.captureTarget) || pointers.has(event.pointerId)) stopPan({ pointerId: event.pointerId, type: 'pointercancel' } as PointerEvent);
  }, { signal: canvasListenerController.signal });
  const cancelOnWindowBlur = (event: Event) => { nodePinch = undefined; activeTouchPointers.clear(); gestureKeys.reset(); if (edgeEdit) cancelEdgeEdit(); if (resizeSession.getState()) cancelResize(event); if (connectionSession.getState()) cancelActiveConnection(); if (drag) stopPan({ pointerId: drag.pointerId, type: 'pointercancel' } as PointerEvent); if (box) stopPan({ pointerId: box.pointerId, type: 'pointercancel' } as PointerEvent); for (const id of [...pointers.keys()]) stopPan({ pointerId: id, type: 'pointercancel' } as PointerEvent); };
  doc.defaultView?.addEventListener('blur', cancelOnWindowBlur);
  interaction.subscribe(flags => {
    if (navigationCursor?.unselectable) { const node = nodes.get(navigationCursor.id); if (!node || canSelect(node)) navigationCursor = undefined; }
    updateInteractiveControl();
    if (destroyed) return;
    if (drag && [...drag.group.keys()].some(id => { const node = nodes.get(id); return !node || !canDrag(node); })) stopPan({ pointerId: drag.pointerId, type: 'pointercancel' } as PointerEvent);
    if (box && !flags.elementsSelectable) stopPan({ pointerId: box.pointerId, type: 'pointercancel' } as PointerEvent);
    const gesture = connectionSession.getState();
    if (gesture) {
      const start = nodes.get(gesture.start.nodeId); const target = gesture.target && nodes.get(gesture.target.nodeId);
      if (!start || !canConnect(start) || (gesture.target && (!target || !canConnect(target)))) cancelActiveConnection();
    }
    if (selectionOverlayActive) updateSelectionOverlay();
    const interactionRevision = graphRevision;
    for (const node of visibleNodes) {
      if (destroyed || graphRevision !== interactionRevision) return;
      const element = elements.get(node.id);
      if (element) { element.setAttribute('aria-disabled', String(!canSelect(node))); syncNodeDescription(node, element); }
      const mounted = mountedHandles.get(node.id);
      for (const descriptor of canvasNodeHandles(node)) {
        if (destroyed || graphRevision !== interactionRevision) return;
        const item = mounted?.get(handleKey(descriptor)); if (!item) continue;
        const connectable = canConnect(node) && descriptor.connectable !== false;
        item.container.setAttribute('aria-disabled', String(handleDisabled(node, descriptor)));
        applyHandleConnectionState(item.container, node, descriptor);
        if (!item.renderer || item.renderer.failed) continue;
        const next = { connectable, canStart: connectable && descriptor.canStart !== false, canEnd: connectable && descriptor.canEnd !== false };
        const previous = rendererHandleInteraction.get(item.renderer);
        if (previous && previous.connectable === next.connectable && previous.canStart === next.canStart && previous.canEnd === next.canEnd) continue;
        const bounds = handleIndex.get(node.id, descriptor.kind, descriptor.id);
        const geometry = bounds ? { x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height } : { x: node.position.x, y: node.position.y, width: 0, height: 0 };
        updateRenderer(item.renderer, handleRendererContext(node, descriptor, item.type!, item.container, geometry));
      }
    }
    for (const edge of visibleEdges) edgeHitPaths.get(edge.id)?.setAttribute('aria-disabled', String(!canSelect(edge)));
    for (const [id, custom] of [...customNodes]) {
      if (destroyed) return;
      const node = nodes.get(id); if (!node || customNodes.get(id) !== custom || custom.handle.failed) continue;
      const previous = rendererInteraction.get(custom.handle);
      if (previous && previous.draggable === canDrag(node) && previous.connectable === canConnect(node) && previous.selectable === canSelect(node)) continue;
      updateRenderer(custom.handle, nodeRendererContext(node, custom.type, custom.container));
    }
    let markerTrace: ReadonlySet<string> | null | undefined;
    const getMarkerTrace = () => { if (markerTrace === undefined) markerTrace = activeTrace ? traceCanvas(visibleNodes, visibleEdges, activeTrace.id, activeTrace.options)?.edges ?? null : null; return markerTrace; };
    for (const [id, custom] of [...customEdges]) {
      if (destroyed) return;
      const edge = graphState.getEdge(id); const route = currentRoutes.get(id);
      if (!edge || !route || customEdges.get(id) !== custom || custom.handle.failed) continue;
      const previous = rendererEdgeInteraction.get(custom.handle);
      const selectable = canSelect(edge); const reconnectable = effectiveEdge(edge).reconnectable ?? edgesReconnectable;
      if (previous && previous.selectable === selectable && previous.reconnectable === reconnectable) continue;
      updateRenderer(custom.handle, edgeRendererContext(effectiveEdge(edge), custom.type, custom.container, route, getMarkerTrace));
    }
  });
  root.addEventListener('pointerdown', event => { suppressedNodeClicks.delete(event.pointerId); if (suppressedConnectionClick?.pointerId === event.pointerId) suppressedConnectionClick = undefined; }, { capture: true, signal: canvasListenerController.signal });
  root.addEventListener('click', event => {
    const pointerId = (event as PointerEvent).pointerId;
    // Older browsers and synthetic mouse clicks may omit pointerId; trusted keyboard clicks have detail 0.
    const id = typeof pointerId === 'number' ? pointerId : (event.detail > 0 || !event.isTrusted) && suppressedNodeClicks.size === 1 ? suppressedNodeClicks.keys().next().value : undefined;
    const record = id === undefined ? undefined : suppressedNodeClicks.get(id);
    if (!record || (record.pointerOnly && event.detail === 0)) return;
    suppressedNodeClicks.delete(id!);
    if (record.capture) { event.stopImmediatePropagation(); event.preventDefault(); }
    else suppressedPaneClicks.add(event);
  }, { capture: true, signal: canvasListenerController.signal });
  root.addEventListener('click', (event) => {
    if (event.defaultPrevented || isSuppressedConnectionClick(event) || suppressBoxClick || suppressedPaneClicks.has(event) || (event.target !== root && event.target !== scene)) return;
    const previousTrace = activeTrace;
    select();
    if (!destroyed && previousTrace && activeTrace === previousTrace && (options.clearTraceOnPaneClick ?? options.traceOnSelect ?? true)) { activeTrace = undefined; renderTrace(); }
  }, { signal: canvasListenerController.signal });
  root.addEventListener('keydown', (event) => {
    if (event.defaultPrevented || event.isComposing || isNestedCanvasInput(event)) return;
    if (event.key === 'Escape' && edgeEdit) { cancelEdgeEdit(); event.preventDefault(); event.stopPropagation(); return; }
    if (event.key === 'Escape' && (drag || box)) { if (drag) stopPan({ pointerId: drag.pointerId, type: 'pointercancel' } as PointerEvent); if (box) stopPan({ pointerId: box.pointerId, type: 'pointercancel' } as PointerEvent); event.preventDefault(); event.stopPropagation(); return; }
    if (event.key === 'Escape' && connectionSession.getState()) {
      cancelActiveConnection(event); event.preventDefault(); event.stopPropagation(); return;
    }
    if (event.target !== root) return;
    if (event.ctrlKey || event.metaKey || event.altKey || typeof event.key !== 'string') return;
    if (event.key.toLowerCase() === 'f' && keymapOverrides.fit === undefined) fit();
    else return;
    event.preventDefault();
  }, { signal: canvasListenerController.signal });
  resizeSession.subscribe((event) => {
    if (event.type === 'resizeEnd' && !resizeSession.getState()) {
      restoreResizeTargetSize(event.state.id);
      resizeAxisGeneration++; resizeOriginalNode = undefined; resizeAxisDependencies = undefined; resizeAxisMeasured = undefined; resizeAxisTargetMeasured = undefined;
    }
    if (event.type === 'resize') {
      const element = elements.get(event.state.id); const rect = event.state.rect;
      if (element) { refreshPreviewPositions(); const position = dragPosition(nodes.get(event.state.id)!); const resolved = absoluteRects.get(event.state.id); element.style.left = `${position.x}px`; element.style.top = `${position.y}px`; applyResizeTargetSize(event.state.id, element, resolved ?? rect); updateMeasurements(); renderEdges(); const affected = [event.state.id]; let ancestor = nodes.get(event.state.id); const seen = new Set<string>(); while (ancestor?.expandParent && ancestor.parentId && !seen.has(ancestor.parentId)) { seen.add(ancestor.parentId); affected.push(ancestor.parentId); ancestor = nodes.get(ancestor.parentId); } updateSelectionOverlayGeometry(affected); if (event.state.axisPlan && resizeAxisTargetMeasured?.id === event.state.id && resizeSession.getState()?.id === event.state.id && elements.get(event.state.id) === element) resizeAxisTargetMeasured = { id: event.state.id, ...resizeAxisMeasure(element) }; }
    }
    const failures: unknown[] = [];
    for (const listener of [...resizeListeners]) if (resizeListeners.has(listener)) {
      try { listener({ ...event, ...(event.direction ? { direction: [...event.direction] as WorkflowResizeDirection } : {}), state: { ...event.state, initial: { ...event.state.initial }, rect: { ...event.state.rect }, ...(event.state.axisPlan ? { axisPlan: { ...event.state.axisPlan, initial: { ...event.state.axisPlan.initial }, childOffset: { ...event.state.axisPlan.childOffset } } } : {}) } }); }
      catch (error) { failures.push(error); }
    }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Resize subscribers failed.');
  });
  if (options.panel) {
    panelSurface = createWorkflowResponsivePanelSurface(root, {
      fallbackHost: options.panel.fallbackHost,
      onDismiss: () => { if (!destroyed) detailPanel?.select(null); },
      onInset: width => { if (destroyed || panelInset === width) return; panelInset = width; for (const listener of [...panelInsetListeners]) if (!destroyed && panelInset === width && panelInsetListeners.has(listener)) listener(width); },
      onUnsupported: () => { if (!destroyed) lifecycle.reportError({ code: 'PANEL_MODAL_UNAVAILABLE', message: 'Native modal top layer is unavailable; the panel may be clipped or covered by its ancestors.', stage: 'panel' }); },
    });
    host.append(panelSurface.wrapper);
  } else host.append(root);
  let overflowObserver: MutationObserver | undefined;
  if (overflowAdvisory) {
    root.addEventListener('load', scheduleOverflowMeasurement, { capture: true, signal: canvasListenerController.signal }); root.addEventListener('error', scheduleOverflowMeasurement, { capture: true, signal: canvasListenerController.signal });
    doc.fonts?.addEventListener('loading', scheduleOverflowMeasurement); doc.fonts?.addEventListener('loadingdone', scheduleOverflowMeasurement); doc.fonts?.addEventListener('loadingerror', scheduleOverflowMeasurement);
    const Observer = doc.defaultView?.MutationObserver;
    // Transient node-drop hit probes do not change card content; skip batches made only of their records.
    overflowObserver = Observer ? new Observer(records => { if (!records.every(isHitProbeRecord)) scheduleOverflowMeasurement(); }) : undefined;
    overflowObserver?.observe(scene, { childList: true, subtree: true, characterData: true });
  }
  let stopGraphSync: () => void = () => {};
  let stopSelectionOverlayPending: () => void = () => {};
  let stopSelectionOverlayProposal: () => void = () => {};
  const invalidatePendingSelectionOverlay = () => { selectionOverlayPending = undefined; };
  const invalidatePendingSelectionOverlayInput = (event: Event) => { if (!event.defaultPrevented) invalidatePendingSelectionOverlay(); };
  let stopRendererRegistry: (() => void) | undefined;
  const missingRenderers = new Map<string, string>();
  let reportingRenderers = false; let rendererDiagnosticsDirty = false;
  const builtinNodeTypes = new Set(['default', 'input', 'output', 'group']);
  const builtinEdgeTypes = new Set(['default', 'straight', 'bezier', 'simplebezier', 'step', 'smoothstep']);
  const reportRendererDiagnostics = () => {
    if (!options.diagnostics?.missingRendererTypes || destroyed) return;
    if (reportingRenderers) { rendererDiagnosticsDirty = true; return; }
    reportingRenderers = true;
    try {
      do {
        rendererDiagnosticsDirty = false;
        const next = new Map<string, { type: string; kind: 'node' | 'edge'; id: string }>();
        for (const node of visibleNodes) {
          const type = node.type;
          if (!type || builtinNodeTypes.has(type) || node.cardLook || (type === 'wf-group' && node.group) || options.renderers?.has('node', type)) continue;
          next.set(JSON.stringify(['node', node.id]), { type, kind: 'node', id: node.id });
        }
        for (const edge of visibleEdges) {
          const type = edge.type;
          if (!type || builtinEdgeTypes.has(type) || options.renderers?.has('edge', type)) continue;
          next.set(JSON.stringify(['edge', edge.id]), { type, kind: 'edge', id: edge.id });
        }
        for (const key of missingRenderers.keys()) if (!next.has(key)) missingRenderers.delete(key);
        for (const [key, item] of next) {
          if (destroyed || rendererDiagnosticsDirty) break;
          if (missingRenderers.get(key) === item.type) continue;
          missingRenderers.set(key, item.type);
          lifecycle.reportError({ code: item.kind === 'node' ? 'MISSING_NODE_RENDERER' : 'MISSING_EDGE_RENDERER', message: `A ${item.kind} renderer is unavailable; the default renderer is being used.`, stage: 'render', elementId: item.id });
        }
      } while (rendererDiagnosticsDirty && !destroyed);
    } finally { reportingRenderers = false; }
  };
  const reportHierarchyDiagnostics = () => { for (const issue of hierarchyDiagnostics) lifecycle.reportError({ code: `HIERARCHY_${issue.reason.toUpperCase().replaceAll('-', '_')}`, message: `Node '${issue.id}' has invalid hierarchy: ${issue.reason}.`, stage: 'hierarchy', elementId: issue.id }); };
  const reportMissingEndpoints = () => {
    const ids = new Set(graph.nodes.map((node) => node.id));
    for (const edge of graph.edges) {
      const sourceMissing = !ids.has(edge.source); const targetMissing = !ids.has(edge.target);
      if (!sourceMissing && !targetMissing) continue;
      const code = sourceMissing && targetMissing ? 'EDGE_SOURCE_TARGET_MISSING' : sourceMissing ? 'EDGE_SOURCE_MISSING' : 'EDGE_TARGET_MISSING';
      lifecycle.reportError({ code, message: `Edge '${edge.id}' references a missing endpoint.`, stage: 'render', elementId: edge.id });
    }
  };
  try {
  const motionContext = observeReducedMotionClass(root, reduced => {
    if (destroyed) return;
    if (reduced) viewportTransition.finishNow();
    for (const listener of [...motionPreferenceListeners]) {
      if (destroyed || prefersReducedMotion(root) !== reduced) break;
      if (motionPreferenceListeners.has(listener)) try { listener(reduced); } catch (error) { lifecycle.reportError({ code: 'MOTION_PREFERENCE_LISTENER_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'interaction' }); }
    }
  });
  refreshMotionContext = () => motionContext.refresh();
  destroyMotionContext = () => motionContext.destroy();
  const ResizeSizingObserver = doc.defaultView?.ResizeObserver; resizeSizingObserver = ResizeSizingObserver ? new ResizeSizingObserver(() => { if (!destroyed) resyncResizeControls(); }) : undefined; resizeSizingObserver?.observe(resizeSizingProbe);
  const resizeMedia = doc.defaultView?.matchMedia?.('(any-pointer: coarse)');
  const resizeMediaChanged = () => { if (!destroyed) resyncResizeControls(); };
  if (resizeMedia?.addEventListener) { resizeMedia.addEventListener('change', resizeMediaChanged); cleanupResizeMedia = () => resizeMedia.removeEventListener('change', resizeMediaChanged); }
  else if (resizeMedia?.addListener) { resizeMedia.addListener(resizeMediaChanged); cleanupResizeMedia = () => resizeMedia.removeListener(resizeMediaChanged); }
  if (options.onlyRenderVisibleElements && options.culling) {
    stopCullingInvalidation = options.culling.subscribeInvalidation(() => {
      if (destroyed) return;
      const detachedIds = culledElements.ids();
      const hadDetachedHandles = detachedIds.some(id => canvasNodeHandles(nodes.get(id)).length > 0);
      culledElements.restoreAll();
      if (destroyed) return;
      culledEdges.restoreAll();
      if (destroyed) return;
      let needsGeometryRefresh = hadDetachedHandles;
      for (const id of detachedIds) {
        const element = elements.get(id);
        const rect = absoluteRects.get(id);
        if (!element?.isConnected || !rect || culledElements.has(id)) continue;
        const measured = resizeAxisMeasure(element);
        if (measured.rendered && measured.width > 0 && measured.height > 0 && (measured.width !== rect.width || measured.height !== rect.height)) {
          restoredNodeSizes.set(id, { element, width: measured.width, height: measured.height });
          needsGeometryRefresh = true;
        }
      }
      // Fit and routing use cached geometry before ResizeObserver can report the restored sizes.
      if (needsGeometryRefresh) renderEdges(); else invalidateCulling();
    });
    if (typeof stopCullingInvalidation !== 'function') throw new TypeError('Culling invalidation subscription must return cleanup.');
  }
  const EdgeLabelResizeObserver = doc.defaultView?.ResizeObserver;
  if (EdgeLabelResizeObserver) edgeLabelObserver = new EdgeLabelResizeObserver(entries => {
    if (destroyed) return;
    const ids = entries.flatMap(entry => { const id = (entry.target as SVGElement).dataset.edgeLabel; return id && edgeLabels.get(id) === entry.target && edgeLabelBackgrounds.has(id) ? [id] : []; });
    try { if (ids.length) refreshEdgeLabels(ids); } catch (error) { if (!destroyed) lifecycle.reportError({ code: 'LABEL_MEASUREMENT_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'render' }); }
  });
  else if (doc.defaultView?.MutationObserver) {
    edgeLabelStyleObserver = new doc.defaultView.MutationObserver(() => { if (!destroyed) try { refreshEdgeLabels(); } catch (error) { if (!destroyed) lifecycle.reportError({ code: 'LABEL_MEASUREMENT_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'render' }); } });
    let ancestor: Node | null = root;
    while (ancestor) { if (ancestor instanceof doc.defaultView.Element) edgeLabelStyleObserver.observe(ancestor, { attributes: true }); ancestor = ancestor.parentNode ?? ('host' in ancestor ? (ancestor as ShadowRoot).host : null); }
  }
  const labelFontsChanged = () => { if (!destroyed) refreshEdgeLabels(); };
  doc.fonts?.addEventListener?.('loadingdone', labelFontsChanged);
  cleanupLabelObservation = () => { edgeLabelObserver?.disconnect(); edgeLabelStyleObserver?.disconnect(); doc.fonts?.removeEventListener?.('loadingdone', labelFontsChanged); };
  lifecycle.mount();
  reportHierarchyDiagnostics();
  reportMissingEndpoints();
  const progressiveEligible = !!options.progressive && !visibleNodes.some(node => node.group && !(node.type && options.renderers?.has('node', node.type))) && !options.onlyRenderVisibleElements && !options.routing?.requireMeasured && !options.routing?.measureNodeGeometry;
  progressiveStage = progressiveEligible ? createGraphElements(true) : undefined;
  progressivePending = !!progressiveStage;
  if (!progressiveStage) { createGraphElements(); renderEdges(); }
  void doc.fonts?.ready.then(() => {
    if (destroyed) return;
    refreshEdgeLabels();
  }).catch(error => { if (!destroyed) lifecycle.reportError({ code: 'LABEL_FONT_MEASUREMENT_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'render' }); });
  renderTrace();
  updateMeasurements();
  const overviewState = () => {
    const fallback = defaultWidth();
    const traced = activeTrace ? traceCanvas(visibleNodes, visibleEdges, activeTrace.id, activeTrace.options) : null;
    return { nodes: visibleNodes.map((node) => {
      const element = elements.get(node.id); const cached = culledElements.has(node.id) ? measuredNodeSizes.get(node.id) : undefined; const measured = !!element && (element.offsetWidth || cached?.width || 0) > 0 && (element.offsetHeight || cached?.height || 0) > 0;
      const dimensions = options.routing?.requireMeasured && !measured ? { width: 0, height: 0 } : size(node, fallback);
      const normalizedStyle = normalizeNodeStyle(node.style);
      const valueFor = (key: string, entry?: NodeStyleEntry) => entry?.fallback ? (element?.style.getPropertyValue(key) || undefined) : entry?.declarations.at(-1)?.value ?? undefined;
      const style = node.style && { ...Object.fromEntries([...normalizedStyle].flatMap(([key, entry]) => { const camel = key.startsWith('--') ? key : key.replace(/-([a-z])/g, (_match, letter: string) => letter.toUpperCase()); const value = valueFor(key, entry); return camel === key ? [[key, value]] : [[key, value], [camel, value]]; })), background: valueFor('background', normalizedStyle.get('background')), backgroundColor: valueFor('background-color', normalizedStyle.get('background-color')) };
      const { style: _originalStyle, ...rest } = node; return { ...rest, ...(style ? { style } : {}), position: dragPosition(node), ...dimensions, selected: !!node.selected, ...(drag?.moved && drag.group.has(node.id) ? { dragging: true } : {}) };
    }), viewport, pane: { width: root.clientWidth, height: root.clientHeight }, trace: traced?.nodes };
  };
  minimap = createWorkflowMinimap(overviewHost, overviewState(), { ...options.minimap, label: accessibility.ariaLabelConfig?.['minimap.ariaLabel'] ?? options.minimap?.label ?? canvasTexts.minimap, onViewportChange: (next) => {
    initialFitPending = false;
    const zoom = Math.max(minimumZoom, Math.min(maximumZoom, next.zoom));
    const ratio = zoom / next.zoom;
    const candidate = ratio === 1 ? { x: next.x, y: next.y, zoom } : { x: root.clientWidth / 2 - (root.clientWidth / 2 - next.x) * ratio, y: root.clientHeight / 2 - (root.clientHeight / 2 - next.y) * ratio, zoom };
    if (![candidate.x, candidate.y, candidate.zoom].every(Number.isFinite)) return;
    viewport = candidate; renderViewport();
  } });
  const legendEdges = (): LegendEdge[] => visibleEdges.map(({ data, ...edge }) => ({ ...edge, data: data && typeof data === 'object' ? data as LegendEdge['data'] : undefined }));
  legend = createWorkflowLegend(legendHost, { nodes: visibleNodes, edges: legendEdges(), kinds: legendKinds }, { presentation: options.edgePresentation, texts: canvasTexts.legend, onOpenChange: (open) => { legendOpen = open; legendButton.setAttribute('aria-pressed', String(open)); } });
  updateOverview = () => { minimap?.update(overviewState()); };
  updateLegend = () => { legend?.update({ nodes: visibleNodes, edges: legendEdges(), kinds: legendKinds, jumpsVisible: jumpsEnabled && jumpIds.size > 0, traceActive: !!activeTrace }); legendUpdateVersion++; };
  updateLegend();
  initialFitPending = !fit();
  // Revealing a content-visibility:hidden ancestor need not resize the root, so ResizeObserver may stay silent;
  // an IntersectionObserver reports the reveal and retries a pending initial fit.
  { const view = doc.defaultView; if (initialFitPending && view?.IntersectionObserver) {
    const revealObserver = new view.IntersectionObserver(() => { if (destroyed || !initialFitPending) { revealObserver.disconnect(); return; } initialFitPending = !fit(); if (!initialFitPending) revealObserver.disconnect(); });
    revealObserver.observe(root); canvasListenerController.signal.addEventListener('abort', () => revealObserver.disconnect(), { once: true });
  } }
  lifecycle.setViewportSize(root.clientWidth, root.clientHeight);
  const Observer = doc.defaultView?.ResizeObserver;
  progressiveViewportWidth = root.clientWidth; progressiveViewportHeight = root.clientHeight;
  let viewportEverMeasured = lifecycle.getSnapshot().viewport !== null;
  let zeroViewportReported = false;
  observer = Observer ? new Observer(entries => { if (!destroyed) {
    for (const { target } of entries) if (nodeElementIds.has(target)) observedNodeSizes.set(target, { width: (target as HTMLElement).offsetWidth, height: (target as HTMLElement).offsetHeight });
    if (progressivePending && progressiveObserver) {
      const ids = entries.flatMap(entry => { const id = nodeElementIds.get(entry.target) ?? handleElementNodeIds.get(entry.target); return id ? [id] : []; });
      progressiveObserver.invalidate(ids, entries.some(entry => (entry.target === root && (root.clientWidth !== progressiveViewportWidth || root.clientHeight !== progressiveViewportHeight)) || (entry.target instanceof doc.defaultView!.HTMLElement && entry.target.dataset.groupToggle !== undefined)));
      return;
    }
    const updates = entries.flatMap(entry => { const id = nodeElementIds.get(entry.target); return id ? [{ id, nodeElement: entry.target as HTMLElement, forceUpdate: true }] : []; });
    const changes = nodeDimensionChanges(updates);
    const revision = graphRevision;
    const width = root.clientWidth; const height = root.clientHeight;
    const positive = width > 0 && height > 0;
    scheduleCulling(); lifecycle.setViewportSize(width, height); if (openJumpNodeId) jumpControls.get(openJumpNodeId)?.controls.reposition?.();
    if (positive) { viewportEverMeasured = true; zeroViewportReported = false; }
    else if (options.diagnostics?.visibleZeroViewport && viewportEverMeasured && !zeroViewportReported && root.isConnected && typeof root.checkVisibility === 'function') {
      let visible = false; try { visible = root.checkVisibility(); } catch { /* Visibility is unresolved; preserve pending state. */ }
      if (visible) { zeroViewportReported = true; lifecycle.reportError({ code: 'VISIBLE_VIEWPORT_ZERO_SIZE', message: 'A previously measured visible viewport has zero size.', stage: 'viewport' }); }
    }
    if (destroyed || graphRevision !== revision) return;
    updateMeasurements();
    if (destroyed || graphRevision !== revision) return;
    renderEdges(); updateSelectionOverlayGeometry(updates.map(update => update.id)); if (initialFitPending && width && height) initialFitPending = !fit();
    if (!destroyed && graphRevision === revision && changes.length) {
      for (const change of changes) if (change.type === 'dimensions') measuredNodeSizes.set(change.id, { ...change.dimensions });
      graphState.proposeChanges({ nodes: changes }, { source: measurementSource });
    }
  } }) : undefined;
  observer?.observe(root);
  for (const element of elements.values()) observer?.observe(element);
  for (const toggle of groupToggles.values()) observer?.observe(toggle);
  for (const handles of mountedHandles.values()) for (const item of handles.values()) observer?.observe(item.container);
  stopGraphSync = graphState.subscribe((snapshot) => snapshot, (snapshot) => {
    if (progressivePending) fallbackProgressive();
    if (fontCullingPass && fontCommit && equivalentSelection(fontCommit, snapshot) && equivalentSelection(graphState.getSnapshot(), snapshot) && equivalentSelection(graph.edges, snapshot.edges) && graph.nodes.length === snapshot.nodes.length && graph.nodes.every((old, i) => {
      const next = snapshot.nodes[i]!;
      const { measured: oldMeasured, ...before } = old as WorkflowCanvasNode & { measured?: unknown };
      const { measured: newMeasured, ...after } = next as WorkflowCanvasNode & { measured?: unknown };
      return equivalentSelection(before, after) && (equivalentSelection(oldMeasured, newMeasured) || (fontExpected.has(old.id) && equivalentSelection(newMeasured, fontExpected.get(old.id))));
    })) {
      fontCommit = undefined; graphRevision++; graph = snapshot as unknown as WorkflowCanvasGraph; graphStateRevision = graphState.getRevision?.(); graphHasSafeSnapshots = false; updateVisibility(); for (const node of visibleNodes) nodes.set(node.id, node); return;
    }
    culledElements.restoreAll(); culledEdges.restoreAll(); invalidateCulling();
    const incomingRevision = ++graphRevision;
    const incomingStateRevision = graphState.getRevision?.();
    if (layoutPreview) endLayoutPreview(true);
    if (destroyed || graphRevision !== incomingRevision) return;
    const nextGraph = snapshot as unknown as WorkflowCanvasGraph;
    const nextHierarchy = resolveWorkflowHierarchy(nextGraph.nodes.map((node) => ({ ...node, origin: node.origin ?? defaultNodeOrigin, width: elements.get(node.id)?.offsetWidth || (node.width ?? initialWidth(node) ?? 240), height: elements.get(node.id)?.offsetHeight || (node.height ?? initialHeight(node) ?? 48), ...(node.hidden && node.group ? { group: { ...node.group, expanded: false } } : {}) })), [], hierarchyOptions);
    const nextVisible = new Set(nextHierarchy.visibleNodes.filter((node) => !node.hidden).map((node) => node.id));
    if (navigationCursor?.unselectable) {
      const node = nextGraph.nodes.find(item => item.id === navigationCursor!.id);
      if (!node || !nextVisible.has(node.id) || canSelect(node) || nodeFocusable(node)) navigationCursor = undefined;
    }
    let connectionFailure: unknown; let connectionFailed = false;
    if (edgeEdit) {
      const next = nextGraph.edges.find((edge) => edge.id === edgeEdit!.edgeId && !edge.hidden && edge.editable && nextVisible.has(edge.source) && nextVisible.has(edge.target));
      if (!next || !equivalentSelection(next.controlPoints ?? [], edgeEdit.initial)) {
        try { cancelEdgeEdit(); } catch (error) { connectionFailure = error; connectionFailed = true; }
      }
    }
    const connecting = connectionSession.getState();
    if (connecting) {
      const node = nextGraph.nodes.find((item) => item.id === connecting.start.nodeId && nextVisible.has(item.id));
      const exists = canvasNodeHandles(node).some((handle) => handle.kind === connecting.start.kind && handle.id === connecting.start.id && handle.connectable !== false && (connecting.reconnect || handle.canStart !== false));
      if (!node || !canConnect(node) || !exists || (connecting.reconnect && !nextGraph.edges.some((edge) => edge.id === connecting.reconnect!.edgeId && canReconnectEdge(edge, connecting.reconnect!.endpoint)))) {
        try { cancelActiveConnection(); } catch (error) { connectionFailure = error; connectionFailed = true; }
      }
    }
    const resizing = resizeSession.getState();
    if (resizing) {
      const next = nextGraph.nodes.find((node) => node.id === resizing.id && nextVisible.has(node.id) && resizeVisible(node));
      if (!next || !resizeOriginalNode || !equivalentSelection(next.position, resizeOriginalNode.position) || !equivalentSelection(next.origin, resizeOriginalNode.origin) || next.parentId !== resizeOriginalNode.parentId || (next.width !== undefined && next.width !== resizing.initial.width) || (next.height !== undefined && next.height !== resizing.initial.height) || (resizeAxisDependencies !== undefined && !resizeAxisDependenciesMatch(resizeAxisDependencies, resizeAxisSignature(nextGraph.nodes, resizing.id)))) {
        try { cancelResize(); } catch (error) { if (!connectionFailed) { connectionFailure = error; connectionFailed = true; } }
      }
    }
    const selectionOnly = graph.nodes.length === nextGraph.nodes.length && graph.edges.length === nextGraph.edges.length &&
      graph.nodes.every((node, index) => {
        const next = nextGraph.nodes[index]!;
        const { selected: _before, ...before } = node;
        const { selected: _after, ...after } = next;
        return equivalentSelection(before, after);
      }) && !customEdges.size && graph.edges.every((edge, index) => {
        const { selected: _before, ...before } = edge;
        const { selected: _after, ...after } = nextGraph.edges[index]!;
        return equivalentSelection(before, after);
      });
    const previousNodes = graph.nodes;
    const previousEdges = graph.edges;
    if (selectionOnly) {
      graph = nextGraph;
      graphStateRevision = incomingStateRevision;
      graphHasSafeSnapshots = incomingStateRevision !== undefined && graphState.getRevision?.() === incomingStateRevision && graphState.canSkipSnapshotRead?.() === true;
      updateVisibility();
      if (selectionOverlayActive || selectionOverlayPending) reconcileSelectionOverlay(nextGraph);
      if (sourceSelection && customNodes.size) sourceSpatialDirty = true;
      selected = graph.nodes.find((node) => node.selected)?.id;
      for (const node of visibleNodes) nodes.set(node.id, node);
      for (const node of visibleNodes) {
        const custom = customNodes.get(node.id);
        if (custom && !custom.handle.failed) updateRenderer(custom.handle, nodeRendererContext(node, custom.type, custom.container));
        const element = elements.get(node.id); if (element) syncResizeControls(node);
      }
      for (const id of new Set([...previousNodes.filter((node) => node.selected).map((node) => node.id), ...graph.nodes.filter((node) => node.selected).map((node) => node.id)])) {
        if (id === undefined) continue;
        const element = elements.get(id);
        if (!element) continue;
        const isSelected = !!nodes.get(id)?.selected;
        element.setAttribute('aria-selected', String(isSelected));
        const hostShadow = normalizeNodeStyle(nodes.get(id)?.style).get('box-shadow');
        const previousPreview = nodePreviewShadow.get(element);
        const previewOwned = !!previousPreview && element.style.getPropertyValue('box-shadow') === previousPreview.applied && element.style.getPropertyPriority('box-shadow') === previousPreview.appliedPriority;
        const previewBase = previewOwned ? previousPreview.base : previousPreview ? element.style.getPropertyValue('box-shadow') : '';
        const previewPriority = previewOwned ? previousPreview.priority : previousPreview ? element.style.getPropertyPriority('box-shadow') : '';
        nodePreviewShadow.delete(element);
        if (hostShadow && (hostShadow.fallback || hostShadow.declarations.at(-1)?.value != null)) { element.style.removeProperty('box-shadow'); applyNodeStyleEntry(element.style, 'box-shadow', hostShadow); }
        else {
          if (!isSelected && !element.dataset.previewed && previousPreview) {
            if (previewOwned) { element.style.removeProperty('box-shadow'); if (previousPreview.base) element.style.setProperty('box-shadow', previousPreview.base, previousPreview.priority); }
          } else element.style.boxShadow = isSelected ? '0 0 0 2px var(--graphkit-selection-ring, var(--graphkit-accent, var(--bh-diagram-selection-ring)))' : element.dataset.previewed ? '0 0 0 2px var(--bh-color-border-focus)' : '';
          if (element.dataset.previewed && (previousPreview || !isSelected)) nodePreviewShadow.set(element, { base: previewBase, priority: previewPriority, applied: element.style.getPropertyValue('box-shadow'), appliedPriority: element.style.getPropertyPriority('box-shadow') });
        }
      }
      for (const edge of visibleEdges) edgeHitPaths.get(edge.id)?.setAttribute('aria-pressed', String(!!edge.selected));
      syncStacking();
      for (const [id, item] of jumpControls) if (!nodes.get(id)?.selected) item.controls.closeLists();
      renderTrace();
      updatePanel();
      notifyEdgeSelection(previousEdges, nextGraph.edges);
      notifySelection(previousNodes, nextGraph.nodes);
      if (connectionFailed) throw connectionFailure;
      return;
    }
    cancelRoute();
    jumpControlsDirty = !equivalentSelection(graph.edges, nextGraph.edges);
    if (drag) {
      const nextById = new Map(nextGraph.nodes.map((node) => [node.id, node]));
      const changed = [...drag.group].some(([id, origin]) => { const node = nextById.get(id); return !node || !nextVisible.has(id) || !canDrag(node) || node.position.x !== origin.x || node.position.y !== origin.y; });
      const anchor = nextById.get(drag.node.id);
      if (changed || !anchor || !nextVisible.has(anchor.id)) { try { stopPan({ pointerId: drag.pointerId, type: 'pointercancel' } as PointerEvent); } catch (error) { if (!connectionFailed) { connectionFailure = error; connectionFailed = true; } } }
      else drag.node = anchor;
    }
    const focusedElement = scene.contains(doc.activeElement) ? doc.activeElement as HTMLElement : null;
    graph = nextGraph;
    graphStateRevision = incomingStateRevision;
    graphHasSafeSnapshots = incomingStateRevision !== undefined && graphState.getRevision?.() === incomingStateRevision && graphState.canSkipSnapshotRead?.() === true;
    updateVisibility();
    if (selectionOverlayActive || selectionOverlayPending) reconcileSelectionOverlay(nextGraph);
    selected = graph.nodes.find((node) => node.selected)?.id;
    if (previewed !== undefined && !graph.nodes.some((node) => node.id === previewed)) previewed = undefined;
    createGraphElements();
    if (destroyed || graphRevision !== incomingRevision) return;
    renderEdges();
    if (destroyed || graphRevision !== incomingRevision) return;
    renderTrace();
    if (destroyed || graphRevision !== incomingRevision) return;
    updateFind();
    updatePanel();
    updateStatus();
    updateMeasurements();
    const focusedNode = focusedElement?.dataset.nodeId ? nodes.get(focusedElement.dataset.nodeId) : undefined;
    const focusedEdge = focusedElement?.dataset.edgeHit ? visibleEdges.find(edge => edge.id === focusedElement.dataset.edgeHit) : undefined;
    if (focusedElement?.isConnected && !focusedElement.closest('[hidden], [inert]') && doc.activeElement !== focusedElement && (!focusedElement.dataset.nodeId || (focusedNode && nodeFocusable(focusedNode))) && (!focusedElement.dataset.edgeHit || (focusedEdge && edgeFocusable(focusedEdge))) && typeof focusedElement.focus === 'function') focusedElement.focus();
    reportHierarchyDiagnostics();
    reportMissingEndpoints();
    reportRendererDiagnostics(); if (destroyed) return;
    notifyEdgeSelection(previousEdges, nextGraph.edges);
    notifySelection(previousNodes, nextGraph.nodes);
    flushRendererCleanup();
    if (connectionFailed) throw connectionFailure;
  });
  stopSelectionOverlayPending = graphState.subscribe(() => selectionOverlayPending ? graphState.getRevision?.() : undefined, () => {
    if (selectionOverlayPending && !destroyed) reconcileSelectionOverlay(graphState.getSnapshot() as WorkflowCanvasGraph);
  });
  stopSelectionOverlayProposal = graphState.subscribeProposals(invalidatePendingSelectionOverlay);
  root.addEventListener('pointerdown', invalidatePendingSelectionOverlayInput, { capture: true, signal: canvasListenerController.signal });
  root.addEventListener('keydown', invalidatePendingSelectionOverlayInput, { capture: true, signal: canvasListenerController.signal });
  const rendererRegistryGenerations = new Map<string, Map<string, number>>();
  stopRendererRegistry = options.renderers?.subscribe(({ kind, type }) => {
    if (destroyed) return;
    let generations = rendererRegistryGenerations.get(kind);
    if (!generations) { generations = new Map(); rendererRegistryGenerations.set(kind, generations); }
    const generation = (generations.get(type) ?? 0) + 1; generations.set(type, generation);
    const current = () => !destroyed && generation === generations.get(type);
    let focusMoved = false;
    let restoreFocus: HTMLElement | SVGElement | undefined;
    const restoreWhenNeeded = () => { const focused = doc.activeElement; if (!destroyed && !focusMoved && restoreFocus?.isConnected && (!focused || focused === doc.body || focused === doc.documentElement)) restoreFocus.focus(); };
    const stopIfStale = () => { if (current()) return false; restoreWhenNeeded(); flushRendererCleanup(); return true; };
    const observeFocus = () => { focusMoved = true; };
    doc.addEventListener('focusin', observeFocus, true);
    try {
    const tree = root.getRootNode();
    const active = 'activeElement' in tree ? (tree as Document | ShadowRoot).activeElement : doc.activeElement;
    if (kind === 'node') for (const [id, custom] of [...customNodes]) if (custom.type === type && customNodes.get(id) === custom) {
      if (custom.container.contains(active)) restoreFocus = elements.get(id);
      customNodes.delete(id); disposeRenderer(custom.handle); custom.container.remove(); if (stopIfStale()) return;
    }
    if (kind === 'edge') for (const [id, custom] of [...customEdges]) if (custom.type === type && customEdges.get(id) === custom) {
      if (custom.container.contains(active)) {
        const edge = visibleEdges.find(item => item.id === id); const hit = edgeHitPaths.get(id);
        restoreFocus = edge && edgeFocusable(edge) && hit?.style.display !== 'none' ? hit ?? root : root;
      }
      customEdges.delete(id); disposeRenderer(custom.handle); custom.container.remove(); if (stopIfStale()) return;
    }
    if (kind === 'edge-label') for (const [id, custom] of [...customEdgeLabels]) if (custom.type === type && customEdgeLabels.get(id) === custom) {
      if (custom.container.contains(active)) restoreFocus = edgeHitPaths.get(id) ?? root;
      customEdgeLabels.delete(id); disposeRenderer(custom.handle); custom.container.remove(); if (stopIfStale()) return;
    }
    if (kind === 'handle') for (const [nodeId, handles] of [...mountedHandles]) for (const [key, item] of [...handles]) if (item.type === type && handles.get(key) === item) {
      if (item.container.contains(active)) restoreFocus = elements.get(nodeId);
      handles.delete(key); observer?.unobserve(item.container); disposeRenderer(item.renderer); item.container.remove(); if (stopIfStale()) return;
    }
    createGraphElements(); if (stopIfStale()) return; renderEdges(); if (stopIfStale()) return; renderTrace(); if (stopIfStale()) return; updateMeasurements(); if (stopIfStale()) return;
    reportRendererDiagnostics(); if (stopIfStale()) return;
    restoreWhenNeeded();
    flushRendererCleanup();
    } finally {
      doc.removeEventListener('focusin', observeFocus, true);
      if (generations.get(type) === generation) generations.delete(type);
      if (!generations.size && rendererRegistryGenerations.get(kind) === generations) rendererRegistryGenerations.delete(kind);
    }
  });
  reportRendererDiagnostics();
  } catch (error) {
    destroyed = true;
    for (const element of elements.values()) unregisterWorkflowNodeWrapper(element);
    for (const hit of edgeHitPaths.values()) unregisterWorkflowEdgeHit(hit);
    canvasListenerScopeAlive = false;
    const cleanupErrors: unknown[] = [];
    const clean = (action: () => void) => { try { action(); } catch (failure) { cleanupErrors.push(failure); } };
    clean(() => canvasListenerController.abort());
    clean(() => stopCullingInvalidation?.()); clean(() => { if (cullingFrame !== undefined) doc.defaultView?.cancelAnimationFrame(cullingFrame); culledElements.destroy(); culledEdges.destroy(); });
    clean(() => stopRendererRegistry?.()); clean(stopSelectionOverlayPending); clean(stopSelectionOverlayProposal); clean(() => root.removeEventListener('pointerdown', invalidatePendingSelectionOverlayInput, true)); clean(() => root.removeEventListener('keydown', invalidatePendingSelectionOverlayInput, true)); clean(stopGraphSync); clean(stopAutoRelayout); clean(() => stopSourceSelectionIndex?.()); clean(cancelRoute);
    for (const custom of customNodes.values()) clean(() => { disposeRenderer(custom.handle); });
    for (const id of [...resizeSlots.keys()]) clean(() => disposeResizeSlots(id));
    for (const card of builtCards.values()) clean(() => card.handle.dispose());
    for (const header of groupHeaders.values()) clean(() => header.destroy()); groupHeaders.clear();
    for (const custom of customEdges.values()) clean(() => { disposeRenderer(custom.handle); });
    for (const custom of customEdgeLabels.values()) clean(() => { disposeRenderer(custom.handle); });
    for (const handles of mountedHandles.values()) for (const item of handles.values()) clean(() => { disposeRenderer(item.renderer); });
    clean(flushRendererCleanup);
    for (const item of jumpControls.values()) clean(() => item.controls.destroy());
    clean(() => minimap?.destroy()); clean(() => legend?.destroy()); clean(() => background.destroy()); clean(() => observer?.disconnect()); clean(() => resizeSizingObserver?.disconnect()); clean(cleanupResizeMedia); clean(() => overflowObserver?.disconnect()); clean(cleanupOverflowMeasurement); clean(cleanupLabelObservation); clean(cleanupFontShapeObservation);
    clean(() => { controlOcclusion.cancelAllPointers(); controlOcclusion.destroy(); }); clean(() => controlsOverlay.destroy()); clean(destroyMotionContext); clean(() => interaction.destroy()); clean(() => viewportTransition.destroy()); clean(() => viewportController.destroy()); clean(() => lifecycle.dispose()); clean(() => graphState.destroy()); clean(() => { if (panelSurface) panelSurface.destroy(); else root.remove(); });
    if (cleanupErrors.length) throw new AggregateError([error, ...cleanupErrors], 'Canvas initialization and cleanup failed.');
    throw error;
  }
  const minimapEventListeners = new Map<WorkflowCanvasPointerEventType, number>();
  const incidentEdges = createWorkflowIncidentEdgeReader({ readEdges: () => graphState.getSnapshot().edges, revision: graphState.getRevision ? () => graphState.getRevision!() : undefined, canCache: graphState.canSkipSnapshotRead ? () => graphState.canSkipSnapshotRead!() : undefined });
  const ownedEdgeId = (element: Element) => {
    const id = edgeElementIds.get(element); if (id === undefined) return undefined;
    return mountingEdgeElements.has(element) || paths.get(id) === element || edgeHitPaths.get(id) === element || edgeLabels.get(id) === element || edgeLabelBackgrounds.get(id) === element || customEdges.get(id)?.container === element || customEdgeLabels.get(id)?.container === element ? id : undefined;
  };
  registerWorkflowEdgeResolver(root, ownedEdgeId);
  const interactionEvents = createWorkflowCanvasEvents({ root, getNode: id => graphState.getNode(id), getNodeIdForElement: element => nodeElementIds.get(element), getControlOwnerForElement: element => controlOwners.get(element), getEdge: id => graphState.getEdge(id), getEdgeIdForElement: ownedEdgeId, isEdgeLabelElement: element => { const id = ownedEdgeId(element); return id !== undefined && (mountingEdgeLabels.has(element) || customEdgeLabels.get(id)?.container === element); }, getConnectedEdges: incidentEdges, shouldCaptureMinimapEdges: type => (minimapEventListeners.get(type) ?? 0) > 0, isNodeDragging: id => drag?.node.id === id && !drag.selectionOrigin && drag.nodeDragStarted === true, isSelecting: event => {
    if (!interaction.get().elementsSelectable) return false;
    const panLeft = gestureKeys.matches(gesturePolicy.panActivationKey, event) || gesturePolicy.panOnDrag === true || (Array.isArray(gesturePolicy.panOnDrag) && gesturePolicy.panOnDrag.includes(0));
    return !!box || selectionPressed(event) || (gesturePolicy.selectionOnDrag && !panLeft);
  } });
  function publishSelectionContext(native: MouseEvent | KeyboardEvent, selected: readonly WorkflowCanvasNode[]) {
    let failed = false; let failure: unknown;
    for (const listener of [...selectionContextListeners]) if (!destroyed && selectionContextListeners.has(listener)) {
      try { listener(Object.freeze({ instance: interactionEvents.instance, nativeEvent: native, nodes: snapshotWorkflowEventData(selected) })); }
      catch (error) { if (!failed) { failed = true; failure = error; } }
    }
    if (failed) throw failure;
  }
  interactionEvents.subscribe(event => {
    if (!selectionContextListeners.size || !['nodeContextMenu', 'paneContextMenu'].includes(event.type)) return;
    const native = event.nativeEvent;
    if (!(native instanceof doc.defaultView!.MouseEvent || native instanceof doc.defaultView!.KeyboardEvent) || interactiveTarget(native.target)) return;
    const selected = graphState.getSnapshot().nodes.filter(node => node.selected);
    if (!selected.length) return;
    if (event.target.kind === 'node') { const id = event.target.node.id; if (!selected.some(node => node.id === id)) return; }
    else if (event.target.kind === 'pane') {
      if (!(native instanceof doc.defaultView!.MouseEvent)) return;
      const rects = selected.flatMap(node => { const rect = absoluteRects.get(node.id); return rect ? [rect] : []; });
      if (!rects.length) return;
      const pane = paneMapper()?.(native.clientX, native.clientY); if (!pane) return; const x = (pane.x - viewport.x) / viewport.zoom; const y = (pane.y - viewport.y) / viewport.zoom;
      let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
      for (const rect of rects) { left = Math.min(left, rect.x); top = Math.min(top, rect.y); right = Math.max(right, rect.x + rect.width); bottom = Math.max(bottom, rect.y + rect.height); }
      if (x < left || x > right || y < top || y > bottom) return;
    } else return;
    publishSelectionContext(native, selected);
  });
  let jumpPointerInside = false;
  const jumpPointerEnter = () => { jumpPointerInside = true; };
  const jumpPointerLeave = () => { jumpPointerInside = false; };
  const jumpBackKey = (event: KeyboardEvent) => {
    if (destroyed || event.defaultPrevented || event.isComposing || !(event.key === 'Backspace' || (event.altKey && event.key === 'ArrowLeft'))) return;
    const ignoredKeyTarget = `input,textarea,select,[contenteditable]:not([contenteditable="false"]),.nokey,[data-workflow-no-keys]`;
    const jumpPath = event.composedPath();
    const jumpTarget = jumpPath[0];
    if ((jumpTarget instanceof doc.defaultView!.Element && closestWorkflowControl(jumpTarget, ignoredKeyTarget)) || jumpPath.some(target => target instanceof doc.defaultView!.Element && matchesWorkflowControl(target, ignoredKeyTarget))) return;
    const focusedCanvas = workflowFocusedCanvas(doc);
    if (focusedCanvas ? focusedCanvas !== root : !jumpPointerInside) return;
    const pathTarget = event.composedPath()[0];
    const selected = graph.nodes.some(node => node.selected) || graph.edges.some(edge => edge.selected);
    const element = pathTarget instanceof doc.defaultView!.Element ? pathTarget : null;
    const hostControl = element?.closest('button,a[href],[role="button"],[role="menuitem"],[role="slider"],[role="checkbox"],[role="switch"]');
    if (selected && (!hostControl || hostControl.hasAttribute('data-edge-hit')) && keymap?.getKeys().delete.some(binding => workflowShortcutMatches(event, binding))) return;
    const previous = jumpHistory.peek(); if (!previous) return;
    event.preventDefault(); event.stopPropagation(); navigateWithHistory('back', previous);
  };
  root.addEventListener('pointerenter', jumpPointerEnter, { signal: canvasListenerController.signal }); root.addEventListener('pointerleave', jumpPointerLeave, { signal: canvasListenerController.signal });
  doc.addEventListener('keydown', jumpBackKey, true);
  keymap = bindWorkflowCanvasKeymap(root, (action, event) => {
    const intercepted = options.onShortcut?.(action, event);
    if (destroyed || intercepted) return true;
    if (selectionOverlay && workflowCanvasActiveElement(root) === selectionOverlay && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return false;
    if (action === 'delete') {
      const selectedNodes = graph.nodes.filter(node => node.selected).map(node => node.id);
      const selectedEdges = graph.edges.filter(edge => edge.selected).map(edge => edge.id);
      if (!selectedNodes.length && !selectedEdges.length) return false;
      if (!event.repeat) void graphState.deleteElements({ nodes: selectedNodes, edges: selectedEdges }).catch(error => { if (!destroyed) lifecycle.reportError({ code: 'DELETE_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'interaction' }); });
      return true;
    }
    if (action === 'zoomIn') { zoomAt(1.2, root.clientWidth / 2, root.clientHeight / 2); return true; }
    if (action === 'zoomOut') { zoomAt(1 / 1.2, root.clientWidth / 2, root.clientHeight / 2); return true; }
    if (action === 'fit') return fit();
    if (action === 'resetView') return resetView();
    if (action === 'find' || action === 'help' || action === 'legend') {
      const version = ++commandVersion; const revision = graphRevision; const hasListeners = commandListeners.size > 0;
      for (const listener of [...commandListeners]) { if (destroyed || version !== commandVersion || graphRevision !== revision) break; if (commandListeners.has(listener)) listener({ action }); }
      if (destroyed || version !== commandVersion || graphRevision !== revision) return true;
      if (action === 'find' && composition.find.visible) { find?.setOpen(true); return true; }
      if (action === 'help' && composition.help.visible) { shortcuts?.setOpen(!shortcuts.isOpen()); return true; }
      if (action === 'legend' && composition.legend.visible) { legendOpen = !legendOpen; legend?.setOpen(legendOpen); return true; }
      return hasListeners;
    }
    const focused = workflowCanvasActiveElement(root);
    let focusId: string | undefined;
    for (const part of event.composedPath()) {
      if (part === root) break;
      if (!(part instanceof doc.defaultView!.Element)) continue;
      if (part.classList.contains('graphkit-canvas')) return false;
      const nodeId = nodeElementIds.get(part);
      if (nodeId !== undefined) { focusId = nodeId; break; }
    }
    const cursorNode = navigationCursor && nodes.get(navigationCursor.id);
    const cursorActive = !!navigationCursor && navigationCursor.focusId === focusId && !!cursorNode && !nodeFocusable(cursorNode) && (!!cursorNode.selected || (!!navigationCursor.unselectable && !canSelect(cursorNode)));
    const activeId = cursorActive ? navigationCursor!.id : focusId;
    if (navigationCursor && !cursorActive) navigationCursor = undefined;
    if (accessibility.disableKeyboardA11y && activeId && ['open', 'clear', 'next', 'previous', 'prevSibling', 'nextSibling', 'moveUp', 'moveDown', 'moveLeft', 'moveRight'].includes(action)) return false;
    if (accessibility.keyboardMode === 'vue-flow' && ['next', 'previous', 'prevSibling', 'nextSibling', 'moveUp', 'moveDown', 'moveLeft', 'moveRight'].includes(action)) {
      const node = activeId ? nodes.get(activeId) : undefined;
      if (!node?.selected || !canDrag(node)) return false;
      const direction = action === 'previous' || action === 'moveUp' ? 'up' : action === 'next' || action === 'moveDown' ? 'down' : action === 'prevSibling' || action === 'moveLeft' ? 'left' : 'right';
      const grid = canvasSnapGrid ?? [15, 15]; const factor = event.shiftKey ? 4 : 1;
      const xStep = (canvasSnapToGrid ? grid[0] : 5) * factor; const yStep = (canvasSnapToGrid ? grid[1] : 5) * factor;
      const lookup = new Map(graph.nodes.map(item => [item.id, item]));
      const selected = graph.nodes.filter(item => keyboardMovementIds.has(item.id) && item.selected && canDrag(item)); const selectedIds = new Set(selected.map(item => item.id));
      const movable = selected.filter(item => { let parent = item.parentId; const seen = new Set<string>(); while (parent && !seen.has(parent)) { if (selectedIds.has(parent)) return false; seen.add(parent); parent = lookup.get(parent)?.parentId; } return true; });
      const requests = movable.flatMap(item => {
        const rect = absoluteRects.get(item.id); if (!rect) return [];
        let x = rect.x + (direction === 'left' ? -xStep : direction === 'right' ? xStep : 0);
        let y = rect.y + (direction === 'up' ? -yStep : direction === 'down' ? yStep : 0);
        if (canvasSnapToGrid) { x = snapWorkflowCoordinate(x, grid[0]); y = snapWorkflowCoordinate(y, grid[1]); }
        const delta = constrainMovement([item.id], x - rect.x, y - rect.y, lookup);
        return [{ id: item.id, rect: { ...rect, x: rect.x + delta.x, y: rect.y + delta.y } }];
      });
      const changes = changesForAbsoluteRects(requests);
      if (changes.length) graphState.proposeChanges({ nodes: changes });
      if (changes.length && nodeChangesCommitted(changes)) announceMovement(node.id, direction);
      return true;
    }
    if (action === 'open' && activeId) {
      const version = ++commandVersion; const revision = graphRevision;
      for (const listener of [...commandListeners]) { if (destroyed || version !== commandVersion || graphRevision !== revision || !nodes.has(activeId)) break; if (commandListeners.has(listener)) listener({ action, nodeId: activeId }); }
      if (destroyed || version !== commandVersion || graphRevision !== revision || !nodes.has(activeId)) return true;
      select(activeId); if (!destroyed && commandVersion === version && nodes.has(activeId)) requestPanelNode(activeId, true); return true;
    }
    if (action === 'toggleGroup' && activeId && nodes.get(activeId)?.group) { requestGroupToggle(activeId); return true; }
    if (action === 'clear' && !drag && !box && !edgeEdit && !connectionSession.getState()) { if (sourceSelection) sourceSelection.clear(); else selectMany(new Set()); activeTrace = undefined; renderTrace(); return true; }
    if ((action === 'traceIn' || action === 'traceOut' || action === 'traceBoth') && activeId) { activeTrace = { id: activeId, options: { direction: action === 'traceIn' ? 'in' : action === 'traceOut' ? 'out' : 'both', depth: activeTrace?.options.depth ?? finiteTraceDepth } }; renderTrace(); return true; }
    if ((action === 'depthDown' || action === 'depthUp' || action === 'depthAll') && activeTrace) {
      const current = activeTrace.options.depth; const finite = current === 'all' ? finiteTraceDepth : current;
      const depth = action === 'depthAll' ? current === 'all' ? finiteTraceDepth : 'all' : action === 'depthDown' ? Math.max(1, finite - 1) : finite + 1;
      if (depth !== 'all') finiteTraceDepth = depth;
      activeTrace = { ...activeTrace, options: { ...activeTrace.options, depth } }; renderTrace(); return true;
    }
    if (action === 'moveUp' || action === 'moveDown' || action === 'moveLeft' || action === 'moveRight') {
      const selectedNodes = visibleNodes.filter(item => item.selected && canDrag(item)); const ids = new Set(selectedNodes.map(item => item.id));
      const movable = selectedNodes.filter(item => { let parent = item.parentId; const seen = new Set<string>(); while (parent && !seen.has(parent)) { if (ids.has(parent)) return false; seen.add(parent); parent = nodes.get(parent)?.parentId; } return true; });
      if (!movable.length) return false;
      const delta = constrainMovement(movable.map(item => item.id), action === 'moveLeft' ? -20 : action === 'moveRight' ? 20 : 0, action === 'moveUp' ? -20 : action === 'moveDown' ? 20 : 0);
      const positions = movable.map(item => ({ id: item.id, position: { x: item.position.x + delta.x, y: item.position.y + delta.y } }));
      const revision = graphRevision; const before = graph; const rects = absoluteRects; const policy = nodeGeometryPolicyVersion; const draggable = interaction.get().nodesDraggable; emitMove('start', positions); if (destroyed) return true; if (policy !== nodeGeometryPolicyVersion || draggable !== interaction.get().nodesDraggable || (graphRevision !== revision && !movementInputsEqual(before, graph, rects, absoluteRects)) || movable.some(node => !canDrag(node))) { emitMove('cancel', positions); return true; } const requests = movable.flatMap(node => { const rect = absoluteRects.get(node.id); return rect ? [{ id: node.id, rect: { ...rect, x: rect.x + delta.x, y: rect.y + delta.y } }] : []; });
      const changes = changesForAbsoluteRects(requests); graphState.proposeChanges({ nodes: changes }); const committed = nodeChangesCommitted(changes); emitMove(committed ? 'end' : 'cancel', positions); if (committed) announceMovement(activeId && movable.some(node => node.id === activeId) ? activeId : movable[0]!.id, action.slice(4).toLowerCase()); return true;
    }
    if (action === 'next' || action === 'previous' || action === 'prevSibling' || action === 'nextSibling') {
      const navigationAttempt = ++keyboardNavigationGeneration;
      cancelPendingNavigation();
      const plan = planWorkflowNodeNavigation({ nodes: visibleNodes, edges: visibleEdges }, activeId ?? null, action, navigationMemory, options.navigation?.entryNode);
      if (!plan.nodeId) return false;
      const unselectableNode = nodes.get(plan.nodeId);
      if (unselectableNode && !canSelect(unselectableNode)) {
        const revision = graphRevision; const viewportAtStart = viewport; const navigationAtStart = navigationRevision;
        culledElements.ensureMounted(plan.nodeId);
        const element = elements.get(plan.nodeId); const current = nodes.get(plan.nodeId);
        if (destroyed || keyboardNavigationGeneration !== navigationAttempt || graphRevision !== revision || !current || canSelect(current) || workflowCanvasActiveElement(root) !== focused) return false;
        if (nodeFocusable(current)) {
          if (!element) return false;
          navigationCursor = undefined; focusWithoutNodePan(element);
          if (destroyed || keyboardNavigationGeneration !== navigationAttempt || graphRevision !== revision || nodes.get(plan.nodeId) !== current || canSelect(current) || workflowCanvasActiveElement(root) !== element) return true;
        } else {
          navigationCursor = { id: plan.nodeId, focusId, unselectable: true };
          if (!accessibility.disableKeyboardA11y) movementAnnouncement.textContent = element?.getAttribute('aria-label') ?? '';
        }
        navigationMemory = plan.memory;
        const rect = absoluteRects.get(plan.nodeId);
        if (viewport === viewportAtStart && navigationRevision === navigationAtStart && rect && root.clientWidth && root.clientHeight) {
          const left = viewport.x + rect.x * viewport.zoom; const top = viewport.y + rect.y * viewport.zoom;
          const right = left + rect.width * viewport.zoom; const bottom = top + rect.height * viewport.zoom;
          if (left < 40 || top < 40 || right > root.clientWidth - 40 || bottom > root.clientHeight - 40) {
            viewport = { ...viewport, x: root.clientWidth / 2 - (rect.x + rect.width / 2) * viewport.zoom, y: root.clientHeight / 2 - (rect.y + rect.height / 2) * viewport.zoom }; renderViewport();
          }
        }
        return true;
      }
      const before = graphState.getSnapshot();
      const alreadySelected = before.nodes.find(node => node.id === plan.nodeId);
      const expected = sourceSelection && alreadySelected?.selected && canSelect(alreadySelected) ? before : { nodes: before.nodes.map(node => !!node.selected === (node.id === plan.nodeId) ? node : { ...node, selected: node.id === plan.nodeId }), edges: before.edges.map(edge => edge.selected ? { ...edge, selected: false } : edge) };
      const topology = (snapshot: typeof before) => ({ nodes: snapshot.nodes.map(node => ({ id: node.id, parentId: node.parentId, hidden: !!node.hidden, group: !!node.group, expanded: !!node.group?.expanded, focusable: node.focusable, selectable: node.selectable })), edges: snapshot.edges.map(edge => ({ id: edge.id, source: edge.source, target: edge.target, hidden: !!edge.hidden })) });
      const initialTopology = topology(before);
      const sameTopology = (next: typeof before) => equivalentSelection(topology(next), initialTopology);
      const selectedMatches = (next: typeof before) => next.nodes.length === expected.nodes.length && next.edges.length === expected.edges.length && next.nodes.every((node, index) => !!node.selected === !!expected.nodes[index]?.selected) && next.edges.every((edge, index) => !!edge.selected === !!expected.edges[index]?.selected);
      let proposed = false; const stopProposal = graphState.subscribeProposals(proposal => { if (proposal.changes.some(change => change.type === 'select')) proposed = true; });
      try { const outcome = select(plan.nodeId); if ((outcome === 'dispatched' || outcome === 'apply-requested') && sourceSelectionOptions?.onNodesChange) proposed = true; } finally { stopProposal(); }
      if (destroyed) return false;
      const actual = graphState.getSnapshot();
      if (!sameTopology(actual) || !selectedMatches(actual)) {
        const target = nodes.get(plan.nodeId);
        if (proposed && target && !nodeFocusable(target) && workflowCanvasActiveElement(root) === focused) {
          const compatible = (next: typeof before) => {
            const matches = <T extends { id: string; selected?: boolean }>(oldItems: T[], newItems: T[], wantedItems: T[]) => oldItems.length === newItems.length && oldItems.every((old, index) => {
              const current = newItems[index]; const wanted = wantedItems[index]; if (!current || !wanted || current.id !== old.id || wanted.id !== old.id) return false;
              return !!current.selected === !!old.selected || !!current.selected === !!wanted.selected;
            });
            return sameTopology(next) && matches(before.nodes, next.nodes, expected.nodes) && matches(before.edges, next.edges, expected.edges);
          };
          if (compatible(actual)) {
            const targetId = plan.nodeId; const unsubscribe = graphState.subscribeChanges(event => {
              if (destroyed || workflowCanvasActiveElement(root) !== focused || !compatible(event.after)) { cancelPendingNavigation(); return; }
              if (!selectedMatches(event.after)) return;
              const current = graphState.getSnapshot();
              if (!sameTopology(current) || !selectedMatches(current) || workflowCanvasActiveElement(root) !== focused) { cancelPendingNavigation(); return; }
              cancelPendingNavigation(); const node = event.after.nodes.find(item => item.id === targetId);
              if (!node?.selected || nodeFocusable(node)) return;
              navigationMemory = plan.memory; navigationCursor = { id: targetId, focusId };
              if (!accessibility.disableKeyboardA11y) movementAnnouncement.textContent = elements.get(targetId)?.getAttribute('aria-label') ?? '';
            });
            stopPendingNavigation = unsubscribe;
          }
        }
        return false;
      }
      if (!nodes.get(plan.nodeId)?.selected) return false;
      if (workflowCanvasActiveElement(root) !== focused) return true;
      navigationMemory = plan.memory;
      culledElements.ensureMounted(plan.nodeId); const navigationNode = elements.get(plan.nodeId); const selectedNode = nodes.get(plan.nodeId);
      if (destroyed || !selectedNode?.selected || workflowCanvasActiveElement(root) !== focused) return true;
      if (selectedNode && nodeFocusable(selectedNode)) { navigationCursor = undefined; if (navigationNode) focusWithoutNodePan(navigationNode); }
      else if (selectedNode) { navigationCursor = { id: plan.nodeId, focusId }; if (!accessibility.disableKeyboardA11y) movementAnnouncement.textContent = navigationNode?.getAttribute('aria-label') ?? ''; }
      const node = nodes.get(plan.nodeId); const rect = node && absoluteRects.get(node.id);
      let navigationCommitted = true;
      if (rect && root.clientWidth && root.clientHeight) {
        const left = viewport.x + rect.x * viewport.zoom; const top = viewport.y + rect.y * viewport.zoom;
        const right = left + rect.width * viewport.zoom; const bottom = top + rect.height * viewport.zoom;
        if (left < 40 || top < 40 || right > root.clientWidth - 40 || bottom > root.clientHeight - 40) {
          viewport = { ...viewport, x: root.clientWidth / 2 - (rect.x + rect.width / 2) * viewport.zoom, y: root.clientHeight / 2 - (rect.y + rect.height / 2) * viewport.zoom };
          navigationCommitted = renderViewport();
        }
      }
      if (navigationCommitted) pinSelectedTrace(plan.nodeId);
      return true;
    }
    return false;
  }, { keys: options.keymap });
  const flowLifecycleOptions = { state: graphState, getViewport: () => viewport, defaultViewport: () => viewportController.normalize({ x: 0, y: 0, zoom: 1 }, { width: root.clientWidth, height: root.clientHeight }) };
  const flowLifecycle = createWorkflowFlowLifecycle(flowLifecycleOptions);
  let resettingFlow = false;
  function resetFlow<C>(request: (plan: WorkflowFlowResetPlan<WorkflowCanvasNode, WorkflowCanvasEdge, C>) => WorkflowFlowResetOutcome, configuration?: WorkflowFlowResetConfiguration<C>): WorkflowFlowResetOutcome {
    if (destroyed) throw new Error('Workflow canvas has been destroyed.');
    if (resettingFlow) throw new Error('Flow reset is already in progress.');
    if (configuration !== undefined && (!configuration || typeof configuration !== 'object' || typeof configuration.get !== 'function' || typeof configuration.defaults !== 'function' || typeof configuration.clone !== 'function' || typeof configuration.equals !== 'function')) throw new TypeError('Invalid reset configuration adapter.');
    resettingFlow = true;
    try {
      if (configuration !== undefined) return createWorkflowFlowLifecycle({ ...flowLifecycleOptions, configuration }).reset(request);
      return flowLifecycle.reset(request as (plan: WorkflowFlowResetPlan<WorkflowCanvasNode, WorkflowCanvasEdge>) => WorkflowFlowResetOutcome);
    } finally { resettingFlow = false; }
  }
  const geometryLookup = () => ({
    getInternalNode: (id: string) => canvasApi.getInternalNode(id),
    getInternalNodes: () => graph.nodes.flatMap(node => { const current = canvasApi.getInternalNode(node.id); return current ? [current] : []; }),
  });
  function focusNodeImpl(id: string, focusOptions: Parameters<WorkflowCanvas['focusNode']>[1], virtualUnfocusable = false): boolean {
      if (!nodes.has(id) || !elements.has(id) || destroyed) return false;
      const traceGeneration = traceRenderGeneration; const traceRevision = graphRevision;
      const suppliedTrace = focusOptions?.trace;
      const requestedTrace = suppliedTrace ? snapshotTraceOptions(suppliedTrace) : undefined;
      if (destroyed || traceRenderGeneration !== traceGeneration || graphRevision !== traceRevision || !nodes.has(id) || !elements.has(id)) return false;
      const previousTrace = activeTrace;
      const previousClearGeneration = explicitTraceClearGeneration;
      initialFitPending = false;
      culledElements.ensureMounted(id);
      select(id);
      const node = nodes.get(id);
      const element = elements.get(id);
      if (destroyed || !node || !element) return false;
      const box = size(node, defaultWidth());
      const policy = viewportController.getPolicy();
      const zoom = Math.min(policy.maxZoom, Math.max(policy.minZoom, viewport.zoom, 1));
      const target = viewportController.normalize({ ...viewport, zoom, x: centeredViewportOffset(root.clientWidth, dragPosition(node).x + box.width / 2, zoom), y: centeredViewportOffset(root.clientHeight, dragPosition(node).y + box.height / 2, zoom) }, { width: root.clientWidth, height: root.clientHeight });
      // A navigation callback can synchronously move/reparent the target or an
      // ancestor. Do not focus against the viewport computed for old geometry.
      const geometryKey = (item: WorkflowCanvasNode) => ({ position: item.position, parentId: item.parentId, origin: item.origin, width: item.width, height: item.height, initialWidth: item.initialWidth, initialHeight: item.initialHeight, extent: item.extent, hidden: item.hidden, expanded: item.group?.expanded });
      const geometry = new Map<string, ReturnType<typeof geometryKey>>();
      let ancestor: WorkflowCanvasNode | undefined = measurementNodes.get(id);
      while (ancestor && !geometry.has(ancestor.id)) {
        geometry.set(ancestor.id, copyValue(geometryKey(ancestor), new WeakMap()));
        ancestor = ancestor.parentId === undefined ? undefined : measurementNodes.get(ancestor.parentId);
      }
      const measured = absoluteRects.get(id); const expectedRect = measured && { ...measured };
      const isCurrentTarget = () => {
        if (destroyed || !geometry.has(id) || elements.get(id) !== element) return false;
        for (const [nodeId, before] of geometry) {
          const current = graphState.getNode(nodeId);
          if (destroyed || !current || !equivalentSelection(before, geometryKey(current))) return false;
        }
        return !destroyed && elements.get(id) === element && equivalentSelection(expectedRect, absoluteRects.get(id));
      };
      if (!isCurrentTarget()) return false;
      navigateWithHistory('jump', target, id);
      if (!isCurrentTarget()) return false;
      const latest = nodes.get(id);
      if (!latest) return false;
      if (!virtualUnfocusable || nodeFocusable(latest)) focusWithoutNodePan(element);
      else {
        const cursor = navigationCursor; const generation = keyboardNavigationGeneration; const focusRevision = graphRevision;
        root.focus({ preventScroll: true });
        const current = nodes.get(id);
        if (!destroyed && graphRevision === focusRevision && isCurrentTarget() && current && !nodeFocusable(current) && workflowCanvasActiveElement(root) === root && navigationCursor === cursor && keyboardNavigationGeneration === generation && (current.selected || !canSelect(current))) {
          navigationCursor = { id, focusId: undefined, ...(!canSelect(current) ? { unselectable: true as const } : {}) };
          if (!accessibility.disableKeyboardA11y) movementAnnouncement.textContent = element.getAttribute('aria-label') ?? '';
        }
      }
      if (!isCurrentTarget()) return false;
      // Host callbacks during mounting, selection, navigation or focus can
      // explicitly replace the trace. Preserve the most recent operation.
      if (activeTrace !== previousTrace || explicitTraceClearGeneration !== previousClearGeneration) return true;
      if (!requestedTrace && equivalentSelection(viewportController.get(), target)) pinSelectedTrace(id);
      if (requestedTrace) { activeTrace = { id, options: requestedTrace }; if (requestedTrace.depth !== 'all') finiteTraceDepth = Math.max(1, requestedTrace.depth); renderTrace(); }
      return true;
  }
  const canvasApi: WorkflowCanvas = {
    graphState,
    measurementSource,
    lifecycle,
    interaction,
    prepareGroupFlipLayout: (nextInput, flippedIds, settings = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!Array.isArray(flippedIds) || flippedIds.some(id => typeof id !== 'string' || !id) || (settings.measureHeader !== undefined && typeof settings.measureHeader !== 'function') || (settings.captureFrameHeaders !== undefined && typeof settings.captureFrameHeaders !== 'boolean') || (settings.measureFrameHeader !== undefined && typeof settings.measureFrameHeader !== 'function') || (settings.isCurrent !== undefined && typeof settings.isCurrent !== 'function')) throw new TypeError('Invalid group flip measurement options.');
      const next = snapshotWorkflowEventData(validate(nextInput)); const before = graphState.getSnapshot(); const revision = graphRevision;
      const oldById = new Map(before.nodes.map(node => [node.id, node])); const nextById = new Map(next.nodes.map(node => [node.id, node]));
      const parentIds = new Set(next.nodes.flatMap(node => node.parentId ? [node.parentId] : []));
      const targetVisible = resolveWorkflowHierarchy(next.nodes.map(node => node.hidden && node.group ? { ...node, group: { ...node.group, expanded: false } } : node), next.edges, hierarchyOptions).visibleNodes.filter(node => !node.hidden);
      const visibleIds = new Set(targetVisible.map(node => node.id));
      const flippedSet = new Set(flippedIds);
      let disposed = false;
      const snapshots = new Map<string, { element: HTMLElement; header: HTMLElement; signature: string }>();
      const transformState = (element: HTMLElement) => { const style = doc.defaultView!.getComputedStyle(element); return [style.transform, style.transformOrigin, style.translate, style.rotate, style.scale]; };
      const transformed = (state: string[]) => [state[0], state[2], state[3], state[4]].some(value => !!value && value !== 'none');

      const signature = (element: HTMLElement, header: HTMLElement) => { const style = doc.defaultView!.getComputedStyle(header); const outer = doc.defaultView!.getComputedStyle(element); return [element.offsetWidth, element.offsetHeight, element.clientLeft, element.clientTop, header.offsetLeft, header.offsetTop, header.offsetWidth, header.offsetHeight, header.textContent, style.font, style.letterSpacing, style.gap, style.transform, style.transformOrigin, style.translate, style.rotate, style.scale, outer.transform, outer.transformOrigin, outer.translate, outer.rotate, outer.scale].join(':'); };
      const hostOffset = (node: Readonly<WorkflowCanvasNode>, dimensions: Readonly<{ width: number; height: number }>) => {
        if (!settings.measureHeader) throw new Error(`Group ${JSON.stringify(node.id)} requires a host header measurement.`);
        const value = settings.measureHeader(node, dimensions);
        if (!value || !Number.isFinite(value.x) || !Number.isFinite(value.y)) throw new TypeError('Invalid host group header measurement.');
        if (disposed || destroyed || graphRevision !== revision || settings.isCurrent?.() === false || disposed || destroyed || graphRevision !== revision) throw new Error('Group flip measurement became stale.');
        return { x: value.x, y: value.y };
      };
      const offset = (node: WorkflowCanvasNode, dimensions: { width: number; height: number }, element: HTMLElement, header: HTMLElement) => {
        const origin = node.origin ?? defaultNodeOrigin;
        const frameTranslation = transformTranslation(element); const headerTranslation = transformTranslation(header);
        if (frameTranslation && headerTranslation && viewport.zoom > 0) {
          const frameRect = element.getBoundingClientRect(); const headerRect = header.getBoundingClientRect();
          return { x: headerLayoutOffset(headerRect.left - frameRect.left, frameTranslation, headerTranslation) - origin[0] * dimensions.width + frameTranslation.x, y: headerLayoutOffset(headerRect.top - frameRect.top, frameTranslation, headerTranslation) - origin[1] * dimensions.height + frameTranslation.y };
        }
        return { x: header.offsetLeft + (header.offsetParent === element ? element.clientLeft : 0) - origin[0] * dimensions.width + (frameTranslation?.x ?? 0) + (headerTranslation?.x ?? 0), y: header.offsetTop + (header.offsetParent === element ? element.clientTop : 0) - origin[1] * dimensions.height + (frameTranslation?.y ?? 0) + (headerTranslation?.y ?? 0) };
      };
      const placed = before.nodes.filter(node => measurementVisibleIds.has(node.id)).map(node => {
        if (!flippedSet.has(node.id) || !visibleIds.has(node.id)) return { id: node.id, position: node.position };
        culledElements.ensureMounted(node.id);
        const element = elements.get(node.id); const group = groupHeaders.get(node.id); const measured = absoluteRects.get(node.id);
        if (!element || !measured) throw new Error(`Group ${JSON.stringify(node.id)} has no mounted geometry.`);
        let headerOffset: Readonly<Point>;
        if (settings.measureHeader) headerOffset = hostOffset(node, { width: measured.width, height: measured.height });
        else if (group && group.header.offsetWidth > 0 && group.header.offsetHeight > 0 && !options.cardIconRenderer && !hasWorkflowOpenShadow(group.header) && !group.header.querySelector('img, canvas, video, iframe, object, embed')) {
          headerOffset = offset(node, measured, element, group.header);
          snapshots.set(node.id, { element, header: group.header, signature: signature(element, group.header) });
        } else throw new Error(`Group ${JSON.stringify(node.id)} requires a mounted, measurable built-in header or a host measurement.`);
        return { id: node.id, position: node.position, headerOffset };
      });
      const plan = planWorkflowGroupFlipLayout({ graph: next, placed, flippedIds, visibleIds });
      const baseCurrent = () => !disposed && !destroyed && graphRevision === revision && settings.isCurrent?.() !== false && !destroyed && graphRevision === revision;
      const snapshotCurrent = (item: { element: HTMLElement; header: HTMLElement; signature: string }) => item.element.isConnected && item.header.isConnected && signature(item.element, item.header) === item.signature;
      const isCurrent = () => baseCurrent() && [...snapshots.values()].every(snapshotCurrent) && baseCurrent();
      const frameHeaders = settings.captureFrameHeaders ? new Map<string, { width: number; height: number }>() : undefined;
      if (frameHeaders) {
        const frameIds = new Set(targetVisible.flatMap(node => node.parentId ? [node.parentId] : []));
        for (const id of frameIds) {
          const node = nextById.get(id); if (!node || !visibleIds.has(id)) continue;
          if (!baseCurrent()) throw new Error('Group flip measurement became stale.');
          let size: Readonly<{ width: number; height: number }> | undefined;
          if (settings.measureFrameHeader) size = settings.measureFrameHeader(node);
          else {
            culledElements.ensureMounted(id);
            const element = elements.get(id); const group = groupHeaders.get(id); const old = oldById.get(id);
            if (element && group && old && equivalentSelection(old.cardLook, node.cardLook) && old.label === node.label && old.type === node.type && old.shape === node.shape && equivalentSelection(old.style, node.style) && old.group?.collapsible === node.group?.collapsible && !options.cardIconRenderer && !hasWorkflowOpenShadow(group.header) && !group.header.querySelector('img, canvas, video, iframe, object, embed')) {
              size = { width: group.header.offsetWidth, height: group.header.offsetHeight };
              snapshots.set(id, { element, header: group.header, signature: signature(element, group.header) });
            }
          }
          if (!baseCurrent()) throw new Error('Group flip measurement became stale.');
          if (!size || !Number.isFinite(size.width) || !Number.isFinite(size.height) || size.width <= 0 || size.height <= 0) throw new Error(`Group ${JSON.stringify(id)} requires a measurable header snapshot or host measurement.`);
          frameHeaders.set(id, { width: size.width, height: size.height });
        }
      }
      if (!isCurrent()) throw new Error('Group flip measurement became stale.');
      return {
        plan, isCurrent, ...(frameHeaders ? { frameHeaders } : {}),
        headerOffset: (node, frameSize) => {
          if (!baseCurrent()) throw new Error('Group flip measurement is stale or disposed.');
          if (!frameSize || !Number.isFinite(frameSize.width) || !Number.isFinite(frameSize.height) || frameSize.width < 0 || frameSize.height < 0) throw new TypeError('Invalid group frame size.');
          if (!plan.headerAnchors.has(node.id) || !nextById.has(node.id) || !node.group) throw new Error('Group is not part of this flip measurement.');
          if (settings.measureHeader) return hostOffset(node, frameSize);
          const old = oldById.get(node.id); const expected = nextById.get(node.id); const snapshot = snapshots.get(node.id);
          if (snapshot && !snapshotCurrent(snapshot)) throw new Error('Group flip measurement is stale or disposed.');
          if (!expected || !node.group || !old || !snapshot || !equivalentSelection(old.cardLook, expected.cardLook) || old.label !== expected.label || old.type !== expected.type || old.shape !== expected.shape || old.group?.collapsible !== expected.group?.collapsible || !equivalentSelection(old.style, expected.style) || !equivalentSelection(node, expected)) {
            if (settings.measureHeader) return hostOffset(node, frameSize);
            throw new Error(`Group ${JSON.stringify(node.id)} requires a host header measurement.`);
          }
          const frame = snapshot.element.cloneNode(false) as HTMLElement; const header = snapshot.header.cloneNode(true) as HTMLElement;
          const originalHeaderTransform = transformState(snapshot.header); const originalFrameTransform = transformState(snapshot.element);
          frame.setAttribute('aria-hidden', 'true'); frame.setAttribute('inert', ''); frame.dataset.workflowGroupMeasure = '';
          const framed = node.group.expanded && parentIds.has(node.id);
          Object.assign(frame.style, { visibility: 'hidden', pointerEvents: 'none' }); frame.append(header); scene.append(frame);
          try {
            if (signature(frame, header) !== snapshot.signature) throw new Error(`Group ${JSON.stringify(node.id)} clone does not match its mounted header; supply host measurement.`);
            Object.assign(frame.style, { left: '0', top: '0', width: `${frameSize.width}px`, height: `${frameSize.height}px`, padding: framed ? 'var(--bh-space-stack)' : '0', border: framed ? 'var(--bh-border-width-default) solid var(--graphkit-contrast-node-border, var(--bh-color-border))' : 'none' });
            for (const [property, style] of normalizeNodeStyle(node.style)) applyNodeStyleEntry(frame.style, property, style);
            header.dataset.workflowGroupFramed = String(framed); header.style.marginInline = framed ? 'auto' : '0';
            if (!header.offsetWidth || !header.offsetHeight || Math.abs(frame.offsetWidth - frameSize.width) > 1 || Math.abs(frame.offsetHeight - frameSize.height) > 1) throw new Error(`Group ${JSON.stringify(node.id)} target header cannot be measured accurately.`);
            const targetHeaderTransform = transformState(header); const targetFrameTransform = transformState(frame);
            if ((!transformTranslation(snapshot.header) || !transformTranslation(header)) && (transformed(originalHeaderTransform) || transformed(targetHeaderTransform)) && (originalHeaderTransform.some((value, index) => value !== targetHeaderTransform[index]) || header.offsetWidth !== snapshot.header.offsetWidth || header.offsetHeight !== snapshot.header.offsetHeight) || (!transformTranslation(snapshot.element) || !transformTranslation(frame)) && (transformed(originalFrameTransform) || transformed(targetFrameTransform)) && (originalFrameTransform.some((value, index) => value !== targetFrameTransform[index]) || frame.offsetWidth !== snapshot.element.offsetWidth || frame.offsetHeight !== snapshot.element.offsetHeight)) throw new Error(`Group ${JSON.stringify(node.id)} has transformed header geometry; supply host measurement.`);
            const result = offset(node, frameSize, frame, header); if (!baseCurrent() || !snapshotCurrent(snapshot)) throw new Error('Group flip measurement became stale.'); return result;
          } finally { frame.remove(); }
        },
        dispose: () => { disposed = true; snapshots.clear(); },
      };
    },
    requestGroupToggle,
    applyGroupLayout: (requestId, next) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const request = pendingGroupRequest; if (!request || request.requestId !== requestId || request.revision !== graphRevision) return false;
      const group = next.nodes.find((node) => node.id === request.id);
      if (!group?.group || group.group.expanded !== request.expanded) return false;
      const current = nodes.get(request.id); if (!current) return false;
      const primary = nodes.get(request.anchorId); const primaryPosition = primary ? groupHeaderPosition(primary) : undefined;
      const fallbackPosition = groupHeaderPosition(current);
      const oldViewport = { ...viewport };
      const valid = validate(next); pendingGroupRequest = undefined;
      const groupCommit = { nodes: [...valid.nodes], edges: [...valid.edges] };
      if (options.autoRelayout) autoGroupCommit = groupCommit;
      try { graphState.sync(groupCommit); } finally { queueMicrotask(() => { if (autoGroupCommit === groupCommit) autoGroupCommit = undefined; }); }
      navigationMemory = { parent: new Map(), child: new Map() };
      navigationCursor = undefined;
      cancelPendingNavigation();
      const primaryLive = nodes.get(request.anchorId);
      const usePrimary = !!primaryLive && elements.has(request.anchorId) && !!primaryPosition;
      const live = usePrimary ? primaryLive : nodes.get(request.id); if (!live || destroyed) return false;
      const currentPosition = usePrimary ? primaryPosition! : fallbackPosition;
      const anchorX = oldViewport.x + currentPosition.x * oldViewport.zoom; const anchorY = oldViewport.y + currentPosition.y * oldViewport.zoom;
      const position = groupHeaderPosition(live);
      viewport = { ...viewport, x: anchorX - position.x * viewport.zoom, y: anchorY - position.y * viewport.zoom }; renderViewport();
      if (!destroyed && nodes.get(request.id)?.group?.expanded === request.expanded && equivalentSelection(graphState.getSnapshot(), { nodes: [...valid.nodes], edges: [...valid.edges] })) { internalFirstLayoutComplete = true; updateStatus(); notifyLayoutApplied(false, request.id); }
      return true;
    },
    setGraph: (next) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const valid = validate(next);
      graphState.sync({ nodes: [...valid.nodes], edges: [...valid.edges] });
    },
    changeParent: (id, parentId) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const measured = new Map(graph.nodes.map(node => [node.id, size(node, defaultWidth())]));
      if (nodeExtent || graph.nodes.some(node => Array.isArray(node.extent))) {
        const previous = graphState.getNode(id); if (!previous) throw new Error(`Unknown node '${id}'.`);
        if (previous.parentId === parentId) return 'unchanged';
        const virtual = visualGeometryNodes(graph.nodes.map(node => ({ ...node, origin: node.origin ?? defaultNodeOrigin, ...measured.get(node.id)! })));
        const temporary = createGraphState<WorkflowCanvasNode, WorkflowCanvasEdge>({ nodes: virtual, edges: [] });
        let next: WorkflowCanvasNode;
        try { changeWorkflowParent(temporary, id, parentId, { ...hierarchyOptions, measured, defaultOrigin: defaultNodeOrigin }); next = temporary.getNode(id)!; } finally { temporary.destroy(); }
        const changes: GraphChange<WorkflowCanvasNode>[] = [{ type: 'update', id, patch: { parentId: next.parentId, position: next.position } }];
        let proposed = false; const off = graphState.subscribeProposals(event => { if (event.collection === 'nodes' && equivalentSelection(event.changes, changes)) proposed = true; });
        try { graphState.proposeChanges({ nodes: changes }); } finally { off(); }
        const actual = graphState.getNode(id);
        return actual && actual.parentId === next.parentId && equivalentSelection(actual.position, next.position) ? 'committed' : proposed ? 'proposed' : 'cancelled';
      }
      return changeWorkflowParent(graphState, id, parentId, { ...hierarchyOptions, measured, defaultOrigin: defaultNodeOrigin });
    },
    beginLayoutPreview: onCancel => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (typeof onCancel !== 'function') throw new TypeError('A layout preview cancellation callback is required.');
      if (layoutPreview) endLayoutPreview(true);
      if (layoutPreview) throw new Error('Layout preview changed during cancellation.');
      if (destroyed || drag || resizeSession.getState() || connectionSession.getState()) throw new Error('Cannot preview layout during an active gesture.');
      culledElements.restoreAll(); culledEdges.restoreAll(); invalidateCulling();
      const session = { frame: new Map<string, WorkflowLayoutPreviewGeometry>(), onCancel }; layoutPreview = session;
      return {
        update(frame) {
          if (layoutPreview !== session || destroyed) throw new Error('Layout preview is no longer active.');
          if (!Array.isArray(frame)) throw new TypeError('Invalid layout preview frame.');
          const next = new Map<string, WorkflowLayoutPreviewGeometry>(); const ids = new Set(graph.nodes.map(node => node.id));
          for (const item of frame) { if (!item || !ids.has(item.id) || next.has(item.id) || ![item.x, item.y, item.width, item.height].every(Number.isFinite) || item.width < 0 || item.height < 0) throw new TypeError('Invalid layout preview geometry.'); next.set(item.id, { ...item }); }
          for (const [id, original] of layoutPreviewStyles) if (!next.has(id)) { original.element.style.width = original.width; original.element.style.height = original.height; layoutPreviewStyles.delete(id); }
          const changed = new Set([...session.frame.keys(), ...next.keys()]); session.frame = next; renderEdges(); updateSelectionOverlayGeometry(changed);
          if (layoutPreview !== session || destroyed) throw new Error('Layout preview changed while rendering.');
        },
        clear() { if (layoutPreview === session) endLayoutPreview(false); },
      };
    },
    createOverlayRenderer: <C = unknown>(overlayOptions: { passThrough?: boolean } = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      culledElements.restoreAll(); culledEdges.restoreAll(); invalidateCulling();
      const overlay = createWorkflowOverlayRenderer<C>(scene, { ...overlayOptions, controlOwners, focusFallback: id => elements.get(id) ?? root, onStackingChange: () => { if (!destroyed) syncStacking(); } });
      const destroyOverlay = overlay.destroy;
      const owned = { ...overlay, destroy: () => { try { destroyOverlay(); } finally { hostOverlays.delete(owned); if (!destroyed) { syncStacking(); invalidateCulling(); } } } };
      hostOverlays.add(owned); return owned;
    },
    bindNodeToolbar: (ids, factory, bindingOptions) => bindWorkflowNodeToolbar(canvasApi, ids, factory, bindingOptions),
    getSnapshot: () => graphState.getSnapshot(),
    toObject: () => flowLifecycle.toObject(),
    resetFlow,
    getSelectedNodes: () => graphState.getSelectedNodes?.() ?? graphState.getSnapshot().nodes.filter(node => node.selected),
    getSelectedEdges: () => graphState.getSnapshot().edges.filter(edge => edge.selected),
    getVisibleNodes: () => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); const nodes = graphState.getNodes?.() ?? graphState.getSnapshot().nodes; return resolveCanvasVisibility({ nodes, edges: [] }, false, false).visible; },
    getVisibleEdges: () => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); return resolveCanvasVisibility(graphState.getSnapshot(), true).edges; },
    selectNodesSource: (ids,multiSelectionActive) => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (!sourceSelection) throw new Error('Source selection is not enabled.'); return sourceSelection.selectNodes(ids,multiSelectionActive); },
    selectEdgesSource: (ids,multiSelectionActive) => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (!sourceSelection) throw new Error('Source selection is not enabled.'); return sourceSelection.selectEdges(ids,multiSelectionActive); },
    getConnectedEdges: input => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      return snapshotWorkflowEventData(getConnectedEdges(input, graphState.getSnapshot().edges));
    },
    getIncomers: node => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const snapshot = graphState.getSnapshot(); return snapshotWorkflowEventData(getIncomers(node, snapshot.nodes, snapshot.edges));
    },
    getOutgoers: node => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const snapshot = graphState.getSnapshot(); return snapshotWorkflowEventData(getOutgoers(node, snapshot.nodes, snapshot.edges));
    },
    getConnectionState: () => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); return connectionSession.getState(); },
    createConnectionObserver,
    createConnectionGeometryObserver,
    getNodeConnections: filter => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      return snapshotWorkflowEventData(getNodeConnections(graphState.getSnapshot().edges, filter));
    },
    getNodeBounds: (id) => {
      const node = nodes.get(id);
      if (!node) return undefined;
      return { ...dragPosition(node), ...size(node, defaultWidth()) };
    },
    refreshEdgeLabelMeasurements: ids => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (ids !== undefined && (!Array.isArray(ids) || ids.some(id => typeof id !== 'string'))) throw new TypeError('Edge label IDs must be an array of strings.');
      refreshEdgeLabels(ids);
    },
    updateNodeInternals: (input) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      lifecycleHooks.notifyNodeInternals(input);
      if (destroyed) return;
      lifecycle.setViewportSize(root.clientWidth, root.clientHeight);
      if (destroyed) return;
      const ids = typeof input === 'string' ? [input] : input;
      const revision = graphRevision;
      nodeCardRenderer.refreshShapePadding(ids);
      if (destroyed || graphRevision !== revision) return;
      const updates = ids.flatMap(id => { const nodeElement = elements.get(id); return nodeElement ? [{ id, nodeElement, forceUpdate: true }] : []; });
      if (updates.length) canvasApi.updateNodeDimensions(updates);
      else { updateMeasurements(); renderEdges(); pendingAsyncFit?.refresh(); }
    },
    updateNodeDimensions: updates => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!Array.isArray(updates)) throw new TypeError('Invalid node dimension updates.');
      const changes = nodeDimensionChanges(updates);
      const revision = graphRevision;
      updateMeasurements();
      if (destroyed || graphRevision !== revision) return;
      renderEdges(); updateSelectionOverlayGeometry(updates.map(update => update.id)); pendingAsyncFit?.refresh();
      if (destroyed || graphRevision !== revision) return;
      if (changes.length) {
        for (const change of changes) if (change.type === 'dimensions') measuredNodeSizes.set(change.id, { ...change.dimensions });
        graphState.proposeChanges({ nodes: changes }, { source: measurementSource });
      }
    },
    setGesturePolicy: settings => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!settings || typeof settings !== 'object' || Array.isArray(settings)) throw new TypeError('Invalid gesture policy.');
      const next = { ...gestureOptions, ...settings }; const resolved = resolveWorkflowGesturePolicy(next);
      if (drag) stopPan({ pointerId: drag.pointerId, type: 'pointercancel' } as PointerEvent);
      if (box) stopPan({ pointerId: box.pointerId, type: 'pointercancel' } as PointerEvent);
      for (const id of [...pointers.keys()]) stopPan({ pointerId: id, type: 'pointercancel' } as PointerEvent);
      gestureKeys.reset(); gestureOptions = next; gesturePolicy = resolved;
    },
    setConnectionLineAppearance: appearance => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      validateConnectionLineAppearance(appearance);
      if (appearance.lineClass !== undefined) connectionLineClass = appearance.lineClass;
      if (appearance.lineStyle !== undefined) connectionLineStyle = { ...appearance.lineStyle };
      if (appearance.lineContainerStyle !== undefined) { connectionLineContainerStyle = { ...appearance.lineContainerStyle }; applyConnectionContainerStyle(); }
      if (appearance.lineType !== undefined) connectionLineType = appearance.lineType ?? undefined;
      if (appearance.lineMarkerStart !== undefined) connectionLineMarkerStart = appearance.lineMarkerStart === null || typeof appearance.lineMarkerStart === 'string' ? appearance.lineMarkerStart : { ...appearance.lineMarkerStart };
      if (appearance.lineMarkerEnd !== undefined) connectionLineMarkerEnd = appearance.lineMarkerEnd === null || typeof appearance.lineMarkerEnd === 'string' ? appearance.lineMarkerEnd : { ...appearance.lineMarkerEnd };
      applyConnectionLineAppearance();
      if (appearance.lineType !== undefined && !options.connection?.line && !options.connection?.lineRenderer && connectionPreview.style.display !== 'none') {
        const state=connectionSession.getState();const start=state && handleIndex.get(state.start.nodeId,state.start.kind,state.start.id);
        const pane=state && start ? paneMapper()?.(state.pointer.x,state.pointer.y) : undefined;
        if (state && start && pane) {const from=workflowHandleAnchor(start),to={x:(pane.x-viewport.x)/viewport.zoom,y:(pane.y-viewport.y)/viewport.zoom};const context=makeConnectionLineContext(state,start,from,to);connectionPreview.setAttribute('d',connectionPath(state,start,from,to,context));}
      }
    },
    setReconnectPolicy: settings => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      validateReconnectPolicy(settings);
      const nextEnabled = settings.edgesReconnectable ?? edgesReconnectable;
      const nextRadius = settings.reconnectRadius ?? reconnectRadius;
      const nextMode = settings.reconnectAnchorMode ?? reconnectAnchorMode;
      const nextPresentation = settings.reconnectPresentation ?? reconnectPresentation;
      if (nextEnabled === edgesReconnectable && nextRadius === reconnectRadius && nextMode === reconnectAnchorMode && nextPresentation === reconnectPresentation) return;
      edgesReconnectable = nextEnabled; reconnectRadius = nextRadius; reconnectAnchorMode = nextMode; reconnectPresentation = nextPresentation;
      const active = connectionSession.getState()?.reconnect;
      try { if (active) { const edge = graphState.getEdge(active.edgeId); if (!edge || !canReconnectEdge(edge, active.endpoint)) cancelActiveConnection(); } }
      finally { if (!destroyed) { for (const [id, controls] of reconnectControls) { const edge = graphState.getEdge(id); if (edge && !canReconnectEdge(edge) && (controls.source === workflowCanvasActiveElement(root) || controls.target === workflowCanvasActiveElement(root))) (edgeHitPaths.get(id) ?? root).focus({ preventScroll: true }); } renderEdges(); } }
    },
    setEdgeAnimationPaused: paused => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (typeof paused !== 'boolean') throw new TypeError('Invalid animation pause state.'); edgeAnimationPaused = paused; updateEdgeAnimationControl(); },
    setDefaultMarkerColor: color => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (color !== undefined && (typeof color !== 'string' || !color.trim())) throw new TypeError('Invalid default marker color.');
      if (color === defaultMarkerColor) return; defaultMarkerColor = color; renderTrace();
    },
    setDefaultEdgeOptions: next => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (next !== undefined && (!next || typeof next !== 'object' || Array.isArray(next))) throw new TypeError('Invalid default edge options.');
      validateEdgeStyle(next?.style); validateEdgeVisualOptions(next ?? {}); validateEdgeMarker(next?.markerStart); validateEdgeMarker(next?.markerEnd);
      const replacement = next === undefined ? undefined : snapshotWorkflowEventData(next);
      if (equivalentSelection(defaultEdgeOptions, replacement)) return;
      const effectiveLayoutChanged = (defaultEdgeOptions?.layout === false) !== (replacement?.layout === false) && graph.edges.some(edge => edge.layout === undefined);
      const layoutChanged = defaultEdgeOptions?.layout !== replacement?.layout || (jumpsEnabled && (defaultEdgeOptions?.jump !== replacement?.jump || defaultEdgeOptions?.variant !== replacement?.variant));
      defaultEdgeOptions = replacement;
      try {
        if (layoutChanged) defaultLayoutController?.cancel();
        if (effectiveLayoutChanged) scheduleAutoRelayout();
        if (connectionSession.getState()?.reconnect) cancelActiveConnection();
        if (edgeEdit) { const edited = graphState.getEdge(edgeEdit.edgeId); if (!edited || effectiveEdge(edited).hidden) cancelEdgeEdit(); }
      } finally { if (!destroyed) { updateVisibility(); createGraphElements(); renderEdges(); renderTrace(); updateOverview(); updateLegend(); } }
    },
    setMinimapOptions: settings => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const previousRevision = minimapLabelRevision;
      minimap!.setOptions(settings);
      if (destroyed) return;
      if (settings.label !== undefined && minimapLabelRevision === previousRevision) { minimapExplicitLabel = settings.label; minimapLabelRevision++; }
      updateMinimapLabel();
    },
    setControlOccluders: occluders => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); controlOcclusion.setExternalOccluders(occluders); },
    getUnresolvedControlOccluders: () => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); return controlOcclusion.getUnresolvedOccluders(); },
    getEdgeStackingLevel: id => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); return edgeStackingLevels.get(id); },
    getNodeStackingLevel: id => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); return nodeStackingLevels.get(id); },
    getNodeAbsoluteBounds: id => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); const rect = absoluteRects.get(id); return rect ? { x: rect.x, y: rect.y, width: rect.width, height: rect.height } : undefined; },
    getNodeVisualBounds: id => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const node = nodes.get(id); const rect = absoluteRects.get(id); if (!node || !rect) return undefined;
      if (visualGeometryRevision !== graphRevision || failedVisualNodes.has(id)) throw new Error('Visual geometry is unavailable or stale.');
      const measured = visualGeometry.get(id); if (measured) { const revision = graphRevision; const result = getWorkflowVisualNodesBounds([measured]); if (destroyed || graphRevision !== revision) throw new Error('Graph changed during visual geometry query.'); return result; }
      const target = elements.get(id); const computed = target && doc.defaultView?.getComputedStyle(target);
      if (customNodes.has(id) || (computed?.transform && computed.transform !== 'none') || (computed?.rotate && computed.rotate !== 'none')) throw new Error('Host visual geometry is required for this node.');
      const shape = node.shape ?? 'rect'; if (shape !== 'rect' && shape !== 'diamond' && shape !== 'ellipse') throw new Error(`Visual geometry for '${shape}' is not available.`);
      return getWorkflowVisualNodesBounds([{ id, box: rect, angle: 0, shape }]);
    },
    isNodeVisualIntersecting: (id, area, partially = true) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const node = nodes.get(id); const rect = absoluteRects.get(id); if (!node || !rect) return false;
      if (visualGeometryRevision !== graphRevision || failedVisualNodes.has(id)) throw new Error('Visual geometry is unavailable or stale.');
      const measured = visualGeometry.get(id); if (measured) { const revision = graphRevision; const result = isWorkflowVisualNodeIntersecting(measured, area, partially); if (destroyed || graphRevision !== revision) throw new Error('Graph changed during visual geometry query.'); return result; }
      const target = elements.get(id); const computed = target && doc.defaultView?.getComputedStyle(target);
      if (customNodes.has(id) || (computed?.transform && computed.transform !== 'none') || (computed?.rotate && computed.rotate !== 'none')) throw new Error('Host visual geometry is required for this node.');
      const shape = node.shape ?? 'rect'; if (shape !== 'rect' && shape !== 'diamond' && shape !== 'ellipse') throw new Error(`Visual geometry for '${shape}' is not available.`);
      return isWorkflowVisualNodeIntersecting({ id, box: rect, angle: 0, shape }, area, partially);
    },
    getConservativeRoutingNodes: () => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); return [...conservativeRoutingNodes]; },
    onNodeGeometryChange: listener => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (typeof listener !== 'function') throw new TypeError('A geometry listener is required.'); geometryListeners.add(listener); return () => { geometryListeners.delete(listener); }; },
    getNodesBounds: items => getWorkflowNodesBounds(items, geometryLookup()),
    getNodesInside: (pane, settings) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const internal = visibleNodes.flatMap(node => { const current = readInternalNode(node.id); return current ? [current] : []; });
      const lookup = new Map(internal.map(node => [node.userNode.id, node]));
      const candidates = internal.map(node => ({ ...node.userNode, measured: node.measured, positionAbsolute: node.internals.positionAbsolute, handleBoundsResolved: node.internals.handleBounds !== undefined }));
      return getNodesInsideViewport(candidates, pane, viewport, settings).map(node => lookup.get(node.id)!);
    },
    getIntersectingNodes: (input, partially, mode) => getWorkflowIntersectingNodes(input, geometryLookup(), partially, mode).map(node => { if (!('id' in node) || typeof node.id !== 'string') throw new Error('Canvas geometry returned an unidentified node.'); return { ...node, id: node.id }; }),
    isNodeIntersecting: (input, area, partially, mode) => isWorkflowNodeIntersecting(input, area, geometryLookup(), partially, mode),
    getEdgeRoute: id => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); const route = currentRoutes.get(id); return route ? snapshotWorkflowEventData(route) : undefined; },
    onRoutesChange: listener => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); routeListeners.add(listener); return () => { routeListeners.delete(listener); }; },
    getInternalNode: readInternalNode,
    isViewportInitialized: () => !destroyed && lifecycle.getSnapshot().phase === 'mounted' && lifecycle.getSnapshot().viewport !== null,
    getViewport: () => ({ ...viewport }),
    getAutoPanPolicy: () => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      return { node: { ...autoPanPolicy.node }, selection: { ...autoPanPolicy.selection }, connection: { ...autoPanPolicy.connection } };
    },
    setAutoPanPolicy: update => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!update || typeof update !== 'object' || Array.isArray(update)) throw new TypeError('Invalid auto-pan policy.');
      const revision = autoPanPolicyVersion;
      const next: WorkflowAutoPanPolicy = { node: { ...autoPanPolicy.node }, selection: { ...autoPanPolicy.selection }, connection: { ...autoPanPolicy.connection } };
      for (const kind of ['node', 'selection', 'connection'] as const) {
        const value = update[kind]; if (value === undefined) continue;
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new TypeError('Invalid auto-pan policy.');
        const enabled = value.enabled; const speed = value.speed; const acceleration = kind === 'selection' ? undefined : (value as Partial<WorkflowAutoPanPolicy['node']>).acceleration;
        if ((enabled !== undefined && typeof enabled !== 'boolean') || (speed !== undefined && (!Number.isFinite(speed) || speed < 0)) || (acceleration !== undefined && acceleration !== 'legacy' && acceleration !== 'vue-flow')) throw new TypeError('Invalid auto-pan policy.');
        Object.assign(next[kind], { enabled: enabled ?? next[kind].enabled, speed: speed ?? next[kind].speed }, acceleration === undefined ? {} : { acceleration });
      }
      if (destroyed || autoPanPolicyVersion !== revision) throw new Error('Auto-pan policy changed during update.');
      const nodeChanged = next.node.enabled !== autoPanPolicy.node.enabled || next.node.speed !== autoPanPolicy.node.speed || next.node.acceleration !== autoPanPolicy.node.acceleration;
      const selectionChanged = next.selection.enabled !== autoPanPolicy.selection.enabled || next.selection.speed !== autoPanPolicy.selection.speed;
      const connectionChanged = next.connection.enabled !== autoPanPolicy.connection.enabled || next.connection.speed !== autoPanPolicy.connection.speed || next.connection.acceleration !== autoPanPolicy.connection.acceleration;
      if (!nodeChanged && !selectionChanged && !connectionChanged) return;
      autoPanPolicy = next; ++autoPanPolicyVersion;
      if (nodeChanged) { const point = latestMovePanPoint; stopMovePan(); if (point && drag?.moved && next.node.enabled && next.node.speed) scheduleMovePan(point); }
      if (selectionChanged) { stopSelectionPan(); if (next.selection.enabled && next.selection.speed) scheduleSelectionPan(); }
      if (connectionChanged) { const point = connectionPanPoint; stopConnectionPan(); connectionPanPoint = point; if (point && connectionPointer !== undefined && connectionSession.getState()?.started && next.connection.enabled && next.connection.speed) scheduleConnectionPan(point); }
    },
    refreshMotionContext: () => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); refreshMotionContext(); },
    isReducedMotion: () => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); return readReducedMotion(); },
    onReducedMotionChange: listener => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (typeof listener !== 'function') throw new TypeError('Motion preference listener must be a function.'); motionPreferenceListeners.add(listener); return () => { motionPreferenceListeners.delete(listener); }; },
    getViewportPolicy: () => viewportController.getPolicy(),
    setViewportPolicy: policy => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const before = viewportController.get();
      const notificationVersion = viewportNotificationVersion;
      let applied = false;
      try {
        viewportController.setPolicy(policy, { pane: { width: root.clientWidth, height: root.clientHeight }, beforeNotify: ({ policyChanged }) => {
          const current = viewportController.getPolicy();
          minimumZoom = current.minZoom; maximumZoom = current.maxZoom;
          if (policy.minZoom !== undefined || policy.maxZoom !== undefined) hasZoomPolicy = true;
          if (policyChanged || !equivalentSelection(viewportController.get(), before)) {
            pan = undefined; pointers.clear(); viewportGesture = undefined; viewportProposal = undefined;
          }
          viewport = viewportController.get(); applied = true; renderViewport(null, false);
        } });
      } finally {
        if (applied && !destroyed && notificationVersion === viewportNotificationVersion && !equivalentSelection(before, viewportController.get())) {
          viewport = viewportController.get(); renderViewport();
        }
      }
    },
    getPanelInset: () => panelInset,
    setTexts: texts => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      canvasTexts = texts; selectionOverlay?.setAttribute('aria-label', texts.accessibility?.selectionGroup ?? 'Selected nodes'); const textRevision = ++accessibilityTextRevision; const textGraphRevision = graphRevision;
      const names = new Map(visibleNodes.map(node => [node.id, node.label]));
      const incomingNames = new Map<string, string[]>(); const outgoingNames = new Map<string, string[]>();
      for (const edge of visibleEdges) { const outgoing = outgoingNames.get(edge.source) ?? []; outgoing.push(names.get(edge.target) ?? edge.target); outgoingNames.set(edge.source, outgoing); const incoming = incomingNames.get(edge.target) ?? []; incoming.push(names.get(edge.source) ?? edge.source); incomingNames.set(edge.target, incoming); }
      const currentText = () => !destroyed && textRevision === accessibilityTextRevision && textGraphRevision === graphRevision;
      for (const node of visibleNodes) {
        const element = elements.get(node.id); const cardLabel = builtCards.get(node.id)?.container.querySelector('[data-workflow-node-card]')?.getAttribute('aria-label');
        if (element && node.ariaLabel === undefined) { const label = nodeRelationLabel(cardLabel || node.label, incomingNames.get(node.id) ?? [], outgoingNames.get(node.id) ?? []); if (!currentText()) return; element.setAttribute('aria-label', label); }
        for (const handle of canvasNodeHandles(node)) { const mounted = mountedHandles.get(node.id)?.get(handleKey(handle)); if (!mounted) continue; const label = texts.accessibility?.handle?.(handle.kind, handle.id) ?? accessibility.ariaLabelConfig?.['handle.ariaLabel'] ?? `${handle.kind} handle ${handle.id ?? 'default'}`; if (!currentText()) return; mounted.container.setAttribute('aria-label', label); }
        for (const button of resizeControls.get(node.id)?.querySelectorAll<HTMLButtonElement>('button') ?? []) {
          const direction = button.dataset.resizeHandle as WorkflowResizeHandle; const label = texts.accessibility?.resize?.(node.label, direction) ?? `Resize ${node.label} ${direction}`;
          if (!currentText()) return; const description = resizeDescription(node, direction, texts); if (!currentText()) return;
          button.setAttribute('aria-label', label); button.setAttribute('aria-description', description);
        }
      }
      for (const [id, controls] of edgeControlElements) for (const [index, control] of controls.entries()) { const label = texts.accessibility?.moveControlPoint?.(index + 1, id) ?? `Move control point ${index + 1} of edge ${id}`; if (!currentText()) return; control.setAttribute('aria-label', label); }
      for (const [id, controls] of reconnectControls) for (const endpoint of ['source', 'target'] as const) { const label = texts.accessibility?.reconnect?.(endpoint, id) ?? `Reconnect ${endpoint} of ${id}`; if (!currentText()) return; controls[endpoint].setAttribute('aria-label', label); }
      for (const [id, toggle] of groupToggles) { const node = nodes.get(id); if (node) updateGroupToggleText(toggle, node); }
      updateMinimapLabel(); legend?.setTexts(texts.legend ?? {}); updateFind(); updateShortcuts(); updateZoomMenu(); statusView?.setTexts(texts.status ?? {}); detailPanel?.setTexts(texts.panel ?? {}); panelSurface?.setLabel(texts.panel?.title ?? 'Details'); viewerActions?.setTexts(texts.viewerActions ?? {});
      updateEdgeAnimationControl();
      labelDockButton(helpButton, texts.shortcuts?.title ?? 'Keyboard shortcuts'); updateTraceControl(activeTrace ? traceCanvas(visibleNodes, visibleEdges, activeTrace.id, activeTrace.options) : null);
      labelDockButton(findButton, texts.find?.label ?? 'Find a node'); setControlText(findButton, texts.find?.label ?? 'Find');
      for (const item of jumpControls.values()) { item.options = { ...item.options, texts: texts.jumps }; item.controls.update(item.options); }
      renderTrace();
    },
    setLegendKinds: kinds => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const previous = legendKinds; const version = legendUpdateVersion; const next = snapshotLegendKinds(kinds); legendKinds = next;
      try { updateLegend(); } catch (error) { if (legendKinds === next && legendUpdateVersion === version) legendKinds = previous; throw error; }
    },
    setBackgroundRenderers: renderers => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); background.setRenderers(renderers); },
    setBackground: settings => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const replacement = resolveWorkflowCanvasComposition({ background: settings }).background;
      const previous = composition;
      const requested = { ...previous, background: replacement }; composition = requested;
      try { background.setOptions(settings); }
      catch (error) { if (!destroyed && composition === requested) composition = previous; throw error; }
    },
    setDebugEnabled: enabled => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!debugObserver) { if (enabled) throw new Error('A host debug sink is required.'); if (typeof enabled !== 'boolean') throw new TypeError('Debug enabled state must be boolean.'); return; }
      debugObserver.setEnabled(enabled);
    },
    setAccessibility: update => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (update.autoPanOnNodeFocus !== undefined && typeof update.autoPanOnNodeFocus !== 'boolean') throw new TypeError('Invalid focus auto-pan setting.');
      accessibility = { ...accessibility, ...update, ariaLabelConfig: { ...accessibility.ariaLabelConfig, ...update.ariaLabelConfig } };
      if (selectionOverlay) { selectionOverlay.tabIndex = accessibility.disableKeyboardA11y ? -1 : 0; if (accessibility.disableKeyboardA11y && workflowCanvasActiveElement(root) === selectionOverlay) root.focus({ preventScroll: true }); }
      updateAccessibilityDescriptions(); updateAccessibilityLabels(); createGraphElements(); renderEdges(); renderTrace();
    },
    setControlsPolicy: update => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      validateControlsPolicy(update); const next = { ...controlsPolicyOptions, ...update }; validateControlsPolicy(next); controlsPolicyOptions = next; updateControlsPolicy();
    },
    setControlsFitViewOptions: update => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); controlsFitViewOptions = snapshotControlFit(update); },
    getNodeGeometryPolicy: () => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); return { nodeOrigin: [...defaultNodeOrigin], ...(nodeExtent ? { nodeExtent: [[...nodeExtent[0]], [...nodeExtent[1]]] } : {}), ...(hierarchyOptions.parentPolicy === 'any-node' ? hierarchyOptions : {}) }; },
    setNodeGeometryPolicy: update => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (layoutPreview) endLayoutPreview(true);
      if (!update || typeof update !== 'object' || Array.isArray(update)) throw new TypeError('Invalid node geometry policy.');
      const origin = update.nodeOrigin === undefined ? defaultNodeOrigin : snapshotOrigin(update.nodeOrigin);
      const extent = update.nodeExtent === undefined ? nodeExtent : snapshotExtent(update.nodeExtent === null ? undefined : update.nodeExtent);
      if (equivalentSelection(origin, defaultNodeOrigin) && equivalentSelection(extent, nodeExtent)) return;
      const version = ++nodeGeometryPolicyVersion;
      if (drag) stopPan({ pointerId: drag.pointerId, type: 'pointercancel' } as PointerEvent);
      if (destroyed || version !== nodeGeometryPolicyVersion) return;
      if (resizeSession.getState()) cancelResize();
      if (destroyed || version !== nodeGeometryPolicyVersion) return;
      if (connectionSession.getState()) cancelActiveConnection();
      if (destroyed || version !== nodeGeometryPolicyVersion) return;
      defaultNodeOrigin = origin; nodeExtent = extent; updateVisibility(); createGraphElements(); renderEdges(); renderTrace(); updateMeasurements(); updateOverview();
    },
    setComposition: update => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const previous = composition;
      const requested = mergeWorkflowCanvasComposition(previous, update);
      composition = requested;
      const failures: unknown[] = [];
      try {
        if (!requested.help.visible && shortcuts?.isOpen()) shortcuts.setOpen(false);
        if (!requested.find.visible) find?.setOpen(false);
        const focusTree = root.getRootNode();
        const focused = focusTree instanceof doc.defaultView!.ShadowRoot ? focusTree.activeElement : doc.activeElement;
        if (focused && ((!requested.help.visible && helpButton.contains(focused)) || (!requested.find.visible && (findButton.contains(focused) || findHost.contains(focused))) || (!requested.trace.visible && traceHost.contains(focused)) || (!requested.status.visible && statusHost.contains(focused)) || (!requested.panel.visible && panelHost?.contains(focused)) || (!requested.controls.visible && (controls.contains(focused) || zoomMenu?.containsFocus())) || (!requested.minimap.visible && overviewHost.contains(focused)) || (!requested.legend.visible && (legendHost.contains(focused) || legendButton.contains(focused))))) root.focus({ preventScroll: true });
        if (!requested.controls.visible) zoomMenu?.setOpen(false);
        if (destroyed) return;
        if (composition === requested) background.setOptions(requested.background);
      } catch (error) { if (!destroyed && composition === requested) { composition = previous; throw error; } failures.push(error); }
      if (destroyed) { if (failures.length) throw failures[0]; return; }
      const next = composition;
      try {
        updateEdgeAnimationControl();
        root.setAttribute('aria-label', next.labels.canvas); scene.setAttribute('aria-label', next.labels.nodes); svg.setAttribute('aria-label', next.labels.connections); for (const layer of edgeLayers.values()) layer.setAttribute('aria-label', next.labels.connections);
        labelDockButton(legendButton, next.labels.legend); setControlText(legendButton, next.labels.legend); legendButton.hidden = !next.legend.visible; helpButton.hidden = !next.help.visible; findButton.hidden = !next.find.visible;
        findHost.hidden = !next.find.visible; traceHost.hidden = !next.trace.visible; statusHost.hidden = !next.status.visible; panelSurface?.setOpen(next.panel.visible && !!detailPanel?.getNode());
        if (!destroyed && composition === next) {
          labelDockButton(zoomOutButton, next.labels.zoomOut); labelDockButton(zoomInButton, next.labels.zoomIn);
          labelDockButton(fitButton, next.labels.fitView); setControlText(fitButton, next.labels.fitView === 'Fit view' ? 'Fit' : next.labels.fitView);
          labelDockButton(backButton, next.labels.back); setControlText(backButton, next.labels.back); updateAccessibilityLabels();
          applyWorkflowCanvasPlacement(controls, next.controls.placement); applyWorkflowCanvasPlacement(overviewHost, next.minimap.placement); applyWorkflowCanvasPlacement(legendHost, next.legend.placement);
          for (const [element, visible] of [[controls, next.controls.visible], [overviewHost, next.minimap.visible], [legendHost, next.legend.visible]] as const) { if (visible && element.parentElement !== root) root.append(element); else if (!visible && element.parentElement === root) element.remove(); }
          updateOverview();
        }
      } catch (error) { failures.push(error); }
      if (failures.length === 1) throw failures[0];
      if (failures.length > 1) throw new AggregateError(failures, 'Canvas composition update failed.');
    },
    setKeymap: keys => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); keymapOverrides = { ...keys }; keymap!.setKeys(keys); updateShortcuts(); if (destroyed) return; const current = activeTrace; const revision = graphRevision; const result = current ? traceCanvas(visibleNodes, visibleEdges, current.id, current.options) : null; if (!destroyed && revision === graphRevision && current === activeTrace) updateTraceControl(result); },
    setNavigationGestures: update => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!update || typeof update !== 'object' || Array.isArray(update)) throw new TypeError('Invalid navigation gestures.');
      const next = { ...navigationGestureOptions, ...update }; const resolved = resolveNavigationGestures(next);
      navigationGestureOptions = next; navigationGestures = resolved;
      if (!resolved.zoomOnPinch && pointers.size > 1) for (const id of [...pointers.keys()]) stopPan({ pointerId: id, type: 'pointercancel' } as PointerEvent);
    },
    setViewportAsync: (next, settings = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!next || typeof next !== 'object') throw new TypeError('Invalid workflow viewport.');
      if (!root.clientWidth || !root.clientHeight) return Promise.resolve('cancelled');
      return canvasApi.animateViewport({ ...viewportController.get(), ...next }, settings);
    },
    panByAsync: (delta, settings = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!Number.isFinite(delta?.x) || !Number.isFinite(delta?.y)) throw new TypeError('Invalid pan delta.');
      const current = viewportController.get();
      if (!delta.x && !delta.y) return Promise.resolve('cancelled');
      return canvasApi.setViewportAsync({ x: current.x + delta.x, y: current.y + delta.y }, settings);
    },
    zoomToAsync: (value, settings = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!Number.isFinite(value) || value <= 0) throw new TypeError('Invalid workflow zoom.');
      if (!root.clientWidth || !root.clientHeight) return Promise.resolve('cancelled');
      const current = viewportController.get(); const zoom = Math.max(minimumZoom, Math.min(maximumZoom, value));
      const ratio = zoom / current.zoom; const x = root.clientWidth / 2; const y = root.clientHeight / 2;
      return canvasApi.animateViewport({ x: x - (x - current.x) * ratio, y: y - (y - current.y) * ratio, zoom }, settings);
    },
    zoomIn: settings => canvasApi.zoomToAsync(viewportController.get().zoom * 1.2, settings),
    zoomOut: settings => canvasApi.zoomToAsync(viewportController.get().zoom / 1.2, settings),
    setCenterAsync: (point, settings = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const { zoom: requestedZoom, ...transition } = settings;
      if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y) || (requestedZoom !== undefined && (!Number.isFinite(requestedZoom) || requestedZoom <= 0))) throw new TypeError('Invalid center or zoom.');
      if (!root.clientWidth || !root.clientHeight) return Promise.resolve('cancelled');
      const zoom = Math.max(minimumZoom, Math.min(maximumZoom, requestedZoom ?? maximumZoom));
      return canvasApi.animateViewport({ x: root.clientWidth / 2 - point.x * zoom, y: root.clientHeight / 2 - point.y * zoom, zoom }, transition);
    },
    fitBoundsAsync: (bounds, settings = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const { padding = '5%', ...transition } = settings;
      if (!root.clientWidth || !root.clientHeight) return Promise.resolve('cancelled');
      const target = getViewportForBounds(bounds, root.clientWidth, root.clientHeight, minimumZoom, maximumZoom, padding);
      return canvasApi.animateViewport(target, transition);
    },
    panBy: (delta) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!Number.isFinite(delta?.x) || !Number.isFinite(delta?.y)) throw new TypeError('Invalid pan delta.');
      const x = viewport.x + delta.x; const y = viewport.y + delta.y;
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError('Pan exceeds the supported coordinate range.');
      initialFitPending = false; viewport = { ...viewport, x, y }; renderViewport();
    },
    zoomTo: (zoom) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!Number.isFinite(zoom) || zoom <= 0) throw new TypeError('Invalid workflow zoom.');
      zoomAt(Math.max(minimumZoom, Math.min(maximumZoom, zoom)) / viewport.zoom, root.clientWidth / 2, root.clientHeight / 2);
    },
    setCenter: (point, settings = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!Number.isFinite(point?.x) || !Number.isFinite(point?.y) || (settings.zoom !== undefined && (!Number.isFinite(settings.zoom) || settings.zoom <= 0))) throw new TypeError('Invalid center or zoom.');
      if (!root.clientWidth || !root.clientHeight) return false;
      const zoom = Math.max(minimumZoom, Math.min(maximumZoom, settings.zoom ?? viewport.zoom));
      const x = root.clientWidth / 2 - point.x * zoom; const y = root.clientHeight / 2 - point.y * zoom;
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError('Center exceeds the supported coordinate range.');
      initialFitPending = false; viewport = { x, y, zoom }; return renderViewport();
    },
    fitBounds: (bounds, settings = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const padding = settings.padding ?? 0.06;
      if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height, padding].every(Number.isFinite) || bounds.width < 0 || bounds.height < 0 || padding < 0) throw new TypeError('Invalid fit bounds or padding.');
      if (!root.clientWidth || !root.clientHeight) return false;
      const zoom = Math.max(minimumZoom, Math.min(maximumZoom, root.clientWidth / (Math.max(bounds.width, 1) * (1 + 2 * padding)), root.clientHeight / (Math.max(bounds.height, 1) * (1 + 2 * padding))));
      const x = root.clientWidth / 2 - (bounds.x + bounds.width / 2) * zoom; const y = root.clientHeight / 2 - (bounds.y + bounds.height / 2) * zoom;
      if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(zoom) || zoom <= 0) return false;
      initialFitPending = false; viewport = { x, y, zoom }; return renderViewport();
    },
    screenToFlowPosition: (point, settings = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('Invalid screen position.');
      if (!settings || typeof settings !== 'object' || (settings.snapToGrid !== undefined && typeof settings.snapToGrid !== 'boolean')) throw new TypeError('Invalid screen position options.');
      if (settings.snapGrid !== undefined && (!Array.isArray(settings.snapGrid) || settings.snapGrid.length !== 2 || !settings.snapGrid.every(value => Number.isFinite(value) && value > 0))) throw new TypeError('Invalid snap grid.');
      const grid = settings.snapGrid ?? canvasSnapGrid ?? [15, 15];
      const snap = settings.snapToGrid ?? canvasSnapToGrid;
      const pane = mapScreenToPane(point);
      let x = (pane.x - viewport.x) / viewport.zoom; let y = (pane.y - viewport.y) / viewport.zoom;
      if (snap) { x = snapWorkflowCoordinate(x, grid[0]); y = snapWorkflowCoordinate(y, grid[1]); }
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError('Screen position exceeds the supported coordinate range.');
      return { x, y };

    },
    flowToScreenPosition: (point) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!point || !Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('Invalid flow position.');
      // D9: forward pane map, the inverse of screenToFlowPosition under host transforms. A singular map keeps the legacy rectangle formula.
      const toPane = paneMapper(); const rect = toPane ? undefined : root.getBoundingClientRect();
      const paneX = viewport.x + point.x * viewport.zoom; const paneY = viewport.y + point.y * viewport.zoom;
      const result = toPane ? toPane.toClient(paneX, paneY) : { x: rect!.left + paneX, y: rect!.top + paneY };
      if (!Number.isFinite(result.x) || !Number.isFinite(result.y)) throw new RangeError('Flow position exceeds the supported coordinate range.');
      return result;
    },
    animateViewport: (next, settings = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      cancelAsyncFit();
      const reducedMotion = settings.reducedMotion === true || readReducedMotion();
      initialFitPending = false;
      const previousLaunchingTransition = launchingViewportTransition;
      launchingViewportTransition = true;
      try { return viewportTransition.start(next, { ...settings, reducedMotion, pane: { width: root.clientWidth, height: root.clientHeight } }); }
      finally { launchingViewportTransition = previousLaunchingTransition; }
    },
    setViewport: (next, metadata) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!Number.isFinite(next.x) || !Number.isFinite(next.y) || !Number.isFinite(next.zoom) || next.zoom <= 0) throw new TypeError('Invalid workflow viewport.');
      if (!fullscreenFitLaunch) { fullscreenAdapter?.cancelRefit(); cancelAsyncFit(); }
      initialFitPending = false;
      if (metadata?.proposalId !== undefined && (typeof metadata.proposalId !== 'string' || !metadata.proposalId)) throw new TypeError('Invalid viewport proposal id.');
      const acknowledged = !navigationInFlight ? pendingNavigation : undefined;
      const attempt = navigationInFlight ? navigationRevision : ++navigationRevision;
      if (!navigationInFlight) pendingNavigation = undefined;
      viewport = { ...next };
      const previousSync = syncingViewport; syncingViewport = true;
      try { viewportController.sync(viewport, metadata); viewport = viewportController.get(); renderViewport(); } finally { syncingViewport = previousSync; }
      resumeMovePan(metadata?.proposalId); resumeConnectionPan(metadata?.proposalId);
      if (acknowledged && !destroyed && navigationRevision === attempt && (metadata?.proposalId === undefined || metadata.proposalId === acknowledged.proposalId) && equivalentSelection(viewportController.get(), acknowledged.target)) {
        if (acknowledged.kind === 'jump') { jumpHistory.push(acknowledged.from); if (acknowledged.nodeId) flashJumpNode(acknowledged.nodeId); } else jumpHistory.back();
      }
    },
    fitView: fit,
    fitViewAsync,
    cancelFitView: cancelAsyncFit,
    exportPng: async (exportOptions = {}) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (layoutPreview) endLayoutPreview(true);
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      exportOptions.signal?.throwIfAborted();
      const controller = new AbortController(); const externalSignal = exportOptions.signal;
      const abortFromHost = () => controller.abort(externalSignal?.reason);
      pendingExportControllers.add(controller); externalSignal?.addEventListener('abort', abortFromHost, { once: true });
      if (externalSignal?.aborted) abortFromHost();
      const exportSignal = controller.signal;
      const customSnapshotCleanups: (() => void)[] = []; const exportStageCleanups: (() => void)[] = [];
      const pendingSceneWork = new Set<Promise<unknown>>();
      const trackSceneWork = (work: Promise<unknown>) => { pendingSceneWork.add(work); void work.then(() => pendingSceneWork.delete(work), () => pendingSceneWork.delete(work)); };
      let pendingCustomStage: Promise<unknown> | undefined; let pendingCustomStageSettled = true;
      let exportFailure: unknown; let exportFailed = false;
      const disposeCustomSnapshots = () => { const failures: unknown[] = []; for (const cleanup of customSnapshotCleanups.splice(0).reverse()) try { cleanup(); } catch (error) { failures.push(error); } if (failures.length === 1) throw failures[0]; if (failures.length) throw new AggregateError(failures, 'Custom export snapshot cleanup failed.'); };
      const disposeExportResources = () => { const failures: unknown[] = []; for (const cleanup of exportStageCleanups.splice(0).reverse()) try { cleanup(); } catch (error) { failures.push(error); } try { disposeCustomSnapshots(); } catch (error) { failures.push(error); } if (failures.length === 1) throw failures[0]; if (failures.length) throw new AggregateError(failures, 'Export resource cleanup failed.'); };
      try {
      // Host marker definitions do not depend on routes; resolve them before the route cut so nothing awaits between the cut and the scene clone (decision 5).
      const markerIds = [...new Set(visibleEdges.flatMap(edge => [edge.markerStart, edge.markerEnd].filter((value): value is string => typeof value === 'string' && value.length > 0)))];
      const markerGraphRevision = graphRevision;
      let resolvedMarkerDefs: SVGDefsElement | undefined;
      if (markerIds.length && exportOptions.resolveMarkerDefinitions) {
          const pending = Promise.resolve(exportOptions.resolveMarkerDefinitions(Object.freeze([...markerIds]), { document: doc, signal: exportSignal }));
          const signal = exportSignal;
          resolvedMarkerDefs = signal ? await new Promise<SVGDefsElement>((resolve, reject) => {
            const abort = () => { signal.removeEventListener('abort', abort); reject(signal.reason); };
            signal.addEventListener('abort', abort, { once: true }); if (signal.aborted) abort();
            pending.then(resolve, reject).finally(() => signal.removeEventListener('abort', abort));
          }) : await pending;
          exportSignal.throwIfAborted();
          if (destroyed) throw new Error('Workflow canvas has been destroyed.');
          if (graphRevision !== markerGraphRevision) throw new Error('Workflow graph changed while resolving marker definitions.');
          if (!resolvedMarkerDefs || resolvedMarkerDefs.namespaceURI !== svgNamespace || resolvedMarkerDefs.localName !== 'defs' || resolvedMarkerDefs.isConnected) throw new TypeError('Marker resolver must return detached SVG definitions.');
      }
      const routeFailureVersion = scheduledRouteFailureVersion;
      // Wait for a consistent cut: the end of a route frame that left no route pending. No fixpoint is needed, so
      // continuous zoom (routes depend on the 24/zoom toggle reserve) cannot keep export pending (decision 5).
      if (pendingRoute !== undefined) await new Promise<void>((resolve, reject) => {
        const signal = exportSignal; let settled = false;
        const cleanup = () => { routeFrameEndWaiters.delete(waiter); signal.removeEventListener('abort', abort); pendingExportFrames.delete(cancel); };
        const cancel = (reason: unknown) => { if (settled) return; settled = true; cleanup(); reject(reason); };
        const abort = () => cancel(signal.reason);
        const waiter = (failure?: { error: unknown }) => {
          if (settled) return;
          if (failure) { cancel(failure.error); return; }
          if (pendingRoute !== undefined) return; // Inputs changed during that frame; wait for the next frame end.
          settled = true; cleanup(); resolve();
        };
        pendingExportFrames.add(cancel); signal.addEventListener('abort', abort, { once: true });
        if (signal.aborted) { abort(); return; }
        routeFrameEndWaiters.add(waiter);
      });
      if (scheduledRouteFailureVersion !== routeFailureVersion) throw scheduledRouteFailure;
      exportSignal.throwIfAborted();
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const exportGraphRevision = graphRevision;
      let exportBackground = '';
      const width = defaultWidth();
      const pngNodes = visibleNodes.map((node) => {
        const dimensions = size(node, width);
        return { id: node.id, label: node.label, ...dragPosition(node), ...dimensions };
      });
      let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity;
      for (const node of pngNodes) {
        left = Math.min(left, node.x); top = Math.min(top, node.y);
        right = Math.max(right, node.x + node.width); bottom = Math.max(bottom, node.y + node.height);
      }
      if (edgeBounds) {
        left = Math.min(left, edgeBounds.left); top = Math.min(top, edgeBounds.top);
        right = Math.max(right, edgeBounds.right); bottom = Math.max(bottom, edgeBounds.bottom);
      }
      ({ left, top, right, bottom } = includeVisibleExportBounds({ left, top, right, bottom }));
      for (const [ids, known] of [[culledElements.ids(), cullingNodeBounds], [culledEdges.ids(), cullingEdgeBounds]] as const) for (const id of ids) { const visual = known.get(id); if (!visual) throw new Error(`Missing culled visual bounds for '${id}'.`); left = Math.min(left, visual.x); top = Math.min(top, visual.y); right = Math.max(right, visual.x + visual.width); bottom = Math.max(bottom, visual.y + visual.height); }
      if (![left, top, right, bottom].every(Number.isFinite)) throw new Error('The graph is empty; there is nothing to export.');
      const bounds = { x: left - 16, y: top - 16, width: Math.max(1, right - left + 32), height: Math.max(1, bottom - top + 32) };
      let hostMarkerDefs: SVGDefsElement | undefined;
      if (markerIds.length) {
        const svg = doc.createElementNS(svgNamespace, 'svg'); const localDefs = doc.createElementNS(svgNamespace, 'defs'); svg.append(localDefs);
        if (exportOptions.resolveMarkerDefinitions) {
          if (graphRevision !== markerGraphRevision) throw new Error('Workflow graph changed while resolving marker definitions.');
          hostMarkerDefs = resolvedMarkerDefs!.cloneNode(true) as SVGDefsElement;
        } else { cloneWorkflowMarkerDefinitions(root.getRootNode() as ParentNode, localDefs, markerIds); hostMarkerDefs = localDefs; }
        const elements = [...hostMarkerDefs.querySelectorAll('*')];
        const ids = new Set<string>(); const markerDefinitionIds = new Set<string>();
        const references: { id: string; optional: boolean }[] = [];
        const externalReference = (value: string) => /@import/i.test(value) || [...value.matchAll(/url\(\s*([^)]*)\)/gi)].some(match => { const ref = match[1]!.trim().replace(/^(['"])(.*)\1$/, '$2').trim(); return !ref.startsWith('#') && !ref.startsWith('data:'); });
        for (const element of elements) {
          if (['script', 'foreignObject'].includes(element.localName)) throw new Error('Unsupported active marker definition.');
          const id = element.getAttribute('id'); if (id) { if (ids.has(id)) throw new Error(`Duplicate marker definition: ${JSON.stringify(id)}.`); ids.add(id); if (element.localName === 'marker') markerDefinitionIds.add(id); }
          for (const attribute of [...element.attributes]) {
            const value = attribute.value;
            if (/^on/i.test(attribute.name) || externalReference(value) || (attribute.localName === 'href' && !value.startsWith('#') && !value.startsWith('data:image/'))) throw new Error('Marker definitions must be self-contained.');
            if (attribute.localName === 'href' && value.startsWith('#')) references.push({ id: decodeURIComponent(value.slice(1)), optional: false });
            for (const match of value.matchAll(/url\(\s*([^)]*)\)/gi)) {
              const ref = match[1]!.trim().replace(/^(['"])(.*)\1$/, '$2').trim();
              if (ref.startsWith('#')) references.push({ id: decodeURIComponent(ref.slice(1)), optional: ['fill', 'stroke'].includes(attribute.name) && !!value.slice(match.index! + match[0].length).trim() });
            }
          }
          if (element.localName === 'style') {
            const css = element.textContent ?? ''; if (externalReference(css)) throw new Error('Marker definitions must be self-contained.');
            for (const match of css.matchAll(/url\(\s*([^)]*)\)/gi)) { const ref = match[1]!.trim().replace(/^(['"])(.*)\1$/, '$2').trim(); if (ref.startsWith('#')) references.push({ id: decodeURIComponent(ref.slice(1)), optional: false }); }
          }
        }
        for (const id of markerIds) if (!markerDefinitionIds.has(id)) throw new Error(`Missing marker definition: ${JSON.stringify(id)}.`);
        for (const ref of references) if (!ref.optional && !ids.has(ref.id)) throw new Error(`Missing marker dependency: ${JSON.stringify(ref.id)}.`);
      }
      const projectExportControl = controlOcclusion.snapshotProjection();
      const exportGroupRects = new Map([...absoluteRects].map(([id, rect]) => [id, { ...rect }]));
      const projectedNodeWrappers = (clone: HTMLElement) => {
        const inside = new WeakSet<Element>(); const wrappers = new Map<string, HTMLElement>();
        for (const element of clone.querySelectorAll<HTMLElement>('*')) {
          const nested = !!element.parentElement && inside.has(element.parentElement);
          const id = element.getAttribute('data-node-id');
          const node = !!id && nodes.has(id) && element.namespaceURI === 'http://www.w3.org/1999/xhtml';
          if (nested || node) inside.add(element);
          if (!nested && node) wrappers.set(id, element);
        }
        return { inside, wrappers };
      };
      const captureOptions: WorkflowSceneCaptureOptions = { bounds, resolveImage: exportOptions.resolveImage, resolveImageSnapshot: exportOptions.resolveImageSnapshot, resolveCanvasSnapshot: exportOptions.resolveCanvasSnapshot, resolveMediaSnapshot: exportOptions.resolveMediaSnapshot, resolveMarkerBounds: exportOptions.resolveMarkerBounds, resolveGeneratedText: exportOptions.resolveGeneratedText, resolvePseudoTransform: exportOptions.resolvePseudoTransform, resolvePseudoBounds: exportOptions.resolvePseudoBounds, resolveAncestorInkBounds: exportOptions.resolveAncestorInkBounds, resolveTextShadowBounds: exportOptions.resolveTextShadowBounds, fontCss: exportOptions.fontCss, fontFallback: exportOptions.fontFallback, signal: exportSignal, onPendingWork: trackSceneWork, onResourceFailure: error => { if (!exportSignal.aborted) controller.abort(error); }, measureClone: { width: root.clientWidth || bounds.width, height: root.clientHeight || bounds.height, selectors: ['[data-node-id]', '[data-renderer-edge]', '[data-renderer-edge-label]', '[data-edge-label]', '[data-edge-label-background]', '[data-edge-failure]', '[data-workflow-control-owner]', '.graphkit-jump-controls'] }, prepareMeasuredClone: (clone) => {
        const projected = projectedNodeWrappers(clone); const projectedNodes = projected.wrappers;
        for (const toggle of clone.querySelectorAll<HTMLButtonElement>('[data-group-toggle]')) {
          if (projected.inside.has(toggle)) continue;
          const control = toggle.closest<HTMLElement>('[data-workflow-control-key="group"]');
          const overlay = control?.closest<HTMLElement>('[data-workflow-controls-overlay]');
          if (!control || !overlay || projected.inside.has(overlay)) continue;
          const id = toggle.dataset.groupToggle!; if (control.dataset.workflowControlOwner !== id) continue;
          const node = projectedNodes.get(id); const rect = exportGroupRects.get(id);
          const anchor = toggle.closest<HTMLElement>('[data-workflow-clipped-control]');
          if (!node || !rect || !anchor) throw new Error(`Cannot project exported group toggle ${JSON.stringify(id)}.`);
          const width = toggle.offsetWidth; const height = toggle.offsetHeight;
          if (!(width > 0 && height > 0)) continue;
          const header = node.querySelector<HTMLElement>(':scope > [data-workflow-group-header]');
          let x = Number.parseFloat(anchor.style.left) || 0; let y = Number.parseFloat(anchor.style.top) || 0;
          if (header) {
            const card = header.querySelector<HTMLElement>('[data-workflow-group-card]'); const spacer = header.lastElementChild as HTMLElement | null;
            if (!card || !spacer) throw new Error('Cannot measure the exported group header.');
            spacer.style.width = `${width}px`; spacer.style.height = `${height}px`;
            header.style.width = 'max-content'; header.style.height = 'auto'; header.style.marginInline = header.dataset.workflowGroupFramed === 'true' ? 'auto' : '0';
            const gap = Number.parseFloat(header.ownerDocument.defaultView!.getComputedStyle(header).columnGap) || 0;
            x = header.offsetLeft + card.offsetLeft + card.offsetWidth + gap;
            y = header.offsetTop + Math.max(0, (header.offsetHeight - height) / 2);
          }
          const spec = { ownerId: id, kind: 'group-toggle' as const, bounds: { x: rect.x + x, y: rect.y + y, width, height }, origin: { x: rect.x, y: rect.y }, zIndex: 4 };
          const holes = projectExportControl(spec);
          anchor.replaceChildren(); Object.assign(anchor.style, { left: `${x}px`, top: `${y}px`, width: `${width}px`, height: `${height}px` });
          let parent: HTMLElement = anchor;
          for (const hole of holes) { const clip = clone.ownerDocument.createElement('div'); Object.assign(clip.style, { position: 'absolute', inset: '0', pointerEvents: 'none', clipPath: `path(evenodd, 'M0 0 H${width} V${height} H0 Z ${hole}')` }); parent.append(clip); parent = clip; }
          toggle.style.transform = 'none'; parent.append(toggle);
        }
      }, prepareClone: (clone) => {
        const projected = projectedNodeWrappers(clone);
        for (const line of clone.querySelectorAll<HTMLElement>('[data-resize-line]')) {
          const anchor = line.closest<HTMLElement>('[data-workflow-clipped-control]'); const owner = anchor?.parentElement;
          const id = owner?.getAttribute('data-node-id'); const direction = line.dataset.resizeLine;
          if (anchor && id && direction && projected.wrappers.get(id) === owner && anchor.dataset.workflowClippedControl === controlKey(id, `line-${direction}`)) anchor.remove();
        }
        if (destroyed || graphRevision !== exportGraphRevision) throw new Error('Graph changed while capturing the workflow export.');
        exportBackground = workflowExportBackground(root);
        if (!visibleNodes.length) {
          const emptyWrappers = new Set<HTMLElement>();
          for (const overlay of hostOverlays) for (const element of overlay.getVisibleElements()) {
            if (!hasWorkflowExportOverlayContent(element) && element.parentElement) emptyWrappers.add(element.parentElement);
          }
          const originals = [...scene.querySelectorAll<HTMLElement>('[data-workflow-control-owner]')];
          const copies = [...clone.querySelectorAll<HTMLElement>('[data-workflow-control-owner]')];
          originals.forEach((original, index) => { if (emptyWrappers.has(original)) copies[index]?.remove(); });
        }
        if (hostMarkerDefs) {
          const target = clone.querySelector('svg defs'); if (!target) throw new Error('Cannot embed marker definitions.');
          const existing = new Set([...clone.querySelectorAll('[id]')].map(element => element.id));
          for (const element of hostMarkerDefs.querySelectorAll('[id]')) if (existing.has(element.id)) throw new Error(`Marker ID collision: ${JSON.stringify(element.id)}.`);
          for (const element of [...hostMarkerDefs.children]) target.append(element.cloneNode(true));
        }
        for (const card of clone.querySelectorAll<HTMLElement>('[data-builtin-node-card] [data-workflow-node-card]')) {
          const owner = card.closest<HTMLElement>('[data-node-id]'); const id = owner?.dataset.nodeId;
          if (!id || projected.wrappers.get(id) !== owner || customNodes.has(id) || card.parentElement?.closest('[data-workflow-node-card]')) continue;
          card.dataset.detail = 'full';
          const rows = card.querySelector<HTMLElement>('[data-card-rows]');
          if (rows) for (const item of [rows, ...rows.querySelectorAll<HTMLElement>('*')]) item.style.visibility = 'visible';
          const overview = card.querySelector<HTMLElement>('[data-card-overview]'); if (overview) overview.style.visibility = 'hidden';
        }
        for (const style of clone.querySelectorAll('[data-workflow-jump-style]')) if (!projected.inside.has(style)) style.remove();
        for (const host of clone.querySelectorAll<HTMLElement>('[data-workflow-jump-host]')) if (!projected.inside.has(host)) host.style.transform = 'none';
        for (const element of clone.querySelectorAll('[data-selection-overlay]')) if (!projected.inside.has(element)) element.remove();
        for (const editor of clone.querySelectorAll('[data-freehand-point-editor], [data-node-rotation-control]')) if (!projected.inside.has(editor)) (editor.closest('[data-workflow-control-owner]') ?? editor).remove();
        for (const item of clone.querySelectorAll('[data-reconnect-edge], [data-workflow-connection-layer], [data-connection-preview], [data-resize-controls], [data-edge-control], [data-edge-hit], [data-edge-focus], [data-edge-focus-mask], [data-alignment-guide], [data-workflow-pane-probe], [data-workflow-marker-token-probe]')) if (!projected.inside.has(item)) item.remove();
        const insideNode = new WeakSet<Element>(); const nodeWrappers: { id: string; item: HTMLElement }[] = [];
        for (const element of clone.querySelectorAll<HTMLElement>('*')) {
          const nested = !!element.parentElement && insideNode.has(element.parentElement);
          const id = element.getAttribute('data-node-id'); const isNode = !!id && nodes.has(id) && element.namespaceURI === 'http://www.w3.org/1999/xhtml';
          if (nested || isNode) insideNode.add(element);
          if (!nested && isNode) nodeWrappers.push({ id, item: element });
        }
        for (const { item } of nodeWrappers) {
          const node = nodes.get(item.dataset.nodeId ?? '');
          // The default-look card shadow is screen chrome, like the selection ring: the export is flat, because a
          // shadow under the scaled scene cannot be measured without a host `resolveAncestorInkBounds`. A host style
          // shadow, the resolver, or `resolveNodeExportStyle` keeps a shadow in the export.
          if (item.dataset.workflowSurface === 'card' && !exportOptions.resolveAncestorInkBounds && !normalizeNodeStyle(node?.style).get('box-shadow')) item.style.boxShadow = 'none';
          if (node?.selected || item.dataset.previewed === 'true') {
            const hostShadow = normalizeNodeStyle(node?.style).get('box-shadow');
            if (hostShadow && (hostShadow.fallback || hostShadow.declarations.at(-1)?.value != null)) {
              item.style.removeProperty('box-shadow'); applyNodeStyleEntry(item.style, 'box-shadow', hostShadow);
            } else item.style.boxShadow = 'none';
          }
          if (item.dataset.traced === 'false') {
            const original = elements.get(item.dataset.nodeId ?? ''); const saved = original && nodeTraceOpacity.get(original);
            if (original && saved && original.style.getPropertyValue('opacity') === saved.applied && original.style.getPropertyPriority('opacity') === saved.appliedPriority) {
              if (saved.priority === 'important' || item.style.opacity === saved.applied) {
                item.style.removeProperty('opacity'); if (saved.base) item.style.setProperty('opacity', saved.base, saved.priority); else item.style.opacity = '1';
              }
            }
          }
          item.style.outline = 'none'; item.removeAttribute('data-traced'); item.removeAttribute('data-workflow-jump-flashed');
        }
        if (exportOptions.resolveNodeExportStyle) {
          const candidates = new Map<string, HTMLElement>();
          for (const { id, item } of nodeWrappers) {
            if (candidates.has(id)) throw new Error(`Ambiguous exported node wrapper: ${JSON.stringify(id)}.`);
            candidates.set(id, item);
          }
          for (const node of visibleNodes) if (!candidates.has(node.id)) throw new Error(`Missing exported node wrapper: ${JSON.stringify(node.id)}.`);
          for (const [id, item] of candidates) {
            exportSignal.throwIfAborted();
            const beforeViewport = { ...viewport };
            const value = exportOptions.resolveNodeExportStyle(id, { signal: exportSignal });
            if (value !== undefined && (!value || typeof value !== 'object' || Array.isArray(value))) throw new TypeError('Invalid node export style.');
            if (value && typeof (value as { then?: unknown }).then === 'function') throw new TypeError('Node export style resolver must be synchronous.');
            const opacity = value?.opacity; const boxShadow = value?.boxShadow;
            exportSignal.throwIfAborted();
            if (destroyed || graphRevision !== exportGraphRevision) throw new Error('Graph changed while resolving node export style.');
            if (!equivalentSelection(viewport, beforeViewport)) throw new Error('Viewport changed while resolving node export style.');
            if (opacity !== undefined && (typeof opacity !== 'number' || !Number.isFinite(opacity) || opacity < 0 || opacity > 1)) throw new TypeError('Invalid node export opacity.');
            if (boxShadow !== undefined && (typeof boxShadow !== 'string' || !boxShadow.trim())) throw new TypeError('Invalid node export box shadow.');
            if (opacity !== undefined) item.style.setProperty('opacity', String(opacity), 'important');
            if (boxShadow !== undefined) {
              item.style.removeProperty('box-shadow'); item.style.setProperty('box-shadow', boxShadow, 'important');
              if (!item.style.getPropertyValue('box-shadow')) throw new TypeError('Invalid node export box shadow.');
            }
          }
        }
        const exportedEdges = new Map(visibleEdges.map(edge => [edge.id, edge]));
        const exportedMarkers = new Map([...clone.querySelectorAll<SVGMarkerElement>('marker')].map(marker => [marker.id, marker]));
        for (const item of clone.querySelectorAll<SVGPathElement>('[data-edge-id]')) {
          if (projected.inside.has(item)) continue;
          const edge = exportedEdges.get(item.dataset.edgeId ?? ''); if (!edge) continue;
          const resting = resolveWorkflowEdgePresentation(normalizeWorkflowEdgeSemantics({ ...edge, selected: false, active: false, traced: false, dimmed: false }), options.edgePresentation);
          item.style.animation = 'none'; item.style.transition = 'none'; item.style.strokeDashoffset = '0';
          const markerSemantics = normalizeWorkflowEdgeSemantics(edge);
          const restingStroke = markerSemantics.execution || markerSemantics.failure ? resting.stroke : String(edge.style?.stroke ?? resting.stroke);
          item.style.opacity = String(markerSemantics.execution || markerSemantics.failure ? resting.opacity : edge.style?.opacity ?? resting.opacity); item.style.stroke = restingStroke; item.style.strokeWidth = String(markerSemantics.execution || markerSemantics.failure ? resting.cssWidth ?? resting.width : edge.style?.strokeWidth ?? edge.style?.['stroke-width'] ?? resting.cssWidth ?? resting.width); item.style.strokeDasharray = String(markerSemantics.execution || markerSemantics.failure ? resting.cssDash ?? resting.dash : edge.style?.strokeDasharray ?? edge.style?.['stroke-dasharray'] ?? resting.cssDash ?? resting.dash);
          item.setAttribute('stroke', resting.stroke); item.setAttribute('stroke-width', resting.cssWidth ?? String(resting.width)); item.removeAttribute('data-traced');
          const markerIds = [item.getAttribute('marker-start'), item.getAttribute('marker-end')].flatMap(value => value?.match(/^url\(#(.+)\)$/)?.[1] ?? []);
          const markerStroke = defaultMarkerColor && !markerSemantics.failure && !markerSemantics.execution && !markerSemantics.tone ? defaultMarkerColor : restingStroke;
          for (const id of markerIds) { const shape = exportedMarkers.get(id)?.querySelector('path'); if (!shape) continue; const descriptor = id === semanticMarkers.get(edge.id)?.start.id ? edge.markerStart : edge.markerEnd; const color = (typeof descriptor === 'object' && descriptor ? descriptor.color : undefined) ?? markerStroke; const fill = shape.getAttribute('fill') === 'none' ? 'none' : color; shape.setAttribute('stroke', color); shape.setAttribute('fill', fill); shape.style.stroke = color; shape.style.fill = fill; }
        }
        for (const item of clone.querySelectorAll<SVGElement>('[data-edge-label], [data-edge-label-background], [data-renderer-edge], [data-renderer-edge-label], [data-edge-failure]')) {
          if (projected.inside.has(item)) continue;
          const labelId = item.dataset.edgeLabel ?? item.dataset.edgeLabelBackground ?? item.dataset.rendererEdgeLabel ?? item.dataset.rendererEdge ?? '';
          const labelEdge = exportedEdges.get(labelId);
          const resting = labelEdge && resolveWorkflowEdgePresentation(normalizeWorkflowEdgeSemantics({ ...labelEdge, selected: false, active: false, traced: false, dimmed: false }), options.edgePresentation);
          const customLabel = customEdgeLabels.get(labelId)?.container; const customEdge = customEdges.get(labelId)?.container;
          const saved = customEdge && customEdgeOpacity.get(customEdge); const current = customEdge?.style.getPropertyValue('opacity'); const currentPriority = customEdge?.style.getPropertyPriority('opacity');
          const inlineBase = saved && current === saved.applied && currentPriority === saved.appliedPriority ? saved.base : current;
          let customBase = customEdge?.dataset.traced !== 'false' ? item.style.getPropertyValue('opacity') : inlineBase;
          if (item.dataset.rendererEdge !== undefined && customEdge?.dataset.traced === 'false' && resting?.opacity === 1 && exportOptions.resolveCustomEdgeOpacity) {
            const resolved = exportOptions.resolveCustomEdgeOpacity(labelId, { signal: exportSignal });
            exportSignal.throwIfAborted();
            if (destroyed || graphRevision !== exportGraphRevision) throw new Error('Graph changed while capturing the workflow export.');
            if (typeof resolved !== 'number' || !Number.isFinite(resolved) || resolved < 0 || resolved > 1) throw new TypeError('Invalid resolved custom edge opacity.');
            customBase = String(resolved);
          }
          const originalPriority = saved && current === saved.applied && currentPriority === saved.appliedPriority ? saved.basePriority : currentPriority;
          const customPriority = customBase === inlineBase ? originalPriority : '';
          const base = item.dataset.edgeLabel !== undefined ? labelEdge?.labelStyle?.opacity : item.dataset.edgeLabelBackground !== undefined ? labelEdge?.labelBgStyle?.opacity : item.dataset.rendererEdgeLabel !== undefined && customLabel ? customLabelOpacity.get(customLabel)?.base : item.dataset.rendererEdge !== undefined ? customBase : undefined;
          const opacity = String(resting && resting.opacity !== 1 ? resting.opacity : base === '' || base === undefined ? 1 : base);
          item.style.setProperty('opacity', opacity, item.dataset.rendererEdge !== undefined && opacity === customBase ? customPriority : ''); item.removeAttribute('data-traced');
        }
        for (const item of clone.querySelectorAll<SVGElement>('[data-edge-failure]')) if (!projected.inside.has(item)) item.style.display = '';
        for (const item of clone.querySelectorAll<SVGElement>('[data-edge-id], [data-edge-label], [data-edge-label-background], [data-renderer-edge], [data-renderer-edge-label]')) {
          if (projected.inside.has(item)) continue;
          const id = item.dataset.edgeId ?? item.dataset.edgeLabel ?? item.dataset.edgeLabelBackground ?? item.dataset.rendererEdge ?? item.dataset.rendererEdgeLabel;
          if (id && unresolvedHandleEdges.has(id)) item.style.display = 'none';
          else if (!id || item.dataset.rendererEdge !== undefined || item.dataset.rendererEdgeLabel !== undefined || (!customEdges.has(id) && !((item.dataset.edgeLabel !== undefined || item.dataset.edgeLabelBackground !== undefined) && customEdgeLabels.has(id)))) item.style.display = '';
        }
      } };
      markWorkflowCanvasCapture(captureOptions);
      let captured: Awaited<ReturnType<typeof captureWorkflowSceneWithScaleFactory>>;
      const capability = options.culling;
      const customCaptureRevision = graphRevision;
      const hasCustomContent = !!(customNodes.size || customEdges.size || customEdgeLabels.size || options.cardIconRenderer || [...mountedHandles.values()].some(handles => [...handles.values()].some(handle => !!handle.renderer)));
      const needsStage = hasCustomContent || culledElements.ids().length > 0 || culledEdges.ids().length > 0;
      const customCaptureHostRevision = needsStage ? capability?.revision() : undefined;
      let customCaptureStale = false;
      const checkCustomCaptureRevision = () => {
        const unchanged = !capability || Object.is(capability.revision(), customCaptureHostRevision);
        if (destroyed || graphRevision !== customCaptureRevision || !unchanged) { customCaptureStale = true; throw new Error('Graph or host changed while capturing custom renderers.'); }
      };
      let useLive = hasCustomContent && (!capability || !capability.canStageCustomScene?.());
      if (destroyed || graphRevision !== customCaptureRevision) throw new Error('Graph changed while selecting custom export.');
      if (needsStage) checkCustomCaptureRevision();
      let connectedCustom: { id: string; element: HTMLElement }[] = [];
      let detached: { id: string; element: HTMLElement; custom?: true }[] = [];
      let detachedEdges: { id: string; parts: { name: string; element: SVGElement }[] }[] = [];
      if (!useLive) {
        try {
          const connected: { id: string; element: HTMLElement; custom: WorkflowCustomCullingCapability; revision: string | number | symbol }[] = [];
          if (hasCustomContent && capability) for (const id of [...customNodes.keys()]) {
            if (culledElements.has(id)) continue;
            const node = nodes.get(id); const element = elements.get(id);
            if (!node || !element) throw new Error(`Missing connected custom node '${id}'.`);
            const custom = customCullingCapabilities.get(id) ?? capability.customNode?.(snapshotWorkflowEventData(node), element);
            if (!custom?.snapshotForExport) throw new Error(`Missing export serializer for custom node '${id}'.`);
            connected.push({ id, element, custom, revision: custom.revision() });
          }
          const verifyDetached = culledElements.customRevisionGuard();
          const verifyDetachedEdges = culledEdges.customRevisionGuard();
          if (needsStage) checkCustomCaptureRevision();
          const batch = culledElements.captureClones(exportSignal); customSnapshotCleanups.push(batch.dispose); detached = batch.items;
          const edgeBatch = culledEdges.captureClones(exportSignal); customSnapshotCleanups.push(edgeBatch.dispose); detachedEdges = edgeBatch.items;
          if (needsStage) checkCustomCaptureRevision();
          for (const { id, element, custom } of connected) {
            const snapshot = captureWorkflowCustomRenderer(element, custom, exportSignal); customSnapshotCleanups.push(snapshot.dispose);
            if (snapshot.element.dataset.nodeId !== id) throw new Error(`Custom export snapshot is missing node '${id}'.`);
            connectedCustom.push({ id, element: snapshot.element });
            checkCustomCaptureRevision();
          }
          try {
            verifyDetached(); verifyDetachedEdges();
            for (const { id, element, custom, revision } of connected) {
              if (elements.get(id) !== element || culledElements.has(id) || !Object.is(custom.revision(), revision)) throw new Error(`Custom renderer '${id}' changed during export capture.`);
            }
            verifyDetached(); verifyDetachedEdges();
            if (needsStage) checkCustomCaptureRevision();
          } catch (error) { customCaptureStale = true; throw error; }
        } catch (error) {
          exportSignal.throwIfAborted();
          if (destroyed || graphRevision !== customCaptureRevision || customCaptureStale) throw error;
          if (needsStage) try { checkCustomCaptureRevision(); } catch (stale) { throw new AggregateError([error, stale], 'Custom export failed after graph or host changed.'); }
          try { disposeCustomSnapshots(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Custom snapshot fallback cleanup failed.'); }
          if (!destroyed) lifecycle.reportError({ code: 'CUSTOM_EXPORT_FALLBACK', message: error instanceof Error ? error.message : String(error), stage: 'render' });
          useLive = true; connectedCustom = []; detached = []; detachedEdges = [];
        }
      }
      if (useLive) {
        if (destroyed || graphRevision !== customCaptureRevision) throw new Error('Graph changed while preparing custom export.');
        if (culledElements.ids().length || culledEdges.ids().length) {
          culledElements.restoreAll(); culledEdges.restoreAll(); renderEdges(); renderTrace();
        }
        if (destroyed || graphRevision !== customCaptureRevision) throw new Error('Graph changed while restoring custom export.');
        if (hasWorkflowOpenShadow(scene)) throw new Error('Cannot capture open shadow content without a custom renderer serializer.');
        captured = await captureWorkflowSceneWithScaleFactory(scene, captureOptions);
      } else if (detached.length || detachedEdges.length || connectedCustom.length || hasCustomContent) {
        if (!capability) throw new Error('Cannot export culled nodes without a staging capability.');
        for (const item of detached) if (item.custom) item.element.dataset.workflowCullingExportCustom = item.id;
        for (const item of connectedCustom) item.element.dataset.workflowCullingExportCustom = item.id;
        const initialGraph = graphRevision; const initialViewport = { ...viewport }; const initialHost = capability.revision();
        const guarded = await captureWorkflowCullingExport({
          canCapture: () => capability.canCapture(),
          revision: () => graphRevision === initialGraph && equivalentSelection(viewport, initialViewport) && Object.is(capability.revision(), initialHost) ? 0 : 1,
        }, async signal => {
          const stageSignal = signal ?? exportSignal;
          const pending = Promise.resolve(capability.stage({ root, scene, detached, connectedCustom, detachedEdges, signal: stageSignal }));
          pendingCustomStage = pending; pendingCustomStageSettled = false;
          void pending.then(() => { pendingCustomStageSettled = true; }, () => { pendingCustomStageSettled = true; });
          const stage = await awaitWorkflowCullingStage(pending, stageSignal, error => {
            if (destroyed) { queueMicrotask(() => { throw error; }); return; }
            lifecycle.reportError({ code: 'CULLING_STAGE_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'render' });
          });
          if (!stage || typeof stage.dispose !== 'function') throw new TypeError('Invalid culling export stage.');
          let result: Awaited<ReturnType<typeof captureWorkflowSceneWithScaleFactory>>;
          try {
            if (!stage.scene?.isConnected || stage.scene.ownerDocument === doc) throw new Error('Culling export stage must be connected in an isolated document.');
            const stagedIds = new Set([...stage.scene.querySelectorAll<HTMLElement>('[data-node-id]')].map(element => element.dataset.nodeId));
            const stagedEdges = new Set([...stage.scene.querySelectorAll<SVGElement>('[data-edge-id]')].map(element => element.dataset.edgeId));
            const stagedParts = [...stage.scene.querySelectorAll<SVGElement>('[data-workflow-culling-export-edge]')];
            const expectedCustom = [...detached.filter(item => item.custom), ...connectedCustom].map(item => item.id);
            const stagedCustom = [...stage.scene.querySelectorAll<HTMLElement>('[data-workflow-culling-export-custom]')];
            const customCounts = new Map<string, number>();
            for (const item of stagedCustom) { const id = item.dataset.workflowCullingExportCustom ?? ''; customCounts.set(id, (customCounts.get(id) ?? 0) + 1); }
            if (stagedCustom.length !== expectedCustom.length || expectedCustom.some(id => customCounts.get(id) !== 1)) throw new Error('Culling export stage is missing custom renderer content.');
            // Only a host-certified custom node may introduce open shadow content.
            // Other staged overlays and edge renderers keep their existing contract.
            const certified = new Set<Element>(stagedCustom);
            const pendingShadow: { element: Element; owned: boolean }[] = [{ element: stage.scene, owned: false }];
            while (pendingShadow.length) {
              const { element, owned } = pendingShadow.pop()!; const withinNode = owned || certified.has(element);
              if (element.shadowRoot) {
                if (!withinNode) throw new Error('Culling export stage contains uncertified open shadow content.');
                for (const child of element.shadowRoot.children) pendingShadow.push({ element: child, owned: true });
              }
              for (const child of element.children) pendingShadow.push({ element: child, owned: withinNode });
            }
            for (const item of stagedCustom) delete item.dataset.workflowCullingExportCustom;
            const expectedParts = detachedEdges.flatMap(item => item.parts.map(part => [item.id, part.name] as const));
            const partCounts = new Map<string, Map<string, number>>();
            for (const part of stagedParts) { const id = part.dataset.workflowCullingExportEdge ?? ''; const name = part.dataset.workflowCullingExportPart ?? ''; const names = partCounts.get(id) ?? new Map<string, number>(); names.set(name, (names.get(name) ?? 0) + 1); partCounts.set(id, names); }
            if (detached.some(item => !stagedIds.has(item.id)) || detachedEdges.some(item => !stagedEdges.has(item.id)) || stagedParts.length !== expectedParts.length || expectedParts.some(([id, name]) => partCounts.get(id)?.get(name) !== 1) || stage.scene.querySelector('[data-workflow-culling-proxy], [data-workflow-culling-edge-proxy]')) throw new Error('Culling export stage is missing graph content.');
            for (const part of stagedParts) { delete part.dataset.workflowCullingExportEdge; delete part.dataset.workflowCullingExportPart; }
            result = await captureWorkflowSceneWithScaleFactory(stage.scene, captureOptions);
          } catch (error) {
            exportStageCleanups.push(() => stage.dispose());
            throw error;
          }
          exportStageCleanups.push(() => stage.dispose()); return result;
        }, exportSignal);
        if (guarded.status !== 'captured') throw new Error(`Culling export ${guarded.status}; retry when the full scene is available.`);
        captured = guarded.value;
      } else {
        if (hasWorkflowOpenShadow(scene)) throw new Error('Cannot capture open shadow content without a custom renderer serializer.');
        captured = await captureWorkflowSceneWithScaleFactory(scene, captureOptions);
      }
      if (destroyed || graphRevision !== exportGraphRevision) throw new Error('Graph changed while capturing the workflow export.');
      return await exportWorkflowPng({ nodes: pngNodes, edges: [], theme: { background: exportBackground, nodeFill: '', nodeBorder: '', nodeText: '', edge: '', font: '' }, ...captured }, { ...exportOptions, signal: exportSignal, rasterize: exportOptions.rasterize ?? createBrowserPngRasterizer(doc) });
      } catch (error) { exportFailed = true; exportFailure = error; if (!exportSignal.aborted) controller.abort(error); throw error; }
      finally {
        pendingExportControllers.delete(controller); externalSignal?.removeEventListener('abort', abortFromHost);
        if ((pendingCustomStage && !pendingCustomStageSettled) || pendingSceneWork.size) {
          const cleanupWhenSafe = async () => {
            if (pendingCustomStage && !pendingCustomStageSettled) await pendingCustomStage.then(() => undefined, () => undefined);
            while (pendingSceneWork.size) await Promise.allSettled([...pendingSceneWork]);
            disposeExportResources();
          };
          void cleanupWhenSafe().catch(error => {
            if (destroyed) { queueMicrotask(() => { throw error; }); return; }
            try { lifecycle.reportError({ code: 'CUSTOM_EXPORT_CLEANUP_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'render' }); } catch (failure) { queueMicrotask(() => { throw failure; }); }
          });
        } else {
          try { disposeExportResources(); } catch (cleanup) { if (exportFailed) throw new AggregateError([exportFailure, cleanup], 'Export and custom snapshot cleanup failed.'); throw cleanup; }
        }
      }
    },
    setJumpsEnabled: (enabled) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (enabled === jumpsEnabled) return;
      jumpsEnabled = enabled; forceJumpDecision = true;
      defaultLayoutController?.cancel();
      renderEdges(); scheduleAutoRelayout();
    },
    setJumpMaxChips: count => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (typeof count !== 'number') throw new TypeError('Invalid jump chip count.');
      if (Object.is(count, jumpMaxChips)) return;
      jumpMaxChips = count; jumpControlsDirty = true; renderEdges();
    },
    setJumpThreshold: distance => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!Number.isFinite(distance) || distance < 0) throw new TypeError('Invalid jump threshold.');
      jumpThreshold = distance; forceJumpDecision = true; renderEdges();
    },
    openPanel: id => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (!detailPanel) return false; if (id !== null) return requestPanelNode(id); detailPanel.select(null); return true; },
    syncPanel: id => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (!detailPanel) return false; const node = id === null ? null : graphState.getNode(id); if (id !== null && !node) return false; panelFollowProposal = undefined; detailPanel.sync(node ?? null); return true; },
    setViewerState: state => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (!state || (state.fullscreenActive !== undefined && typeof state.fullscreenActive !== 'boolean') || (state.layoutPending !== undefined && typeof state.layoutPending !== 'boolean')) throw new TypeError('Invalid viewer state.'); if (state.fullscreenActive !== undefined) { viewerActions!.setFullscreen(state.fullscreenActive); dockIcons?.setFullscreen(state.fullscreenActive); } if (state.layoutPending !== undefined) { const wasPending = layoutPending; hostLayoutPending = state.layoutPending; layoutPending = hostLayoutPending || internalLayoutPending; viewerActions!.setLayoutPending(layoutPending); updateStatus(); if (wasPending && !layoutPending) { jumpDistance = new Set(); renderEdges(); } } },
    setDockIcons: icons => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); dockIcons!.set(icons); },
    setDockRenderer: factory => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); viewerActions!.setDockRenderer(factory); },
    setStatus: state => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (!statusView) throw new Error('Canvas status is not ready.'); const previous = statusState; statusState = { ...state }; try { updateStatus(); } catch (error) { statusState = previous; throw error; } },
    setHelpOpen: open => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (open && !composition.help.visible) return false; shortcuts!.setOpen(open); return true; },
    setFindOpen: open => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (open && !composition.find.visible) return false; find!.setOpen(open); return true; },
    setFindRenderOption: factory => { if (destroyed) throw new Error('Workflow canvas has been destroyed.'); if (factory !== null && typeof factory !== 'function') throw new TypeError('Invalid find option renderer.'); const before = findRenderOption; const attempt = ++findRendererRevision; findRenderOption = factory ?? undefined; try { updateFind(); } catch (error) { if (!destroyed && findRendererRevision === attempt) { findRenderOption = before; try { updateFind(); } catch (rollback) { throw new AggregateError([error, rollback], 'Find renderer update and rollback failed.'); } } throw error; } },
    search: (query) => searchCanvasGraphNodes(graphState, query),
    previewNode: (id) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (id !== null && !elements.has(id)) return false;
      const previous = previewed === undefined ? undefined : elements.get(previewed);
      if (previous) {
        delete previous.dataset.previewed;
        const saved = nodePreviewShadow.get(previous);
        const owned = !!saved && previous.style.getPropertyValue('box-shadow') === saved.applied && previous.style.getPropertyPriority('box-shadow') === saved.appliedPriority;
        const selected = !!nodes.get(previewed!)?.selected;
        if (owned && !selected) {
          previous.style.removeProperty('box-shadow'); if (saved.base) previous.style.setProperty('box-shadow', saved.base, saved.priority);
        }
        if (!owned || !selected) nodePreviewShadow.delete(previous);
      }
      previewed = id ?? undefined;
      const current = id === null ? undefined : elements.get(id);
      if (current) {
        current.dataset.previewed = 'true';
        if (id !== null && !nodes.get(id)?.selected) {
          const base = current.style.getPropertyValue('box-shadow'); const priority = current.style.getPropertyPriority('box-shadow');
          current.style.boxShadow = '0 0 0 2px var(--bh-color-border-focus)';
          nodePreviewShadow.set(current, { base, priority, applied: current.style.getPropertyValue('box-shadow'), appliedPriority: current.style.getPropertyPriority('box-shadow') });
        }
      }
      renderTrace();
      return true;
    },
    focusNode: (id, focusOptions) => focusNodeImpl(id, focusOptions),
    trace: (id, options) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (!drawnNodeIds.has(id)) return null;
      const generation = traceRenderGeneration; const revision = graphRevision;
      const requested = snapshotTraceOptions(options === undefined ? lastTraceOptions : options);
      if (destroyed || generation !== traceRenderGeneration || revision !== graphRevision || !drawnNodeIds.has(id)) return null;
      activeTrace = { id, options: requested };
      if (requested.depth !== 'all') finiteTraceDepth = Math.max(1, requested.depth);
      return renderTrace() ?? null;
    },
    clearTrace: () => { explicitTraceClearGeneration++; activeTrace = undefined; renderTrace(); },
    addEdgeControlPoint: (id, point, index) => { if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) throw new TypeError('Control point must be finite.'); const edge = graphState.getEdge(id); if (!edge || edge.editable !== true) return 'cancelled'; const points = [...(edge.controlPoints ?? [])]; const at = index ?? points.length; if (!Number.isInteger(at) || at < 0 || at > points.length) throw new RangeError('Invalid control point index.'); points.splice(at, 0, { ...point }); return commitEdgePoints(id, points); },
    removeEdgeControlPoint: (id, index) => { const edge = graphState.getEdge(id); if (!edge || edge.editable !== true || !Number.isInteger(index) || index < 0 || index >= (edge.controlPoints?.length ?? 0)) return 'cancelled'; return commitEdgePoints(id, edge.controlPoints!.filter((_, item) => item !== index)); },
    alignSelected: (mode) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      const chosen = visibleNodes.filter((node) => node.selected && node.draggable !== false);
      const ids = new Set(chosen.map((node) => node.id));
      // Cached ancestry is safe only for the current canonical graph: opaque
      // host records and inherited parent getters keep the original read order.
      const cacheParents = graphHasSafeSnapshots && graphStateRevision !== undefined && graphState.getRevision?.() === graphStateRevision && !Object.getOwnPropertyDescriptor(Object.prototype, 'parentId');
      const ancestorSelected = new Map<string, boolean>();
      const hasSelectedAncestor = (start: string | undefined) => {
        let parent = start;
        if (!cacheParents) { while (parent) { if (ids.has(parent)) return true; parent = nodes.get(parent)?.parentId; } return false; }
        const path: string[] = [];
        while (parent && !ids.has(parent) && !ancestorSelected.has(parent)) { path.push(parent); parent = nodes.get(parent)?.parentId; }
        const found = !!parent && (ids.has(parent) || ancestorSelected.get(parent) === true);
        for (const id of path) ancestorSelected.set(id, found);
        return found;
      };
      const roots = chosen.filter((node) => !hasSelectedAncestor(node.parentId));
      if (roots.length < 2) return 'cancelled';
      refreshPreviewPositions();
      const rects = roots.flatMap((node) => { const rect = absoluteRects.get(node.id); return rect ? [{ id: node.id, ...rect }] : []; });
      const requests = alignWorkflowRects(rects, mode);
      const changes = changesForAbsoluteRects(requests).flatMap((change): GraphChange<WorkflowCanvasNode>[] => {
        if (change.type !== 'update') return [change];
        const node = nodes.get(change.id); const rect = absoluteRects.get(change.id); const patch = { ...change.patch };
        if (node?.width === undefined && patch.width === rect?.width) delete patch.width;
        if (node?.height === undefined && patch.height === rect?.height) delete patch.height;
        return Object.keys(patch).length ? [{ ...change, patch }] : [];
      });
      if (!changes.length) return 'cancelled';
      let proposed = false; const off = graphState.subscribeProposals((event) => { if (event.collection === 'nodes') proposed = true; });
      try { graphState.proposeChanges({ nodes: changes }); } finally { off(); }
      return nodeChangesCommitted(changes) ? 'committed' : proposed ? 'proposed' : 'cancelled';
    },
    on: (type: 'panelInset' | 'layoutApplied' | 'command' | 'change' | 'selectionChange' | 'selectionChangeNodes' | 'selectionChangeEdges' | 'selectionGesture' | 'selectionContextMenu' | 'move' | 'resize' | 'groupToggle' | 'edgeGeometry' | 'viewportChange' | 'viewport' | 'connection' | WorkflowLifecycleHookEvent<WorkflowCanvasNode, WorkflowCanvas>['type'] | WorkflowNodeDragEventType | WorkflowCanvasPointerEventType, listener: ((width: number) => void) | ((event: WorkflowCanvasLayoutApplied) => void) | ((command: WorkflowCanvasCommand) => void) | ((graph: WorkflowCanvasGraph) => void) | ((nodeId: string | null) => void) | ((nodes: WorkflowCanvasNode[]) => void) | ((edges: WorkflowCanvasEdge[]) => void) | ((event: WorkflowSelectionGestureEvent<WorkflowCanvasNode, WorkflowCanvasEdge>) => void) | ((event: WorkflowSelectionContextMenuEvent) => void) | ((event: WorkflowMoveEvent) => void) | ((event: WorkflowLifecycleHookEvent<WorkflowCanvasNode, WorkflowCanvas>) => void) | ((event: WorkflowNodeDragEvent) => void) | ((event: WorkflowResizeEvent) => void) | ((event: WorkflowGroupToggleEvent) => void) | ((event: WorkflowEdgeGeometryEvent) => void) | ((viewport: WorkflowViewport) => void) | ((event: WorkflowConnectionSessionEvent) => void) | ((event: ViewportEvent) => void) | ((event: WorkflowCanvasPointerEvent<WorkflowCanvasNode, WorkflowCanvasEdge>) => void)) => {
      if (destroyed) throw new Error('Workflow canvas has been destroyed.');
      if (/^(node|edge|pane|miniMap|miniMapNode)(Click|DoubleClick|ContextMenu|MouseEnter|MouseMove|MouseLeave|Scroll)$/.test(type)) {
        const fn = listener as (event: WorkflowCanvasPointerEvent<WorkflowCanvasNode, WorkflowCanvasEdge>) => void;
        const pointerType = type as WorkflowCanvasPointerEventType;
        const isMinimap = pointerType.startsWith('miniMapNode');
        if (isMinimap) minimapEventListeners.set(pointerType, (minimapEventListeners.get(pointerType) ?? 0) + 1);
        const unsubscribe = interactionEvents.subscribe(event => { if (event.type === type) fn(event); });
        let subscribed = true;
        return () => { if (!subscribed) return; subscribed = false; unsubscribe(); if (isMinimap) { const count = (minimapEventListeners.get(pointerType) ?? 1) - 1; if (count) minimapEventListeners.set(pointerType, count); else minimapEventListeners.delete(pointerType); } };
      }
      if (type === 'init' || type === 'nodesInitialized' || type === 'updateNodeInternals' || type === 'error') return lifecycleHooks.subscribe(event => { if (event.type === type) (listener as (event: WorkflowLifecycleHookEvent<WorkflowCanvasNode, WorkflowCanvas>) => void)(event); });
      if (type === 'viewport') return viewportController.subscribe(listener as (event: ViewportEvent) => void);
      if (type === 'selectionContextMenu') { const fn = listener as (event: WorkflowSelectionContextMenuEvent) => void; selectionContextListeners.add(fn); return () => { selectionContextListeners.delete(fn); }; }
      if (type === 'selectionGesture') return selectionGestures.subscribe(listener as (event: WorkflowSelectionGestureEvent<WorkflowCanvasNode, WorkflowCanvasEdge>) => void);
      if (type === 'connection') {
        const connectionListener = listener as (event: WorkflowConnectionSessionEvent) => void;
        const wasEmpty = connectionListeners.size === 0;
        connectionListeners.add(connectionListener);
        if (wasEmpty && reconnectPresentation === 'vue-flow') renderEdges();
        return () => {
          if (!connectionListeners.delete(connectionListener) || destroyed || reconnectPresentation !== 'vue-flow' || connectionListeners.size) return;
          try { if (connectionSession.getState()?.reconnect) cancelActiveConnection(); }
          finally { if (!destroyed) renderEdges(); }
        };
      }
      if (type === 'nodeDragStart' || type === 'nodeDrag' || type === 'nodeDragStop') { const fn = listener as (event: WorkflowNodeDragEvent) => void; let listeners = nodeDragListeners.get(type); if (!listeners) { listeners = new Set(); nodeDragListeners.set(type, listeners); } listeners.add(fn); return () => { listeners!.delete(fn); }; }
      if (type === 'move') { const fn = listener as (event: WorkflowMoveEvent) => void; moveListeners.add(fn); return () => { moveListeners.delete(fn); }; }
      if (type === 'edgeGeometry') { const fn = listener as (event: WorkflowEdgeGeometryEvent) => void; edgeGeometryListeners.add(fn); return () => { edgeGeometryListeners.delete(fn); }; }
      if (type === 'panelInset') { const fn = listener as (width: number) => void; panelInsetListeners.add(fn); return () => { panelInsetListeners.delete(fn); }; }
      if (type === 'layoutApplied') { const fn = listener as (event: WorkflowCanvasLayoutApplied) => void; layoutAppliedListeners.add(fn); return () => { layoutAppliedListeners.delete(fn); }; }
      if (type === 'command') { const fn = listener as (command: WorkflowCanvasCommand) => void; commandListeners.add(fn); return () => { commandListeners.delete(fn); }; }
      if (type === 'groupToggle') { const fn = listener as (event: WorkflowGroupToggleEvent) => void; groupToggleListeners.add(fn); return () => { groupToggleListeners.delete(fn); }; }
      if (type === 'resize') { const fn = listener as (event: WorkflowResizeEvent) => void; resizeListeners.add(fn); return () => { resizeListeners.delete(fn); }; }
      if (type === 'selectionChangeEdges') { const fn = listener as (edges: WorkflowCanvasEdge[]) => void; selectionEdgesListeners.add(fn); return () => { selectionEdgesListeners.delete(fn); }; }
      if (type === 'selectionChangeNodes') {
        const fn = listener as (nodes: WorkflowCanvasNode[]) => void; selectionNodesListeners.add(fn); return () => { selectionNodesListeners.delete(fn); };
      }
      if (type === 'selectionChange') {
        const selectionListener = listener as (nodeId: string | null) => void;
        selectionListeners.add(selectionListener);
        return () => { selectionListeners.delete(selectionListener); };
      }
      if (type === 'viewportChange') {
        const viewportListener = listener as (viewport: WorkflowViewport) => void;
        viewportListeners.add(viewportListener);
        return () => { viewportListeners.delete(viewportListener); };
      }
      const graphListener = listener as (graph: WorkflowCanvasGraph) => void;
      return graphState.subscribe((snapshot) => snapshot, (snapshot) => graphListener(copyGraph(snapshot as unknown as WorkflowCanvasGraph)));
    },
    destroy: () => {
      if (destroyed) return;
      destroyed = true;
      unregisterWorkflowEdgeResolver(root);
      for (const element of elements.values()) unregisterWorkflowNodeWrapper(element);
      for (const hit of edgeHitPaths.values()) unregisterWorkflowEdgeHit(hit);
      canvasListenerScopeAlive = false;
      let failure: unknown; let failed = false;
      const clean = (action: () => void) => { try { action(); } catch (error) { if (!failed) { failure = error; failed = true; } } };
      clean(cancelPendingNavigation);
      clean(() => pendingPaneCleanup?.()); clean(() => pendingPaneEdgeCleanup?.());
      clean(() => canvasListenerController.abort());
      root.removeEventListener('pointerdown', cancelLayoutPreviewInput, true); root.removeEventListener('keydown', cancelLayoutPreviewInput, true);
      routeCache.clear();
      for (const cancel of [...pendingExportFrames]) cancel(new Error('Workflow canvas has been destroyed.'));
      for (const controller of [...pendingExportControllers]) controller.abort(new Error('Workflow canvas has been destroyed.'));
      cancelAsyncFit();
      for (const [id, element] of elements) clean(() => syncNodeHostAttributes(id, element));
      nodeHostAttributes.clear(); nodeHostListeners.clear();
      for (const [id, group] of edgeGroups) clean(() => syncHostAttributes('edge', id, group));
      edgeHostAttributes.clear(); edgeHostListeners.clear();
      clean(() => stopCullingInvalidation?.()); clean(() => { if (cullingFrame !== undefined) doc.defaultView?.cancelAnimationFrame(cullingFrame); cullingFrame = undefined; culledElements.destroy(); culledEdges.destroy(); });
      clean(() => endLayoutPreview(true));
      clean(() => debugObserver?.destroy()); clean(() => stopEarlyDebug?.());
      clean(clearJumpFlash); clean(() => doc.removeEventListener('keydown', jumpBackKey, true)); clean(() => root.removeEventListener('pointerenter', jumpPointerEnter)); clean(() => root.removeEventListener('pointerleave', jumpPointerLeave));
      clean(() => fullscreenAdapter?.destroy()); clean(() => defaultLayoutController?.dispose()); clean(() => pendingDefaultLayoutVerification?.abort()); clean(() => { const view = doc.defaultView; if (wheelTimer !== undefined) view?.clearTimeout(wheelTimer); wheelTimer = undefined; wheelSession = undefined; for (const [url, timer] of pendingDownloads) { view?.clearTimeout(timer); view?.URL.revokeObjectURL(url); } pendingDownloads.clear(); }); clean(() => selectionGestures.destroy()); clean(() => interactionEvents.destroy()); clean(() => interaction.destroy()); clean(() => viewportTransition.destroy()); clean(() => viewportController.destroy()); clean(() => keymap?.destroy());
      for (const observer of [...geometryObservers]) clean(() => observer.destroy());
      for (const observer of [...connectionObservers]) clean(() => observer.destroy());
      clean(() => lifecycleHooks.dispose()); clean(() => lifecycle.dispose()); clean(() => stopRendererRegistry?.());
      for (const custom of customNodes.values()) clean(() => { releaseRendererLease(handleLeases.get(custom.handle)); custom.handle.dispose(); });
      for (const id of [...resizeSlots.keys()]) clean(() => disposeResizeSlots(id));
      for (const card of builtCards.values()) clean(() => card.handle.dispose());
    for (const header of groupHeaders.values()) clean(() => header.destroy()); groupHeaders.clear();
      builtCards.clear();
      for (const custom of customEdges.values()) clean(() => { releaseRendererLease(handleLeases.get(custom.handle)); custom.handle.dispose(); });
      for (const custom of customEdgeLabels.values()) clean(() => { releaseRendererLease(handleLeases.get(custom.handle)); custom.handle.dispose(); });
      for (const handles of mountedHandles.values()) for (const item of handles.values()) clean(() => { if(item.renderer) releaseRendererLease(handleLeases.get(item.renderer)); item.renderer?.dispose(); });
      mountedHandles.clear();
      motionPreferenceListeners.clear(); customNodes.clear(); customEdges.clear(); selectionContextListeners.clear(); selectionListeners.clear(); selectionNodesListeners.clear(); selectionEdgesListeners.clear(); routeListeners.clear(); geometryListeners.clear(); pendingRoutes.length = 0; moveListeners.clear(); nodeDragListeners.clear(); resizeListeners.clear(); groupToggleListeners.clear(); commandListeners.clear(); layoutAppliedListeners.clear(); panelInsetListeners.clear(); edgeGeometryListeners.clear(); pendingGroupRequest = undefined; viewportListeners.clear(); connectionListeners.clear();
      clean(() => { if (resizePointer && root.hasPointerCapture?.(resizePointer.id)) root.releasePointerCapture(resizePointer.id); resizePointer = undefined; resizeSession.dispose(); });
      stopSelectionPan(); box?.element.remove(); box = undefined;
      if (edgeEdit) { const pointer = edgeEdit.pointerId; edgeEdit = undefined; clean(() => { if (root.hasPointerCapture?.(pointer)) root.releasePointerCapture(pointer); }); }
      clean(stopMovePan); clean(stopConnectionPan); clean(() => { if (connectionPointer !== undefined && root.hasPointerCapture?.(connectionPointer)) root.releasePointerCapture(connectionPointer); }); releaseConnectionPointer();
      clean(detachPendingDragListeners); pendingLockedPanPointers.clear(); pendingLockedPanMoves.length = 0; clean(detachLockedPanListeners);
      for (const [id, target] of lockedPanCaptures) clean(() => { if (target.hasPointerCapture?.(id)) target.releasePointerCapture(id); }); lockedPanCaptures.clear();
      clean(() => doc.defaultView?.removeEventListener('blur', cancelOnWindowBlur)); clean(() => root.removeEventListener('keydown', gestureKeyDown, true)); clean(() => root.removeEventListener('keyup', gestureKeyUp, true)); clean(() => root.removeEventListener('focusout', gestureFocusOut)); gestureKeys.reset();
      clean(cancelConnectionPreviewFrame); clean(disposeConnectionLine); clean(() => { sourceTouchCleanup?.(); connectionSession.dispose(); });
      clean(cancelRoute); clean(stopSelectionOverlayPending); clean(stopSelectionOverlayProposal); clean(() => root.removeEventListener('pointerdown', invalidatePendingSelectionOverlayInput, true)); clean(() => root.removeEventListener('keydown', invalidatePendingSelectionOverlayInput, true)); clean(stopGraphSync); clean(stopAutoRelayout); clean(() => stopSourceSelectionIndex?.()); clean(() => graphState.destroy()); clean(() => observer?.disconnect()); clean(() => resizeSizingObserver?.disconnect()); clean(cleanupResizeMedia); clean(() => overflowObserver?.disconnect()); clean(cleanupOverflowMeasurement); clean(cleanupLabelObservation); clean(cleanupFontShapeObservation);
      for (const value of jumpControls.values()) clean(() => value.controls.destroy());
      jumpControls.clear(); jumpHistory.clear(); clean(() => minimap?.destroy()); clean(() => legend?.destroy()); clean(() => find?.destroy()); clean(() => traceControl?.destroy()); clean(() => shortcuts?.destroy()); clean(() => zoomMenu?.destroy()); clean(() => dockIcons?.destroy()); clean(() => viewerActions?.destroy()); clean(() => detailPanel?.destroy()); clean(() => statusView?.destroy()); clean(() => background.destroy()); for (const overlay of [...hostOverlays]) clean(() => overlay.destroy()); hostOverlays.clear(); clean(() => { controlOcclusion.cancelAllPointers(); controlOcclusion.destroy(); }); clean(() => controlsOverlay.destroy()); clean(destroyMotionContext); clean(() => { if (panelSurface) panelSurface.destroy(); else root.remove(); });
      if (failed) throw failure;
    },
  };
  const lifecycleHooks = createWorkflowLifecycleEvents({ lifecycle, instance: canvasApi, getNodes: () => graphState.getSnapshot().nodes });
  if (debugOptions) {
    debugObserver = createWorkflowDebugObserver(canvasApi, debugOptions.sink, debugOptions);
    stopEarlyDebug?.();
    if (debugOptions.enabled) debugObserver.setEnabled(true);
  }

  if (options.viewerActions?.exportButton !== undefined && typeof options.viewerActions.exportButton !== 'boolean') throw new TypeError('Invalid export button option.');
  if (options.viewerActions?.onExportReport !== undefined && typeof options.viewerActions.onExportReport !== 'function') throw new TypeError('Invalid export report callback.');
  if (!options.viewerActions?.fullscreen) {
    fullscreenAdapter = createWorkflowFullscreen({ root, target: options.viewerActions?.fullscreenTarget ?? panelSurface?.wrapper,
      onChange: active => { viewerActions?.setFullscreen(active); dockIcons?.setFullscreen(active); },
      refit: async signal => { fullscreenFitSignal = signal; try { await fitViewAsync({ signal }); } finally { if (fullscreenFitSignal === signal) fullscreenFitSignal = undefined; } },
      onError: error => { if (destroyed) return; if (options.viewerActions?.onError) options.viewerActions.onError(error, 'fullscreen'); else lifecycle.reportError({ code: 'VIEWER_ACTION_FAILED', message: "Viewer action 'fullscreen' failed.", stage: 'interaction' }); },
    });
  }
  const downloadView = doc.defaultView;
  const canDownloadPng = !!downloadView && typeof downloadView.URL.createObjectURL === 'function' && typeof downloadView.URL.revokeObjectURL === 'function' && 'download' in doc.createElement('a');
  const dockExportOptions = (): WorkflowCanvasPngOptions => {
    const settings = options.viewerActions?.exportOptions ?? {}; const report = options.viewerActions?.onExportReport;
    if (!report) return settings;
    return { ...settings, onReport: value => {
      let failure: unknown; let failed = false;
      try { settings.onReport?.(value); } catch (error) { failure = error; failed = true; }
      try { report(value); } catch (error) { if (failed) throw new AggregateError([failure, error], 'Export report callbacks failed.'); throw error; }
      if (failed) throw failure;
    } };
  };
  const downloadPng = async () => {
    const blob = await canvasApi.exportPng(dockExportOptions()); if (destroyed) return;
    const url = downloadView!.URL.createObjectURL(blob); let scheduled = false;
    try {
      const link = doc.createElement('a'); link.href = url; link.download = 'workflow.png'; link.hidden = true; doc.body.append(link);
      try { link.click(); } finally { link.remove(); }
      const timer = downloadView!.setTimeout(() => { pendingDownloads.delete(url); downloadView!.URL.revokeObjectURL(url); }, 0);
      pendingDownloads.set(url, timer); scheduled = true;
    } finally { if (!scheduled) downloadView!.URL.revokeObjectURL(url); }
  };
  const visibleTopology = (snapshot: WorkflowCanvasGraph) => {
      const geometry = snapshot.nodes.map(node => ({ ...node, origin: node.origin ?? defaultNodeOrigin, width: node.width ?? node.initialWidth ?? 240, height: node.height ?? node.initialHeight ?? 48, ...(node.hidden && node.group ? { group: { ...node.group, expanded: false } } : {}) }));
      const visible = resolveWorkflowHierarchy(geometry, snapshot.edges.map(effectiveEdge), hierarchyOptions);
      const nodes = visible.visibleNodes.filter(node => !node.hidden);
      const ids = new Set(nodes.map(node => node.id));
      return { nodes, edges: visible.visibleEdges.filter(edge => !edge.hidden && ids.has(edge.source) && ids.has(edge.target)) };
    };
  let activeAutomaticLayout = false;
  let defaultAppliedAdapter: string | undefined;
  let verifyDefaultLayoutAfterCommit: ((signal: AbortSignal) => Promise<void>) | undefined;
  if (!options.viewerActions?.relayout) {
    type LayoutSizeLease = { before: WorkflowCanvasGraph; signal: AbortSignal; policy: number; sizes: Map<string, { width: number; height: number }>; measured: { id: string; element: HTMLElement; width: number; height: number }[]; headers: Map<string, { header: HTMLElement; frame: HTMLElement; top: number; height: number; border: number }>; checkHeaders: boolean; initialLease?: WorkflowCanvasGroupFlipMeasurement; releaseInitial?: () => void; initialAnchors?: ReadonlyMap<string, Readonly<Point>> };
    let layoutSizeLease: LayoutSizeLease | undefined;
    const headerIsUntransformed = (header: HTMLElement) => {
      const style = doc.defaultView!.getComputedStyle(header);
      return [style.transform, style.translate, style.rotate, style.scale].every(value => !value || value === 'none') && (!style.zoom || style.zoom === '1' || style.zoom === 'normal');
    };
    const captureLayoutSizes = (input: WorkflowCanvasGraph, signal: AbortSignal): LayoutSizeLease => {
      const sizes = new Map<string, { width: number; height: number }>();
      const measured: LayoutSizeLease['measured'] = [];
      const headers: LayoutSizeLease['headers'] = new Map();
      const blockedHeaders = new Set<string>();
      const parentsWithChildren = new Set<string>();
      for (const node of input.nodes) if (node.parentId && !node.hidden) { parentsWithChildren.add(node.parentId); if (node.extent !== undefined) blockedHeaders.add(node.parentId); }
      for (const node of input.nodes) {
        const element = elements.get(node.id);
        const header = groupHeaders.get(node.id)?.header;
        if (node.group?.expanded && parentsWithChildren.has(node.id) && !blockedHeaders.has(node.id) && element && header?.offsetParent === element) {
          if (headerIsUntransformed(header) && header.offsetHeight > 0) headers.set(node.id, { header, frame: element, top: header.offsetTop, height: header.offsetHeight, border: element.clientTop });
        }
        if (element) {
          const actual = resizeAxisMeasure(element);
          if (actual.rendered && actual.width > 0 && actual.height > 0 && Number.isFinite(actual.width) && Number.isFinite(actual.height)) {
            sizes.set(node.id, { width: actual.width, height: actual.height });
            measured.push({ id: node.id, element, width: actual.width, height: actual.height });
            continue;
          }
        }
        sizes.set(node.id, { width: node.width ?? 240, height: node.height ?? 48 });
      }
      return { before: input, signal, policy: nodeGeometryPolicyVersion, sizes, measured, headers, checkHeaders: false };
    };
    let flatLease: { signal: AbortSignal; policy: number; before: WorkflowCanvasGraph; after: readonly { id: string; position: { x: number; y: number }; width?: number; height?: number }[]; sizes: readonly { id: string; element: HTMLElement; width: number; height: number }[]; width: (this: HTMLElement) => number; height: (this: HTMLElement) => number; header?: { check(): boolean; postCheck?(): boolean; verifyBorderBoxes?(signal: AbortSignal): Promise<boolean>; borderBoxes?: { sizes: Map<Element, { width: number; height: number }>; header: Element } } } | undefined;
    const observeLayoutBorderBoxes = (targets: readonly HTMLElement[], signal: AbortSignal) => {
      const view = doc.defaultView;
      if (!view?.ResizeObserver || doc.visibilityState === 'hidden' || signal.aborted || targets.some(target => target.getClientRects().length !== 1)) return;
      return new Promise<Map<Element, { width: number; height: number }> | undefined>((resolve, reject) => {
        const sizes = new Map<Element, { width: number; height: number }>();
        let timer: number;
        const cleanup = () => {
          observer.disconnect();
          view.clearTimeout(timer);
          signal.removeEventListener('abort', cancel);
        };
        const cancel = () => { cleanup(); resolve(undefined); };
        const observer = new view.ResizeObserver(entries => {
          for (const entry of entries) {
            const box = entry.borderBoxSize?.[0];
            if (entry.borderBoxSize?.length !== 1 || !box || ![box.inlineSize, box.blockSize].every(value => Number.isFinite(value) && value > 0)) { cancel(); return; }
            if (view.getComputedStyle(entry.target).writingMode !== 'horizontal-tb') { cancel(); return; }
            sizes.set(entry.target, { width: box.inlineSize, height: box.blockSize });
          }
          if (sizes.size !== targets.length) return;
          cleanup();
          resolve(sizes);
        });
        // A browser may stop delivering observations if rendering is suspended.
        timer = view.setTimeout(cancel, 250);
        signal.addEventListener('abort', cancel, { once: true });
        try {
          for (const target of targets) observer.observe(target, { box: 'border-box' });
        } catch (error) {
          cleanup();
          reject(error);
        }
      });
    };
    const fitFlatExtent = async (input: WorkflowCanvasGraph, context: { signal: AbortSignal; direction: 'down' | 'right' }, result: readonly { id: string; position: { x: number; y: number }; width?: number; height?: number }[], targetGroup?: string, wholeInput?: WorkflowCanvasGraph, wholeValidated = false, saveLease?: (lease: NonNullable<typeof flatLease>) => void, fixedIds?: ReadonlySet<string>) => {
      if (input.nodes.some(node => node.group)) {
        if (context.signal.aborted || nodeExtent || input.nodes.length !== result.length) return result;
        const certifiedInput = wholeValidated || !!graphState.canSkipSnapshotRead?.(); const inputRevision = readLayoutRevision();
        const childrenByParent = new Map<string, WorkflowCanvasNode[]>();
        for (const node of input.nodes) if (node.parentId) { const siblings = childrenByParent.get(node.parentId) ?? []; siblings.push(node); childrenByParent.set(node.parentId, siblings); }
        const candidates = input.nodes.filter(node => node.group?.expanded && !node.hidden && childrenByParent.get(node.id)?.some(child => child.extent === 'parent' || Array.isArray(child.extent)));
        const parent = targetGroup === undefined ? (candidates.length === 1 ? candidates[0] : undefined) : candidates.find(node => node.id === targetGroup);
        if (!parent || Array.isArray(parent.extent)) return result;
        const children = childrenByParent.get(parent.id) ?? [];
        if (!children.length || children.some(node => node.hidden || node.group || (node.extent !== 'parent' && !Array.isArray(node.extent)))) return result;
        const view = doc.defaultView; const header = groupHeaders.get(parent.id); const frame = elements.get(parent.id);
        if (!view || !header || !frame || header.header.parentElement !== frame) return result;
        const width = Object.getOwnPropertyDescriptor(view.HTMLElement.prototype, 'offsetWidth')?.get;
        const height = Object.getOwnPropertyDescriptor(view.HTMLElement.prototype, 'offsetHeight')?.get;
        if (!width || !height) return result;
        const style = (element: HTMLElement) => { const value = view.getComputedStyle(element); return [value.transform, value.translate, value.rotate, value.scale, value.zoom].join('|'); };
        const plainStyle = 'none|none|none|none|1'; const headerStyle = style(header.header);
        if (headerStyle !== plainStyle || style(frame) !== plainStyle) return result;
        const policy = nodeGeometryPolicyVersion; const positions = new Map(result.map(item => [item.id, item]));
        const parentItem = positions.get(parent.id); if (!parentItem) return result;
        const sizes: { id: string; element: HTMLElement; width: number; height: number; visualWidth: number; visualHeight: number; pixelWidth: number; pixelHeight: number }[] = [];
        for (const node of [parent, ...children]) {
          const element = elements.get(node.id); const item = positions.get(node.id);
          if (!element || !item || style(element) !== plainStyle || Object.hasOwn(element, 'offsetWidth') || Object.hasOwn(element, 'offsetHeight')) return result;
          for (let prototype = Object.getPrototypeOf(element); prototype && prototype !== view.HTMLElement.prototype; prototype = Object.getPrototypeOf(prototype)) if (Object.hasOwn(prototype, 'offsetWidth') || Object.hasOwn(prototype, 'offsetHeight')) return result;
          const w = width.call(element); const h = height.call(element);
          const visual = view.Element.prototype.getBoundingClientRect.call(element); const vw = visual.width / viewport.zoom; const vh = visual.height / viewport.zoom;
          if (!w || !h || !(vw > 0) || !(vh > 0) || (item.width !== undefined && item.width !== w && item.width !== vw) || (item.height !== undefined && item.height !== h && item.height !== vh)) return result;
          sizes.push({ id: node.id, element, width: w, height: h, visualWidth: vw, visualHeight: vh, pixelWidth: visual.width, pixelHeight: visual.height });
        }
        const bySize = new Map(sizes.map(item => [item.id, item]));
        const topGetter = Object.getOwnPropertyDescriptor(view.HTMLElement.prototype, 'offsetTop')?.get;
        const parentGetter = Object.getOwnPropertyDescriptor(view.HTMLElement.prototype, 'offsetParent')?.get;
        const clientKeys = ['clientTop', 'clientLeft', 'clientWidth', 'clientHeight'] as const;
        const clientGetters = clientKeys.map(key => Object.getOwnPropertyDescriptor(view.Element.prototype, key)?.get);
        if (!topGetter || !parentGetter || clientGetters.some(getter => !getter)) return result;
        const usesNative = (element: Element, owner: object, keys: readonly string[]) => {
          let prototype: object | null = element;
          while (prototype && prototype !== owner) { if (keys.some(key => Object.hasOwn(prototype!, key))) return false; prototype = Object.getPrototypeOf(prototype); }
          return prototype === owner;
        };
        const rectGetter = view.Element.prototype.getBoundingClientRect;
        const headerHeight = height.call(header.header); const headerTop = topGetter.call(header.header);
        const visualBottomPixels = rectGetter.call(header.header).bottom - rectGetter.call(frame).top;
        const visualBottom = visualBottomPixels / viewport.zoom;
        const [borderTop, borderLeft, clientWidth, clientHeight] = clientGetters.map(getter => getter!.call(frame));
        const fractional = sizes.some(item => item.pixelWidth !== item.width * viewport.zoom || item.pixelHeight !== item.height * viewport.zoom) || visualBottomPixels !== (headerTop + borderTop! + headerHeight) * viewport.zoom;
        const zoomPower = Math.round(Math.log2(viewport.zoom));
        const needsLocalSizes = fractional && (2 ** zoomPower !== viewport.zoom || zoomPower < -52 || zoomPower > 52);
        if (!certifiedInput) {
          const actualInput = readLayoutSnapshot();
          if (context.signal.aborted || inputRevision !== readLayoutRevision() || !equivalentSelection(actualInput, wholeInput ?? input) || inputRevision !== readLayoutRevision()) return result;
        }
        const borderStyle = view.getComputedStyle(frame);
        const borderNames = ['borderLeftWidth', 'borderRightWidth', 'borderTopWidth', 'borderBottomWidth'] as const;
        const borders = borderNames.map(name => Number.parseFloat(borderStyle[name]));
        if (fractional && (borders.some(value => !Number.isSafeInteger(value) || value < 0) || borders[0] !== borderLeft || borders[2] !== borderTop || borderLeft! + clientWidth! + borders[1]! > width.call(frame) || borderTop! + clientHeight! + borders[3]! > height.call(frame))) return result;
        const checkLocalLayout = (checkPosition: boolean) => {
          const frameStyle = view.getComputedStyle(frame);
          const headerStyle = view.getComputedStyle(header.header);
          const frameOffsetParent = parentGetter.call(frame);
          const isPlaced = (element: HTMLElement, computed: CSSStyleDeclaration) => !checkPosition || (computed.left === element.style.left && computed.top === element.style.top);
          if (!frameOffsetParent || frameStyle.display !== 'block' || frameStyle.position !== 'absolute' || !isPlaced(frame, frameStyle) || frameStyle.writingMode !== 'horizontal-tb' ||
            headerStyle.position !== 'relative' || headerStyle.writingMode !== 'horizontal-tb' || headerStyle.marginTop !== '0px' || headerStyle.top !== '0px' ||
            frameStyle.paddingTop !== `${headerTop}px` || !['none', 'normal'].includes(view.getComputedStyle(frame, '::before').content)) return false;
          for (let sibling = header.header.previousSibling; sibling; sibling = sibling.previousSibling) {
            if (sibling instanceof view.Element ? view.getComputedStyle(sibling).display !== 'none' : sibling.nodeType === view.Node.TEXT_NODE && sibling.textContent?.trim()) return false;
          }
          return sizes.every(({ element }) => {
            const computed = view.getComputedStyle(element);
            return element.parentElement === frame.parentElement && usesNative(element, view.HTMLElement.prototype, ['offsetParent']) && usesNative(element, view.Element.prototype, ['getBoundingClientRect']) &&
              parentGetter.call(element) === frameOffsetParent && computed.position === 'absolute' && computed.writingMode === 'horizontal-tb' && isPlaced(element, computed) &&
              [computed.marginLeft, computed.marginRight, computed.marginTop, computed.marginBottom].every(value => value === '0px');
          });
        };
        let localSizes: Map<Element, { width: number; height: number }> | undefined;
        let localHeaderHeight: string | undefined;
        if (needsLocalSizes) {
          if (!checkLocalLayout(false)) return result;
          localSizes = await observeLayoutBorderBoxes([header.header, ...sizes.map(item => item.element)], context.signal);
          if (!localSizes || context.signal.aborted || policy !== nodeGeometryPolicyVersion || inputRevision !== readLayoutRevision()) return result;
          const localFrame = localSizes.get(frame)!;
          if (borderLeft! + clientWidth! + borders[1]! !== localFrame.width || borderTop! + clientHeight! + borders[3]! !== localFrame.height) return result;
          localHeaderHeight = view.getComputedStyle(header.header).height;
        }
        const checkVisualBounds = (exactPosition = false) => {
          for (let ancestor: Element | null = frame; ancestor;) {
            if (ancestor !== scene && ancestor instanceof view.HTMLElement && style(ancestor) !== plainStyle) return false;
            const root = ancestor.getRootNode(); ancestor = ancestor.parentElement ?? (root instanceof view.ShadowRoot ? root.host : null);
          }
          if (localSizes) return !frame.scrollLeft && !frame.scrollTop && view.getComputedStyle(header.header).height === localHeaderHeight && checkLocalLayout(exactPosition);
          const frameRect = rectGetter.call(frame); const headerRect = rectGetter.call(header.header); const zoom = viewport.zoom;
          const parentRect = absoluteRects.get(parent.id); if (!parentRect || frame.scrollLeft || frame.scrollTop) return false;
          if (frameRect.width !== width.call(frame) * zoom || frameRect.height !== height.call(frame) * zoom ||
            headerRect.top - frameRect.top !== (headerTop + borderTop!) * zoom || headerRect.bottom - frameRect.top !== (fractional ? visualBottomPixels : (headerTop + borderTop! + headerHeight) * zoom)) return false;
          const probe = doc.createElement('span').style;
          return sizes.every(item => {
            if (item.id === parent.id) return true;
            const rect = absoluteRects.get(item.id); if (!rect || !usesNative(item.element, view.Element.prototype, ['getBoundingClientRect'])) return false;
            const visual = rectGetter.call(item.element);
            const dimensionsMatch = visual.width === (fractional ? item.pixelWidth : item.width * zoom) && visual.height === (fractional ? item.pixelHeight : item.height * zoom);
            if (dimensionsMatch && visual.left - frameRect.left === (rect.x - parentRect.x) * zoom && visual.top - frameRect.top === (rect.y - parentRect.y) * zoom) return true;
            if (fractional) {
              const childStyle = view.getComputedStyle(item.element);
              const frameStyle = view.getComputedStyle(frame);
              const pixelValue = (value: string, expected: number) => /^-?(?:\d+(?:\.\d*)?|\.\d+)px$/.test(value) && Number.parseFloat(value) === expected;
              const noMargin = (style: CSSStyleDeclaration) => [style.marginLeft, style.marginRight, style.marginTop, style.marginBottom].every(value => pixelValue(value, 0));
              const matchesPosition = (element: HTMLElement, computed: CSSStyleDeclaration, name: 'left' | 'top', expected: number) => {
                probe.setProperty(name, `${expected}px`); const canonical = probe.getPropertyValue(name);
                return !!canonical && element.style.getPropertyValue(name) === canonical && (!exactPosition || computed.getPropertyValue(name) === canonical);
              };
              return dimensionsMatch && item.element.parentElement === frame.parentElement && usesNative(item.element, view.HTMLElement.prototype, ['offsetParent']) && usesNative(frame, view.HTMLElement.prototype, ['offsetParent']) && parentGetter.call(item.element) === parentGetter.call(frame) && childStyle.position === 'absolute' && frameStyle.position === 'absolute' && noMargin(childStyle) && noMargin(frameStyle) && matchesPosition(item.element, childStyle, 'left', rect.x) && matchesPosition(item.element, childStyle, 'top', rect.y) && matchesPosition(frame, frameStyle, 'left', parentRect.x) && matchesPosition(frame, frameStyle, 'top', parentRect.y);
            }
            return dimensionsMatch && visual.left - frameRect.left === (rect.x - parentRect.x) * zoom && visual.top - frameRect.top === (rect.y - parentRect.y) * zoom;
          });
        };
        const checkHeader = (exactPosition = false) => (!fractional || borderNames.every((name,index) => Number.parseFloat(view.getComputedStyle(frame)[name]) === borders[index])) && groupHeaders.get(parent.id)?.header === header.header && header.header.parentElement === frame && parentGetter.call(header.header) === frame &&
          view.Element.prototype.getBoundingClientRect === rectGetter && usesNative(header.header, view.Element.prototype, ['getBoundingClientRect']) && usesNative(frame, view.Element.prototype, ['getBoundingClientRect']) && checkVisualBounds(exactPosition) && Object.getOwnPropertyDescriptor(view.HTMLElement.prototype, 'offsetTop')?.get === topGetter && Object.getOwnPropertyDescriptor(view.HTMLElement.prototype, 'offsetParent')?.get === parentGetter && clientKeys.every((key, index) => Object.getOwnPropertyDescriptor(view.Element.prototype, key)?.get === clientGetters[index]) &&
          usesNative(header.header, view.HTMLElement.prototype, ['offsetHeight', 'offsetTop', 'offsetParent']) && usesNative(frame, view.Element.prototype, clientKeys) &&
          height.call(header.header) === headerHeight && topGetter.call(header.header) === headerTop && sizes.every(item => style(item.element) === plainStyle) && clientGetters.every((getter, index) => getter!.call(frame) === [borderTop, borderLeft, clientWidth, clientHeight][index]) && style(header.header) === plainStyle && style(frame) === plainStyle;
        if (!headerHeight || !clientWidth || !clientHeight || !checkHeader()) return result;
        const headerBottom = localSizes ? borderTop! + headerTop + localSizes.get(header.header)!.height : visualBottom;
        const boxes = children.map(node => {
          const item = positions.get(node.id)!; const size = bySize.get(node.id)!; const origin = node.origin ?? defaultNodeOrigin;
          const extent = (node.extent === 'parent' ? [[-Infinity, -Infinity], [Infinity, Infinity]] : node.extent) as readonly [readonly [number, number], readonly [number, number]];
          const local = localSizes?.get(size.element);
          return { x: item.position.x - origin[0] * size.width, y: item.position.y - origin[1] * size.height, width: fractional ? Math.max(size.width, local?.width ?? size.visualWidth) : size.width, height: fractional ? Math.max(size.height, local?.height ?? size.visualHeight) : size.height,
            extent: [[Math.max(borderLeft!, extent[0][0]), Math.max(fractional ? Math.ceil(headerBottom) : headerTop + borderTop! + headerHeight, extent[0][1])], [Math.min(borderLeft! + clientWidth!, extent[1][0]), Math.min(borderTop! + clientHeight!, extent[1][1])]] as const };
        });
        if (context.signal.aborted || policy !== nodeGeometryPolicyVersion || inputRevision !== readLayoutRevision()) return result;
        const hasFixed = children.some(node => fixedIds?.has(node.id));
        const constrainedBoxes = hasFixed ? boxes.map((box, index) => {
          if (!fixedIds?.has(children[index]!.id)) return box;
          if (box.x < box.extent[0][0] || box.y < box.extent[0][1] || box.x + box.width > box.extent[1][0] || box.y + box.height > box.extent[1][1]) return undefined;
          return { ...box, extent: [[box.x, box.y], [box.x + box.width, box.y + box.height]] as const };
        }) : boxes;
        if (!constrainedBoxes.every((box): box is NonNullable<typeof box> => box !== undefined)) return result;
        let placed = hasFixed ? placeFlatColumnInExtents(constrainedBoxes) : translateFlatBoxes(boxes) ?? placeFlatRowInExtents(boxes) ?? placeFlatColumnInExtents(boxes); if (!placed) return result;
        // Integer CSS coordinates are exactly representable by browser layout.
        // Preserve the existing fractional path unless it includes parent extents.
        if (fractional && !localSizes && children.some(node => node.extent === 'parent')) {
          const rounded = placed.map((point, index) => fixedIds?.has(children[index]!.id) ? point : ({ x: Math.ceil(point.x), y: Math.ceil(point.y) }));
          const checked = translateFlatBoxes(boxes.map((box, index) => ({ ...box, ...rounded[index]! })));
          if (!checked || checked.some((point, index) => point.x !== rounded[index]!.x || point.y !== rounded[index]!.y)) return result;
          placed = rounded;
        }
        const indices = new Map(children.map((node, index) => [node.id, index]));
        const next = result.map(item => { const index = indices.get(item.id); if (index === undefined || fixedIds?.has(item.id)) return item; const origin = children[index]!.origin ?? defaultNodeOrigin; return { ...item, position: { x: placed[index]!.x + origin[0] * bySize.get(item.id)!.width, y: placed[index]!.y + origin[1] * bySize.get(item.id)!.height } }; });
        for (const item of next) { const index = indices.get(item.id); if (index === undefined) continue; const origin = children[index]!.origin ?? defaultNodeOrigin; if (item.position.x - origin[0] * bySize.get(item.id)!.width !== placed[index]!.x || item.position.y - origin[1] * bySize.get(item.id)!.height !== placed[index]!.y) return result; }
        if (next.every(item => equivalentSelection(item.position, positions.get(item.id)!.position))) return result;
        const postCheck = () => {
          if (!checkHeader(true)) return false;
          const parentRect = absoluteRects.get(parent.id); if (!parentRect) return false;
          const frameRect = rectGetter.call(frame); const headerBottom = rectGetter.call(header.header).bottom;
          const visualBoxes: { x:number; y:number; width:number; height:number; extent:readonly [readonly [number,number],readonly [number,number]] }[] = [];
          const bound = (base: number, value: number) => {
            const scaled = value * viewport.zoom;
            if (!Number.isFinite(scaled) || (value !== 0 && (Math.abs(scaled) < 2 ** -1022 || scaled / viewport.zoom !== value))) return NaN;
            // TwoSum detects any rounding in the transformed boundary.
            const sum = base + scaled; const b = sum - base;
            const residual = (base - (sum - b)) + (scaled - b);
            return Number.isFinite(sum) && residual === 0 ? sum : NaN;
          };
          for (const [index, child] of children.entries()) {
            const rect = absoluteRects.get(child.id); const element = elements.get(child.id);
            // Recompute with the hierarchy resolver's own operation order, (parent + position) - origin * size:
            // subtracting the parent from the resolved rect is not exact for fractional origins.
            const expected = next.find(item => item.id === child.id)?.position; const childOrigin = child.origin ?? defaultNodeOrigin; const childSize = bySize.get(child.id);
            if (!rect || !element || !expected || !childSize || rect.x !== parentRect.x + expected.x - childOrigin[0] * childSize.width || rect.y !== parentRect.y + expected.y - childOrigin[1] * childSize.height) return false;
            const visual = rectGetter.call(element); const extent = boxes[index]!.extent;
            // The flow-space solver has already checked extents. At non-binary
            // zoom, compare rendered edges directly without projecting them.
            const left = localSizes ? frameRect.left : bound(frameRect.left, extent[0][0]); const right = localSizes ? frameRect.right : bound(frameRect.left, extent[1][0]);
            const top = localSizes ? frameRect.top : bound(frameRect.top, extent[0][1]); const bottom = localSizes ? frameRect.bottom : bound(frameRect.top, extent[1][1]);
            if (![left, right, top, bottom].every(Number.isFinite) || visual.left < left || visual.right > right || visual.top < Math.max(top, headerBottom) || visual.bottom > bottom || visual.left + visual.width !== visual.right || visual.top + visual.height !== visual.bottom) return false;
            visualBoxes.push({ x:visual.left, y:visual.top, width:visual.width, height:visual.height, extent:[[-Infinity,-Infinity],[Infinity,Infinity]] });
          }
          return !!translateFlatBoxes(visualBoxes);
        };
        const checkBorderBoxes = async (signal: AbortSignal) => {
          const expected = localSizes!;
          const actual = await observeLayoutBorderBoxes([header.header, ...sizes.map(item => item.element)], signal);
          if (!actual || !postCheck()) return false;
          for (const [element, size] of expected) {
            const measured = actual.get(element);
            if (!measured || measured.height !== size.height || (element !== header.header && measured.width !== size.width)) return false;
          }
          return true;
        };
        const groupLease: NonNullable<typeof flatLease> = { signal: context.signal, policy, before: wholeInput ?? input, after: next, sizes, width, height, header: { check: checkHeader, postCheck, ...(localSizes ? { verifyBorderBoxes: checkBorderBoxes, borderBoxes: { sizes: localSizes, header: header.header } } : {}) } };
        if (saveLease) saveLease(groupLease); else flatLease = groupLease;
        return next;
      }
      if (context.signal.aborted || !graphState.canSkipSnapshotRead?.() || input.nodes.length !== result.length || input.nodes.some(node => node.parentId || node.hidden || node.group) || (!nodeExtent && !input.nodes.some(node => Array.isArray(node.extent)))) return result;
      const view = doc.defaultView; if (!view) return result;
      const width = Object.getOwnPropertyDescriptor(view.HTMLElement.prototype, 'offsetWidth')?.get;
      const height = Object.getOwnPropertyDescriptor(view.HTMLElement.prototype, 'offsetHeight')?.get;
      if (!width || !height) return result;
      const policy = nodeGeometryPolicyVersion;
      const positions = new Map(result.map(item => [item.id, item]));
      const boxes: { x:number; y:number; width:number; height:number; extent: readonly [readonly [number,number],readonly [number,number]] }[] = [];
      const sizes: { id: string; element: HTMLElement; width: number; height: number }[] = [];
      for (const node of input.nodes) {
        const item = positions.get(node.id), element = elements.get(node.id);
        if (!item || !element || Object.hasOwn(element, 'offsetWidth') || Object.hasOwn(element, 'offsetHeight')) return result;
        for (let prototype = Object.getPrototypeOf(element); prototype && prototype !== view.HTMLElement.prototype; prototype = Object.getPrototypeOf(prototype)) if (Object.hasOwn(prototype, 'offsetWidth') || Object.hasOwn(prototype, 'offsetHeight')) return result;
        const w = width.call(element), h = height.call(element);
        if (!w || !h || (item.width !== undefined && item.width !== w) || (item.height !== undefined && item.height !== h)) return result;
        sizes.push({ id: node.id, element, width: w, height: h });
        const origin = node.origin ?? defaultNodeOrigin;
        const extent: readonly [readonly [number, number], readonly [number, number]] = Array.isArray(node.extent) ? node.extent as unknown as readonly [readonly [number, number], readonly [number, number]] : nodeExtent ?? [[-Infinity,-Infinity],[Infinity,Infinity]];
        boxes.push({ x: item.position.x - origin[0]*w, y: item.position.y - origin[1]*h, width: w, height: h, extent });
      }
      if (context.signal.aborted || policy !== nodeGeometryPolicyVersion || !graphState.canSkipSnapshotRead?.()) return result;
      const constrained = boxes.map((box, index) => {
        if (!fixedIds?.has(input.nodes[index]!.id)) return box;
        if (box.x < box.extent[0][0] || box.y < box.extent[0][1] || box.x + box.width > box.extent[1][0] || box.y + box.height > box.extent[1][1]) return undefined;
        return { ...box, extent: [[box.x, box.y], [box.x + box.width, box.y + box.height]] as const };
      });
      if (!constrained.every((box): box is NonNullable<typeof box> => box !== undefined)) return result;
      const translated = translateFlatBoxes(constrained) ?? placeFlatRowInExtents(constrained) ?? placeFlatColumnInExtents(constrained); if (!translated) return result;
      const next = input.nodes.map((node,index) => { const item = positions.get(node.id)!; const origin = node.origin ?? defaultNodeOrigin; return { ...item, position: { x: translated[index]!.x + origin[0]*boxes[index]!.width, y: translated[index]!.y + origin[1]*boxes[index]!.height } }; });
      if (next.some((item,index) => item.position.x - (input.nodes[index]!.origin ?? defaultNodeOrigin)[0]*boxes[index]!.width !== translated[index]!.x || item.position.y - (input.nodes[index]!.origin ?? defaultNodeOrigin)[1]*boxes[index]!.height !== translated[index]!.y)) return result;
      if (next.every(item => { const previous=positions.get(item.id)!; return item.position.x === previous.position.x && item.position.y === previous.position.y; })) return result;
      flatLease = { signal: context.signal, policy, before: input, after: next, sizes, width, height };
      return next;
    };

    const fitGroupExtents = async (input: WorkflowCanvasGraph, context: { signal: AbortSignal; direction: 'down' | 'right' }, result: readonly { id: string; position: { x: number; y: number }; width?: number; height?: number }[], fixedIds?: ReadonlySet<string>) => {
      if (!input.nodes.some(node => node.group)) return fitFlatExtent(input, context, result, undefined, undefined, false, undefined, fixedIds);
      const revision = readLayoutRevision();
      if (!graphState.canSkipSnapshotRead?.()) {
        const snapshot = readLayoutSnapshot();
        if (context.signal.aborted || revision !== readLayoutRevision() || !equivalentSelection(snapshot, input) || revision !== readLayoutRevision()) return result;
      }
      const byParent = new Map<string, WorkflowCanvasNode[]>();
      for (const node of input.nodes) if (node.parentId) { const list = byParent.get(node.parentId) ?? []; list.push(node); byParent.set(node.parentId, list); }
      const groups = input.nodes.filter(node => {
        const children = byParent.get(node.id);
        return node.group?.expanded && !node.hidden && !!children?.length && children.every(child => !child.hidden && !child.group && (child.extent === 'parent' || Array.isArray(child.extent)));
      });
      const flip = activeAutoFlip;
      const leases: NonNullable<typeof flatLease>[] = [];
      const positions = new Map(result.map(item => [item.id, item]));
      const updates = await Promise.all(groups.map(async group => {
        const children = byParent.get(group.id)!;
        if (children.every(child => fixedIds?.has(child.id))) return undefined;
        const nodes = [group, ...children];
        const scoped = nodes.map(node => positions.get(node.id)).filter((item): item is (typeof result)[number] => item !== undefined);
        if (scoped.length !== nodes.length) return undefined;
        let lease: NonNullable<typeof flatLease> | undefined;
        const updated = await fitFlatExtent({ nodes, edges: [] }, context, scoped, group.id, input, true, value => { lease = value; }, fixedIds);
        return { updated, lease };
      }));
      if (context.signal.aborted || revision !== readLayoutRevision() || activeAutoFlip !== flip) { flatLease = undefined; return result; }
      if (!graphState.canSkipSnapshotRead?.()) {
        const snapshot = readLayoutSnapshot();
        if (context.signal.aborted || revision !== readLayoutRevision() || !equivalentSelection(snapshot, input) || revision !== readLayoutRevision()) { flatLease = undefined; return result; }
      }
      for (const item of updates) if (item) { for (const node of item.updated) positions.set(node.id, node); if (item.lease) leases.push(item.lease); }
      const current = result.map(item => positions.get(item.id)!);
      if (leases.length) {
        const first = leases[0]!;
        flatLease = { ...first, after: current, sizes: leases.flatMap(lease => [...lease.sizes]), header: {
          check: () => leases.every(lease => lease.header?.check() ?? true),
          postCheck: () => leases.every(lease => lease.header?.postCheck?.() ?? true),
          ...(leases.some(lease => lease.header?.borderBoxes) ? { verifyBorderBoxes: async (signal: AbortSignal) => {
            const expected = new Map<Element, { width: number; height: number }>(); const headers = new Set<Element>();
            for (const lease of leases) if (lease.header?.borderBoxes) { const { sizes, header } = lease.header.borderBoxes; headers.add(header); for (const [element, size] of sizes) expected.set(element, size); }
            const actual = await observeLayoutBorderBoxes([...expected.keys()] as HTMLElement[], signal);
            if (!actual || !leases.every(lease => lease.header?.postCheck?.() ?? true)) return false;
            for (const [element, size] of expected) { const measured = actual.get(element); if (!measured || measured.height !== size.height || (!headers.has(element) && measured.width !== size.width)) return false; }
            return true;
          } } : {}),
        } };
      } else flatLease = undefined;
      return current;
    };

    defaultLayoutController = createWorkflowLayoutController({ state: graphState, adapters: { layered: async (input, context) => {
      flatLease = undefined;
      const source = options.initialPositions;
      const initial = source === undefined ? undefined : await (typeof source === 'function' ? source() : source);
      context.signal.throwIfAborted();
      if (initial != null && (typeof initial !== 'object' || typeof initial[Symbol.iterator] !== 'function')) throw new TypeError('Invalid initial positions.');
      const lease = captureLayoutSizes(input, context.signal); layoutSizeLease = lease;
      const allowed = activeAutomaticLayout ? new Set(visibleTopology(input).nodes.map(node => node.id)) : undefined;
      const nodes = input.nodes.filter(node=>!allowed||allowed.has(node.id)).map(node => node.origin === undefined ? { ...node, origin: defaultNodeOrigin } : node);
      const edges = input.edges.map(effectiveEdge).filter(edge=>!allowed||(allowed.has(edge.source)&&allowed.has(edge.target)));
      const hinted = jumpsEnabled ? hintedEdges(nodes, edges, options.hint ?? layoutHint) : new Set<string>();
      const group = activeAutoFlip; context.signal.throwIfAborted(); if (group && !group.lease.isCurrent()) throw new Error('Group flip measurement became stale.');
      const base: WorkflowGroupFlipLayoutPlan = group?.plan ?? { graph: { nodes, edges }, pinned: new Set(), headerAnchors: new Map() };
      const plan = initial ? mergeWorkflowInitialPositions(base, initial) : base;
      context.signal.throwIfAborted();
      const additionalAnchors = [...plan.headerAnchors.keys()].filter(id => !base.headerAnchors.has(id));
      const anchorVisible = allowed ?? (additionalAnchors.length ? new Set(visibleTopology(input).nodes.map(node => node.id)) : undefined);
      const extraAnchors = additionalAnchors.filter(id => anchorVisible?.has(id));
      const initialLease = extraAnchors.length ? canvasApi.prepareGroupFlipLayout(input, extraAnchors) : undefined;
      const initialNodes = initialLease ? new Map(input.nodes.map(node => [node.id, node])) : undefined;
      let handedOff = false;
      const releaseInitial = () => { context.signal.removeEventListener('abort', releaseInitial); initialLease?.dispose(); };
      if (initialLease) context.signal.addEventListener('abort', releaseInitial, { once: true });
      try {
        context.signal.throwIfAborted();
        lease.checkHeaders = !group;
        if (!group) { const parents = new Set(nodes.filter(node => !node.hidden && node.parentId).map(node => node.parentId!)); for (const id of lease.headers.keys()) if (!parents.has(id)) lease.headers.delete(id); }
        const headerOffset = (node: Readonly<WorkflowCanvasNode>, size: Readonly<{ width: number; height: number }>) => {
          if (group?.plan.headerAnchors.has(node.id)) return group.lease.headerOffset(node, size);
          if (initialLease) return initialLease.headerOffset(initialNodes!.get(node.id)!, size);
          throw new Error('Group header measurement is unavailable.');
        };
        const layeredLayout = createWorkflowLayeredLayout({ parentPolicy: hierarchyOptions.parentPolicy, size: node => lease.sizes.get(node.id)!, ...((plan.pinned.size || plan.headerAnchors.size) ? { pinned: plan.pinned, headerAnchors: plan.headerAnchors, headerOffset } : {}), ...(!group ? { headerBottom: new Map([...lease.headers].map(([id, item]) => [id, Math.max(0, item.top + item.height + item.border + 1)])) } : {}), stage: node => Number.isInteger(node.layer) && node.layer! >= 0 ? node.layer : undefined, edgeParticipates: edge => !hinted.has(edge.id) });
        const laid = await layeredLayout({ ...input, nodes: plan.graph.nodes.filter(node=>!allowed||allowed.has(node.id)), edges }, context);
        if (initialLease && !initialLease.isCurrent()) throw new Error('Initial group header measurement became stale.');
        const fitted = await fitGroupExtents(input, context, laid, plan.pinned);
        context.signal.throwIfAborted();
        if (initialLease && !initialLease.isCurrent()) throw new Error('Initial group header measurement became stale.');
        if (initialLease) { lease.initialLease = initialLease; lease.releaseInitial = releaseInitial; lease.initialAnchors = new Map(extraAnchors.map(id => [id, plan.headerAnchors.get(id)!])); handedOff = true; }
        return fitted;
      } finally { if (!handedOff) releaseInitial(); }
    }, grid: async (input, context) => {
      flatLease = undefined; const lease = captureLayoutSizes(input, context.signal); layoutSizeLease = lease;
      const allowed = activeAutomaticLayout ? new Set(visibleTopology(input).nodes.map(node => node.id)) : undefined;
      const nodes = input.nodes.filter(node=>!allowed||allowed.has(node.id)).map(node => node.origin === undefined ? { ...node, origin: defaultNodeOrigin } : node);
      const group=activeAutoFlip; context.signal.throwIfAborted(); if(group&&!group.lease.isCurrent())throw new Error('Group flip measurement became stale.'); const laid=await createWorkflowGridLayout({ parentPolicy: hierarchyOptions.parentPolicy, size: node => lease.sizes.get(node.id)!, headerHeight: node => groupHeaders.get(node.id)?.getHeaderHeight() || undefined, ...(group ? {pinned:group.plan.pinned,headerAnchors:group.plan.headerAnchors,headerOffset:group.lease.headerOffset} : {}) })({ ...input, nodes:group?group.plan.graph.nodes.filter(node=>!allowed||allowed.has(node.id)):nodes,edges:allowed?input.edges.filter(edge=>allowed.has(edge.source)&&allowed.has(edge.target)):input.edges }, context); return group ? laid : fitFlatExtent(input,context,laid);
    } }, request: () => 'accept',
      onApplied: event => { defaultAppliedAdapter = event.adapter; },
      onError: error => { if (!destroyed) { internalLayoutFailure = 'error'; updateStatus(); lifecycle.reportError({ code: 'LAYOUT_FALLBACK', message: error instanceof Error ? error.message : String(error), stage: 'layout' }); } }, transact: options.viewerActions?.layoutTransaction,
      apply: plan => {
        const entryLease = layoutSizeLease;
        let matchesBefore: boolean;
        try { matchesBefore = equivalentSelection(graphState.getSnapshot(), plan.before); }
        catch (error) { entryLease?.releaseInitial?.(); throw error; }
        if (!matchesBefore) { entryLease?.releaseInitial?.(); return 'cancelled'; }
        const flipLease=activeAutoFlip?.lease; if(flipLease&&!flipLease.isCurrent()) { entryLease?.releaseInitial?.(); throw new Error('Group flip measurement became stale.'); }
        const before = new Map(plan.before.nodes.map(node => [node.id, node]));
        const changes: GraphChange<WorkflowCanvasNode>[] = plan.after.nodes.flatMap(node => {
          const prior = before.get(node.id); if (!prior) throw new Error('Layout changed node identity.');
          const patch: Partial<Omit<WorkflowCanvasNode, 'id'>> = {};
          if (!equivalentSelection(prior.position, node.position)) patch.position = { ...node.position };
          if (prior.width !== node.width) patch.width = node.width;
          if (prior.height !== node.height) patch.height = node.height;
          if (node.group?.expanded && ('width' in patch || 'height' in patch)) layoutFrameSizes.set(node.id, { width: node.width, height: node.height });
          return Object.keys(patch).length ? [{ type: 'update' as const, id: node.id, patch }] : [];
        });
        const sizeLease = entryLease;
        const sizeLeaseMatches = sizeLease && equivalentSelection(sizeLease.before, plan.before);
        const nextById = new Map(plan.after.nodes.map(node => [node.id, node]));
        const checkLayoutSizes = (afterCommit = false) => {
          if (!sizeLeaseMatches) return;
          if (destroyed || (!afterCommit && sizeLease.signal.aborted) || sizeLease.policy !== nodeGeometryPolicyVersion) throw new Error('Layout geometry changed; host changes were not rolled back.');
          for (const [id, item] of sizeLease.checkHeaders ? sizeLease.headers : []) {
            if (elements.get(id) !== item.frame || groupHeaders.get(id)?.header !== item.header || item.header.offsetParent !== item.frame || item.header.offsetTop !== item.top || item.header.offsetHeight !== item.height || item.frame.clientTop !== item.border || !headerIsUntransformed(item.header)) throw new Error('Layout header geometry changed; host changes were not rolled back.');
          }
          const applied = equivalentSelection(graphState.getSnapshot(), plan.after);
          if (!applied && sizeLease.initialLease && !sizeLease.initialLease.isCurrent()) throw new Error('Initial group header measurement became stale.');
          for (const item of sizeLease.measured) {
            const current = elements.get(item.id); const measured = current && resizeAxisMeasure(current);
            const original = before.get(item.id); const next = nextById.get(item.id);
            const widthMatches = measured && (measured.width === item.width || (applied && original?.width !== next?.width && measured.width === next?.width));
            const heightMatches = measured && (measured.height === item.height || (applied && original?.height !== next?.height && measured.height === next?.height));
            if (current !== item.element || !measured?.rendered || !widthMatches || !heightMatches) throw new Error('Layout geometry changed; host changes were not rolled back.');
          }
        };
        const checkInitialAnchors = () => {
          if (!sizeLeaseMatches || !equivalentSelection(graphState.getSnapshot(), plan.after)) return;
          for (const [id, anchor] of sizeLease.initialAnchors ?? []) {
            const node = nodes.get(id); const parent = node?.parentId ? absoluteRects.get(node.parentId) : undefined;
            if (!node || !groupHeaders.get(id)?.header.isConnected) throw new Error('Initial group header geometry changed; host changes were not rolled back.');
            const point = groupHeaderPosition(node);
            if (point.x - (parent?.x ?? 0) !== anchor.x || point.y - (parent?.y ?? 0) !== anchor.y) throw new Error('Initial group header geometry changed; host changes were not rolled back.');
          }
        };
        try { checkLayoutSizes(); } catch (error) { sizeLease?.releaseInitial?.(); throw error; }
        const targetPositions = new Map(plan.after.nodes.map(node => [node.id, node.position]));
        const lease = flatLease && equivalentSelection(flatLease.before, plan.before) && flatLease.after.every(item => equivalentSelection(targetPositions.get(item.id), item.position)) ? flatLease : undefined;
        const verifyBorderBoxes = lease?.header?.verifyBorderBoxes;
        const verifyCommit = verifyBorderBoxes && (async (signal: AbortSignal) => {
          const verified = await verifyBorderBoxes(signal);
          if (!signal.aborted && (!verified || destroyed || lease.policy !== nodeGeometryPolicyVersion || !equivalentSelection(graphState.getSnapshot(), plan.after))) {
            throw new Error('Layout geometry changed after commit; host changes were not rolled back.');
          }
          if (!signal.aborted) {
            checkLayoutSizes(true); checkInitialAnchors();
            if (!signal.aborted && (destroyed || lease.policy !== nodeGeometryPolicyVersion || !equivalentSelection(graphState.getSnapshot(), plan.after))) throw new Error('Layout geometry changed after commit; host changes were not rolled back.');
          }
        });
        if (!changes.length) { try { checkInitialAnchors(); } finally { sizeLease?.releaseInitial?.(); } verifyDefaultLayoutAfterCommit = verifyCommit; return 'committed'; }
        const revision = graphState.getRevision?.(); let proposed = false;
        const off = graphState.subscribeProposals(event => { if (event.collection === 'nodes' && equivalentSelection(event.changes, changes)) proposed = true; });
        try {
          if (lease) {
            const guard = () => {
              const stale = () => destroyed || lease.signal.aborted || nodeGeometryPolicyVersion !== lease.policy;
              if (stale()) throw new Error('Layout geometry changed; host changes were not rolled back.');
              if (!graphState.canSkipSnapshotRead?.() || (lease.header?.postCheck && readLayoutRevision() !== revision)) {
                // A controlled host may have synchronously accepted the exact
                // plan. Its new snapshot need not retain the original proof.
                const revision = readLayoutRevision(); const actual = readLayoutSnapshot();
                const matches = equivalentSelection(actual, plan.after) || (!!lease.header?.postCheck && equivalentSelection(actual, plan.before));
                if (stale() || revision !== readLayoutRevision() || !matches || stale() || revision !== readLayoutRevision()) throw new Error('Layout geometry changed; host changes were not rolled back.');
              }
            };
            const measure = () => { guard(); checkLayoutSizes(); if (lease.header && !lease.header.check()) throw new Error('Layout geometry changed; host changes were not rolled back.'); if (Object.getOwnPropertyDescriptor(doc.defaultView!.HTMLElement.prototype, 'offsetWidth')?.get !== lease.width || Object.getOwnPropertyDescriptor(doc.defaultView!.HTMLElement.prototype, 'offsetHeight')?.get !== lease.height) throw new Error('Layout geometry changed; host changes were not rolled back.'); for (const item of lease.sizes) { for (let prototype = Object.getPrototypeOf(item.element); prototype && prototype !== doc.defaultView!.HTMLElement.prototype; prototype = Object.getPrototypeOf(prototype)) if (Object.hasOwn(prototype, 'offsetWidth') || Object.hasOwn(prototype, 'offsetHeight')) throw new Error('Layout geometry changed; host changes were not rolled back.'); if (elements.get(item.id) !== item.element || Object.hasOwn(item.element, 'offsetWidth') || Object.hasOwn(item.element, 'offsetHeight') || lease.width.call(item.element) !== item.width || lease.height.call(item.element) !== item.height) throw new Error('Layout geometry changed; host changes were not rolled back.'); } guard(); };
            measure(); guardedPropose(graphState, { nodes: changes }, guard, measure);
            if (lease.header?.postCheck) {
              const committed = graphState.getSnapshot();
              if (equivalentSelection(committed, plan.after)) {
                if (destroyed || lease.policy !== nodeGeometryPolicyVersion || !lease.header.postCheck()) throw new Error('Layout geometry changed after commit; host changes were not rolled back.');
                for (const item of sizeLease?.measured ?? []) { const element = elements.get(item.id); const actual = element && resizeAxisMeasure(element); if (element !== item.element || !actual?.rendered || actual.width !== item.width || actual.height !== item.height) throw new Error('Layout geometry changed after commit; host changes were not rolled back.'); }
              }
            }
          } else if (sizeLeaseMatches) {
            const guard = () => { if (flipLease&&!flipLease.isCurrent()) throw new Error('Group flip measurement became stale.'); if (destroyed || sizeLease.signal.aborted || sizeLease.policy !== nodeGeometryPolicyVersion) throw new Error('Layout geometry changed; host changes were not rolled back.'); };
            guardedPropose(graphState, { nodes: changes }, guard, () => { guard(); checkLayoutSizes(); guard(); });
          } else graphState.proposeChanges({ nodes: changes });
          checkInitialAnchors();
        } finally { off(); sizeLease?.releaseInitial?.(); }
        const current = graphState.getSnapshot();
        if (equivalentSelection(current, plan.after)) { verifyDefaultLayoutAfterCommit = verifyCommit; return 'committed'; }
        if (equivalentSelection(current, plan.before) && (revision === undefined || graphState.getRevision?.() === revision)) return proposed ? 'proposed' : 'cancelled';
        throw new Error('Graph changed during layout application.');
      },
    });
  }
  let defaultLayoutRun = 0;
  const runDefaultLayout = async (group?: typeof activeAutoFlip, automatic = false) => {
    activeAutoFlip = group; activeAutomaticLayout = automatic; const attempt = ++defaultLayoutRun;
    pendingDefaultLayoutVerification?.abort();
    verifyDefaultLayoutAfterCommit = undefined;
    const current = () => !destroyed && defaultLayoutRun === attempt;
    const failures: unknown[] = [];
    let outcome: WorkflowLayoutOutcome | undefined;
    let navigationAtStart = navigationRevision;
    try {
      internalLayoutPending = true; layoutPending = true;
      viewerActions?.setLayoutPending(true);
      if (current()) updateStatus();
      if (current()) culledElements.restoreAll();
      if (current()) {
        defaultAppliedAdapter = undefined; navigationAtStart = navigationRevision;
        outcome = await defaultLayoutController!.run('layered', { fallback: 'grid' });
        const verifyAfterCommit = verifyDefaultLayoutAfterCommit as ((signal: AbortSignal) => Promise<void>) | undefined;
        if (current() && outcome === 'committed' && verifyAfterCommit) {
          const verification = new AbortController();
          pendingDefaultLayoutVerification = verification;
          try { await verifyAfterCommit(verification.signal); if (verification.signal.aborted) outcome = 'cancelled'; }
          finally { if (pendingDefaultLayoutVerification === verification) pendingDefaultLayoutVerification = undefined; }
        }
      }
    } catch (error) {
      failures.push(error);
      if (current()) { internalLayoutFailure = 'error'; try { updateStatus(); } catch (statusError) { failures.push(statusError); } }
    } finally {
      if (current()) {
        internalLayoutPending = false; const wasPending = layoutPending; layoutPending = hostLayoutPending;
        try { invalidateCulling(); } catch (error) { failures.push(error); }
        try { viewerActions?.setLayoutPending(layoutPending); } catch (error) { failures.push(error); }
        if (current()) try { updateStatus(); } catch (error) { failures.push(error); }
        if (current() && wasPending && !layoutPending) try { jumpDistance = new Set(); renderEdges(); } catch (error) { failures.push(error); }
      }
    }
    if (failures.length === 1) throw failures[0];
    if (failures.length > 1) throw new AggregateError(failures, 'Layout and cleanup failed.');
    if (group) group.outcome = outcome;
    if (!current() || outcome === undefined) return;
    if (outcome === 'committed' && defaultAppliedAdapter) { internalLayoutFailure = defaultAppliedAdapter === 'grid' ? 'fallback' : null; internalFirstLayoutComplete = true; updateStatus(); if (!group && navigationRevision === navigationAtStart) fit(); if (!destroyed && current()) notifyLayoutApplied(defaultAppliedAdapter === 'grid', group?.anchor ?? null); }
    if (!destroyed) options.viewerActions?.onLayoutOutcome?.(outcome);
  };
  const { sourceDefaults: initialSourceControls, ...initialControlOverrides } = controlsPolicyOptions;
  const initialControlPolicy = resolveWorkflowControlsPolicy({ ...initialControlOverrides, showInteractive: initialControlOverrides.showInteractive ?? (initialSourceControls ? true : accessibility.showInteractiveControl === true) }, initialSourceControls ?? false);
  viewerActions = mountWorkflowViewerActions(controls, {
    dockRenderer: options.viewerActions?.dockRenderer,
    ...(options.viewerActions?.controlSlots ? { controlSlotAnchors: { top: zoomInButton, zoomIn: zoomInButton, zoomOut: zoomOutButton, fitView: fitButton, interactive: interactiveButton }, controlSlotVisibility: initialControlPolicy } : {}),
    resetView: () => { if (!resetView()) throw new Error('View reset was not committed.'); }, relayout: options.viewerActions?.relayout ?? runDefaultLayout,
    fullscreen: options.viewerActions?.fullscreen ?? (fullscreenAdapter?.supported ? enter => fullscreenAdapter!.request(enter) : undefined),
    exportPng: options.viewerActions?.exportButton === false ? undefined : options.viewerActions?.onExport ? async () => { const blob = await canvasApi.exportPng(dockExportOptions()); if (!destroyed) await options.viewerActions!.onExport!(blob); } : canDownloadPng ? downloadPng : undefined,
    onError: options.viewerActions?.onError ?? ((_error, action) => lifecycle.reportError({ code: 'VIEWER_ACTION_FAILED', message: `Viewer action '${action}' failed.`, stage: 'interaction' })),
    texts: canvasTexts.viewerActions, fullscreenActive: fullscreenAdapter?.supported ? fullscreenAdapter.isTargetFullscreen() : options.viewerActions?.fullscreenActive, layoutPending: options.viewerActions?.layoutPending,
  });
  updateControlsPolicy();
  if (options.autoRelayout) {
    let waiting = false; let retryFrame: number | undefined;
    const automatic = createAutoRelayout(async signal => {
      if (destroyed) return;
      const state = lifecycle.getSnapshot();
      if (!graph.nodes.length) { waiting = false; return; }
      if (!state.viewport || (!state.nodesMeasured && graph.nodes.length > 0)) { waiting = true; return; }
      waiting = false;
      const capture=capturedAutoFlip; capturedAutoFlip=undefined;
      if (options.viewerActions?.relayout) { await options.viewerActions.relayout({ signal }); return; }
      if (!capture) { await runDefaultLayout(undefined,true); return; }
      if (!equivalentSelection(graphState.getSnapshot(), capture.expected)) throw new Error('Group flip graph changed before layout.');
      const lease=canvasApi.prepareGroupFlipLayout(capture.expected,capture.ids);
      const visible = visibleTopology(capture.expected);
      const plan=planWorkflowGroupFlipLayout({graph:capture.expected,placed:capture.placed,flippedIds:capture.ids,visibleIds:new Set(visible.nodes.map(node=>node.id))});
      const group: NonNullable<typeof activeAutoFlip>={plan,lease,anchor:capture.anchor};
      try { await runDefaultLayout(group,true); } finally { if(activeAutoFlip===group)activeAutoFlip=undefined;lease.dispose(); }
      if (group.outcome !== 'cancelled' || signal.aborted || destroyed) return;
      const latest = graphState.getSnapshot();
      if (equivalentSelection(latest,capture.expected) || hasTopologyChange(visibleTopology(capture.expected),visibleTopology(latest))) return;
      const oldById=new Map(capture.expected.nodes.map(node=>[node.id,node])),nextById=new Map(latest.nodes.map(node=>[node.id,node]));
      const stableAnchor=(id:string)=>{const seen=new Set<string>();while(id&&!seen.has(id)){seen.add(id);const old=oldById.get(id),next=nextById.get(id);if(!old||!next||old.parentId!==next.parentId||!equivalentSelection(old.position,next.position)||!equivalentSelection(old.origin,next.origin)||old.width!==next.width||old.height!==next.height||old.hidden!==next.hidden||old.group?.expanded!==next.group?.expanded)return false;id=old.parentId??'';}return !id;};
      if (!capture.ids.every(stableAnchor)) return;
      const flips=new Set(capture.ids);
      const retry={...capture,expected:latest,placed:capture.placed.map(item=>flips.has(item.id)?item:{...item,position:{...(nextById.get(item.id)?.position??item.position)}})};
      capturedAutoFlip=retry;
      retryFrame=doc.defaultView!.requestAnimationFrame(()=>{retryFrame=undefined;if(!destroyed&&capturedAutoFlip===retry)scheduleAutoRelayout();});
    }, error => { if (!destroyed) { if (options.viewerActions?.onError) options.viewerActions.onError(error, 'relayout'); else lifecycle.reportError({code:'VIEWER_ACTION_FAILED',message: String(error),stage:'layout'}); } });
    scheduleAutoRelayout = () => { waiting = true; automatic.request(); };
    const offState = graphState.subscribeChanges(event => {
      if (autoGroupCommit && equivalentSelection(autoGroupCommit, event.after)) { autoGroupCommit = undefined; return; }
      if (!mayChangeTopology(event)) return;
      const before=visibleTopology(event.before),after=visibleTopology(event.after);
      if (!hasTopologyChange(before,after)) return;
      capturedAutoFlip=undefined;
      const flips=internalFirstLayoutComplete ? findGroupFlips(before,after) : null;
      if (flips && !options.viewerActions?.relayout) {
        const ids=[...flips]; const byId=new Map(event.before.nodes.map(node=>[node.id,node]));
        const expectedRevision=graphState.getRevision?.();
        let placed: {id:string;position:Point;headerOffset?:Point}[];
        try { placed=before.nodes.map(node=>{
          const original=byId.get(node.id)!;const position={...original.position};
          if (!flips.has(node.id)) return {id:node.id,position};
          if(culledElements.has(node.id))culledElements.ensureMounted(node.id);
          if(destroyed || (expectedRevision!==undefined && graphState.getRevision?.()!==expectedRevision) || !equivalentSelection(graphState.getSnapshot(),event.after))throw new Error('Group flip changed during header capture.');
          const live=nodes.get(node.id);const header=groupHeaders.get(node.id)?.header; const element=elements.get(node.id);
          if (!live || !header?.isConnected || !element?.isConnected || !header.offsetWidth || !header.offsetHeight) throw new Error(`Cannot capture group header ${node.id}.`);
          const absolute=groupHeaderPosition(live),parent=live.parentId ? absoluteRects.get(live.parentId):undefined;
          return {id:node.id,position,headerOffset:{x:absolute.x-(parent?.x??0)-position.x,y:absolute.y-(parent?.y??0)-position.y}};
        }); } catch(error) {
          defaultLayoutController?.cancel();
          if(!destroyed)lifecycle.reportError({code:'AUTO_LAYOUT_GROUP_MEASUREMENT_FAILED',message:`Group change was applied but automatic layout could not capture its header: ${String(error)}`,stage:'layout'});
          return;
        }
        capturedAutoFlip={expected:event.after,ids,placed,anchor:ids[0]!};
      }
      defaultLayoutController?.cancel(); scheduleAutoRelayout();
    });
    const offLifecycle = lifecycle.subscribe(() => { if (waiting) automatic.request(); });
    stopAutoRelayout = () => { automatic.destroy(); if(retryFrame!==undefined)doc.defaultView?.cancelAnimationFrame(retryFrame); retryFrame=undefined;offState(); offLifecycle(); };
    scheduleAutoRelayout();
  }
  for (const action of ['resetView', 'relayout', 'fullscreen', 'exportPng'] as const) viewerActions.getButton(action)?.classList.add('graphkit-dock-button');
  dockIcons = createWorkflowDockIcons({ pauseMotion: animationButton, zoomOut: zoomOutButton, zoomIn: zoomInButton, fitView: fitButton, interactive: interactiveButton, find: findButton, back: backButton, legend: legendButton, shortcuts: helpButton, resetView: viewerActions.getButton('resetView'), relayout: viewerActions.getButton('relayout'), fullscreen: viewerActions.getButton('fullscreen'), exportImage: viewerActions.getButton('exportPng') });
  dockIcons.setFullscreen(fullscreenAdapter?.supported ? fullscreenAdapter.isTargetFullscreen() : options.viewerActions?.fullscreenActive ?? false);
  { const flags = interaction.get(); dockIcons.setInteractive(flags.nodesDraggable || flags.nodesConnectable || flags.elementsSelectable); }
  dockIcons.setMotionPaused(edgeAnimationPaused);
  const findHost = doc.createElement('div');
  Object.assign(findHost.style, { position: 'absolute', top: 'var(--bh-space-100)', left: 'var(--bh-space-100)', maxWidth: 'calc(100% - 2 * var(--bh-space-100))', boxSizing: 'border-box', zIndex: '10' });
  findHost.hidden = !composition.find.visible; root.append(findHost);
  const findNodeText = findCanvasNodeText;
  const findNodeDetail = findCanvasNodeDetail;
  const focusFindNode = (id: string, isCurrent: () => boolean) => {
    if (destroyed || !isCurrent() || !nodes.has(id)) return false;
    const before = nodes.get(id)!;
    if (canSelect(before)) {
      select(id);
      if (destroyed || !isCurrent() || !graphState.getNode(id)?.selected || !nodes.has(id) || !elements.has(id)) return false;
    }
    return focusNodeImpl(id, options.findTrace ? { trace: options.findTrace } : undefined, true);
  };
  const findOptions = (): WorkflowFindOptions<WorkflowCanvasNode> => ({
    nodes: drawnNodes, text: findNodeText, detail: findNodeDetail, renderOption: findRenderOption, onOpenChange: open => { findButton.setAttribute('aria-expanded', String(open)); }, onPreview: id => { if (!destroyed) canvasApi.previewNode(id); },
    isUnavailable: node => !nodes.has(node.id) && !options.findReveal,
    onPick: node => canvasApi.focusNode(node.id, options.findTrace ? { trace: options.findTrace } : undefined),
    onPickWithContext: (node, context) => {
      if (nodes.has(node.id)) return focusFindNode(node.id, context.isCurrent);
      if (!options.findReveal) return false;
      return (async () => {
        try {
          const outcome = await options.findReveal!(snapshotWorkflowEventData(node));
          if (!['committed', 'proposed', 'cancelled'].includes(outcome)) throw new TypeError('Invalid find reveal outcome.');
          if (destroyed || !context.isCurrent() || outcome !== 'committed') return false;
          if (!nodes.has(node.id) || !elements.has(node.id)) throw new Error('Find reveal reported a commit without making the node visible.');
          const focused = focusFindNode(node.id, context.isCurrent);
          const current = graphState.getNode(node.id);
          const accepted = !!current && (!canSelect(current) || !!current.selected);
          if (focused && !accepted && doc.activeElement === elements.get(node.id)) findHost.querySelector<HTMLInputElement>('input')?.focus();
          return focused && accepted;
        } catch (error) {
          if (!destroyed && context.isCurrent()) lifecycle.reportError({ code: 'FIND_REVEAL_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'interaction', elementId: node.id });
          return false;
        }
      })();
    }, texts: canvasTexts.find,
  });
  find = createWorkflowFind(findHost, findOptions());
  updateFind = () => find?.update(findOptions());
  traceHost = doc.createElement('div'); Object.assign(traceHost.style, { position: 'absolute', top: 'var(--bh-space-100)', left: '50%', transform: 'translateX(-50%)', width: 'min(26.25rem, calc(100% - 2 * var(--bh-space-100)))', maxWidth: 'calc(100% - 2 * var(--bh-space-100))', maxHeight: 'calc(100% - 2 * var(--bh-space-100))', overflowY: 'auto', overflowX: 'hidden', boxSizing: 'border-box', zIndex: '9' }); traceHost.addEventListener('wheel', event => event.stopPropagation(), { signal: canvasListenerController.signal }); traceHost.hidden = !composition.trace.visible; root.append(traceHost);
  const traceOptions = (result: NodeTrace | null): WorkflowTraceControlOptions | undefined => {
    const text=canvasTexts; const trace=activeTrace; const mapping=keymapOverrides; const revision=graphRevision;
    const binding=keymap!.getKeys().clear[0]; const clearShortcut=binding ? formatWorkflowShortcut(binding,text.shortcuts?.keys) : undefined;
    if(destroyed || text!==canvasTexts || trace!==activeTrace || mapping!==keymapOverrides || revision!==graphRevision) return undefined;
    return { trace: trace && result ? { id: trace.id, direction: trace.options.direction, depth: trace.options.depth, nodeCount: result.nodes.size, total: visibleNodes.length } : null, texts: text.trace, clearShortcut, onChange: value => { if (activeTrace) canvasApi.trace(activeTrace.id, value); }, onClear: () => { canvasApi.clearTrace(); if (!destroyed) { if (sourceSelection) sourceSelection.clear(); else selectMany(new Set()); } } };
  };
  traceControl = createWorkflowTraceControl(traceHost, traceOptions(null) ?? {trace:null,onChange(){},onClear(){}});
  updateTraceControl = result => { const next=traceOptions(result); if(next) traceControl?.update(next); };
  const shortcutsOptions = (): WorkflowShortcutsOptions => ({ keys: keymap!.getKeys(), texts: canvasTexts.shortcuts, scope: options.shortcutsScope, onOpenChange: open => { helpButton.setAttribute('aria-expanded', String(open)); } });
  shortcuts = createWorkflowShortcutsDialog(root, shortcutsOptions());
  updateShortcuts = () => shortcuts?.update(shortcutsOptions());
  if (options.panel) {
    panelHost = panelSurface!.panelHost;
    panelSurface!.setLabel(canvasTexts.panel?.title ?? options.panel.texts?.title ?? 'Details');
    const initialNode = options.panel.initialNodeId ? graphState.getNode(options.panel.initialNodeId) ?? null : null;
    detailPanel = createWorkflowDetailPanel(panelHost, { ...options.panel, nodeKey: options.panel.nodeKey === undefined ? node => node.id : options.panel.nodeKey, focusFallback: options.panel.focusFallback ?? (() => root), initialNode, texts: canvasTexts.panel ?? options.panel.texts }, { onVisibilityChange: open => panelSurface?.setOpen(open && composition.panel.visible) });
    updatePanel = () => {
      const current = detailPanel?.getNode(); if (!current || !detailPanel) return;
      const existing = graphState.getNode(current.id);
      if (!existing) { panelFollowProposal = undefined; detailPanel.sync(null); return; }
      if (existing.selected) { panelFollowProposal = undefined; detailPanel.sync(existing); return; }
      const next = graphState.getSnapshot().nodes.find(node => node.selected) ?? null; const id = next?.id ?? null;
      if (panelFollowProposal === id) return; panelFollowProposal = id;
      detailPanel.select(next); if (!options.panel?.controlled) panelFollowProposal = undefined;
    };
  }
  const statusHost = doc.createElement('div'); statusHost.hidden = !composition.status.visible; root.append(statusHost);
  const statusSnapshot = () => ({ ...statusState, nodeCount: graph.nodes.length, layoutPending: statusState.layoutPending || layoutPending, firstLayoutComplete: statusState.firstLayoutComplete || internalFirstLayoutComplete, layoutFailure: statusState.layoutFailure ?? internalLayoutFailure });
  statusView = createWorkflowCanvasStatus(statusHost, statusSnapshot(), {
    texts: canvasTexts.status,
    onRetry: options.status?.onRetry ?? (() => options.viewerActions?.relayout ? options.viewerActions.relayout() : runDefaultLayout()),
    onError: options.status?.onError ?? (error => { if (!destroyed) lifecycle.reportError({ code: 'LAYOUT_RETRY_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'layout' }); }),
  });
  updateStatus = () => { statusView?.update(statusSnapshot()); };
  try { dockIcons.set(options.dockIcons ?? {}); } catch (error) { try { canvasApi.destroy(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Dock icon initialization and canvas cleanup failed.'); } throw error; }
  if (progressiveStage && options.progressive) {
    const stage = progressiveStage; const capability = options.progressive.geometry;
    let commit: ReturnType<typeof renderEdges>; let trace: ReturnType<typeof prepareTraceRender> | undefined;
    const incident = new Map<string, Set<string>>();
    const progressiveEdges = new Map(visibleEdges.map(edge => [edge.id, edge]));
    for (const edge of visibleEdges) for (const id of [edge.source, edge.target]) { const entries = incident.get(id) ?? new Set<string>(); entries.add(edge.id); incident.set(id, entries); }
    const events = ['pointerdown', 'keydown', 'wheel', 'focusin'] as const;
    const removeInteractionFallback = () => { for (const event of events) root.removeEventListener(event, onInteraction, true); };
    const rearmMeasurements = () => {
      if (!observer || destroyed) return;
      observer.disconnect(); if (destroyed) return;
      observer.observe(root); if (destroyed) return;
      for (const element of elements.values()) { observer.observe(element); if (destroyed) return; }
      for (const toggle of groupToggles.values()) { observer.observe(toggle); if (destroyed) return; }
      for (const handles of mountedHandles.values()) for (const item of handles.values()) { observer.observe(item.container); if (destroyed) return; }
    };
    const fullRender = () => {
      if (!progressivePending) return;
      progressivePending = false; progressiveObserver?.destroy(); progressiveObserver = undefined; removeInteractionFallback(); stage.cleanup();
      if (destroyed) return;
      createGraphElements(); renderEdges(); renderTrace(); updateMeasurements(); updateOverview(); updateLegend(); rearmMeasurements();
    };
    const coordinator = createWorkflowProgressiveCoordinator<WorkflowCanvasNode, WorkflowCanvasEdge>({
      clock: createWorkflowProgressiveClock(doc), capability, captureTimeoutMs: options.progressive.captureTimeoutMs,
      hasNode: id => elements.has(id), hasEdge: id => paths.has(id),
      begin(snapshot, routes) {
        if (!progressivePending || destroyed) throw new Error('Progressive mount was cancelled.');
        progressiveInternal = true;
        try { commit = renderEdges(true, { geometry: snapshot, routes }); trace = prepareTraceRender(); }
        finally { progressiveInternal = false; }
        if (!commit || !commit.stacking || !trace || !progressivePending) throw new Error('Progressive render preparation failed.');
        progressiveViewportWidth = root.clientWidth; progressiveViewportHeight = root.clientHeight;
        progressiveObserver = createWorkflowProgressiveObserver({ clock: createWorkflowProgressiveClock(doc), isCurrent: () => capability.isCurrent(snapshot.revision),
          matches(id) {
            if (!progressivePending || !elements.has(id)) return true;
            updateMeasurements([id]);
            if (!progressivePending || !commit?.validateNode(id)) return false;
            for (const edgeId of incident.get(id) ?? []) { const edge = progressiveEdges.get(edgeId); if (edge && elements.has(edge.source) && elements.has(edge.target) && !commit.validateEdge(edgeId)) return false; }
            return true;
          }, fallback: () => coordinator.invalidate(),
        });
      },
      mountNode(node) {
        if (!progressivePending || !commit || !trace) throw new Error('Progressive node context expired.');
        stage.mountNode(node); if (!progressivePending) return;
        updateMeasurements([node.id]);
        if (!progressivePending || !commit.validateNode(node.id) || !commit.mountNode(node) || !commit.stacking?.mountNode(node.id)) throw new Error('Progressive node geometry changed.');
        const element = elements.get(node.id); if (element) trace.renderNodeTrace(node.id, element);
      },
      mountEdge(edge) {
        if (!progressivePending || !commit || !trace || !commit.validateEdge(edge.id)) throw new Error('Progressive handle geometry changed.');
        stage.mountEdge(edge); if (!progressivePending) return;
        if (!commit.mountEdge(edge.id) || !commit.stacking?.mountEdge(edge.id)) throw new Error('Progressive edge context expired.');
        const path = paths.get(edge.id); if (path) trace.renderEdgeTraces([[edge.id, path]], () => true);
      },
      fallback(reason) {
        fullRender();
        if (reason instanceof Error && !destroyed) lifecycle.reportError({ code: 'PROGRESSIVE_FAILED', message: reason.message, stage: 'render' });
      },
      onError(error) { if (!destroyed) lifecycle.reportError({ code: 'PROGRESSIVE_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'render' }); },
    });
    fallbackProgressive = () => coordinator.invalidate();
    function onInteraction() { if (progressivePending) fallbackProgressive(); }
    for (const event of events) root.addEventListener(event, onInteraction, { capture: true, signal: canvasListenerController.signal });
    const methods = canvasApi as unknown as Record<string, unknown>;
    for (const key of Object.keys(methods)) {
      const method = methods[key]; if (typeof method !== 'function') continue;
      methods[key] = (...args: unknown[]) => {
        if (key === 'destroy') { progressivePending = false; progressiveObserver?.destroy(); coordinator.destroy(); removeInteractionFallback(); stage.cleanup(); }
        else if (progressivePending) fallbackProgressive();
        return method.apply(canvasApi, args);
      };
    }
    const work = coordinator.start({ nodes: visibleNodes, edges: visibleEdges }, options.progressive.priorityIds);
    void work.then(outcome => {
      if (outcome !== 'complete' || !progressivePending || destroyed) return;
      progressivePending = false; progressiveObserver?.destroy(); progressiveObserver = undefined; removeInteractionFallback(); stage.cleanup();
      trace?.finishTraceRender(); updateMeasurements(); renderEdges(); renderTrace(); rearmMeasurements();
    }).catch(error => { if (!destroyed) lifecycle.reportError({ code: 'PROGRESSIVE_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'render' }); });
  }
  // Font events provide a coalesced fallback where ResizeObserver is unavailable.
  // A certified flat culling snapshot can retain unaffected custom leases.
  if (!observer && doc.fonts && doc.defaultView) {
    const view = doc.defaultView; const fonts = doc.fonts; let frame: number | undefined; let active = true;
    const refreshFontGeometry = () => {
      if (!active || destroyed || frame !== undefined) return;
      frame = view.requestAnimationFrame(() => {
        frame = undefined; if (!active || destroyed) return;
        try {
          const revision = graphRevision;
          if (options.onlyRenderVisibleElements && cullingIndex && !cullingDirty) for (const id of culledElements.ids()) {
            if (!customNodes.has(id)) culledElements.ensureMounted(id);
            if (destroyed || graphRevision !== revision) return;
          }
          nodeCardRenderer.refreshShapePadding();
          if (!active || destroyed || graphRevision !== revision) return;
          const updates = [...elements].map(([id, nodeElement]) => ({ id, nodeElement, forceUpdate: true }));
          const canReuseCulling = options.onlyRenderVisibleElements && !!cullingIndex && !cullingDirty && culledElements.ids().every(id => customNodes.has(id)) && visibleNodes.every(node => !node.parentId);
          fontExpected = canReuseCulling ? new Map(nodeDimensionChanges(updates).flatMap(change => change.type === 'dimensions' ? [[change.id, change.dimensions] as const] : [])) : new Map();
          if (!active || destroyed || graphRevision !== revision) { fontExpected.clear(); return; }
          const eligible = canReuseCulling && !!cullingIndex && !cullingDirty && viewport.zoom === cullingZoom && [...fontExpected.keys()].every(id => !customNodes.has(id));
          fontCullingPass = !!eligible;
          const stopFontCommit = eligible ? graphState.subscribeChanges(event => { fontCommit = fontCullingPass && event.sources.length === 1 && event.sources[0] === measurementSource ? event.after : undefined; }) : undefined;
          try { canvasApi.updateNodeDimensions(updates); } finally { stopFontCommit?.(); fontCommit = undefined; fontCullingPass = false; fontExpected.clear(); }
        } catch (error) { if (!destroyed) lifecycle.reportError({ code: 'NODE_FONT_MEASUREMENT_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'render' }); }
      });
    };
    fonts.addEventListener('loadingdone', refreshFontGeometry);
    fonts.addEventListener('loadingerror', refreshFontGeometry);
    void fonts.ready.then(refreshFontGeometry).catch(error => { if (active && !destroyed) lifecycle.reportError({ code: 'NODE_FONT_MEASUREMENT_FAILED', message: error instanceof Error ? error.message : String(error), stage: 'render' }); });
    cleanupFontShapeObservation = () => { active = false; fonts.removeEventListener('loadingdone', refreshFontGeometry); fonts.removeEventListener('loadingerror', refreshFontGeometry); if (frame !== undefined) view.cancelAnimationFrame(frame); frame = undefined; };
  }
  return canvasApi;
}
