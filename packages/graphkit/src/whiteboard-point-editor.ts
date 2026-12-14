import type { WorkflowCanvas, WorkflowCanvasEdge, WorkflowCanvasNode } from './canvas.js';
import { equivalentSelection, type GraphStateSnapshot } from './graph-state.js';
import { applyPathEdit, type PathEditPlan } from './path-editing.js';
import { applyWorkflowChildRect, clampWorkflowCoordinateExtent, resolveWorkflowHierarchy, type WorkflowCoordinateExtent } from './hierarchy.js';
import { createWhiteboardAnnotation, type WhiteboardPoint, type WhiteboardRect } from './whiteboard-geometry.js';
import { whiteboardAnnotationAxisScale } from './whiteboard-annotation-geometry.js';
import { createWorkflowPointHitIndex, type WorkflowPointHit } from './whiteboard-point-hit-index.js';

type Graph = GraphStateSnapshot<WorkflowCanvasNode, WorkflowCanvasEdge>;
type Annotation = { kind: 'freehand'; points: WhiteboardPoint[]; originalWidth?: number | null; originalHeight?: number | null };
function annotation(node: WorkflowCanvasNode): Annotation {
  const item = (node.data as { whiteboard?: Annotation } | undefined)?.whiteboard;
  if (node.type !== 'whiteboard-freehand' || !item || item.kind !== 'freehand' || !Array.isArray(item.points) || !item.points.length || (item.originalWidth != null && (!Number.isFinite(item.originalWidth) || item.originalWidth < 0)) || (item.originalHeight != null && (!Number.isFinite(item.originalHeight) || item.originalHeight < 0)) || item.points.some(p => !p || !Number.isFinite(p.x) || !Number.isFinite(p.y))) throw new TypeError('Invalid freehand annotation.');
  return item;
}
/** Read the displayed points in flow coordinates, including the current resize scale. */
export function getWorkflowFreehandPoints(node: WorkflowCanvasNode, bounds: WhiteboardRect): WhiteboardPoint[] {
  const data = annotation(node);
  if (![bounds.x, bounds.y, bounds.width, bounds.height].every(Number.isFinite) || bounds.width < 0 || bounds.height < 0) throw new TypeError('Invalid annotation bounds.');
  const scaleX = whiteboardAnnotationAxisScale(bounds.width, data.originalWidth); const scaleY = whiteboardAnnotationAxisScale(bounds.height, data.originalHeight);
  return data.points.map(point => { const result = { x: bounds.x + point.x * scaleX, y: bounds.y + point.y * scaleY }; if (!Number.isFinite(result.x) || !Number.isFinite(result.y)) throw new RangeError('Freehand point exceeds finite coordinates.'); return result; });
}
/** Rebase graph-space points while preserving node origin, parent, identity and other metadata. */
export function planWorkflowFreehandPoints(graph: Graph, nodeId: string, bounds: WhiteboardRect, points: readonly WhiteboardPoint[], defaultOrigin: readonly [number, number] = [0, 0], parentBounds?: WhiteboardRect, measured?: ReadonlyMap<string, WhiteboardRect>, globalExtent?: WorkflowCoordinateExtent, hierarchyOptions: import('./hierarchy.js').WorkflowHierarchyOptions = {}): PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge> {
  const node = graph.nodes.find(item => item.id === nodeId); if (!node) throw new Error('Freehand annotation does not exist.');
  const old = annotation(node); getWorkflowFreehandPoints(node, bounds); const geometry = createWhiteboardAnnotation('freehand', points);
  const width = Math.max(geometry.width, 1); const height = Math.max(geometry.height, 1); const origin = node.origin ?? defaultOrigin;
  const position = node.parentId && !parentBounds ? { x: node.position.x + geometry.x - bounds.x + origin[0] * (width - bounds.width), y: node.position.y + geometry.y - bounds.y + origin[1] * (height - bounds.height) } : { x: geometry.x - (parentBounds?.x ?? 0) + origin[0] * width, y: geometry.y - (parentBounds?.y ?? 0) + origin[1] * height };
  if (![position.x, position.y].every(Number.isFinite)) throw new RangeError('Freehand position exceeds finite coordinates.');
  const data = node.data as Record<string, unknown>;
  const whiteboard = { ...old, points: geometry.points, originalWidth: width, originalHeight: height };
  let edited = graph.nodes.map(item => item.id === nodeId ? { ...item, position, width, height, data: { ...data, whiteboard } } : item);
  if (node.expandParent && node.parentId) {
    const defaults = graph.nodes.map(item => ({ ...item, origin: item.origin ?? defaultOrigin, width: measured?.get(item.id)?.width ?? item.width ?? 240, height: measured?.get(item.id)?.height ?? item.height ?? 48 }));
    const resolved = resolveWorkflowHierarchy(defaults, [], hierarchyOptions);
    if (resolved.invalidIds.length) throw new Error('Cannot edit an invalid hierarchy.');
    const rects = new Map(resolved.rects); for (const [id, box] of measured ?? []) rects.set(id, box);
    const baseline = defaults.map(item => {
      const box = rects.get(item.id)!; const parent = item.parentId ? rects.get(item.parentId) : undefined; const anchor = item.origin;
      if (item.parentId && !parent) throw new Error('Freehand parent geometry is unavailable.');
      return { ...item, position: { x: box.x - (parent?.x ?? 0) + anchor[0] * box.width, y: box.y - (parent?.y ?? 0) + anchor[1] * box.height } };
    });
    const moved = applyWorkflowChildRect(baseline, nodeId, { x: geometry.x, y: geometry.y, width, height }, hierarchyOptions);
    const movedRects = resolveWorkflowHierarchy(moved, [], hierarchyOptions).rects; const actual = movedRects.get(nodeId);
    if (!actual || actual.x !== geometry.x || actual.y !== geometry.y || actual.width !== width || actual.height !== height) throw new RangeError('Freehand edit cannot fit the parent or ancestor extent.');
    if (globalExtent) for (const [index, item] of moved.entries()) {
      const prior = baseline[index]!; if (equivalentSelection(item.position, prior.position) && item.width === prior.width && item.height === prior.height) continue;
      if (!item.parentId && Array.isArray(item.extent)) continue;
      const rect = movedRects.get(item.id)!; const limited = clampWorkflowCoordinateExtent(rect, globalExtent);
      if (limited.x !== rect.x || limited.y !== rect.y) throw new RangeError('Expanded freehand geometry exceeds the canvas extent.');
    }
    edited = moved.map((item, index) => {
      const original = graph.nodes[index]!; const prior = baseline[index]!;
      const changedPosition = item.position.x !== prior.position.x || item.position.y !== prior.position.y;
      const changedWidth = item.width !== prior.width; const changedHeight = item.height !== prior.height;
      return { ...original, ...(changedPosition ? { position: item.position } : {}), ...(changedWidth ? { width: item.width } : {}), ...(changedHeight ? { height: item.height } : {}), ...(item.id === nodeId ? { position: item.position, width, height, data: { ...data, whiteboard } } : {}) };
    });
  }
  return { before: graph, after: { ...graph, nodes: edited } };
}

/** Interactive point handles for selected freehand nodes. The host owns decision and history. */
export function bindWorkflowFreehandPointEditor(canvas: WorkflowCanvas, options: {
  request(plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>): 'accept' | 'reject' | 'defer';
  transact?(operation: () => 'committed' | 'cancelled' | 'proposed'): 'committed' | 'cancelled' | 'proposed';
  onOutcome?(outcome: 'committed' | 'cancelled' | 'proposed'): void;
  onError?(error: unknown): void;
  /** Accessible label for a zero-based point index; may be replaced when locale changes. */
  pointLabel?(node: Readonly<WorkflowCanvasNode>, index: number): string;
}) {
  const overlay = canvas.createOverlayRenderer<{ label: string; dotPercent: number }>(); const mounted = new Map<string, number>();
  const buttons = new Map<string, HTMLButtonElement>(); const ownedButtons = new WeakSet<HTMLButtonElement>();
  const buttonKey = (id: string, index: number) => JSON.stringify([id, index]);
  let hitIndex = createWorkflowPointHitIndex([], 24); let lastHit: { x:number; y:number; id:string; index:number } | undefined;
  let pointLabel = options.pointLabel;
  let disposed = false; let queued = false; let enabled = true; let pointerView: Window | null = null;
  const sizingTargets = new Set<HTMLElement>(); let sizingTarget: HTMLElement | undefined; let pointerMedia: MediaQueryList | undefined; let pointerMediaView: Window | null = null;
  let sizingProbe: HTMLElement | undefined; let sizingObserver: ResizeObserver | undefined;
  let drag: { pointer: number; id: string; index: number; before: Graph; bounds: WhiteboardRect; points: WhiteboardPoint[]; point: WhiteboardPoint; pointerStart: WhiteboardPoint; button: HTMLButtonElement; policy: ReturnType<WorkflowCanvas['getNodeGeometryPolicy']>; parentBounds?: WhiteboardRect; measured?: Map<string, WhiteboardRect> } | undefined;
  const report = (error: unknown) => { if (options.onError) options.onError(error); else throw error; };
  const targetSize = () => {
    const target = sizingTarget; const view = target?.ownerDocument.defaultView;
    if (!target || !view) return 24;
    const coarse = pointerMedia?.matches ?? false; const fallback = coarse ? 2.75 : 1.5;
    const token = view.getComputedStyle(target).getPropertyValue(coarse ? '--bh-size-target-touch' : '--bh-size-target-minimum').trim();
    const match = /^(\d+(?:\.\d+)?)(px|rem)$/.exec(token);
    const rootFont = parseFloat(view.getComputedStyle(target.ownerDocument.documentElement).fontSize) || 16;
    return Math.max(coarse ? 44 : 24, match ? Number(match[1]) * (match[2] === 'rem' ? rootFont : 1) : fallback * rootFont);
  };
  const placement = (point: WhiteboardPoint, pixels: number) => { const radius = pixels / (2 * canvas.getViewport().zoom); return { bounds: { x: point.x - radius, y: point.y - radius, width: radius * 2, height: radius * 2 }, zIndex: 2147483645 }; };
  const readGeometry = (graph: Graph) => new Map(graph.nodes.flatMap(item => { const rect = canvas.getNodeAbsoluteBounds(item.id); return rect ? [[item.id, rect] as const] : []; }));
  const commit = (before: Graph, id: string, bounds: WhiteboardRect, points: WhiteboardPoint[], policy: ReturnType<WorkflowCanvas['getNodeGeometryPolicy']>, parentBounds?: WhiteboardRect, measured?: Map<string, WhiteboardRect>) => {
    const node = before.nodes.find(item => item.id === id); if (!node) throw new Error('Freehand annotation does not exist.');
    const checkPolicy = () => {
      if (!equivalentSelection(canvas.getNodeGeometryPolicy(), policy)) throw new Error('Node geometry policy changed during freehand edit.');
      if (!equivalentSelection(canvas.getNodeAbsoluteBounds(id), bounds) || (node.parentId && !equivalentSelection(canvas.getNodeAbsoluteBounds(node.parentId), parentBounds)) || (measured && !equivalentSelection([...readGeometry(before)], [...measured]))) throw new Error('Node geometry changed during freehand edit.');
    };
    checkPolicy();
    if (node.parentId && !parentBounds) throw new Error('Freehand parent geometry is unavailable.');
    const plan = planWorkflowFreehandPoints(before, id, bounds, points, policy.nodeOrigin, parentBounds, measured, policy.nodeExtent, policy.parentPolicy === undefined ? {} : { parentPolicy: policy.parentPolicy });
    const next = plan.after.nodes.find(item => item.id === id)!; const geometry = createWhiteboardAnnotation('freehand', points);
    const rect = { x: geometry.x, y: geometry.y, width: next.width!, height: next.height! };
    const checkExtent = (extent: readonly [readonly [number, number], readonly [number, number]], parent?: WhiteboardRect) => { const limited = clampWorkflowCoordinateExtent(rect, extent, parent); if (limited.x !== rect.x || limited.y !== rect.y) throw new RangeError('Freehand edit exceeds node extent.'); };
    if (Array.isArray(node.extent)) checkExtent(node.extent as WorkflowCoordinateExtent, parentBounds);
    if (policy.nodeExtent && (node.parentId || !Array.isArray(node.extent))) checkExtent(policy.nodeExtent);
    if (node.extent === 'parent' && parentBounds && !node.expandParent) checkExtent([[0, 0], [parentBounds.width, parentBounds.height]], parentBounds);
    if (equivalentSelection(plan.before, plan.after)) return 'cancelled' as const;
    const operation = () => { const result = applyPathEdit(canvas.graphState, plan, proposal => { checkPolicy(); const decision = options.request(proposal); checkPolicy(); return decision; }); if (result === 'committed' && !equivalentSelection(canvas.graphState.getSnapshot(), plan.after)) throw new Error('Graph changed during freehand commit.'); return result; };
    if (!options.transact) return operation();
    let active = true; let called = false; let completed = false; let outcome: ReturnType<typeof operation> | undefined; let failure: unknown;
    const guarded = () => {
      if (!active || called) throw new Error('Freehand transaction must execute its operation once synchronously.');
      called = true;
      try { outcome = operation(); completed = true; return outcome; }
      catch (error) { failure = error; throw error; }
    };
    try {
      const result = options.transact(guarded);
      if (called && !completed) throw failure;
      if (!called || result !== outcome) throw new Error('Freehand transaction must return its synchronous operation outcome.');
      return result;
    } finally { active = false; }
  };
  const schedule = () => { if (disposed || queued) return; queued = true; queueMicrotask(() => { queued = false; if (!disposed) try { sync(); } catch (error) { report(error); } }); };
  const updateSizingProbe = () => { if (sizingProbe) sizingProbe.style.width = pointerMedia?.matches ? 'var(--bh-size-target-touch, 2.75rem)' : 'var(--bh-size-target-minimum, 1.5rem)'; };
  const attachSizingProbe = () => {
    sizingObserver?.disconnect(); sizingObserver = undefined; sizingProbe?.remove(); sizingProbe = undefined;
    const target = sizingTarget; const view = target?.ownerDocument.defaultView;
    if (disposed || !target || !view || typeof view.ResizeObserver !== 'function') return;
    const probe = target.ownerDocument.createElement('span'); probe.dataset.freehandSizingProbe = ''; sizingProbe = probe;
    Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', pointerEvents: 'none', height: '1px', padding: '0', border: '0' });
    updateSizingProbe(); target.append(probe); sizingObserver = new view.ResizeObserver(() => schedule()); sizingObserver.observe(probe);
  };
  const pointerMediaChange = () => { updateSizingProbe(); schedule(); };
  const move = (event: PointerEvent) => { if (!drag || event.pointerId !== drag.pointer) return; event.preventDefault(); const cursor = canvas.screenToFlowPosition({ x: event.clientX, y: event.clientY }); const original = drag.points[drag.index]!; drag.point = { x: original.x + cursor.x - drag.pointerStart.x, y: original.y + cursor.y - drag.pointerStart.y }; drag.button.style.transform = `translate(${drag.point.x - original.x}px, ${drag.point.y - original.y}px)`; };
  const stopPointer = () => { const view = pointerView; pointerView = null; view?.removeEventListener('pointermove', move); view?.removeEventListener('pointerup', up); view?.removeEventListener('pointercancel', cancelPointer); view?.removeEventListener('lostpointercapture', cancelPointer); view?.removeEventListener('blur', cancelOnBlur); };
  const cancel = () => { if (drag) drag.button.style.transform = ''; drag = undefined; stopPointer(); schedule(); };
  const cancelOnBlur = () => { if (drag) cancel(); };
  const cancelPointer = (event: PointerEvent) => { if (drag && event.pointerId === drag.pointer) cancel(); };
  const up = (event: PointerEvent) => { if (!drag || event.pointerId !== drag.pointer) return; const current = drag; current.button.style.transform = ''; drag = undefined; stopPointer(); try { const cursor = canvas.screenToFlowPosition({ x: event.clientX, y: event.clientY }); const original = current.points[current.index]!; current.points[current.index] = { x: original.x + cursor.x - current.pointerStart.x, y: original.y + cursor.y - current.pointerStart.y }; const point = current.points[current.index]!; const outcome = point.x === original.x && point.y === original.y ? 'cancelled' : commit(current.before, current.id, current.bounds, current.points, current.policy, current.parentBounds, current.measured); options.onOutcome?.(outcome); } catch (error) { report(error); } finally { schedule(); } };
  const key = (id: string, index: number, event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape' && drag) { event.preventDefault(); cancel(); return; }
    const delta = ({ ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] } as Record<string, number[]>)[event.key]; if (!delta) return;
    event.preventDefault(); event.stopPropagation();
    try { if (drag) { cancel(); if (disposed || drag) return; } const before = canvas.graphState.getSnapshot(); const node = before.nodes.find(item => item.id === id); const bounds = canvas.getNodeAbsoluteBounds(id); if (!node || !bounds) throw new Error('Freehand annotation is no longer visible.'); const points = getWorkflowFreehandPoints(node, bounds); const point = points[index]; if (!point) throw new Error('Freehand point no longer exists.'); const step = event.shiftKey ? 10 : 1; points[index] = { x: point.x + delta[0]! * step, y: point.y + delta[1]! * step }; const outcome = commit(before, id, bounds, points, canvas.getNodeGeometryPolicy(), node.parentId ? canvas.getNodeAbsoluteBounds(node.parentId) : undefined, node.expandParent && node.parentId ? readGeometry(before) : undefined); options.onOutcome?.(outcome); } catch (error) { report(error); }
  };
  const sync = () => {
    if (drag) return;
    const pixels = targetSize();
    const hitPoints: WorkflowPointHit[] = [];
    const nodes = canvas.graphState.getNodes?.() ?? canvas.graphState.getSnapshot().nodes; const selected = enabled ? nodes.filter(node => node.selected && node.type === 'whiteboard-freehand') : []; const keep = new Map<string, number>();
    overlay.batch(() => {
    for (const node of selected) {
      const bounds = canvas.getNodeAbsoluteBounds(node.id); if (!bounds) continue;
      const points = getWorkflowFreehandPoints(node, bounds); keep.set(node.id, points.length);
      for (const [index, point] of points.entries()) {
        const name = `point-${index}`; const place = placement(point, pixels);
        const label = pointLabel ? pointLabel(node, index) : `Move freehand point ${index + 1} of ${node.label ?? node.id}`;
        if (typeof label !== 'string' || !label.trim()) throw new TypeError('Freehand point label must be a nonempty string.');
        if (index < (mounted.get(node.id) ?? 0)) overlay.update(node.id, name, { label, dotPercent: 1400 / pixels }, place);
        else { overlay.mount(node.id, name, (container, initial) => {
          container.dataset.freehandPointEditor = '';
          const button = container.ownerDocument.createElement('button'); buttons.set(buttonKey(node.id, index), button); ownedButtons.add(button); button.type = 'button'; button.setAttribute('aria-label', initial.label); button.dataset.freehandPoint = String(index); button.dataset.freehandOwner = node.id;
          Object.assign(button.style, { width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '0', border: '0', background: 'transparent', cursor: 'move', touchAction: 'none' });
          const dot = container.ownerDocument.createElement('span'); dot.setAttribute('aria-hidden', 'true');
          Object.assign(dot.style, { width: `${initial.dotPercent}%`, height: `${initial.dotPercent}%`, boxSizing: 'border-box', border: 'var(--bh-border-width-default) solid var(--bh-color-border-focus)', borderRadius: '50%', background: 'var(--bh-color-surface)', pointerEvents: 'none' }); button.append(dot);
          const needsSizing = !sizingTarget; sizingTargets.add(container); sizingTarget ??= container; if (needsSizing) schedule(); const currentView = container.ownerDocument.defaultView;
          if (pointerMediaView !== currentView) { pointerMedia?.removeEventListener?.('change', pointerMediaChange); pointerMediaView = currentView; pointerMedia = currentView?.matchMedia?.('(any-pointer: coarse)'); pointerMedia?.addEventListener?.('change', pointerMediaChange); schedule(); }
          if (needsSizing) attachSizingProbe();
          button.addEventListener('focus', () => { button.style.outline = 'var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus)'; button.style.outlineOffset = 'var(--bh-state-focus-offset)'; });
          button.addEventListener('blur', () => { button.style.outline = ''; button.style.outlineOffset = ''; });
          button.addEventListener('keydown', event => key(node.id, index, event));
          button.addEventListener('pointerdown', event => {
            if (event.defaultPrevented || event.button !== 0 || drag || (event.pointerType === 'touch' && !event.isPrimary)) return;
            event.preventDefault(); event.stopPropagation();
            try {
              if (queued) sync();
              const root = button.getRootNode() as Document | ShadowRoot;
              const stack = typeof root.elementsFromPoint === 'function' ? root.elementsFromPoint(event.clientX, event.clientY) : [];
              const eligible = new Set<HTMLButtonElement>();
              if (stack.includes(button)) for (const item of stack) {
                if (item instanceof container.ownerDocument.defaultView!.HTMLButtonElement && ownedButtons.has(item)) { eligible.add(item); continue; }
                if (sizingTargets.has(item as HTMLElement) || (item.hasAttribute('data-workflow-control-owner') && !!item.firstElementChild && sizingTargets.has(item.firstElementChild as HTMLElement)) || item.contains(button)) continue;
                break;
              }
              if (!eligible.size) eligible.add(button);
              const cursor = canvas.screenToFlowPosition({ x: event.clientX, y: event.clientY });
              const nearest = hitIndex.nearest(cursor.x, cursor.y, eligible);
              let chosen = nearest.find(item => item.button === button) ?? nearest[0];
              if (chosen) {
                const tied = nearest.filter(item => item.x === chosen!.x && item.y === chosen!.y);
                if (tied.length > 1 && lastHit?.x === chosen.x && lastHit.y === chosen.y) { const prior = tied.findIndex(item => item.id === lastHit!.id && item.index === lastHit!.index); if (prior >= 0) chosen = tied[(prior + 1) % tied.length]!; }
                lastHit = { x:chosen.x, y:chosen.y, id:chosen.id, index:chosen.index };
              } else { lastHit = undefined; chosen = {id:node.id,index,x:cursor.x,y:cursor.y,button}; }
              const before = canvas.graphState.getSnapshot(); const current = before.nodes.find(item => item.id === chosen!.id); const box = canvas.getNodeAbsoluteBounds(chosen.id);
              if (!current || !box) throw new Error('Freehand annotation is no longer visible.'); const currentPoints = getWorkflowFreehandPoints(current, box); if (!currentPoints[chosen.index]) throw new Error('Freehand point no longer exists.');
              drag = { pointer:event.pointerId, id:chosen.id, index:chosen.index, before, bounds:box, points:currentPoints, point:currentPoints[chosen.index]!, pointerStart:cursor, button:chosen.button, policy:canvas.getNodeGeometryPolicy(), parentBounds:current.parentId ? canvas.getNodeAbsoluteBounds(current.parentId) : undefined, measured:current.expandParent && current.parentId ? readGeometry(before) : undefined };
              const view = container.ownerDocument.defaultView; pointerView = view; view?.addEventListener('pointermove', move); view?.addEventListener('pointerup', up); view?.addEventListener('pointercancel', cancelPointer); view?.addEventListener('lostpointercapture', cancelPointer); view?.addEventListener('blur', cancelOnBlur); chosen.button.focus();
            } catch (error) { report(error); }
          });
          container.append(button); return { update(next) { button.setAttribute('aria-label', next.label); dot.style.width = `${next.dotPercent}%`; dot.style.height = `${next.dotPercent}%`; }, dispose() { buttons.delete(buttonKey(node.id, index)); ownedButtons.delete(button); sizingTargets.delete(container); if (sizingTarget === container) { sizingTarget = sizingTargets.values().next().value; attachSizingProbe(); } button.remove(); } };
        }, { label, dotPercent: 1400 / pixels }, place); mounted.set(node.id, index + 1); }
        const button = buttons.get(buttonKey(node.id, index)); if (button) hitPoints.push({id:node.id,index,x:point.x,y:point.y,button});
      }
    }
    for (const [id, count] of mounted) for (let i = count - 1; i >= (keep.get(id) ?? 0); i--) { overlay.remove(id, `point-${i}`); if (i) mounted.set(id, i); else mounted.delete(id); }
    });
    hitIndex = createWorkflowPointHitIndex(hitPoints, pixels / canvas.getViewport().zoom);
  };
  const stops = [canvas.on('change', schedule), canvas.onNodeGeometryChange(schedule), canvas.on('viewportChange', schedule)];
  try { sync(); } catch (error) { disposed = true; sizingObserver?.disconnect(); sizingProbe?.remove(); pointerMedia?.removeEventListener?.('change', pointerMediaChange); for (const stop of stops) stop(); overlay.destroy(); throw error; }
  return { setPointLabel(formatter?: (node: Readonly<WorkflowCanvasNode>, index: number) => string) { if (disposed) throw new Error('Freehand point editor is destroyed.'); if (formatter !== undefined && typeof formatter !== 'function') throw new TypeError('Invalid freehand point label formatter.'); pointLabel = formatter; schedule(); }, setEnabled(value: boolean) { if (disposed) throw new Error('Freehand point editor is destroyed.'); if (typeof value !== 'boolean') throw new TypeError('Invalid freehand editor state.'); enabled = value; if (!enabled && drag) cancel(); schedule(); }, destroy() { if (disposed) return; disposed = true; drag = undefined; stopPointer(); sizingObserver?.disconnect(); sizingProbe?.remove(); sizingObserver = undefined; sizingProbe = undefined; pointerMedia?.removeEventListener?.('change', pointerMediaChange); pointerMedia = undefined; pointerMediaView = null; sizingTarget = undefined; sizingTargets.clear(); for (const stop of stops) stop(); overlay.destroy(); } };
}
