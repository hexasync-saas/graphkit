/** Browser fullscreen state and a cancellable post-transition fit. */
export interface WorkflowFullscreen {
  readonly supported: boolean;
  isTargetFullscreen(): boolean;
  request(enter: boolean): Promise<void>;
  /** Call when a user changes the viewport or starts a graph gesture. */
  cancelRefit(): void;
  /** Signal a layout change that unavailable or inaccessible observers cannot detect. */
  notifyLayoutChange(): void;
  destroy(): void;
}

/** The host owns the actual fit and must honor the signal before applying it. */
export function createWorkflowFullscreen(options: {
  root: HTMLElement;
  target?: HTMLElement;
  onChange(active: boolean): void;
  refit(signal: AbortSignal): void | Promise<void>;
  onError(error: unknown): void;
}): WorkflowFullscreen {
  const { root } = options; const target = options.target ?? root; const doc = root.ownerDocument; const view = doc.defaultView;
  if (!view || target.ownerDocument !== doc || typeof options.onChange !== 'function' || typeof options.refit !== 'function' || typeof options.onError !== 'function') throw new TypeError('Invalid fullscreen options.');
  const supported = doc.fullscreenEnabled === true && typeof target.requestFullscreen === 'function' && typeof doc.exitFullscreen === 'function';
  let destroyed = false; let revision = 0; let frame: number | undefined; let pending: AbortController | undefined; let activeFit: AbortController | undefined; let stable = 0; let lastWidth = -1; let lastHeight = -1;
  const raf = (callback: FrameRequestCallback) => view.requestAnimationFrame(callback);
  const cancelFrame = () => { if (frame !== undefined) view.cancelAnimationFrame(frame); frame = undefined; };
  const cancelRefit = () => { revision++; cancelFrame(); pending?.abort(); pending = undefined; activeFit?.abort(); activeFit = undefined; stable = 0; lastWidth = -1; lastHeight = -1; };
  const ancestors = (element: Element) => { const result: ShadowRoot[] = []; let tree = element.getRootNode(); while (tree.nodeType === 11 && 'host' in tree) { const shadow = tree as ShadowRoot; result.push(shadow); tree = shadow.host.getRootNode(); } return result.reverse(); };
  const currentElement = (): Element | null => { let current: Element | null = doc.fullscreenElement; for (const shadow of ancestors(root)) if (shadow.fullscreenElement) current = shadow.fullscreenElement; return current; };
  const holds = (ancestor: Element, node: Element) => { let current: Node = node; while (true) { if (current === ancestor) return true; if (current.parentNode) current = current.parentNode; else if (current.nodeType === 11 && 'host' in current) current = (current as ShadowRoot).host; else return false; } };
  const holder = () => { const fullscreen = currentElement(); return fullscreen && holds(fullscreen, root) ? fullscreen : null; };
  let lastHolder = holder();
  const measure = () => {
    frame = undefined; if (destroyed || !pending || pending.signal.aborted) return;
    const width = root.clientWidth; const height = root.clientHeight;
    if (!(width > 0 && height > 0)) { stable = 0; lastWidth = -1; lastHeight = -1; return; }
    if (width === lastWidth && height === lastHeight) stable++; else { lastWidth = width; lastHeight = height; stable = 0; }
    if (stable < 1) { frame = raf(measure); return; }
    const current = pending; const attempt = revision; pending = undefined; activeFit = current;
    try { const result = options.refit(current.signal); void Promise.resolve(result).then(() => { if (activeFit === current) activeFit = undefined; }, error => { if (activeFit === current) activeFit = undefined; if (!destroyed && revision === attempt && !current.signal.aborted) options.onError(error); }); }
    catch (error) { if (activeFit === current) activeFit = undefined; if (!destroyed && revision === attempt && !current.signal.aborted) options.onError(error); }
  };
  const schedule = () => { if (!destroyed && pending && frame === undefined) frame = raf(measure); };
  const resize = () => {
    if (activeFit) { activeFit.abort(); activeFit = undefined; revision++; pending = new AbortController(); }
    if (!pending) return; stable = 0; lastWidth = -1; lastHeight = -1; schedule();
  };
  const observer = view.ResizeObserver ? new view.ResizeObserver(resize) : undefined;
  // Older hosts may lack ResizeObserver. Observe visibility and the actual
  // ancestor chain without a perpetual animation frame or global DOM scan.
  const fallbackChanged = () => {
    if (destroyed) return;
    const changed = root.clientWidth !== lastWidth || root.clientHeight !== lastHeight;
    if (activeFit && changed) resize();
    else if (pending && changed) resize();
    else if (pending && frame === undefined) schedule();
  };
  const intersection = supported && !observer && view.IntersectionObserver ? new view.IntersectionObserver(fallbackChanged) : undefined;
  const mutation = supported && !observer && view.MutationObserver ? new view.MutationObserver(() => { observeAncestors(); fallbackChanged(); }) : undefined;
  const observeAncestors = () => {
    if (!mutation || destroyed) return;
    mutation.disconnect();
    const seen = new Set<Node>(); const queue: Node[] = [root];
    while (queue.length) {
      const node = queue.pop()!; if (seen.has(node)) continue; seen.add(node);
      if (node.nodeType === 1) {
        mutation.observe(node, { attributes: true, childList: true });
        const slot = (node as Element).assignedSlot; if (slot) queue.push(slot);
      } else if (node.nodeType === 9 || node.nodeType === 11) mutation.observe(node, { childList: true, ...(node === doc && !root.isConnected ? { subtree: true } : {}) });
      if (node.parentNode) queue.push(node.parentNode);
      else if (node.nodeType === 11 && 'host' in node) queue.push((node as ShadowRoot).host);
    }
    if (!root.isConnected && !seen.has(doc)) mutation.observe(doc, { childList: true, subtree: true });
  };
  const change = () => {
    if (destroyed) return; const current = currentElement(); const now = current && holds(current, root) ? current : null; const changed = now !== lastHolder; lastHolder = now;
    cancelRefit(); const attempt = revision; options.onChange(current === target);
    if (destroyed || revision !== attempt || !changed) return;
    pending = new AbortController(); schedule();
  };
  if (supported) { doc.addEventListener('fullscreenchange', change); view.addEventListener('resize', resize); observer?.observe(root); intersection?.observe(root); observeAncestors(); }
  return {
    supported,
    isTargetFullscreen: () => currentElement() === target,
    async request(enter) {
      if (destroyed) throw new Error('Fullscreen adapter has been destroyed.');
      if (typeof enter !== 'boolean') throw new TypeError('Fullscreen request must be boolean.');
      if (!supported) throw new Error('Fullscreen is unavailable in this host.');
      if (enter) { if (currentElement() !== target) await target.requestFullscreen(); }
      else if (currentElement() === target) await doc.exitFullscreen();
    },
    cancelRefit,
    notifyLayoutChange() { if (destroyed) throw new Error('Fullscreen adapter has been destroyed.'); resize(); },
    destroy() { if (destroyed) return; destroyed = true; cancelRefit(); doc.removeEventListener('fullscreenchange', change); view.removeEventListener('resize', resize); observer?.disconnect(); intersection?.disconnect(); mutation?.disconnect(); },
  };
}
