import type { WorkflowOverlayRendererFactory } from './overlay-renderer.js';
import type { WorkflowOverlayControlOptions } from './controls-overlay.js';

export interface WorkflowEdgeToolbarPlacement {
  /** Flow coordinates of the edge anchor. */
  x: number;
  y: number;
  /** Current viewport zoom; the toolbar keeps its screen-space size. */
  zoom: number;
  selected?: boolean;
  visible?: boolean;
  zIndex?: number;
  alignX?: 'left' | 'center' | 'right';
  alignY?: 'top' | 'center' | 'bottom';
}
type Overlay<C> = {
  mount(owner: string, key: string, factory: WorkflowOverlayRendererFactory<C>, context: C, placement: WorkflowOverlayControlOptions): void;
  update(owner: string, key: string, context: C, placement: WorkflowOverlayControlOptions): boolean;
  remove(owner: string, key: string): boolean;
};
export interface WorkflowEdgeToolbarContext<C> { value: C; placement: WorkflowEdgeToolbarPlacement }

/**
 * Mount host-owned toolbar content on an existing canvas overlay. The host owns
 * edge anchor, selection and viewport updates, as well as overlay lifetime.
 */
export function createWorkflowEdgeToolbar<C>(overlay: Overlay<WorkflowEdgeToolbarContext<C>>) {
  const check = (placement: WorkflowEdgeToolbarPlacement) => {
    if (!placement || ![placement.x, placement.y, placement.zoom, placement.zIndex ?? 0].every(Number.isFinite) || placement.zoom <= 0 || !Number.isFinite((placement.zIndex ?? 0) + 1) || (placement.selected !== undefined && typeof placement.selected !== 'boolean') || (placement.visible !== undefined && typeof placement.visible !== 'boolean') || !['left', 'center', 'right'].includes(placement.alignX ?? 'center') || !['top', 'center', 'bottom'].includes(placement.alignY ?? 'center')) throw new TypeError('Invalid edge toolbar placement.');
  };
  const placementOf = (p: WorkflowEdgeToolbarPlacement): WorkflowOverlayControlOptions => ({ bounds: { x: p.x, y: p.y, width: 0, height: 0 }, zIndex: (p.zIndex ?? 0) + 1, visible: p.visible ?? p.selected ?? false });
  const apply = (element: HTMLElement, p: WorkflowEdgeToolbarPlacement) => {
    const x = { left: '0%', center: '-50%', right: '-100%' }[p.alignX ?? 'center'];
    const y = { top: '0%', center: '-50%', bottom: '-100%' }[p.alignY ?? 'center'];
    Object.assign(element.style, { position: 'absolute', width: 'max-content', height: 'max-content', transformOrigin: '0 0', transform: `scale(${1 / p.zoom}) translate(${x}, ${y})`, pointerEvents: 'auto' });
  };
  return {
    mount(owner: string, key: string, factory: WorkflowOverlayRendererFactory<C>, context: C, placement: WorkflowEdgeToolbarPlacement): void {
      check(placement);
      if (typeof factory !== 'function') throw new TypeError('Edge toolbar renderer factory is required.');
      overlay.mount(owner, key, (container, initial) => {
        container.dataset.workflowEdgeToolbar = '';
        const content = container.ownerDocument.createElement('div'); container.append(content); apply(content, initial.placement);
        const renderer = factory(content, initial.value);
        if (!renderer || typeof renderer.update !== 'function' || typeof renderer.dispose !== 'function') {
          const error = new TypeError('Edge toolbar renderer must provide update and dispose.');
          if (renderer && typeof renderer.dispose === 'function') { try { renderer.dispose(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Invalid toolbar renderer and cleanup failed.'); } }
          throw error;
        }
        return { update(next) { apply(content, next.placement); renderer.update(next.value); }, dispose() { renderer.dispose(); } };
      }, { value: context, placement: { ...placement } }, placementOf(placement));
    },
    update(owner: string, key: string, context: C, placement: WorkflowEdgeToolbarPlacement): boolean {
      check(placement);
      return overlay.update(owner, key, { value: context, placement: { ...placement } }, placementOf(placement));
    },
    remove(owner: string, key: string): boolean { return overlay.remove(owner, key); },
  };
}
