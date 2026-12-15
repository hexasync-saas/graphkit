import { createWorkflowControlsOverlay, type WorkflowOverlayControlOptions } from './controls-overlay.js';

export interface WorkflowOverlayRendererInstance<C> { update(context: C): void; dispose(): void }
export type WorkflowOverlayRendererFactory<C> = (container: HTMLElement, context: C) => WorkflowOverlayRendererInstance<C>;

/**
 * Adapts host-owned interactive renderers to the existing flow-coordinate control
 * layer. The host supplies geometry, updates, and a focus fallback; this instance
 * owns its wrappers and renderer lifetimes only.
 */
export function createWorkflowOverlayRenderer<C = unknown>(scene: HTMLElement, options: { focusFallback?: (ownerId: string, key: string) => HTMLElement | null | undefined; passThrough?: boolean; onStackingChange?: () => void; /** @internal Canvas-owned control provenance. */ controlOwners?: WeakMap<Element, string> } = {}) {
  if (options.passThrough !== undefined && typeof options.passThrough !== 'boolean') throw new TypeError('Invalid overlay pointer policy.');
  const overlay = createWorkflowControlsOverlay(scene, options);
  const entries = new Map<string, WorkflowOverlayRendererInstance<C>>();
  const placements = new Map<string, { placement: WorkflowOverlayControlOptions; container: HTMLElement }>(); let destroyed = false;
  let batchDepth = 0; let batchChanged = false;
  const changed = () => { if (batchDepth) batchChanged = true; else options.onStackingChange?.(); };
  const copyPlacement = (placement: WorkflowOverlayControlOptions) => ({ ...placement, bounds: { ...placement.bounds } });
  const domPlacement = (placement: WorkflowOverlayControlOptions) => options.onStackingChange ? { ...placement, zIndex: 0 } : placement;
  const idOf = (owner: string, key: string) => JSON.stringify([owner, key]);
  const check = (owner: string, key: string, placement: WorkflowOverlayControlOptions) => {
    if (!owner || !key || typeof owner !== 'string' || typeof key !== 'string') throw new TypeError('Overlay owner and key are required.');
    const bounds = placement?.bounds;
    if (!bounds || ![bounds.x, bounds.y, bounds.width, bounds.height, placement.zIndex].every(Number.isFinite) || bounds.width < 0 || bounds.height < 0 || (!options.onStackingChange && !Number.isSafeInteger(placement.zIndex)) || (placement.visible !== undefined && typeof placement.visible !== 'boolean')) throw new TypeError('Invalid overlay placement.');
  };
  const remove = (owner: string, key: string): boolean => {
    const id = idOf(owner, key); const instance = entries.get(id); if (!instance) return false;
    // Focus fallback can synchronously destroy this renderer. Transfer ownership
    // before invoking it so the nested destroy cannot dispose the instance twice.
    entries.delete(id);
    let removed: boolean;
    try { removed = overlay.remove(owner, key); }
    catch (error) {
      if (!destroyed) entries.set(id, instance);
      else try { instance.dispose(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Overlay removal and cleanup failed.'); }
      throw error;
    }
    if (!removed && !destroyed) { entries.set(id, instance); return false; }
    placements.delete(id);
    let disposalError: unknown; let disposalFailed = false;
    try { instance.dispose(); } catch (error) { disposalError = error; disposalFailed = true; }
    try { changed(); } catch (error) { if (disposalFailed) throw new AggregateError([disposalError, error], 'Overlay disposal and stacking update failed.'); throw error; }
    if (disposalFailed) throw disposalError;
    return removed;
  };
  return {
    /** Group synchronous placement changes into one stacking recalculation. */
    batch(operation: () => void): void {
      if (destroyed) throw new Error('Overlay renderer is destroyed.');
      if (typeof operation !== 'function') throw new TypeError('Overlay batch operation is required.');
      batchDepth++;
      let failed = false; let failure: unknown;
      try { operation(); } catch (error) { failed = true; failure = error; }
      batchDepth--;
      if (!batchDepth && batchChanged) {
        batchChanged = false;
        try { options.onStackingChange?.(); } catch (error) {
          if (failed) throw new AggregateError([failure, error], 'Overlay batch and stacking update failed.');
          throw error;
        }
      }
      if (failed) throw failure;
    },
    mount(owner: string, key: string, factory: WorkflowOverlayRendererFactory<C>, context: C, placement: WorkflowOverlayControlOptions): void {
      if (destroyed) throw new Error('Overlay renderer is destroyed.'); check(owner, key, placement);
      const id = idOf(owner, key); if (entries.has(id)) throw new Error('Overlay owner and key are already mounted.');
      if (typeof factory !== 'function') throw new TypeError('Overlay renderer factory is required.');
      const container = scene.ownerDocument.createElement('div'); Object.assign(container.style, { width: '100%', height: '100%' });
      let instance: WorkflowOverlayRendererInstance<C>;
      try { instance = factory(container, context); }
      catch (error) { container.remove(); throw error; }
      if (!instance || typeof instance.update !== 'function' || typeof instance.dispose !== 'function') {
        container.remove(); const error = new TypeError('Overlay renderer must provide update and dispose.');
        if (instance && typeof instance.dispose === 'function') { try { instance.dispose(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Invalid overlay renderer and cleanup failed.'); } }
        throw error;
      }
      try {
        if (destroyed || entries.has(id)) throw new Error('Overlay renderer changed during mount.');
        overlay.mount(owner, key, container, domPlacement(placement));
        if (options.passThrough) container.style.pointerEvents = 'none';
        entries.set(id, instance); placements.set(id, { placement: copyPlacement(placement), container });
      } catch (error) {
        container.remove();
        try { instance.dispose(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Overlay mount and cleanup failed.'); }
        throw error;
      }
      try { changed(); }
      catch (error) {
        // A stacking callback can replace or remove this entry reentrantly. Only
        // roll back the instance that this mount still owns.
        if (entries.get(id) !== instance) throw error;
        try { remove(owner, key); }
        catch (cleanup) { throw new AggregateError([error, cleanup], 'Overlay mount notification and rollback failed.'); }
        throw error;
      }
    },
    update(owner: string, key: string, context: C, placement: WorkflowOverlayControlOptions): boolean {
      if (destroyed) throw new Error('Overlay renderer is destroyed.'); check(owner, key, placement);
      const instance = entries.get(idOf(owner, key)); if (!instance) return false;
      instance.update(context);
      if (destroyed || entries.get(idOf(owner, key)) !== instance) return false;
      const updated = overlay.update(owner, key, domPlacement(placement));
      if (!updated || destroyed || entries.get(idOf(owner, key)) !== instance) return false;
      placements.set(idOf(owner, key), { placement: copyPlacement(placement), container: placements.get(idOf(owner, key))!.container });
      changed(); return true;
    },
    /** @internal Canvas stacking integration. */
    getStackingLevels(): number[] { return [...placements.values()].map(entry => entry.placement.zIndex); },
    /** @internal Canvas stacking integration. */
    applyStackingRanks(ranks: ReadonlyMap<number, number>): void { for (const { placement, container } of placements.values()) { const rank = ranks.get(placement.zIndex); if (rank !== undefined && container.parentElement) container.parentElement.style.zIndex = String(rank * 2 + 2); } },
    /** @internal Visible host content participates in full-scene export bounds. */
    getVisibleElements(): HTMLElement[] { return [...placements.values()].filter(entry => entry.placement.visible !== false).map(entry => entry.container); },
    remove(owner: string, key: string): boolean { if (destroyed) return false; return remove(owner, key); },
    destroy(): void {
      if (destroyed) return; destroyed = true;
      const failures: unknown[] = [];
      for (const [id, instance] of [...entries]) {
        const [owner, key] = JSON.parse(id) as [string, string];
        try { if (overlay.remove(owner, key)) { entries.delete(id); instance.dispose(); } } catch (error) { failures.push(error); }
      }
      try { overlay.destroy(); } catch (error) { failures.push(error); }
      for (const [id, instance] of entries) { entries.delete(id); try { instance.dispose(); } catch (error) { failures.push(error); } }
      placements.clear();
      try { changed(); } catch (error) { failures.push(error); }
      if (failures.length) throw new AggregateError(failures, 'Overlay renderer cleanup failed.');
    },
  };
}
