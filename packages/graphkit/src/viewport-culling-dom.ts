import { workflowCullingContainsFocus } from './viewport-culling-focus.js';
import { createWorkflowCulledCardProxy } from './viewport-culling-card-proxy.js';
import { createWorkflowCustomCullingLease, type WorkflowCustomCullingCapability } from './viewport-culling-custom.js';
/** Internal ownership of detached built-in nodes and their accessible placeholders. */
export function createWorkflowCulledElements(doc: Document, hooks: { onSuspend?(element: HTMLElement): void; onMount?(element: HTMLElement): void } = {}) {
  type BuiltinEntry = { kind: 'builtin'; element: HTMLElement; proxy: HTMLElement };
  type CustomEntry = { kind: 'custom'; element: HTMLElement; lease: ReturnType<typeof createWorkflowCustomCullingLease<HTMLElement>> };
  const entries = new Map<string, BuiltinEntry | CustomEntry>();
  let disposed = false;
  const ensureMounted = (id: string, focus?: HTMLElement | SVGElement): boolean => {
    const item = entries.get(id); if (!item) return false;
    if (item.kind === 'custom') return item.lease.restore(focus);
    if (!item.proxy.isConnected) throw new Error(`Cannot remount culled node '${id}': its placeholder was removed.`);
    item.proxy.replaceWith(item.element); entries.delete(id); hooks.onMount?.(item.element); if (focus?.isConnected && item.element.contains(focus)) focus.focus({ preventScroll: true }); return true;
  };
  return {
    suspend(id: string, element: HTMLElement, options: { preserveCardSemantics?: boolean; custom?: WorkflowCustomCullingCapability } = {}): boolean {
      if (disposed) throw new Error('Culled elements are disposed.');
      if (entries.has(id) || !element.isConnected || workflowCullingContainsFocus(element)) return false;
      if (options.custom) {
        const capability = options.custom; let notified = false;
        let manager: ReturnType<typeof createWorkflowCustomCullingLease<HTMLElement>>;
        manager = createWorkflowCustomCullingLease(element, {
          revision: () => capability.revision(),
          snapshotForExport: capability.snapshotForExport ? (target, signal) => capability.snapshotForExport!(target, signal) : undefined,
          prepare(target) {
            const lease = capability.prepare(target, focus => ensureMounted(id, focus));
            if (!lease) return null;
            const proxy = lease.proxy;
            return {
              proxy,
              suspended() { proxy.dataset.workflowCullingProxy = id; entries.set(id, { kind: 'custom', element, lease: manager }); notified = true; hooks.onSuspend?.(element); lease.suspended(); },
              resume() { try { lease.resume(); } finally { entries.delete(id); if (notified) { notified = false; hooks.onMount?.(element); } } },
              abort() { try { lease.abort(); } finally { entries.delete(id); if (notified) { notified = false; hooks.onMount?.(element); } } },
            };
          },
        });
        return manager.suspend();
      }
      const card = options.preserveCardSemantics ? createWorkflowCulledCardProxy(element, target => { if (ensureMounted(id)) target.focus({ preventScroll: true }); }) : undefined;
      if (options.preserveCardSemantics && !card) return false;
      const proxy = doc.createElement('div'); proxy.dataset.workflowCullingProxy = id;
      for (const attr of [...element.attributes]) if (attr.name === 'role' || attr.name.startsWith('aria-')) proxy.setAttribute(attr.name, attr.value);
      proxy.tabIndex = element.tabIndex;
      Object.assign(proxy.style, { position: 'absolute', width: '1px', height: '1px', padding: '0', margin: '0', overflow: 'hidden', clipPath: 'inset(50%)', whiteSpace: 'nowrap', border: '0' });
      proxy.addEventListener('focus', () => { if (ensureMounted(id)) element.focus({ preventScroll: true }); });
      if (card) proxy.append(card);
      // Built-in handles are separate keyboard stops; preserve their order and names.
      for (const handle of element.querySelectorAll<HTMLElement>('[data-handle-id][data-handle-kind]')) {
        const target = doc.createElement('div'); target.dataset.workflowCullingHandleProxy = '';
        for (const attr of [...handle.attributes]) if (attr.name === 'role' || attr.name.startsWith('aria-')) target.setAttribute(attr.name, attr.value);
        target.tabIndex = handle.tabIndex;
        target.addEventListener('focus', () => { if (ensureMounted(id)) handle.focus({ preventScroll: true }); });
        proxy.append(target);
      }
      hooks.onSuspend?.(element);
      try { element.replaceWith(proxy); entries.set(id, { kind: 'builtin', element, proxy }); return true; }
      catch (error) { hooks.onMount?.(element); throw error; }
    },
    ensureMounted,
    has(id: string) { return entries.has(id); },
    ids() { return [...entries.keys()]; },
    /** Capture a batch revision guard before any custom serializers run. */
    customRevisionGuard(): () => void {
      const snapshot = [...entries];
      const revisions = new Map<string, string | number | symbol>();
      for (const [id, item] of snapshot) if (item.kind === 'custom') revisions.set(id, item.lease.revision());
      return () => {
        if (entries.size !== snapshot.length || snapshot.some(([id, item]) => entries.get(id) !== item)) throw new Error('Culled graph changed during export capture.');
        for (const [id, item] of snapshot) if (item.kind === 'custom' && !Object.is(revisions.get(id), item.lease.revision())) throw new Error(`Custom renderer '${id}' changed during export capture.`);
        if (entries.size !== snapshot.length || snapshot.some(([id, item]) => entries.get(id) !== item)) throw new Error('Culled graph changed during export capture.');
      };
    },
    /** Detached clones only; the staging host must not mutate the live scene or its elements. */
    clones() { return [...entries].map(([id, item]) => { if (item.kind === 'custom') throw new Error('Custom culling snapshots require captureClones.'); return { id, element: item.element.cloneNode(true) as HTMLElement }; }); },
    captureClones(signal?: AbortSignal): { items: { id: string; element: HTMLElement; custom?: true }[]; dispose(): void } {
      const items: { id: string; element: HTMLElement; custom?: true }[] = []; const cleanups: (() => void)[] = []; const snapshotEntries = [...entries];
      const dispose = () => { const errors: unknown[] = []; for (const cleanup of cleanups.splice(0).reverse()) try { cleanup(); } catch (error) { errors.push(error); } if (errors.length === 1) throw errors[0]; if (errors.length) throw new AggregateError(errors, 'Custom culling snapshot cleanup failed.'); };
      try {
        const revisions = new Map<string, string | number | symbol>();
        for (const [id, item] of snapshotEntries) if (item.kind === 'custom') revisions.set(id, item.lease.revision());
        for (const [id, item] of snapshotEntries) {
          if (item.kind === 'builtin') items.push({ id, element: item.element.cloneNode(true) as HTMLElement });
          else { const snapshot = item.lease.snapshotForExport(signal); cleanups.push(() => snapshot.dispose()); if (snapshot.element.dataset.nodeId !== id) throw new Error(`Custom culling export snapshot is missing node '${id}'.`); items.push({ id, element: snapshot.element, custom: true }); }
        }
        if (entries.size !== snapshotEntries.length || snapshotEntries.some(([id, item]) => entries.get(id) !== item)) throw new Error('Culled graph changed during export capture.');
        for (const [id, item] of snapshotEntries) if (item.kind === 'custom' && !Object.is(revisions.get(id), item.lease.revision())) throw new Error(`Custom renderer '${id}' changed during export capture.`);
        if (entries.size !== snapshotEntries.length || snapshotEntries.some(([id, item]) => entries.get(id) !== item)) throw new Error('Culled graph changed during export capture.');
      } catch (error) { try { dispose(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Custom culling capture and cleanup failed.'); } throw error; }
      return { items, dispose };
    },
    restoreAll() { for (const id of [...entries.keys()]) ensureMounted(id); },
    destroy() { if (disposed) return; for (const id of [...entries.keys()]) ensureMounted(id); disposed = true; },
  };
}
