import { installWorkflowChromeFocusRing } from './chrome-icons.js';
export interface WorkflowCanvasStatus {
  loading: boolean;
  nodeCount: number;
  layoutPending: boolean;
  firstLayoutComplete: boolean;
  /** Explicit host-reported failure; null clears the alert. */
  layoutFailure: 'error' | 'fallback' | null;
}
export interface WorkflowCanvasStatusTexts {
  loading: string;
  layingOut(count: number): string;
  emptyTitle: string;
  emptyText: string;
  layoutError: string;
  layoutFallback: string;
  retry: string;
}
export interface WorkflowCanvasStatusView {
  update(state: WorkflowCanvasStatus): void;
  setTexts(texts: Partial<WorkflowCanvasStatusTexts>): void;
  destroy(): void;
}
const defaultTexts: WorkflowCanvasStatusTexts = {
  loading: 'Loading…', layingOut: count => `Laying out ${count} ${count === 1 ? 'node' : 'nodes'}…`,
  emptyTitle: 'Nothing to show', emptyText: 'The graph has no nodes.',
  layoutError: 'The layout failed.', layoutFallback: 'The layout failed, so the nodes are placed in a grid.', retry: 'Retry layout',
};

/**
 * Host-owned presentation. `layoutFailure` is never guessed from an empty graph or a rejected
 * retry. The host updates state after each layout result, and owns the retry operation itself.
 */
export function createWorkflowCanvasStatus(host: HTMLElement, initial: WorkflowCanvasStatus, options: {
  delay?: number;
  texts?: Partial<WorkflowCanvasStatusTexts>;
  onRetry(): void | Promise<void>;
  onError(error: unknown): void;
  /** Focus destination when a focused retry alert is removed. */
  focusFallback?: () => HTMLElement | null;
}): WorkflowCanvasStatusView {
  const doc = host.ownerDocument; const view = doc.defaultView; if (!view) throw new Error('A browser window is required.');
  const delay = options.delay ?? 150; if (!Number.isFinite(delay) || delay < 0) throw new TypeError('Invalid layout delay.');
  if (typeof options.onRetry !== 'function' || typeof options.onError !== 'function') throw new TypeError('Retry and error handlers are required.');
  const check = (state: WorkflowCanvasStatus) => {
    if (!state || typeof state.loading !== 'boolean' || !Number.isFinite(state.nodeCount) || !Number.isInteger(state.nodeCount) || state.nodeCount < 0 || typeof state.layoutPending !== 'boolean' || typeof state.firstLayoutComplete !== 'boolean' || ![null, 'error', 'fallback'].includes(state.layoutFailure)) throw new TypeError('Invalid canvas status.');
    return { ...state };
  };
  let state = check(initial); let texts = { ...defaultTexts, ...options.texts }; let destroyed = false;
  let timer: number | undefined; let slow = false; let waiting = false; let retrying = false; let renderRevision = 0;
  const root = doc.createElement('div'); root.dataset.workflowCanvasStatus = '';
  const motion = doc.createElement('style'); motion.textContent = '@keyframes workflow-status-shimmer{to{background-position:-200% 0}}[data-workflow-canvas-status] [data-canvas-skeleton-part]{background-image:linear-gradient(90deg,var(--graphkit-skeleton,var(--bh-color-skeleton)) 30%,var(--graphkit-skeleton-shine,var(--bh-color-skeleton-subtle)) 50%,var(--graphkit-skeleton,var(--bh-color-skeleton)) 70%);background-size:200% 100%;animation:workflow-status-shimmer 1.4s linear infinite}@media (prefers-reduced-motion:reduce){[data-workflow-canvas-status] [data-canvas-skeleton-part]{animation:none}}'; root.append(motion);
  Object.assign(root.style, { position: 'absolute', inset: '0', display: 'grid', placeItems: 'center', pointerEvents: 'none' });
  const content = doc.createElement('div'); const alert = doc.createElement('div');
  const message = doc.createElement('span'); const button = doc.createElement('button'); button.type = 'button'; installWorkflowChromeFocusRing(button); alert.append(message, button);
  Object.assign(button.style, { position:'sticky', bottom:'0', minWidth:'var(--bh-size-target-touch)', minHeight:'var(--bh-size-target-touch)', padding:'var(--bh-space-050) var(--bh-space-100)', border:'var(--bh-border-width-default) solid var(--bh-diagram-node-border)', borderRadius:'var(--bh-radius-050)', font:'inherit', fontWeight:'var(--graphkit-control-font-weight, inherit)' });
  let hovered = false;
  const paintButton = () => {
    button.style.color = button.disabled ? 'var(--bh-color-text-disabled)' : 'var(--bh-diagram-node-title)';
    button.style.borderColor = button.disabled ? 'var(--bh-color-border-disabled)' : 'var(--bh-diagram-node-border)';
    button.style.background = button.disabled ? 'var(--bh-color-background-disabled)' : hovered ? 'var(--bh-color-surface-overlay-hover)' : 'var(--bh-diagram-node-fill)';
    button.style.cursor = button.disabled ? 'default' : 'pointer';
  };
  button.addEventListener('mouseenter', () => { hovered = true; paintButton(); });
  button.addEventListener('mouseleave', () => { hovered = false; paintButton(); });
  button.addEventListener('focus', () => { if (button.matches(':focus-visible')) { button.style.outline = 'var(--graphkit-focus-outline, var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus))'; button.style.outlineOffset = 'var(--graphkit-focus-outline-offset, var(--bh-state-focus-offset))'; } });
  button.addEventListener('blur', () => { button.style.outline = ''; button.style.outlineOffset = ''; });
  Object.assign(alert.style, { position: 'absolute', left: '50%', bottom: 'var(--bh-space-200)', transform: 'translateX(-50%)', boxSizing: 'border-box', width: 'max-content', maxWidth: 'calc(100% - 2 * var(--bh-space-200))', maxHeight: 'calc(100% - 2 * var(--bh-space-200))', overflow: 'auto', overflowWrap: 'anywhere', pointerEvents: 'auto', background: 'var(--graphkit-banner-bg, var(--bh-diagram-panel-bg))', color: 'var(--graphkit-banner-fg, var(--graphkit-chrome-fg, var(--bh-diagram-node-title)))', border: 'var(--bh-border-width-default) solid var(--graphkit-banner-border, var(--bh-diagram-panel-border))', fontSize:'var(--graphkit-chrome-font-size, inherit)', padding: 'var(--bh-space-100)' });
  alert.addEventListener('wheel', event => { if (!event.ctrlKey && !event.metaKey && (alert.scrollHeight > alert.clientHeight || alert.scrollWidth > alert.clientWidth)) event.stopPropagation(); });
  root.append(content, alert); host.append(root);
  const stopTimer = () => { if (timer !== undefined) view.clearTimeout(timer); timer = undefined; };
  const moveFocusOut = () => {
    const tree = alert.getRootNode();
    const active = tree instanceof view.ShadowRoot ? tree.activeElement : doc.activeElement;
    if (!alert.contains(active)) return;
    const target = options.focusFallback?.() ?? host.closest<HTMLElement>('.graphkit-canvas');
    if (target?.isConnected && !alert.contains(target)) target.focus({ preventScroll: true });
  };
  const render = () => {
    if (destroyed) return;
    const revision = ++renderRevision;
    content.replaceChildren();
    if (state.loading || (waiting && slow && state.nodeCount > 0)) {
      const status = doc.createElement('div'); status.setAttribute('role', 'status'); status.setAttribute('aria-live', 'polite'); status.dataset.canvasLoading = '';
      // Match the canvas loading state: hide the previous graph visually while
      // leaving pointer ownership unchanged, including during slow first layout.
      Object.assign(status.style, { position:'absolute', inset:'0', display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center', background:'var(--graphkit-bg, var(--bh-diagram-canvas))', color:'var(--graphkit-states-muted, inherit)', fontSize:'var(--graphkit-chrome-font-size, inherit)', pointerEvents:'none' });
      const bones = doc.createElement('div'); bones.setAttribute('aria-hidden', 'true');
      Object.assign(bones.style, { display: 'flex', flexDirection: 'column', alignItems: 'center', maxWidth: '100%', minHeight: '0', marginBottom: 'var(--bh-space-100)' });
      for (let i = 0; i < 5; i++) {
        const bone = doc.createElement('span'); const link = i % 2 === 1; bone.dataset.canvasSkeletonPart = link ? 'link' : 'node';
        Object.assign(bone.style, { display: 'block', width: link ? 'var(--bh-border-width-selected)' : 'calc(2 * var(--bh-space-1000))', maxWidth: '100%', minHeight: '0', height: link ? 'var(--bh-space-200)' : 'var(--bh-space-500)', backgroundColor: 'var(--graphkit-skeleton, var(--bh-color-skeleton))', borderRadius: link ? '0' : 'var(--bh-radius-100)' }); bones.append(bone);
      }
      const message = doc.createElement('span'); message.textContent = state.loading ? texts.loading : texts.layingOut(state.nodeCount);
      if (destroyed || revision !== renderRevision) return;
      status.append(bones, message); content.append(status);
    } else if (state.nodeCount === 0) {
      const empty = doc.createElement('div'); empty.setAttribute('role', 'status'); empty.dataset.canvasEmpty = ''; empty.style.color='var(--graphkit-states-muted, inherit)';empty.style.fontSize='var(--graphkit-chrome-font-size, inherit)';
      const title = doc.createElement('strong'); title.textContent = texts.emptyTitle; title.style.color='var(--graphkit-states-fg, inherit)'; empty.append(title);
      if (texts.emptyText) { const description = doc.createElement('p'); description.textContent = texts.emptyText; empty.append(description); }
      content.append(empty);
    }
    if (state.layoutFailure === null && !alert.hidden) moveFocusOut();
    if (destroyed || revision !== renderRevision) return;
    alert.hidden = state.layoutFailure === null;
    if (state.layoutFailure !== null) {
      alert.setAttribute('role', 'alert'); alert.dataset.canvasLayoutFailure = state.layoutFailure;
      message.textContent = state.layoutFailure === 'fallback' ? texts.layoutFallback : texts.layoutError;
      button.textContent = texts.retry; button.disabled = state.layoutPending || retrying; paintButton();
    } else { alert.removeAttribute('role'); delete alert.dataset.canvasLayoutFailure; }
  };
  button.addEventListener('click', () => {
    if (destroyed || retrying || state.layoutPending) return;
    retrying = true; render();
    let result: void | Promise<void>;
    try { result = options.onRetry(); } catch (error) { retrying = false; if (!destroyed) { render(); options.onError(error); } return; }
    void Promise.resolve(result).then(() => { if (!destroyed) { retrying = false; render(); } }, error => { if (!destroyed) { retrying = false; render(); options.onError(error); } });
  });
  const schedule = () => {
    const next = state.layoutPending && !state.firstLayoutComplete;
    if (next === waiting) return;
    waiting = next; slow = false; stopTimer();
    if (waiting) {
      if (delay === 0) slow = true;
      else timer = view.setTimeout(() => { timer = undefined; if (!destroyed && waiting) { slow = true; render(); } }, delay);
    }
  };
  schedule(); render();
  return {
    update(next) { if (destroyed) throw new Error('Canvas status is disposed.'); state = check(next); schedule(); render(); },
    setTexts(next) { if (destroyed) throw new Error('Canvas status is disposed.'); texts = { ...defaultTexts, ...next }; render(); },
    destroy() { if (destroyed) return; destroyed = true; stopTimer(); try { moveFocusOut(); } finally { root.remove(); } },
  };
}
