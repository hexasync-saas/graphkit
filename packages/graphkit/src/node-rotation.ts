import type { WorkflowCanvas, WorkflowCanvasNode, WorkflowCanvasEdge } from './canvas.js';
import { copyValue } from './graph-value.js';
import { equivalentSelection, type GraphStateSnapshot } from './graph-state.js';
import { applyPathEdit, type PathEditPlan } from './path-editing.js';

type Graph = GraphStateSnapshot<WorkflowCanvasNode, WorkflowCanvasEdge>;
type Outcome = 'committed' | 'cancelled' | 'proposed';
export interface WorkflowNodeRotationOptions {
  nodeId: string;
  /** Return the mounted node element whose entire content and handles should rotate. */
  element(): HTMLElement | null | undefined;
  angle(node: Readonly<WorkflowCanvasNode>): number;
  /** Return the same node ID with the desired host-owned rotation data. */
  withAngle(node: WorkflowCanvasNode, angle: number): WorkflowCanvasNode;
  request(plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge>): 'accept' | 'reject' | 'defer';
  transact?(operation: () => Outcome): Outcome;
  onOutcome?(outcome: Outcome): void;
  onEvent?(event: { type: 'start' | 'progress' | 'end' | 'cancel'; nodeId: string; angle: number; outcome?: Outcome }): void;
  onError?(error: unknown): void;
  label?: string;
}

/** Host-owned rotation data and history, with one committed edit per gesture. */
export function bindWorkflowNodeRotation(canvas: WorkflowCanvas, options: WorkflowNodeRotationOptions) {
  if (!options?.nodeId || typeof options.element !== 'function' || typeof options.angle !== 'function' || typeof options.withAngle !== 'function' || typeof options.request !== 'function') throw new TypeError('Invalid node rotation options.');
  const overlay = canvas.createOverlayRenderer<{ label: string; title: string }>(); const owner = options.nodeId; const key = 'node-rotation';
  let customLabel = options.label; let labelButton: HTMLButtonElement | undefined; let nodeName = owner;
  let disposed = false; let mounted = false; let queued = false; let element: HTMLElement | undefined; let originalRotate = ''; let appliedRotate = ''; let appliedAngle: number | undefined;
  let view: Window | null = null; let pointerMedia: MediaQueryList | undefined; let pointerMediaView: Window | null = null; let gestureGeneration = 0;
  let sizingTarget: HTMLElement | undefined; let sizingProbe: HTMLElement | undefined; let sizingObserver: ResizeObserver | undefined;
  type RotationDrag = { pointer: number; before: Graph; initial: number; angle: number; centerX: number; centerY: number; pointerX: number; pointerY: number };
  let drag: RotationDrag | undefined;
  const report = (error: unknown) => { if (options.onError) options.onError(error); else throw error; };
  const checkedAngle = (node: WorkflowCanvasNode) => { const angle = options.angle(node); if (!Number.isFinite(angle)) throw new TypeError('Rotation angle must be finite.'); return angle; };
  const setVisual = (angle: number, isCurrent: () => boolean = () => !disposed) => {
    const target = options.element(); if (!isCurrent()) return; if (!target) throw new Error('Rotatable node is not mounted.');
    if (element !== target) { if (element && element.style.rotate === appliedRotate) element.style.rotate = originalRotate; element = target; originalRotate = target.style.rotate; appliedAngle = undefined; }
    else if (target.style.rotate !== appliedRotate) { originalRotate = target.style.rotate; appliedAngle = undefined; }
    const next = `${angle}deg`;
    if (target.style.rotate === next || (appliedAngle === angle && target.style.rotate === appliedRotate)) { appliedRotate = target.style.rotate; appliedAngle = angle; return; }
    target.style.rotate = next; appliedRotate = target.style.rotate; appliedAngle = angle;
    canvas.updateNodeInternals(owner);
  };
  const stop = () => { const current = view; view = null; current?.removeEventListener('pointermove', move); current?.removeEventListener('pointerup', up); current?.removeEventListener('pointercancel', pointerCancel); current?.removeEventListener('lostpointercapture', pointerCancel); current?.removeEventListener('blur', blurCancel); };
  const schedule = () => { if (disposed || queued) return; queued = true; queueMicrotask(() => { queued = false; if (!disposed) try { sync(); } catch (error) { report(error); } }); };
  const removeSizingProbe = () => { sizingObserver?.disconnect(); sizingObserver = undefined; sizingProbe?.remove(); sizingProbe = undefined; sizingTarget = undefined; };
  const attachSizingProbe = (target: HTMLElement) => {
    if (sizingTarget === target && sizingProbe?.parentNode === target) return;
    removeSizingProbe(); const currentView = target.ownerDocument.defaultView;
    if (!currentView || typeof currentView.ResizeObserver !== 'function') return;
    const probe = target.ownerDocument.createElement('span'); probe.dataset.nodeRotationSizingProbe = ''; probe.dataset.nodeRotationControl = ''; probe.setAttribute('aria-hidden', 'true');
    Object.assign(probe.style, { position: 'absolute', visibility: 'hidden', pointerEvents: 'none', width: 'var(--bh-size-target-touch, 2.75rem)', height: '1px', padding: '0', border: '0' });
    target.append(probe); sizingTarget = target; sizingProbe = probe;
    sizingObserver = new currentView.ResizeObserver(() => schedule()); sizingObserver.observe(probe);
  };
  const pointerMediaChange = () => schedule();
  const cancel = () => { gestureGeneration++; const current = drag; drag = undefined; stop(); schedule(); if (current) options.onEvent?.({ type: 'cancel', nodeId: owner, angle: current.angle }); };
  const cancelFromEvent = () => { try { cancel(); } catch (error) { report(error); } };
  const pointerCancel = (event: PointerEvent) => { if (drag?.pointer === event.pointerId) cancelFromEvent(); };
  const blurCancel = () => { if (drag) cancelFromEvent(); };
  const pointerAngle = (x: number, y: number, cx: number, cy: number) => Math.atan2(y - cy, x - cx) * 180 / Math.PI;
  const move = (event: PointerEvent) => {
    if (!drag || event.pointerId !== drag.pointer) return; const current = drag; event.preventDefault();
    try {
      const snapshot = canvas.graphState.getSnapshot(); if (disposed || drag !== current) return;
      const unchanged = equivalentSelection(snapshot, current.before); if (disposed || drag !== current) return;
      if (!unchanged) { cancel(); return; }
      const center = canvas.flowToScreenPosition({ x: current.centerX, y: current.centerY }); if (disposed || drag !== current) return;
      const previous = pointerAngle(current.pointerX, current.pointerY, center.x, center.y); const next = pointerAngle(event.clientX, event.clientY, center.x, center.y);
      current.angle += ((next - previous + 540) % 360) - 180; current.pointerX = event.clientX; current.pointerY = event.clientY;
      setVisual(current.angle, () => !disposed && drag === current); if (drag === current) options.onEvent?.({ type: 'progress', nodeId: owner, angle: current.angle });
    } catch (error) { try { if (drag === current) cancel(); } catch (cleanup) { report(new AggregateError([error, cleanup], 'Rotation preview and cancellation failed.')); return; } report(error); }
  };
  const commit = (before: Graph, nextAngle: number): Outcome => {
    if (!Number.isFinite(nextAngle)) throw new TypeError('Rotation angle must be finite.');
    const node = before.nodes.find(item => item.id === owner); if (!node) throw new Error('Rotatable node no longer exists.');
    const replacement = options.withAngle(copyValue(node, new WeakMap()), nextAngle);
    if (!replacement || replacement.id !== owner || checkedAngle(replacement) !== nextAngle) throw new Error('Rotation adapter returned an invalid node.');
    const plan: PathEditPlan<WorkflowCanvasNode, WorkflowCanvasEdge> = { before, after: { ...before, nodes: before.nodes.map(item => item.id === owner ? replacement : item) } };
    if (equivalentSelection(plan.before, plan.after)) return 'cancelled';
    const operation = () => { const result = applyPathEdit(canvas.graphState, plan, options.request); if (result === 'committed' && !equivalentSelection(canvas.graphState.getSnapshot(), plan.after)) throw new Error('Graph changed during rotation commit.'); return result; };
    if (!options.transact) return operation();
    let active = true; let called = false; let completed = false; let outcome: Outcome | undefined; let failure: unknown;
    const guarded = () => { if (!active || called) throw new Error('Rotation transaction must execute once synchronously.'); called = true; try { outcome = operation(); completed = true; return outcome; } catch (error) { failure = error; throw error; } };
    try { const result = options.transact(guarded); if (called && !completed) throw failure; if (!called || result !== outcome) throw new Error('Rotation transaction must return its synchronous operation outcome.'); return result; } finally { active = false; }
  };
  const up = (event: PointerEvent) => { if (!drag || event.pointerId !== drag.pointer) return; const current = drag; drag = undefined; stop(); try { const center = canvas.flowToScreenPosition({ x: current.centerX, y: current.centerY }); const previous = pointerAngle(current.pointerX, current.pointerY, center.x, center.y); const last = pointerAngle(event.clientX, event.clientY, center.x, center.y); const angle = current.angle + ((last - previous + 540) % 360) - 180; const outcome = angle === current.initial ? 'cancelled' : commit(current.before, angle); options.onOutcome?.(outcome); options.onEvent?.({ type: 'end', nodeId: owner, angle, outcome }); } catch (error) { report(error); } finally { schedule(); } };
  const begin = (event: PointerEvent) => {
    if (event.defaultPrevented || event.button !== 0 || drag || (event.pointerType === 'touch' && !event.isPrimary)) return;
    const attempt = ++gestureGeneration; let started: RotationDrag | undefined;
    const current = () => !disposed && gestureGeneration === attempt && !drag;
    event.preventDefault(); event.stopPropagation();
    try {
      (event.currentTarget as HTMLElement).focus(); if (!current()) return;
      const before = canvas.graphState.getSnapshot(); if (!current()) return;
      const node = before.nodes.find(item => item.id === owner); const bounds = canvas.getNodeAbsoluteBounds(owner); if (!current()) return;
      if (!node || !bounds) throw new Error('Rotatable node is not visible.'); const center = { x: bounds.x + bounds.width / 2, y: bounds.y + bounds.height / 2 };
      const initial = checkedAngle(node); if (!current()) return;
      const snapshot = canvas.graphState.getSnapshot(); if (!current()) return;
      const unchanged = equivalentSelection(snapshot, before); if (!current()) return; if (!unchanged) throw new Error('Graph changed before rotation.');
      const targetView = options.element()?.ownerDocument.defaultView ?? null; if (!current()) return;
      drag = started = { pointer: event.pointerId, before, initial, angle: initial, centerX: center.x, centerY: center.y, pointerX: event.clientX, pointerY: event.clientY };
      view = targetView; view?.addEventListener('pointermove', move); view?.addEventListener('pointerup', up); view?.addEventListener('pointercancel', pointerCancel); view?.addEventListener('lostpointercapture', pointerCancel); view?.addEventListener('blur', blurCancel);
      options.onEvent?.({ type: 'start', nodeId: owner, angle: initial });
    } catch (error) { try { if (started && drag === started) cancel(); } catch (cleanup) { report(new AggregateError([error, cleanup], 'Rotation setup and cancellation failed.')); return; } report(error); }
  };
  const keydown = (event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey) return;
    if (event.key === 'Escape' && drag) { event.preventDefault(); event.stopPropagation(); cancel(); return; }
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault(); event.stopPropagation();
    try { if (drag) { cancel(); if (disposed || drag) return; } const before = canvas.graphState.getSnapshot(); const node = before.nodes.find(item => item.id === owner); if (!node) throw new Error('Rotatable node no longer exists.'); const angle = checkedAngle(node) + (event.key === 'ArrowRight' ? 1 : -1) * (event.shiftKey ? 15 : 1); const outcome = commit(before, angle); options.onOutcome?.(outcome); } catch (error) { report(error); } finally { schedule(); }
  };
  const sync = () => {
    if (drag) return;
    const generation = gestureGeneration; const isCurrent = () => !disposed && !drag && gestureGeneration === generation;
    const node = canvas.graphState.getNode(owner); if (!isCurrent()) return;
    const bounds = node && canvas.getNodeAbsoluteBounds(owner); if (!isCurrent()) return;
    if (!node || !bounds) { removeSizingProbe(); if (mounted) { overlay.remove(owner, key); mounted = false; } return; }
    const target = options.element(); if (!isCurrent()) return;
    if (!target) { removeSizingProbe(); if (mounted) { overlay.remove(owner, key); mounted = false; } return; }
    const angle = checkedAngle(node); if (!isCurrent()) return;
    setVisual(angle, isCurrent); if (!isCurrent()) return;
    const measuredTarget = element; if (!measuredTarget || disposed) return; attachSizingProbe(measuredTarget); const targetView = measuredTarget.ownerDocument.defaultView;
    if (pointerMediaView !== targetView) {
      pointerMedia?.removeEventListener?.('change', pointerMediaChange); pointerMediaView = targetView;
      pointerMedia = targetView?.matchMedia?.('(any-pointer: coarse)'); pointerMedia?.addEventListener?.('change', pointerMediaChange);
    }
    let targetPixels = 28;
    if (pointerMedia?.matches && targetView) {
      const token = targetView.getComputedStyle(measuredTarget).getPropertyValue('--bh-size-target-touch').trim();
      const match = /^(\d+(?:\.\d+)?)(px|rem)$/.exec(token);
      const rootFontSize = parseFloat(targetView.getComputedStyle(target.ownerDocument.documentElement).fontSize) || 16;
      targetPixels = Math.max(44, match ? Number(match[1]) * (match[2] === 'rem' ? rootFontSize : 1) : 2.75 * rootFontSize);
    }
    const zoom = canvas.getViewport().zoom; const size = targetPixels / zoom; const place = { bounds: { x: bounds.x + bounds.width / 2 - size / 2, y: bounds.y - size - 8 / zoom, width: size, height: size }, zIndex: 2147483645 };
    nodeName = node.label || node.id;
    const texts = { label: customLabel ?? `Rotate ${nodeName}; use left and right arrow keys`, title: customLabel ?? 'Rotate node' };
    if (mounted) overlay.update(owner, key, texts, place);
    else { overlay.mount(owner, key, (container, initial) => { container.dataset.nodeRotationControl = ''; const button = container.ownerDocument.createElement('button'); labelButton = button; button.type = 'button'; button.textContent = '↻'; button.setAttribute('aria-label', initial.label); button.title = initial.title; Object.assign(button.style, { width: '100%', height: '100%', font: 'inherit', padding: '0', color: 'var(--bh-diagram-node-title)', background: 'var(--bh-diagram-node-fill)', border: 'var(--bh-border-width-default) solid var(--bh-color-border-focus)', borderRadius: 'var(--bh-radius-100)', cursor: 'grab', touchAction: 'none' }); button.addEventListener('focus', () => { button.style.outline = 'var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus)'; button.style.outlineOffset = 'var(--bh-state-focus-offset)'; }); button.addEventListener('blur', () => { button.style.outline = ''; }); button.addEventListener('pointerdown', begin); button.addEventListener('keydown', keydown); container.append(button); return { update(next) { button.setAttribute('aria-label', next.label); button.title = next.title; }, dispose() { if (labelButton === button) labelButton = undefined; button.remove(); } }; }, texts, place); mounted = true; }
  };
  const onChange = () => { if (drag && !equivalentSelection(canvas.graphState.getSnapshot(), drag.before)) cancel(); schedule(); };
  const stops = [canvas.on('change', onChange), canvas.onNodeGeometryChange(schedule), canvas.on('viewportChange', schedule)];
  try { sync(); } catch (error) { removeSizingProbe(); for (const off of stops) off(); overlay.destroy(); if (element && element.style.rotate === appliedRotate) element.style.rotate = originalRotate; throw error; }
  return {
    setLabel(label?: string) { if (disposed) throw new Error('Node rotation is destroyed.'); if (label !== undefined && typeof label !== 'string') throw new TypeError('Invalid node rotation label.'); customLabel = label; if (labelButton) { labelButton.setAttribute('aria-label', label ?? `Rotate ${nodeName}; use left and right arrow keys`); labelButton.title = label ?? 'Rotate node'; } schedule(); },
    setAngle(angle: number): Outcome { if (disposed) throw new Error('Node rotation is destroyed.'); if (drag) cancel(); try { const outcome = commit(canvas.graphState.getSnapshot(), angle); options.onOutcome?.(outcome); return outcome; } finally { schedule(); } },
    destroy() {
      if (disposed) return; disposed = true; gestureGeneration++; drag = undefined; stop(); removeSizingProbe(); pointerMedia?.removeEventListener?.('change', pointerMediaChange); pointerMedia = undefined; pointerMediaView = null; const failures: unknown[] = [];
      for (const off of stops) try { off(); } catch (error) { failures.push(error); }
      try { overlay.destroy(); } catch (error) { failures.push(error); }
      try { if (element && element.style.rotate === appliedRotate) { element.style.rotate = originalRotate; if (element.isConnected) canvas.updateNodeInternals(owner); } } catch (error) { failures.push(error); }
      if (failures.length === 1) throw failures[0]; if (failures.length > 1) throw new AggregateError(failures, 'Node rotation cleanup failed.');
    },
  };
}
