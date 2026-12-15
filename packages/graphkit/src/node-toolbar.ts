import type { WorkflowOverlayRendererFactory } from './overlay-renderer.js';
import type { WorkflowOverlayControlOptions } from './controls-overlay.js';

export interface WorkflowNodeToolbarNode {
  id: string;
  /** Absolute flow-space bounds. */
  bounds: { x: number; y: number; width: number; height: number };
  selected?: boolean;
  zIndex?: number;
}
export interface WorkflowNodeToolbarPlacement {
  nodes: readonly WorkflowNodeToolbarNode[];
  selectedCount: number;
  zoom: number;
  position?: 'top' | 'right' | 'bottom' | 'left';
  align?: 'start' | 'center' | 'end';
  /** Offset in screen pixels, independent of viewport zoom. */
  offset?: number;
  visible?: boolean;
}
export interface WorkflowNodeToolbarContext<C> { value: C; placement: WorkflowNodeToolbarPlacement }
type Overlay<C> = {
  mount(owner: string, key: string, factory: WorkflowOverlayRendererFactory<C>, context: C, placement: WorkflowOverlayControlOptions): void;
  update(owner: string, key: string, context: C, placement: WorkflowOverlayControlOptions): boolean;
  remove(owner: string, key: string): boolean;
};

/** A source-compatible node toolbar on the existing flow-coordinate overlay. */
export function createWorkflowNodeToolbar<C>(overlay: Overlay<WorkflowNodeToolbarContext<C>>) {
  const validate = (p: WorkflowNodeToolbarPlacement) => {
    if (!p || !Array.isArray(p.nodes) || !Number.isSafeInteger(p.selectedCount) || p.selectedCount < 0 || !Number.isFinite(p.zoom) || p.zoom <= 0 || !Number.isFinite(1 / p.zoom) || !Number.isFinite(p.offset ?? 10) || !Number.isFinite((p.offset ?? 10) / p.zoom) || !['top', 'right', 'bottom', 'left'].includes(p.position ?? 'top') || !['start', 'center', 'end'].includes(p.align ?? 'center') || (p.visible !== undefined && typeof p.visible !== 'boolean')) throw new TypeError('Invalid node toolbar placement.');
    for (const node of p.nodes) if (!node || typeof node.id !== 'string' || !node.id || !node.bounds || ![node.bounds.x, node.bounds.y, node.bounds.width, node.bounds.height, node.bounds.x + node.bounds.width, node.bounds.y + node.bounds.height, node.zIndex ?? 0, (node.zIndex || 1) + 1].every(Number.isFinite) || node.bounds.width < 0 || node.bounds.height < 0 || (node.selected !== undefined && typeof node.selected !== 'boolean')) throw new TypeError('Invalid node toolbar node.');
  };
  const copy = (p: WorkflowNodeToolbarPlacement): WorkflowNodeToolbarPlacement => ({ ...p, nodes: p.nodes.map(node => ({ ...node, bounds: { ...node.bounds } })) });
  const geometry = (p: WorkflowNodeToolbarPlacement) => {
    let left = Infinity; let top = Infinity; let right = -Infinity; let bottom = -Infinity; let zIndex = -Infinity;
    for (const node of p.nodes) { const b = node.bounds; left = Math.min(left, b.x); top = Math.min(top, b.y); right = Math.max(right, b.x + b.width); bottom = Math.max(bottom, b.y + b.height); zIndex = Math.max(zIndex, (node.zIndex || 1) + 1); }
    if (!p.nodes.length) return { placement: { bounds: { x: 0, y: 0, width: 0, height: 0 }, zIndex: 0, visible: false }, shiftX: 0, shiftY: 0 };
    const a = p.align === 'start' ? 0 : p.align === 'end' ? 1 : 0.5; const distance = (p.offset ?? 10) / p.zoom;
    let x = left + (right - left) * a; let y = top - distance; let shiftX = -100 * a; let shiftY = -100;
    if (p.position === 'right') { x = right + distance; y = top + (bottom - top) * a; shiftX = 0; shiftY = -100 * a; }
    else if (p.position === 'bottom') { y = bottom + distance; shiftY = 0; }
    else if (p.position === 'left') { x = left - distance; y = top + (bottom - top) * a; shiftX = -100; shiftY = -100 * a; }
    return { placement: { bounds: { x, y, width: 0, height: 0 }, zIndex, visible: p.visible ?? (p.nodes.length === 1 && !!p.nodes[0]!.selected && p.selectedCount === 1) }, shiftX, shiftY };
  };
  const apply = (element: HTMLElement, p: WorkflowNodeToolbarPlacement) => { const { shiftX, shiftY } = geometry(p); Object.assign(element.style, { position: 'absolute', width: 'max-content', height: 'max-content', transformOrigin: '0 0', transform: `scale(${1 / p.zoom}) translate(${shiftX}%, ${shiftY}%)`, pointerEvents: 'auto' }); };
  return {
    mount(owner: string, key: string, factory: WorkflowOverlayRendererFactory<C>, value: C, p: WorkflowNodeToolbarPlacement): void {
      validate(p); if (typeof factory !== 'function') throw new TypeError('Node toolbar renderer factory is required.');
      const placement = copy(p);
      overlay.mount(owner, key, (container, initial) => {
        const content = container.ownerDocument.createElement('div'); container.append(content); apply(content, initial.placement);
        const renderer = factory(content, initial.value);
        if (!renderer || typeof renderer.update !== 'function' || typeof renderer.dispose !== 'function') { const error = new TypeError('Node toolbar renderer must provide update and dispose.'); if (renderer && typeof renderer.dispose === 'function') { try { renderer.dispose(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Invalid toolbar renderer and cleanup failed.'); } } throw error; }
        return { update(next) { apply(content, next.placement); renderer.update(next.value); }, dispose() { renderer.dispose(); } };
      }, { value, placement }, geometry(placement).placement);
    },
    update(owner: string, key: string, value: C, p: WorkflowNodeToolbarPlacement): boolean { validate(p); const placement = copy(p); return overlay.update(owner, key, { value, placement }, geometry(placement).placement); },
    remove(owner: string, key: string): boolean { return overlay.remove(owner, key); },
  };
}
