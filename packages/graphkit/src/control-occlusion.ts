import { createWorkflowControlHitPolicy, type WorkflowControlHitKind } from './control-hit-policy.js';
import { createWorkflowControlOccluderIndex, type WorkflowOccluderRect } from './control-occluder-index.js';
import { serializeWorkflowControlHitPath, type WorkflowControlExternalOccluder, type WorkflowExternalControlOccluder, type WorkflowExternalPathOccluder, type WorkflowUnresolvedControlOccluder } from './control-external-occluder.js';
import { shapeOutline, type NodeShape } from './routing/index.js';

export interface WorkflowControlOccluder extends WorkflowOccluderRect { parentId?: string; zIndex: number; hitShape?: NodeShape; radius?: number }
export interface WorkflowClippedControl { ownerId: string; kind: WorkflowControlHitKind; bounds: Omit<WorkflowOccluderRect, 'id'>; zIndex: number; origin?: { x: number; y: number } }

/**
 * Standalone pre-dispatch prototype. Nodes and control bounds are in flow coordinates
 * inside the same transformed scene. Node hitboxes default to rectangles; supply hitShape only when the actual native
 * hit geometry follows that shape. Host must supply the resolved
 * node z values and scene order, and update snapshots after graph/layout changes.
 * Moving a control element into this layer is safe only before pointer capture starts.
 */
export function createWorkflowControlOcclusion(scene: HTMLElement, options: { focusFallback?: (ownerId: string) => HTMLElement | null | undefined } = {}) {
  const doc = scene.ownerDocument; const view = doc.defaultView;
  if (!view) throw new Error('A browser window is required.');
  const activeInTree = (element: HTMLElement): Element | null => {
    const root = element.getRootNode();
    return root instanceof view.ShadowRoot ? root.activeElement : doc.activeElement;
  };
  // A reparent can clear focus; do not reclaim it if a callback focused elsewhere.
  const focusAvailable = (element: HTMLElement): boolean => {
    let root = element.getRootNode();
    while (root instanceof view.ShadowRoot) {
      if (root.activeElement) return false;
      const host = root.host;
      root = host.getRootNode();
      const outer = root instanceof view.ShadowRoot ? root.activeElement : doc.activeElement;
      if (outer && outer !== host && outer !== doc.body) return false;
      if (outer === host) return true;
    }
    return !doc.activeElement || doc.activeElement === doc.body;
  };
  type Entry = { key: string; order: bigint; element: HTMLElement; anchor: HTMLElement; spec: WorkflowClippedControl; clips: HTMLElement[]; blockers: string[]; pointerIds: Set<number>; pending: boolean; down: (event: PointerEvent) => void; pointer: string; pointerPriority: string };
  let nodes: WorkflowControlOccluder[] = []; let nodeMap = new Map<string, WorkflowControlOccluder>(); let nodeIndex = createWorkflowControlOccluderIndex([]); let externalIndex = createWorkflowControlOccluderIndex([]); let external = new Map<string, WorkflowExternalControlOccluder | WorkflowExternalPathOccluder>(); let unresolved = new Map<string, WorkflowUnresolvedControlOccluder>(); let policy = createWorkflowControlHitPolicy([]); let disposed = false;
  let queryIndex: ReturnType<typeof createWorkflowControlOccluderIndex> | undefined; let queryDirty = true;
  const entries = new Map<string, Entry>(); const elements = new Set<HTMLElement>();
  const mountingKeys = new Set<string>(); const mountingElements = new Set<HTMLElement>();
  // Sorted by the original entries Map insertion order. Owner changes do not
  // change that order, but remove and remount receives a new one.
  const entriesByOwner = new Map<string, Entry[]>(); let nextOrder = 0n;
  const findAfter = (items: readonly Entry[], order: bigint) => {
    let low = 0; let high = items.length;
    while (low < high) { const mid = Math.floor((low + high) / 2); if (items[mid]!.order <= order) low = mid + 1; else high = mid; }
    return low;
  };
  const addOwner = (entry: Entry) => {
    let items = entriesByOwner.get(entry.spec.ownerId);
    if (!items) { items = []; entriesByOwner.set(entry.spec.ownerId, items); }
    items.splice(findAfter(items, entry.order), 0, entry);
  };
  const removeOwner = (entry: Entry) => {
    const items = entriesByOwner.get(entry.spec.ownerId); if (!items) return;
    const at = findAfter(items, entry.order - 1n);
    if (items[at] === entry) items.splice(at, 1);
    if (!items.length) entriesByOwner.delete(entry.spec.ownerId);
  };
  const cloneSpec = (value: WorkflowClippedControl) => ({ ...value, bounds: { ...value.bounds }, ...(value.origin ? { origin: { ...value.origin } } : {}) });
  const checkSpec = (value: WorkflowClippedControl) => {
    const b = value?.bounds;
    if (!value?.ownerId || !['group-toggle', 'resize'].includes(value.kind) || !b || ![b.x,b.y,b.width,b.height,b.x+b.width,b.y+b.height,value.zIndex,value.origin?.x ?? 0,value.origin?.y ?? 0].every(Number.isFinite) || b.width < 0 || b.height < 0 || !Number.isSafeInteger(value.zIndex)) throw new TypeError('Invalid clipped control.');
  };
  const nodeToken = (id: string) => JSON.stringify(['node', id]);
  const externalToken = (kind: string, id: string) => JSON.stringify([kind, id]);
  const hitBounds = (item: WorkflowExternalControlOccluder | WorkflowExternalPathOccluder) => {
    if ('path' in item) return { id:externalToken(item.kind,item.id), ...item.bounds };
    let left=Infinity, top=Infinity, right=-Infinity, bottom=-Infinity;
    for (const point of item.polygon) { left=Math.min(left,point.x); top=Math.min(top,point.y); right=Math.max(right,point.x); bottom=Math.max(bottom,point.y); }
    return { id:externalToken(item.kind,item.id), x:left, y:top, width:right-left, height:bottom-top };
  };
  const holeFor = (token: string, b: WorkflowClippedControl['bounds']): string | undefined => {
    const [kind, id] = JSON.parse(token) as [string, string];
    if (kind === 'node') { const blocker = nodeMap.get(id); return blocker ? shapeOutline(blocker.hitShape, blocker.x-b.x, blocker.y-b.y, blocker.width, blocker.height, blocker.radius ?? 0) : undefined; }
    const blocker = external.get(token); if (!blocker) return undefined;
    if ('path' in blocker) return serializeWorkflowControlHitPath(blocker.path, b);
    return blocker.polygon.map((point,i) => `${i ? 'L' : 'M'}${point.x-b.x},${point.y-b.y}`).join(' ') + ' Z';
  };
  const reconcile = (entry: Entry) => {
    if (disposed || !entries.has(entry.key)) return;
    const byId = nodeMap; const owner = byId.get(entry.spec.ownerId);
    if (!owner) {
      if (entry.pointerIds.size) { entry.pending = true; return; }
      if (entry.element.contains(activeInTree(entry.element))) options.focusFallback?.(entry.spec.ownerId)?.focus({ preventScroll: true });
      if (disposed || !entries.has(entry.key)) return;
      entry.anchor.hidden = true; return;
    }
    entry.anchor.hidden = false;
    const b = entry.spec.bounds;
    const blockers = nodeIndex.query(b).filter(id => id !== owner.id && policy.decide(owner.id, entry.spec.kind, [id]).kind === 'node').map(nodeToken);
    for (const token of externalIndex.query(b)) { const item = external.get(token)!; if (item.kind === 'overlay' ? item.zIndex >= owner.zIndex : item.zIndex > owner.zIndex) blockers.push(token); }
    blockers.sort();
    const structureChanged = blockers.length !== entry.blockers.length || blockers.some((id, i) => id !== entry.blockers[i]);
    Object.assign(entry.anchor.style, { left:`${b.x - (entry.spec.origin?.x ?? 0)}px`, top:`${b.y - (entry.spec.origin?.y ?? 0)}px`, width:`${b.width}px`, height:`${b.height}px`, zIndex:String(entry.spec.zIndex) });
    if (structureChanged && entry.pointerIds.size) {
      entry.clips.forEach((clip, i) => {
        const hole = holeFor(entry.blockers[i]!, b);
        if (!hole) { clip.style.clipPath = ''; return; }
        clip.style.clipPath = `path(evenodd, 'M0 0 H${b.width} V${b.height} H0 Z ${hole}')`;
      });
      entry.pending = true; return;
    }
    if (structureChanged) {
      const current = activeInTree(entry.element);
      const active = entry.element.contains(current) && current instanceof view.HTMLElement ? current : null;
      for (const clip of entry.clips) clip.remove(); entry.clips = [];
      let parent = entry.anchor;
      for (const token of blockers) { const [kind, id] = JSON.parse(token) as [string, string]; const clip = doc.createElement('div'); clip.dataset.workflowOccluder = id; clip.dataset.workflowOccluderKind = kind; Object.assign(clip.style, { position:'absolute', inset:'0', pointerEvents:'none' }); parent.append(clip); entry.clips.push(clip); parent = clip; }
      parent.append(entry.element);
      if (active?.isConnected && activeInTree(active) !== active && focusAvailable(active)) active.focus({ preventScroll:true });
      entry.blockers = blockers;
    }
    entry.clips.forEach((clip, i) => {
      const hole = holeFor(blockers[i]!, b)!;
      clip.style.clipPath = `path(evenodd, 'M0 0 H${b.width} V${b.height} H0 Z ${hole}')`;
    });
    entry.pending = false;
  };
  const pointerEnd = (event: PointerEvent) => {
    for (const entry of entries.values()) if (entry.pointerIds.delete(event.pointerId) && !entry.pointerIds.size && entry.pending) queueMicrotask(() => reconcile(entry));
  };
  const remove = (key: string): boolean => {
    const entry = entries.get(key); if (!entry) return false;
    if (entry.pointerIds.size) throw new Error('Cancel the active control gesture before removal.');
    entries.delete(key); queryDirty = true; removeOwner(entry); elements.delete(entry.element);
    try { if (entry.element.contains(activeInTree(entry.element))) options.focusFallback?.(entry.spec.ownerId)?.focus({ preventScroll:true }); }
    finally { entry.element.removeEventListener('pointerdown', entry.down); if (entry.pointer) entry.element.style.setProperty('pointer-events', entry.pointer, entry.pointerPriority); else entry.element.style.removeProperty('pointer-events'); entry.element.remove(); entry.anchor.remove(); }
    return true;
  };
  doc.addEventListener('pointerup', pointerEnd, true); doc.addEventListener('pointercancel', pointerEnd, true);
  return {
    /** Query control bounds without exposing mutable specifications. */
    queryControls(bounds: { x: number; y: number; width: number; height: number }) {
      if (disposed) throw new Error('Control occlusion is disposed.');
      if (!queryIndex || queryDirty) {
        queryIndex = createWorkflowControlOccluderIndex([...entries.values()].map(entry => ({ id: entry.key, ...entry.spec.bounds })));
        queryDirty = false;
      }
      return queryIndex.query(bounds).flatMap(key => {
        const entry = entries.get(key);
        return entry ? [{ key, element: entry.element, spec: cloneSpec(entry.spec), order: entry.order }] : [];
      });
    },
    /** Capture the current clipping policy for a detached, differently sized control. */
    snapshotProjection() {
      if (disposed) throw new Error('Control occlusion is disposed.');
      const capturedNodes = nodeMap; const capturedNodeIndex = nodeIndex; const capturedPolicy = policy;
      const capturedExternal = external; const capturedExternalIndex = externalIndex;
      return (spec: WorkflowClippedControl): string[] => {
        checkSpec(spec);
        const owner = capturedNodes.get(spec.ownerId);
        if (!owner) throw new Error(`Missing control owner: ${spec.ownerId}.`);
        const bounds = spec.bounds;
        const blockers = capturedNodeIndex.query(bounds).filter(id => id !== owner.id && capturedPolicy.decide(owner.id, spec.kind, [id]).kind === 'node').map(nodeToken);
        for (const token of capturedExternalIndex.query(bounds)) {
          const item = capturedExternal.get(token)!;
          if (item.kind === 'overlay' ? item.zIndex >= owner.zIndex : item.zIndex > owner.zIndex) blockers.push(token);
        }
        blockers.sort();
        return blockers.map(token => {
          const [kind, id] = JSON.parse(token) as [string, string];
          if (kind === 'node') {
            const blocker = capturedNodes.get(id)!;
            return shapeOutline(blocker.hitShape, blocker.x - bounds.x, blocker.y - bounds.y, blocker.width, blocker.height, blocker.radius ?? 0);
          }
          const blocker = capturedExternal.get(token)!;
          if ('path' in blocker) return serializeWorkflowControlHitPath(blocker.path, bounds);
          return blocker.polygon.map((point, i) => `${i ? 'L' : 'M'}${point.x - bounds.x},${point.y - bounds.y}`).join(' ') + ' Z';
        });
      };
    },
    setNodes(next: readonly WorkflowControlOccluder[]): void {
      if (disposed) throw new Error('Control occlusion is disposed.');
      const snapshot = next.map(node => ({ ...node }));
      for (const node of snapshot) if (!Number.isFinite(node.zIndex) || (node.radius !== undefined && (!Number.isFinite(node.radius) || node.radius < 0)) || (node.hitShape !== undefined && !['rect','stadium','hexagon','diamond','ellipse','delay','subroutine'].includes(node.hitShape))) throw new TypeError('Invalid node appearance.');
      if (nodes.length === snapshot.length && nodes.every((old, i) => { const current = snapshot[i]!; return old.id === current.id && old.parentId === current.parentId && old.x === current.x && old.y === current.y && old.width === current.width && old.height === current.height && old.zIndex === current.zIndex && old.hitShape === current.hitShape && old.radius === current.radius; })) return;
      const newIndex = createWorkflowControlOccluderIndex(snapshot); const newPolicy = createWorkflowControlHitPolicy(snapshot);
      const oldMap = nodeMap; const newMap = new Map(snapshot.map(node => [node.id, node]));
      const oldCommon = nodes.filter(node => newMap.has(node.id)); const newCommon = snapshot.filter(node => oldMap.has(node.id));
      const topologyChanged = oldCommon.some((old, i) => { const current = newMap.get(old.id)!; return newCommon[i]?.id !== old.id || old.parentId !== current.parentId || (!!old.parentId && oldMap.has(old.parentId) !== newMap.has(old.parentId)); });
      const affected = new Set<string>();
      if (topologyChanged) for (const key of entries.keys()) affected.add(key);
      else {
        const controls = createWorkflowControlOccluderIndex([...entries.values()].map(entry => ({ id:entry.key, ...entry.spec.bounds })));
        const owners = new Map<string, string[]>(); for (const entry of entries.values()) { const list = owners.get(entry.spec.ownerId) ?? []; list.push(entry.key); owners.set(entry.spec.ownerId, list); }
        for (const id of new Set([...oldMap.keys(), ...newMap.keys()])) {
          const old = oldMap.get(id), current = newMap.get(id);
          if (!old || !current || old.x !== current.x || old.y !== current.y || old.width !== current.width || old.height !== current.height || old.zIndex !== current.zIndex || old.hitShape !== current.hitShape || old.radius !== current.radius) {
            if (old) for (const key of controls.query(old)) affected.add(key);
            if (current) for (const key of controls.query(current)) affected.add(key);
            for (const key of owners.get(id) ?? []) affected.add(key);
          }
        }
      }
      nodes = snapshot; nodeMap = newMap; nodeIndex = newIndex; policy = newPolicy;
      for (const key of affected) { const entry = entries.get(key); if (entry) reconcile(entry); }
    },
    /** Update only actual native hit regions; callers own visibility, transforms and curve decomposition. */
    setExternalOccluders(next: readonly WorkflowControlExternalOccluder[]): void {
      if (disposed) throw new Error('Control occlusion is disposed.');
      const updated = new Map<string, WorkflowExternalControlOccluder | WorkflowExternalPathOccluder>();
      const unknown = new Map<string, WorkflowUnresolvedControlOccluder>();
      for (const item of next) {
        if (!item || !item.id || (item.kind !== 'edge' && item.kind !== 'overlay') || !Number.isFinite(item.zIndex)) throw new TypeError('Invalid external control occluder.');
        const token = externalToken(item.kind,item.id); if (updated.has(token) || unknown.has(token)) throw new TypeError('Duplicate external control occluder.');
        if ('unresolvedReason' in item) { if (typeof item.unresolvedReason !== 'string' || !item.unresolvedReason.trim()) throw new TypeError('An unresolved occluder requires a reason.'); unknown.set(token, {...item}); continue; }
        if ('path' in item) {
          serializeWorkflowControlHitPath(item.path, {x:0,y:0});
          updated.set(token,{...item, bounds:{...item.bounds}, path:item.path.map(command => ({...command}))});
        } else {
          if (!Array.isArray(item.polygon) || item.polygon.length < 3 || item.polygon.some(point => !Number.isFinite(point?.x) || !Number.isFinite(point?.y))) throw new TypeError('Invalid external control occluder.');
          updated.set(token,{...item, polygon:item.polygon.map(point => ({...point}))});
        }
      }
      const index = createWorkflowControlOccluderIndex([...updated.values()].map(hitBounds));
      const controls = createWorkflowControlOccluderIndex([...entries.values()].map(entry => ({id:entry.key,...entry.spec.bounds})));
      const affected = new Set<string>();
      for (const token of new Set([...external.keys(),...updated.keys()])) {
        const before = external.get(token), after = updated.get(token);
        if (!before || !after || JSON.stringify(before) !== JSON.stringify(after)) {
          if (before) for (const key of controls.query(hitBounds(before))) affected.add(key);
          if (after) for (const key of controls.query(hitBounds(after))) affected.add(key);
        }
      }
      external = updated; externalIndex = index; unresolved = unknown;
      for (const key of affected) { const entry = entries.get(key); if (entry) reconcile(entry); }
    },
    getUnresolvedOccluders(): WorkflowUnresolvedControlOccluder[] { return [...unresolved.values()].map(item => ({...item})); },
    mount(key: string, element: HTMLElement, spec: WorkflowClippedControl, parent: HTMLElement = scene): void {
      if (disposed) throw new Error('Control occlusion is disposed.');
      if (!key || !(element instanceof view.HTMLElement) || element.ownerDocument !== doc || entries.has(key) || mountingKeys.has(key) || elements.has(element) || mountingElements.has(element)) throw new TypeError('Invalid or duplicate control.');
      // Reserve only the specific key and element before host getters and custom
      // element callbacks can re-enter. Other controls may mount independently.
      mountingKeys.add(key); mountingElements.add(element);
      let anchor: HTMLElement | undefined; let entry: Entry | undefined;
      let originalParent: Node | null = null; let originalNext: Node | null = null;
      let active: HTMLElement | null = null; let pointerApplied = false;
      try {
        checkSpec(spec);
        if (disposed) throw new Error('Control occlusion is disposed.');
        if (element.contains(scene) || (parent !== scene && !scene.contains(parent)) || element.contains(parent)) throw new TypeError('Invalid or duplicate control.');
        const copied = cloneSpec(spec);
        if (disposed) throw new Error('Control occlusion is disposed.');
        originalParent = element.parentNode; originalNext = element.nextSibling;
        const current = activeInTree(element);
        active = element.contains(current) && current instanceof view.HTMLElement ? current : null;
        anchor = doc.createElement('div'); anchor.dataset.workflowClippedControl = key; Object.assign(anchor.style, { position:'absolute', pointerEvents:'none' });
        entry = { key, order: -1n, element, anchor, spec:copied, clips:[], blockers:[], pointerIds:new Set(), pending:false, down:event => { entry!.pointerIds.add(event.pointerId); }, pointer:element.style.getPropertyValue('pointer-events'), pointerPriority:element.style.getPropertyPriority('pointer-events') };
        parent.append(anchor);
        if (disposed) throw new Error('Control occlusion is disposed.');
        if (anchor.parentNode !== parent) throw new Error('Control anchor moved during mount.');
        anchor.append(element);
        if (disposed) throw new Error('Control occlusion is disposed.');
        if (anchor.parentNode !== parent || !anchor.contains(element)) throw new Error('Control moved during mount.');
        pointerApplied = true; element.style.pointerEvents = 'auto'; element.addEventListener('pointerdown', entry.down);
        if (disposed) throw new Error('Control occlusion is disposed.');
        if (anchor.parentNode !== parent || !anchor.contains(element)) throw new Error('Control moved during mount.');
        entry.order = nextOrder++; entries.set(key, entry); queryDirty = true; addOwner(entry); elements.add(element); reconcile(entry);
        if (disposed || entries.get(key) !== entry) throw new Error('Control was removed during mount.');
        if (anchor.parentNode !== parent || !anchor.contains(element)) throw new Error('Control moved during mount.');
        if (active?.isConnected && !anchor.hidden && activeInTree(active) !== active && focusAvailable(active)) active.focus({ preventScroll:true });
        if (disposed || entries.get(key) !== entry) throw new Error('Control was removed during mount.');
        if (anchor.parentNode !== parent || !anchor.contains(element)) throw new Error('Control moved during mount.');
      } catch (error) {
        const failures: unknown[] = [];
        const cleanup = (action: () => void) => { try { action(); } catch (failure) { failures.push(failure); } };
        const ownsElement = () => !!anchor?.contains(element);
        let restored = false;
        if (entry) {
          if (entries.get(key) === entry) { entries.delete(key); queryDirty = true; removeOwner(entry); elements.delete(element); }
          for (const pointerId of [...entry.pointerIds]) cleanup(() => { if (element.hasPointerCapture?.(pointerId)) element.releasePointerCapture(pointerId); });
          entry.pointerIds.clear();
          cleanup(() => element.removeEventListener('pointerdown', entry!.down));
          if (pointerApplied && ownsElement()) cleanup(() => { if (entry!.pointer) element.style.setProperty('pointer-events', entry!.pointer, entry!.pointerPriority); else element.style.removeProperty('pointer-events'); });
        }
        if (ownsElement()) cleanup(() => {
          if (originalParent) originalParent.insertBefore(element, originalNext?.parentNode === originalParent ? originalNext : null);
          else element.remove();
          restored = true;
        });
        if (anchor) cleanup(() => anchor!.remove());
        if (restored && active?.isConnected && activeInTree(active) !== active && focusAvailable(active)) cleanup(() => active!.focus({ preventScroll:true }));
        if (failures.length) throw new AggregateError([error, ...failures], 'Control mount and cleanup failed.');
        throw error;
      } finally { mountingKeys.delete(key); mountingElements.delete(element); }
    },
    update(key: string, spec: WorkflowClippedControl): boolean {
      if (disposed) throw new Error('Control occlusion is disposed.'); checkSpec(spec); const entry = entries.get(key); if (!entry) return false;
      const before = entry.spec; const a = before.bounds; const b = spec.bounds;
      if (before.ownerId === spec.ownerId && before.kind === spec.kind && before.zIndex === spec.zIndex && (before.origin?.x ?? 0) === (spec.origin?.x ?? 0) && (before.origin?.y ?? 0) === (spec.origin?.y ?? 0) && a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height) return true;
      // Clone before changing the index: host-provided accessors may re-enter
      // update/remove/mount while cloneSpec reads the incoming specification.
      const next = cloneSpec(spec);
      const live = entries.get(key) === entry;
      const ownerChanged = entry.spec.ownerId !== next.ownerId;
      if (live && ownerChanged) removeOwner(entry);
      const oldBounds = entry.spec.bounds;
      if (live && (oldBounds.x !== next.bounds.x || oldBounds.y !== next.bounds.y || oldBounds.width !== next.bounds.width || oldBounds.height !== next.bounds.height)) queryDirty = true;
      entry.spec = next;
      if (live && ownerChanged) addOwner(entry);
      reconcile(entry); return true;
    },
    cancelPointer(pointerId: number): void { for (const entry of entries.values()) if (entry.pointerIds.delete(pointerId) && !entry.pointerIds.size && entry.pending) reconcile(entry); },
    cancelOwnerPointers(ownerId: string): void {
      // Re-read the live bucket after each callback: focus handlers can move,
      // remove or append controls, just as with iteration over entries.values().
      let order = -1n;
      for (;;) {
        const items = entriesByOwner.get(ownerId); if (!items) return;
        const entry = items[findAfter(items, order)]; if (!entry) return;
        order = entry.order; entry.pointerIds.clear(); if (entry.pending) reconcile(entry);
      }
    },
    cancelAllPointers(): void { for (const entry of entries.values()) { entry.pointerIds.clear(); if (entry.pending) reconcile(entry); } },
    remove,
    destroy(): void {
      if (disposed) return;
      for (const entry of entries.values()) if (entry.pointerIds.size) throw new Error('Cancel active control gestures before disposal.');
      disposed = true; const failures: unknown[] = [];
      for (const key of [...entries.keys()]) try { remove(key); } catch (error) { failures.push(error); }
      doc.removeEventListener('pointerup', pointerEnd, true); doc.removeEventListener('pointercancel', pointerEnd, true);
      entriesByOwner.clear(); nodes = []; nodeMap.clear(); external.clear(); unresolved.clear(); nodeIndex = createWorkflowControlOccluderIndex([]); externalIndex = createWorkflowControlOccluderIndex([]); policy = createWorkflowControlHitPolicy([]);
      if (failures.length) throw new AggregateError(failures, 'Control occlusion cleanup failed.');
    },
  };
}
