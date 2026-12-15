import { workflowCullingContainsFocus } from './viewport-culling-focus.js';
import { createWorkflowCustomCullingLease, type WorkflowCustomCullingCapability } from './viewport-culling-custom.js';
export interface WorkflowCulledEdgePart { name: string; element: SVGElement; custom?: WorkflowCustomCullingCapability<SVGElement> }
function composedContains(root: Element, target: Element): boolean {
  let current: Node | null = target;
  while (current) {
    if (current === root) return true;
    const parent: Node | null = current.parentNode;
    current = parent ?? ('host' in current ? (current as ShadowRoot).host : null);
  }
  return false;
}
/** Internal ownership of edge pieces across their original SVG layers. */
export function createWorkflowCulledEdges(doc: Document, hooks: { onSuspend?(id: string): void; onMount?(id: string): void } = {}) {
  type Part = { name: string; element: SVGElement; proxy?: SVGGElement; parent?: Node; next?: Node | null; lease?: ReturnType<typeof createWorkflowCustomCullingLease<SVGElement>>; mounted: boolean };
  type Entry = { parts: Part[]; notified: boolean; restoring: boolean };
  const entries = new Map<string, Entry>(); let disposed = false;
  const ensureMounted = (id: string, focus?: HTMLElement | SVGElement): boolean => {
    const entry = entries.get(id); if (!entry || entry.restoring) return false;
    // Validate before touching the scene so a removed placeholder cannot partially restore an edge.
    if (entry.parts.some(item => item.mounted && item.proxy && !item.parent?.isConnected)) throw new Error(`Cannot remount culled edge '${id}': its original layer was removed.`);
    entry.restoring = true;
    try {
      for (const item of [...entry.parts].reverse()) {
        if (item.lease) item.lease.restore();
        else if (item.mounted && item.proxy && item.parent) {
          if (item.proxy.parentNode === item.parent) item.proxy.replaceWith(item.element);
          else { item.parent.insertBefore(item.element, item.next?.parentNode === item.parent ? item.next : null); item.proxy.remove(); }
        }
        item.mounted = false;
      }
      if (entries.get(id) !== entry) return true;
      entries.delete(id); if (entry.notified) hooks.onMount?.(id);
      if (focus?.isConnected && focus.ownerDocument === doc && entry.parts.some(item => composedContains(item.element, focus))) focus.focus({ preventScroll: true });
      return true;
    } finally { entry.restoring = false; }
  };
  return {
    suspend(id: string, parts: readonly WorkflowCulledEdgePart[]): boolean {
      if (disposed) throw new Error('Culled edges are disposed.');
      if (entries.has(id) || !parts.length || parts.some(item => !item.element.isConnected || workflowCullingContainsFocus(item.element))) return false;
      const entry: Entry = { parts: [], notified: false, restoring: false }; entries.set(id, entry);
      try {
        for (const part of parts) {
          if (entries.get(id) !== entry || disposed) return false;
          if (part.custom) {
            const custom = part.custom;
            const lease = createWorkflowCustomCullingLease(part.element, {
              revision: () => custom.revision(),
              snapshotForExport: custom.snapshotForExport ? (element, signal) => custom.snapshotForExport!(element, signal) : undefined,
              prepare(element) {
                const prepared = custom.prepare(element, focus => ensureMounted(id, focus));
                if (!prepared) return null;
                if (entries.get(id) !== entry || disposed) { prepared.abort(); return null; }
                return { proxy: prepared.proxy, suspended() { prepared.proxy.dataset.workflowCullingEdgeProxy = id; prepared.proxy.dataset.workflowCullingEdgePart = part.name; prepared.suspended(); }, resume() { prepared.resume(); }, abort() { prepared.abort(); } };
              },
            });
            const item: Part = { name: part.name, element: part.element, lease, mounted: false }; entry.parts.push(item);
            const suspended = lease.suspend();
            if (entries.get(id) !== entry || disposed) {
              if (suspended) lease.restore();
              if (entries.get(id) === entry) ensureMounted(id);
              return false;
            }
            if (!suspended) { ensureMounted(id); return false; }
            item.mounted = true;
          } else {
            const proxy = doc.createElementNS('http://www.w3.org/2000/svg', 'g'); proxy.dataset.workflowCullingEdgeProxy = id; proxy.dataset.workflowCullingEdgePart = part.name;
            for (const attr of [...part.element.attributes]) if (attr.name === 'role' || attr.name === 'tabindex' || attr.name.startsWith('aria-')) proxy.setAttribute(attr.name, attr.value);
            proxy.addEventListener('focus', () => { if (ensureMounted(id)) part.element.focus({ preventScroll: true }); });
            const item: Part = { ...part, proxy, parent: part.element.parentNode ?? undefined, next: part.element.nextSibling, mounted: false }; entry.parts.push(item);
            part.element.replaceWith(proxy); item.mounted = true;
          }
        }
        if (entries.get(id) !== entry || disposed) { if (entries.get(id) === entry) ensureMounted(id); return false; }
        entry.notified = true; hooks.onSuspend?.(id); return entries.get(id) === entry;
      } catch (error) {
        try { if (entries.get(id) === entry) ensureMounted(id); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Edge culling and rollback failed.'); }
        throw error;
      }
    },
    ensureMounted,
    has(id: string) { return entries.has(id); },
    ids() { return [...entries.keys()]; },
    clones() { return [...entries].map(([id, entry]) => ({ id, parts: entry.parts.map(item => ({ name: item.name, element: (() => { if (item.lease) throw new Error('Custom edge snapshots require captureClones.'); const clone = item.element.cloneNode(true) as SVGElement; clone.dataset.workflowCullingExportEdge = id; clone.dataset.workflowCullingExportPart = item.name; return clone; })() })) })); },
    customRevisionGuard(): () => void {
      const snapshot = [...entries]; const revisions = new Map<Part, string | number | symbol>();
      for (const [, entry] of snapshot) for (const part of entry.parts) if (part.lease) revisions.set(part, part.lease.revision());
      return () => {
        if (entries.size !== snapshot.length || snapshot.some(([id, entry]) => entries.get(id) !== entry)) throw new Error('Culled edges changed during export capture.');
        for (const [, entry] of snapshot) for (const part of entry.parts) if (part.lease && !Object.is(revisions.get(part), part.lease.revision())) throw new Error('Custom edge changed during export capture.');
        if (entries.size !== snapshot.length || snapshot.some(([id, entry]) => entries.get(id) !== entry)) throw new Error('Culled edges changed during export capture.');
      };
    },
    captureClones(signal?: AbortSignal): { items: { id: string; parts: { name: string; element: SVGElement }[] }[]; dispose(): void } {
      const snapshot = [...entries]; const revisions = new Map<Part, string | number | symbol>(); const cleanups: (() => void)[] = [];
      const dispose = () => { const errors: unknown[] = []; for (const cleanup of cleanups.splice(0).reverse()) try { cleanup(); } catch (error) { errors.push(error); } if (errors.length === 1) throw errors[0]; if (errors.length) throw new AggregateError(errors, 'Custom edge snapshot cleanup failed.'); };
      try {
        for (const [, entry] of snapshot) for (const part of entry.parts) if (part.lease) revisions.set(part, part.lease.revision());
        const items = snapshot.map(([id, entry]) => ({ id, parts: entry.parts.map(part => {
          const captured = part.lease?.snapshotForExport(signal); if (captured) cleanups.push(captured.dispose);
          const clone = captured?.element ?? part.element.cloneNode(true) as SVGElement;
          clone.dataset.workflowCullingExportEdge = id; clone.dataset.workflowCullingExportPart = part.name;
          return { name: part.name, element: clone };
        }) }));
        if (entries.size !== snapshot.length || snapshot.some(([id, entry]) => entries.get(id) !== entry)) throw new Error('Culled edges changed during export capture.');
        for (const [, entry] of snapshot) for (const part of entry.parts) if (part.lease && !Object.is(revisions.get(part), part.lease.revision())) throw new Error('Custom edge changed during export capture.');
        if (entries.size !== snapshot.length || snapshot.some(([id, entry]) => entries.get(id) !== entry)) throw new Error('Culled edges changed during export capture.');
        return { items, dispose };
      } catch (error) { try { dispose(); } catch (cleanup) { throw new AggregateError([error, cleanup], 'Custom edge snapshot capture and cleanup failed.'); } throw error; }
    },
    restoreAll() { for (const id of [...entries.keys()]) ensureMounted(id); },
    destroy() { if (disposed) return; for (const id of [...entries.keys()]) ensureMounted(id); disposed = true; },
  };
}
