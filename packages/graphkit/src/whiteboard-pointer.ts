import { isWorkflowControlLabel, workflowInteractiveRole } from './interactive-roles.js';
import type { WhiteboardPoint, WhiteboardSession } from './whiteboard-session.js';
import { copyWhiteboardAnnotationStyle, whiteboardToneColors, type WhiteboardAnnotationStyle } from './whiteboard-style.js';

/** Connect DOM pointer input to a framework-neutral session. The canvas owns the session. */
export function bindWorkflowWhiteboardPointer(options: {
  root: HTMLElement;
  session: WhiteboardSession;
  screenToFlowPosition(point: WhiteboardPoint): WhiteboardPoint;
  onError(error: unknown): void;
}): { destroy(): void } {
  const { root, session, screenToFlowPosition, onError } = options;
  const scene = root.querySelector<HTMLElement>('[data-workflow-scene]');
  if (!scene) throw new Error('Workflow scene is missing.');
  const doc = root.ownerDocument; const view = doc.defaultView;
  if (!view) throw new Error('Workflow canvas has no window.');
  const svg = doc.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.dataset.whiteboardPreview = ''; svg.setAttribute('aria-hidden', 'true');
  Object.assign(svg.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', overflow: 'visible', pointerEvents: 'none' });
  const layer = doc.createElementNS('http://www.w3.org/2000/svg', 'g');
  layer.style.transformOrigin = '0 0'; layer.style.transform = scene.style.transform; svg.append(layer); root.append(svg);
  const observer = new view.MutationObserver(() => { layer.style.transform = scene.style.transform; });
  observer.observe(scene, { attributes: true, attributeFilter: ['style'] });
  let pointer: number | undefined; let awaiting = false; let pendingSequence = 0; let suppressClick = false; let disposed = false;
  let start: WhiteboardPoint | undefined; let previous: WhiteboardPoint | undefined;
  let pathData = ''; let currentPath: SVGPathElement | undefined; let pathSegments = 0; let dashOffset = 0;
  let previewRevision = 0; let startRevision = 0; let gestureRevision = 0; let lassoClosing: SVGPathElement | undefined; let freehandDot: SVGCircleElement | undefined; let lassoPoints = 0; let annotationStyle: WhiteboardAnnotationStyle | undefined;
  const clear = () => { layer.replaceChildren(); start = undefined; previous = undefined; pathData = ''; currentPath = undefined; pathSegments = 0; dashOffset = 0; lassoClosing = undefined; freehandDot = undefined; lassoPoints = 0; annotationStyle = undefined; };
  const startPath = (point: WhiteboardPoint, dashed: boolean, freehand: boolean) => {
    const path = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('fill', 'none'); path.setAttribute('stroke', freehand ? 'var(--bh-color-border-brand)' : 'var(--bh-color-border-focus)'); path.setAttribute('stroke-width', lassoClosing || freehand ? 'var(--bh-border-width-selected)' : '2'); if (freehand) path.setAttribute('vector-effect', 'non-scaling-stroke'); path.setAttribute('stroke-linecap', 'round'); path.setAttribute('stroke-linejoin', 'round');
    if (freehand && annotationStyle) { if (annotationStyle.tone) path.setAttribute('stroke', whiteboardToneColors(annotationStyle.tone).stroke); if (annotationStyle.strokeWidth !== undefined) path.setAttribute('stroke-width', String(annotationStyle.strokeWidth)); }
    if (dashed) { path.setAttribute('stroke-dasharray', '4 3'); path.setAttribute('stroke-dashoffset', String(-dashOffset)); }
    pathData = `M ${point.x} ${point.y}`; path.setAttribute('d', pathData); layer.append(path); currentPath = path; pathSegments = 0;
  };
  const release = () => { const id = pointer; pointer = undefined; if (id !== undefined && root.hasPointerCapture?.(id)) root.releasePointerCapture(id); };
  const cancel = () => { const started = startRevision; try { session.cancel(); } finally { if (started === startRevision) { pendingSequence++; awaiting = false; release(); if (started === startRevision) clear(); } } };
  const stop = (event: Event) => { event.preventDefault(); event.stopImmediatePropagation(); };
  const showError = (error: unknown) => { if (!disposed) onError(error); else queueMicrotask(() => { throw error; }); };
  const unsubscribe = session.subscribe(event => {
    const revision = ++previewRevision;
    if (event.type === 'start' || event.type === 'cancel' || event.type === 'end') gestureRevision++;
    if (event.type === 'cancel' || event.type === 'end') { if (event.type === 'cancel') { pendingSequence++; awaiting = false; } release(); if (previewRevision === revision) clear(); return; }
    if (event.type === 'start') {
      startRevision++;
      clear(); start = event.point;
      if (event.tool === 'rectangle' || event.tool === 'freehand') {
        const captured = copyWhiteboardAnnotationStyle(session.getAnnotationStyle?.());
        if (disposed || previewRevision !== revision) return;
        annotationStyle = captured;
      }
      if (event.tool === 'rectangle') {
        const rect = doc.createElementNS(svg.namespaceURI, 'rect'); rect.setAttribute('x', String(event.point.x)); rect.setAttribute('y', String(event.point.y)); rect.setAttribute('width', '1'); rect.setAttribute('height', '1'); rect.setAttribute('fill', 'none'); rect.setAttribute('stroke', 'var(--bh-color-border-brand)'); rect.setAttribute('stroke-width', 'var(--bh-border-width-selected)'); rect.setAttribute('vector-effect', 'non-scaling-stroke'); if (annotationStyle?.tone) rect.setAttribute('stroke', whiteboardToneColors(annotationStyle.tone).stroke); if (annotationStyle?.strokeWidth !== undefined) rect.setAttribute('stroke-width', String(annotationStyle.strokeWidth)); layer.append(rect);
      } else {
        previous = event.point;
        startPath(event.point, event.tool === 'lasso' || event.tool === 'erase', event.tool === 'freehand');
        if (event.tool === 'freehand') {
          freehandDot = doc.createElementNS('http://www.w3.org/2000/svg', 'circle');
          freehandDot.setAttribute('cx', String(event.point.x)); freehandDot.setAttribute('cy', String(event.point.y)); freehandDot.setAttribute('r', '1');
          freehandDot.setAttribute('stroke', currentPath!.getAttribute('stroke')!); freehandDot.setAttribute('fill', currentPath!.getAttribute('stroke')!);
          freehandDot.setAttribute('stroke-width', currentPath!.getAttribute('stroke-width')!); freehandDot.setAttribute('vector-effect', 'non-scaling-stroke'); layer.append(freehandDot);
        }
        if (event.tool === 'lasso') {
          currentPath!.setAttribute('stroke-width', 'var(--bh-border-width-selected)');
          // Apply the Beehexa selection-box recipe to the equivalent lasso region:
          // transparent interior and dashed focus border; no graph state is changed.
          lassoClosing = doc.createElementNS('http://www.w3.org/2000/svg', 'path');
          lassoClosing.dataset.whiteboardLassoClosing = '';
          lassoClosing.setAttribute('fill', 'none'); lassoClosing.setAttribute('stroke', 'var(--bh-color-border-focus)');
          lassoClosing.setAttribute('stroke-width', 'var(--bh-border-width-selected)'); lassoClosing.setAttribute('stroke-dasharray', '4 3');
          lassoClosing.setAttribute('visibility', 'hidden'); layer.append(lassoClosing); lassoPoints = 1;
        }
      }
      return;
    }
    if (!start) return;
    const child = layer.firstElementChild;
    if (event.tool === 'rectangle' && child) {
      child.setAttribute('x', String(Math.min(start.x, event.point.x))); child.setAttribute('y', String(Math.min(start.y, event.point.y)));
      child.setAttribute('width', String(Math.max(1, Math.abs(event.point.x - start.x)))); child.setAttribute('height', String(Math.max(1, Math.abs(event.point.y - start.y))));
    } else if (currentPath && previous) {
      freehandDot?.remove(); freehandDot = undefined;
      // Bounded-size path chunks avoid reparsing the entire accumulated stroke on
      // every pointer move; this is a rendering partition, not a gesture limit.
      if (pathSegments === 64) startPath(previous, event.tool === 'lasso' || event.tool === 'erase', event.tool === 'freehand');
      const length = Math.hypot(event.point.x - previous.x, event.point.y - previous.y);
      if (Number.isFinite(length)) dashOffset = (dashOffset + length % 7) % 7;
      pathData += ` L ${event.point.x} ${event.point.y}`; currentPath!.setAttribute('d', pathData); pathSegments++; previous = event.point;
      if (lassoClosing) {
        lassoPoints++;
        lassoClosing.setAttribute('d', `M ${event.point.x} ${event.point.y} L ${start.x} ${start.y}`);
        lassoClosing.setAttribute('visibility', lassoPoints >= 3 ? 'visible' : 'hidden');
      }
    }
  });
  const toFlow = (event: PointerEvent) => screenToFlowPosition({ x: event.clientX, y: event.clientY });
  const down = (event: PointerEvent) => {
    if (disposed || event.defaultPrevented || typeof event.pointerId !== 'number' || session.getTool() === 'select' || event.button !== 0) return;
    const selector = `button,input,select,textarea,a[href],summary,[contenteditable]:not([contenteditable="false"]),[data-no-drag]`;
    const target = event.target instanceof view.Element ? event.target : null;
    const path = event.composedPath(); const rootIndex = path.indexOf(root);
    // Label activation belongs to its associated form control. Inspect the
    // composed path so open shadow trees and adopted cross-realm nodes work.
    if (rootIndex >= 0 && path.slice(0, rootIndex + 1).some(item => {
      const element = item as Element;
      return isWorkflowControlLabel(element);
    })) return;
    const isControl = (item: Element) => { if (item.matches(selector)) return true; const role = workflowInteractiveRole(item); return role !== undefined && !(session.getTool() === 'erase' && role === 'button' && item.hasAttribute('data-edge-hit')); };
    let current = target; while (current) { if (isControl(current)) return; current = current.parentElement; }
    if (rootIndex >= 0 && path.slice(0, rootIndex + 1).some(item => item instanceof view.Element && isControl(item))) return;
    // Pointer capture listeners run from the outer canvas first. A nested canvas
    // owns its own gestures, including when it lives in an open shadow tree.
    if (rootIndex >= 0 && path.slice(0, rootIndex).some(item => item instanceof view.Element && item.classList.contains('graphkit-canvas'))) return;
    if (pointer !== undefined) {
      // A second touch must not start a canvas selection or drag alongside the
      // whiteboard gesture. Controls and nested canvases keep their own input.
      if (event.pointerType === 'touch' && event.pointerId !== pointer) stop(event);
      return;
    }
    // A contact that started elsewhere owns the primary touch; do not begin a
    // whiteboard gesture from a secondary contact entering this canvas.
    if (event.pointerType === 'touch' && !event.isPrimary) return;
    stop(event);
    let started = false; let startedRevision = startRevision; const beforeConversion = gestureRevision;
    try {
      const point = toFlow(event); if (disposed || beforeConversion !== gestureRevision || pointer !== undefined) return;
      if (!session.begin(point, { additive: event.ctrlKey || event.metaKey || event.shiftKey })) return;
      started = true; startedRevision = startRevision; pointer = event.pointerId; root.setPointerCapture?.(event.pointerId);
    } catch (error) {
      try {
        // A failed begin can have installed a different, host-owned gesture.
        if (!disposed && ((started && startedRevision === startRevision) || (!started && !session.getState()))) cancel();
      } catch (cleanup) { showError(new AggregateError([error, cleanup], 'Whiteboard start and cleanup failed.')); return; }
      showError(error);
    }
  };
  const move = (event: PointerEvent) => {
    if (pointer === undefined || pointer !== event.pointerId) return;
    stop(event); const gesture = gestureRevision;
    try { const point = toFlow(event); if (!disposed && gesture === gestureRevision) session.move(point); } catch (error) { try { if (!disposed && gesture === gestureRevision) cancel(); } catch (cleanup) { showError(new AggregateError([error, cleanup], 'Whiteboard move and cleanup failed.')); return; } showError(error); }
  };
  const up = (event: PointerEvent) => {
    if (pointer === undefined || pointer !== event.pointerId) return;
    stop(event); const gesture = gestureRevision;
    try {
      if (event.type === 'pointercancel') { cancel(); return; }
      release(); if (disposed || gesture !== gestureRevision) return; awaiting = true; const sequence = ++pendingSequence;
      suppressClick = true; view.setTimeout(() => { suppressClick = false; }, 0);
      const point = toFlow(event); if (disposed || gesture !== gestureRevision) return;
      void session.end(point).then(() => { if (sequence === pendingSequence) awaiting = false; }, error => {
        if (sequence === pendingSequence) awaiting = false;
        if (disposed && error && typeof error === 'object' && 'name' in error && error.name === 'AbortError') return;
        showError(error);
      });
    } catch (error) { try { if (!disposed && gesture === gestureRevision) cancel(); } catch (cleanup) { showError(new AggregateError([error, cleanup], 'Whiteboard end and cleanup failed.')); return; } showError(error); }
  };
  const click = (event: MouseEvent) => { if (suppressClick) { suppressClick = false; stop(event); } };
  const lost = (event: PointerEvent) => { if (pointer !== undefined && pointer === event.pointerId) { try { cancel(); } catch (error) { showError(error); } } };
  const key = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || (pointer === undefined && !awaiting)) return;
    // Toolbar focus may remain outside the canvas during a gesture. Keep Escape
    // available there, while leaving editors, host dialogs and other canvases alone.
    const path = event.composedPath().filter((item): item is Element => item instanceof view.Element);
    const protectedTarget = 'input,textarea,select,option,[contenteditable]:not([contenteditable="false"]),[role=textbox],[role=combobox],[data-workflow-no-keys],.nokey,dialog,[role=dialog],[role=alertdialog]';
    if (path.some(element => element.matches(protectedTarget))) return;
    const targetCanvas = path.find(element => element.classList.contains('graphkit-canvas'));
    if (targetCanvas && targetCanvas !== root) return;
    stop(event); try { cancel(); } catch (error) { showError(error); }
  };
  const blur = () => { if (pointer !== undefined || awaiting) try { cancel(); } catch (error) { showError(error); } };
  root.addEventListener('click', click, true); root.addEventListener('pointerdown', down, true); root.addEventListener('pointermove', move, true); root.addEventListener('pointerup', up, true); root.addEventListener('pointercancel', up, true); root.addEventListener('lostpointercapture', lost, true); doc.addEventListener('keydown', key, true); view.addEventListener('blur', blur);
  return { destroy() {
    if (disposed) return;
    disposed = true; const failures: unknown[] = [];
    const cleanup = (action: () => void) => { try { action(); } catch (error) { failures.push(error); } };
    cleanup(cancel); cleanup(unsubscribe);
    cleanup(() => root.removeEventListener('click', click, true)); cleanup(() => root.removeEventListener('pointerdown', down, true)); cleanup(() => root.removeEventListener('pointermove', move, true)); cleanup(() => root.removeEventListener('pointerup', up, true)); cleanup(() => root.removeEventListener('pointercancel', up, true)); cleanup(() => root.removeEventListener('lostpointercapture', lost, true)); cleanup(() => doc.removeEventListener('keydown', key, true)); cleanup(() => view.removeEventListener('blur', blur)); cleanup(() => observer.disconnect()); cleanup(() => svg.remove());
    if (failures.length === 1) throw failures[0]; if (failures.length > 1) throw new AggregateError(failures, 'Whiteboard pointer cleanup failed.');
  } };
}
