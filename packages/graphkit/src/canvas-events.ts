import { minimapClickPosition } from './minimap-click.js';
import { isWorkflowControlLabel, matchesWorkflowControl } from './interactive-roles.js';
import type { GraphStateEdge, GraphStateNode } from './graph-state.js';
import { snapshotWorkflowEventData } from './graph-value.js';
export { snapshotWorkflowEventData } from './graph-value.js';

export type WorkflowCanvasPointerEventType =
  | 'nodeClick' | 'nodeDoubleClick' | 'nodeContextMenu' | 'nodeMouseEnter' | 'nodeMouseMove' | 'nodeMouseLeave'
  | 'edgeClick' | 'edgeDoubleClick' | 'edgeContextMenu' | 'edgeMouseEnter' | 'edgeMouseMove' | 'edgeMouseLeave'
  | 'miniMapClick'
  | 'miniMapNodeClick' | 'miniMapNodeDoubleClick' | 'miniMapNodeMouseEnter' | 'miniMapNodeMouseMove' | 'miniMapNodeMouseLeave'
  | 'paneClick' | 'paneContextMenu' | 'paneScroll' | 'paneMouseEnter' | 'paneMouseMove' | 'paneMouseLeave';
export type WorkflowCanvasPointerEvent<N, E> = Readonly<{
  type: WorkflowCanvasPointerEventType;
  instance: symbol;
  nativeEvent: MouseEvent | PointerEvent | WheelEvent | KeyboardEvent;
  target: Readonly<{ kind: 'pane' } | { kind: 'miniMap'; position: Readonly<{ x: number; y: number }> } | { kind: 'node'; node: Readonly<N> } | { kind: 'miniMapNode'; node: Readonly<N>; connectedEdges: readonly Readonly<E>[] } | { kind: 'edge'; edge: Readonly<E> }>;
}>;
export interface WorkflowCanvasEvents<N, E> {
  readonly instance: symbol;
  subscribe(listener: (event: WorkflowCanvasPointerEvent<N, E>) => void): () => void;
  destroy(): void;
}

/** Bind input observations without altering DOM behavior or taking ownership of graph state. */
export function createWorkflowCanvasEvents<N extends GraphStateNode, E extends GraphStateEdge>(options: {
  root: HTMLElement;
  getNode(id: string): N | undefined;
  /** Resolve canvas-owned wrappers without treating host content attributes as nodes. */
  getNodeIdForElement?(element: Element): string | undefined;
  getControlOwnerForElement?(element: Element): string | undefined;
  getEdge(id: string): E | undefined;
  /** Resolve canvas-owned edge elements without trusting host descendant attributes. */
  getEdgeIdForElement?(element: Element): string | undefined;
  isEdgeLabelElement?(element: Element): boolean;
  /** Incident edges in committed graph order, captured once before event listeners. */
  getConnectedEdges?(id: string): readonly E[];
  shouldCaptureMinimapEdges?(type: WorkflowCanvasPointerEventType): boolean;
  /** Pane enter/move are suppressed while the host's selection gesture is active. */
  isSelecting?(event: PointerEvent): boolean;
  /** Hover notifications for a node are suppressed while that node is dragging. */
  isNodeDragging?(id: string): boolean;
}): WorkflowCanvasEvents<N, E> {
  const { root } = options; const view = root.ownerDocument.defaultView;
  if (!view) throw new Error('A browser window is required for canvas events.');
  const instance = Symbol('workflow-canvas'); const listeners = new Set<(event: WorkflowCanvasPointerEvent<N, E>) => void>();
  let destroyed = false;
  type Hit = { kind: 'node' | 'edge' | 'miniMapNode'; id: string } | { kind: 'pane' };
  const nestedCanvas = (target: EventTarget | null) => {
    for (let element = target instanceof view.Element ? target : null; element && element !== root; element = element.parentElement) if (element.classList.contains('graphkit-canvas')) return true;
    return false;
  };
  const nestedEvent = (event: Event) => {
    const path = event.composedPath(); const end = path.indexOf(root);
    return end >= 0 && path.slice(0, end).some(part => part instanceof view.Element && part.classList.contains('graphkit-canvas'));
  };
  const hit = (target: EventTarget | null): Hit | undefined => {
    if (!(target instanceof view.Element) || !root.contains(target) || nestedCanvas(target)) return undefined;
    const miniNode = target.closest('[data-minimap-node]');
    if (miniNode && root.contains(miniNode)) return { kind: 'miniMapNode', id: miniNode.getAttribute('data-minimap-node')! };
    let owner: Element | null = null;
    if (options.getControlOwnerForElement) {
      for (let element: Element | null = target; element && element !== root; element = element.parentElement) if (options.getControlOwnerForElement(element) !== undefined) { owner = element; break; }
    } else owner = target.closest('[data-workflow-control-owner]');
    if (owner && root.contains(owner)) {
      const edgeToolbar = target.closest('[data-workflow-edge-toolbar]');
      if (edgeToolbar && owner.contains(edgeToolbar)) return undefined;
      return { kind: 'node', id: options.getControlOwnerForElement ? options.getControlOwnerForElement(owner)! : owner.getAttribute('data-workflow-control-owner')! };
    }
    if (options.getNodeIdForElement) {
      for (let element: Element | null = target; element && element !== root; element = element.parentElement) {
        if (element.classList.contains('graphkit-canvas')) return undefined;
        const id = options.getNodeIdForElement(element);
        if (id !== undefined) return { kind: 'node', id };
      }
    } else {
      const node = target.closest('[data-node-id]');
      if (node && root.contains(node)) return { kind: 'node', id: node.getAttribute('data-node-id')! };
    }
    if (options.getEdgeIdForElement) {
      for (let element: Element | null = target; element && element !== root; element = element.parentElement) {
        const id = options.getEdgeIdForElement(element); if (id !== undefined) return { kind: 'edge', id };
      }
    } else {
      const edge = target.closest('[data-edge-hit], [data-edge-id], [data-edge-label], [data-edge-label-background], [data-renderer-edge], [data-renderer-edge-label]');
      if (edge && root.contains(edge)) return { kind: 'edge', id: (edge.getAttribute('data-edge-hit') ?? edge.getAttribute('data-edge-id') ?? edge.getAttribute('data-edge-label') ?? edge.getAttribute('data-edge-label-background') ?? edge.getAttribute('data-renderer-edge') ?? edge.getAttribute('data-renderer-edge-label'))! };
    }
    if (target === root || target.matches('[data-workflow-scene]') || (target.tagName.toLowerCase() === 'svg' && target.parentElement?.matches('[data-workflow-scene]'))) return { kind: 'pane' };
    return undefined;
  };
  const same = (a: Hit | undefined, b: Hit | undefined) => !!a && !!b && a.kind === b.kind && (a.kind === 'pane' || (b.kind !== 'pane' && a.id === b.id));
  // Node and edge layers are inside the pane; controls and overview surfaces are not.
  const inPane = (target: EventTarget | null) => {
    if (!(target instanceof view.Element) || !root.contains(target)) return false;
    if (target.closest('[data-workflow-controls-overlay], [data-workflow-jump-host], .graphkit-minimap')) return false;
    for (let element: Element | null = target; element && element !== root; element = element.parentElement) if (options.getControlOwnerForElement ? options.getControlOwnerForElement(element) !== undefined : element.hasAttribute('data-workflow-control-owner')) return false;
    const found = hit(target); return !!found && found.kind !== 'miniMapNode';
  };
  const emit = (kind: Hit, suffix: string, nativeEvent: MouseEvent | PointerEvent | WheelEvent | KeyboardEvent) => {
    const item = kind.kind === 'node' || kind.kind === 'miniMapNode' ? options.getNode(kind.id) : kind.kind === 'edge' ? options.getEdge(kind.id) : undefined;
    if (kind.kind !== 'pane' && !item) return;
    const captured = kind.kind === 'pane' ? undefined : snapshotWorkflowEventData(item);
    const type = `${kind.kind}${suffix}` as WorkflowCanvasPointerEventType;
    const incident = kind.kind === 'miniMapNode' && (options.shouldCaptureMinimapEdges?.(type) ?? true) ? snapshotWorkflowEventData(options.getConnectedEdges?.(kind.id) ?? []) : [];
    let error: unknown; let failed = false;
    for (const listener of [...listeners]) if (!destroyed && listeners.has(listener)) {
      try {
        const target = kind.kind === 'pane' ? Object.freeze({ kind: 'pane' as const }) : kind.kind === 'miniMapNode' ? Object.freeze({ kind: 'miniMapNode' as const, node: snapshotWorkflowEventData(captured as N), connectedEdges: snapshotWorkflowEventData(incident) }) : kind.kind === 'node' ? Object.freeze({ kind: 'node' as const, node: snapshotWorkflowEventData(captured as N) }) : Object.freeze({ kind: 'edge' as const, edge: snapshotWorkflowEventData(captured as E) });
        listener(Object.freeze({ type, instance, nativeEvent, target }));
      } catch (caught) { if (!failed) { error = caught; failed = true; } }
    }
    if (failed) throw error;
  };
  let miniPointer: { id: string; pointerId: number; x: number; y: number; moved: boolean; minimap: HTMLElement } | undefined;
  let suppressMiniClick: string | undefined; let lastMiniClick: string | undefined; let previousMiniClick: string | undefined;
  const onMinimap = (target: EventTarget | null) => target instanceof view.Element && !!target.closest('.graphkit-minimap') && root.contains(target);
  // Group disclosure is a separate action, even when its overlay belongs to a node.
  const isGroupToggle = (event: Event) => {
    const path = event.composedPath(); const end = path.indexOf(root);
    return end >= 0 && path.slice(0, end).some(part => part instanceof view.Element && part.hasAttribute('data-group-toggle'));
  };
  // Node and edge-label content can own buttons, fields and other controls.
  // Preserve host interactions while leaving the overlay-owner contract intact.
  const isInteractiveNodeContent = (event: Event, onlyEdgeLabel = false) => {
    const path = event.composedPath(); const end = path.indexOf(root);
    if (end < 0) return false;
    const selector = `button, input, select, textarea, a[href], summary, [contenteditable]:not([contenteditable="false"]), [data-no-drag]`;
    let interactive = false;
    for (const part of path.slice(0, end)) if (part instanceof view.Element) {
      if (options.getControlOwnerForElement ? options.getControlOwnerForElement(part) !== undefined : part.hasAttribute('data-workflow-control-owner')) return false;
      if (isWorkflowControlLabel(part) || matchesWorkflowControl(part, selector)) interactive = true;
      if (options.getNodeIdForElement ? options.getNodeIdForElement(part) !== undefined : part.hasAttribute('data-node-id')) return !onlyEdgeLabel && interactive;
      if (options.isEdgeLabelElement ? options.isEdgeLabelElement(part) : part.hasAttribute('data-renderer-edge-label')) return interactive;
    }
    return false;
  };
  const pointerDown = (event: PointerEvent) => { if (nestedEvent(event)) return; const target = hit(event.target); const minimap = event.target instanceof view.Element ? event.target.closest<HTMLElement>('.graphkit-minimap') : null; suppressMiniClick = undefined; miniPointer = target?.kind === 'miniMapNode' && event.button === 0 && minimap ? { id: target.id, pointerId: event.pointerId, x: event.clientX, y: event.clientY, moved: false, minimap } : undefined; };
  const pointerUp = (event: PointerEvent) => {
    if (nestedEvent(event)) return;
    if (!miniPointer || miniPointer.pointerId !== event.pointerId) return;
    const completed = miniPointer; miniPointer = undefined;
    const autoHidden = completed.minimap.hidden && root.contains(completed.minimap);
    if (!completed.moved && Math.hypot(event.clientX - completed.x, event.clientY - completed.y) < 3 && (onMinimap(event.target) || autoHidden)) {
      suppressMiniClick = completed.id; previousMiniClick = lastMiniClick; lastMiniClick = completed.id;
      // Recentring can hide the minimap before Chromium dispatches click; pointerup is the terminal event.
      emit({ kind: 'miniMapNode', id: completed.id }, 'Click', event);
    }
  };
  const pointerCancel = (event: PointerEvent) => { if (nestedEvent(event)) return; if (miniPointer?.pointerId === event.pointerId) miniPointer = undefined; suppressMiniClick = undefined; };
  const click = (event: MouseEvent) => {
    if (nestedEvent(event) || isGroupToggle(event) || isInteractiveNodeContent(event)) return;
    const target = hit(event.target);
    if (event.detail > 0 && suppressMiniClick && onMinimap(event.target) && (!target || (target.kind === 'miniMapNode' && target.id === suppressMiniClick))) { suppressMiniClick = undefined; return; }
    suppressMiniClick = undefined;
    if (target?.kind === 'miniMapNode') { previousMiniClick = lastMiniClick; lastMiniClick = target.id; } else { previousMiniClick = undefined; lastMiniClick = undefined; }
    if (target) emit(target, 'Click', event);
  };
  const doubleClick = (event: MouseEvent) => { if (nestedEvent(event) || isGroupToggle(event) || isInteractiveNodeContent(event)) return; const target = hit(event.target) ?? (onMinimap(event.target) && lastMiniClick && previousMiniClick === lastMiniClick ? { kind: 'miniMapNode' as const, id: lastMiniClick } : undefined); if (target && target.kind !== 'pane') emit(target, 'DoubleClick', event); };
  const context = (event: MouseEvent) => { if (nestedEvent(event) || isInteractiveNodeContent(event, true)) return; const target = hit(event.target); if (target && target.kind !== 'miniMapNode') emit(target, 'ContextMenu', event); };
  const keydown = (event: KeyboardEvent) => {
    if (nestedEvent(event) || (event.key !== 'ContextMenu' && !(event.shiftKey && event.key === 'F10'))) return;
    if (isInteractiveNodeContent(event, true)) return;
    const target = event.target instanceof view.Element ? event.target : null;
    // Inspect the composed path: event.target is retargeted at shadow boundaries.
    // A contenteditable=false descendant stops inheritance from an editable ancestor.
    const path = event.composedPath(); const rootIndex = path.indexOf(root);
    let editable: boolean | undefined;
    for (const part of rootIndex >= 0 ? path.slice(0, rootIndex + 1) : []) if (part instanceof view.Element) {
      if (part.matches('input,textarea,select,option,a[href],[data-workflow-no-keys]')) return;
      if (editable === undefined) {
        const value = part.getAttribute('contenteditable')?.toLowerCase();
        if (value === '' || value === 'true' || value === 'plaintext-only') editable = true;
        else if (value === 'false') editable = false;
      }
    }
    if (root.parentElement?.closest('input,textarea,select,option,a[href],[data-workflow-no-keys]')) return;
    if (editable === undefined) for (let part = root.parentElement; part; part = part.parentElement) {
      const value = part.getAttribute('contenteditable')?.toLowerCase();
      if (value === '' || value === 'true' || value === 'plaintext-only') { editable = true; break; }
      if (value === 'false') break;
    }
    if (editable) return;
    const item = hit(target); if (item && item.kind !== 'miniMapNode') emit(item, 'ContextMenu', event);
  };
  const notify = (event: PointerEvent, pane: boolean, target: Hit | undefined, suffix: string) => {
    let error: unknown; let failed = false;
    if (pane) try { emit({ kind: 'pane' }, suffix, event); } catch (caught) { error = caught; failed = true; }
    if (!destroyed && target && target.kind !== 'pane') try { if (target.kind !== 'node' || !options.isNodeDragging?.(target.id)) { if (!destroyed) emit(target, suffix, event); } } catch (caught) { if (failed) error = new AggregateError([error, caught], 'Pane and element event listeners failed.'); else { error = caught; failed = true; } }
    if (failed) throw error;
  };
  const over = (event: PointerEvent) => { if (nestedEvent(event)) return; const target = hit(event.target); notify(event, inPane(event.target) && !inPane(event.relatedTarget) && !options.isSelecting?.(event), target && !same(target, hit(event.relatedTarget)) ? target : undefined, 'MouseEnter'); };
  const out = (event: PointerEvent) => { if (nestedEvent(event)) return; const target = hit(event.target); notify(event, inPane(event.target) && !inPane(event.relatedTarget), target && !same(target, hit(event.relatedTarget)) ? target : undefined, 'MouseLeave'); };
  const move = (event: PointerEvent) => { if (nestedEvent(event)) return; if (miniPointer && miniPointer.pointerId === event.pointerId && Math.hypot(event.clientX - miniPointer.x, event.clientY - miniPointer.y) >= 3) miniPointer.moved = true; notify(event, inPane(event.target) && !options.isSelecting?.(event), hit(event.target), 'MouseMove'); };
  // Vue Flow emits nodeClick first, then the SVG's click as the event bubbles.
  const minimapClick = (event: MouseEvent) => {
    if (nestedEvent(event) || !(event.target instanceof view.Element) || nestedCanvas(event.target)) return;
    const minimap = event.target.closest('.graphkit-minimap');
    const svg = minimap?.querySelector(':scope > svg');
    if (!(svg instanceof view.SVGSVGElement) || !svg.contains(event.target) || !root.contains(svg)) return;
    const position = minimapClickPosition(svg, event); if (!position) return;
    let error: unknown; let failed = false;
    for (const listener of [...listeners]) if (!destroyed && listeners.has(listener)) {
      try { listener(Object.freeze({ type: 'miniMapClick', instance, nativeEvent: event, target: Object.freeze({ kind: 'miniMap', position: Object.freeze({ ...position }) }) })); }
      catch (caught) { if (!failed) { error = caught; failed = true; } }
    }
    if (failed) throw error;
  };
  const wheel = (event: WheelEvent) => { if (nestedEvent(event)) return; const target = hit(event.target); if (target?.kind === 'pane') emit(target, 'Scroll', event); };
  root.addEventListener('click', minimapClick);
  root.addEventListener('click', click, true); root.addEventListener('dblclick', doubleClick, true); root.addEventListener('contextmenu', context, true); root.addEventListener('keydown', keydown, true);
  root.addEventListener('pointerdown', pointerDown, true); root.addEventListener('pointerup', pointerUp, true); root.addEventListener('pointercancel', pointerCancel, true); root.addEventListener('pointerover', over, true); root.addEventListener('pointerout', out, true); root.addEventListener('pointermove', move, true); root.addEventListener('wheel', wheel, true);
  return { instance, subscribe(listener) { if (destroyed) throw new Error('Canvas events are disposed.'); listeners.add(listener); return () => { listeners.delete(listener); }; }, destroy() { if (destroyed) return; destroyed = true; listeners.clear(); miniPointer = undefined; suppressMiniClick = undefined; root.removeEventListener('click', minimapClick); root.removeEventListener('click', click, true); root.removeEventListener('dblclick', doubleClick, true); root.removeEventListener('contextmenu', context, true); root.removeEventListener('keydown', keydown, true); root.removeEventListener('pointerdown', pointerDown, true); root.removeEventListener('pointerup', pointerUp, true); root.removeEventListener('pointercancel', pointerCancel, true); root.removeEventListener('pointerover', over, true); root.removeEventListener('pointerout', out, true); root.removeEventListener('pointermove', move, true); root.removeEventListener('wheel', wheel, true); } };
}
