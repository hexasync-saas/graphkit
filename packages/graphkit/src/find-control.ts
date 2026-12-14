import { searchNodes } from './graph-query.js';
import { copyValue } from './graph-value.js';

export interface WorkflowFindTexts { label: string; noMatch: string; close: string; unavailable: string }
export interface WorkflowFindOptionContext<N> { readonly node: Readonly<N>; readonly active: boolean }
export interface WorkflowFindOptionRenderer<N> { update(context: WorkflowFindOptionContext<N>): void; dispose(): void }
export type WorkflowFindOptionFactory<N> = (container: HTMLElement, context: WorkflowFindOptionContext<N>) => WorkflowFindOptionRenderer<N>;
export interface WorkflowFindOptions<N extends { id: string }> {
  nodes: readonly N[];
  text?: (node: N) => string | undefined;
  detail?: (node: N) => string | undefined;
  onPreview?: (id: string | null) => void;
  /** Host-owned option content. The listbox retains selection and pointer behavior. */
  renderOption?: WorkflowFindOptionFactory<N>;
  /** Reports visibility changes from the close control, selection, Escape or host. */
  onOpenChange?: (open: boolean) => void;
  /** A host may reject a selection by returning false. */
  onPick: (node: N) => boolean | void | Promise<boolean | void>;
  /** Optional async-aware pick for hosts needing cancellation-aware completion. */
  onPickWithContext?: (node: N, context: { isCurrent(): boolean }) => boolean | void | Promise<boolean | void>;
  /** Disable results the host cannot reveal. */
  isUnavailable?: (node: N) => boolean;
  onPickError?: (error: unknown) => void;
  texts?: Partial<WorkflowFindTexts>;
}
export interface WorkflowFind<N extends { id: string }> {
  isOpen(): boolean;
  setOpen(open: boolean): void;
  update(options: WorkflowFindOptions<N>): void;
  destroy(): void;
}

const findStyles = new WeakMap<Node, { style: HTMLStyleElement; users: number }>();
function acquireFindStyles(host: HTMLElement): () => void {
  const tree = host.getRootNode(); const parent = tree.nodeType === 9 ? (tree as Document).head : tree.nodeType === 11 ? tree : host;
  let entry = findStyles.get(parent);
  if (!entry) {
    const style = host.ownerDocument.createElement('style'); style.dataset.workflowFindStyle = '';
    style.textContent = '[data-workflow-find] :is(input[type=search],[data-find-close],[role=option]){box-sizing:border-box;min-width:var(--bh-size-target-minimum,1.5rem);min-height:var(--bh-size-target-minimum,1.5rem)}[data-workflow-find]{box-sizing:border-box;max-width:100%;min-width:0}[data-workflow-find]:not([hidden]){display:grid;grid-template-columns:minmax(0,1fr) auto}[data-workflow-find]>:is(label,[role=listbox],[role=status]){grid-column:1/-1;min-width:0;overflow-wrap:anywhere}[data-workflow-find] input[type=search]{width:100%;min-width:0}[data-workflow-find] input[type=search]{font:inherit;color:var(--bh-diagram-node-title);background:var(--bh-diagram-node-fill);border:var(--bh-border-width-default) solid var(--bh-diagram-node-border);border-radius:var(--bh-radius-100);padding:var(--bh-space-050) var(--bh-space-100)}[data-workflow-find] [data-find-close]{font:inherit;color:var(--bh-color-icon);background:transparent;border:0;border-radius:var(--bh-radius-050);cursor:pointer}[data-workflow-find] [role=option]{padding:var(--bh-space-050) var(--bh-space-100);overflow-wrap:anywhere;cursor:pointer}[data-workflow-find] [role=option]:hover{background:var(--bh-color-surface-overlay-hover)}@media(any-pointer:coarse){[data-workflow-find] :is(input[type=search],[data-find-close],[role=option]){min-width:max(44px,var(--bh-size-target-touch,2.75rem));min-height:max(44px,var(--bh-size-target-touch,2.75rem))}}';
    style.textContent += '[data-workflow-find] [role=option]:hover{background:var(--graphkit-list-hover,var(--bh-color-surface-overlay-hover))}[data-workflow-find] [role=option][aria-selected=true]{background:var(--graphkit-list-active,var(--bh-color-surface-overlay-selected));box-shadow:inset var(--graphkit-list-indicator-width,var(--bh-border-width-selected)) 0 0 var(--graphkit-list-indicator,var(--bh-color-border-selected))}[data-workflow-find] [role=option][aria-selected=true]:dir(rtl){box-shadow:inset calc(-1 * var(--graphkit-list-indicator-width,var(--bh-border-width-selected))) 0 0 var(--graphkit-list-indicator,var(--bh-color-border-selected))}[data-workflow-find] [role=option][aria-selected=true]:hover{background:var(--graphkit-list-active-hover,var(--bh-color-surface-overlay-selected-hover))}';
    style.textContent += '[data-workflow-find]:focus-within{outline:var(--graphkit-focus-outline,var(--graphkit-contrast-focus-width,var(--bh-border-width-focused)) solid var(--bh-color-border-focus));outline-offset:var(--graphkit-focus-outline-offset,var(--bh-state-focus-offset));box-shadow:var(--graphkit-focus-ring,var(--graphkit-chrome-shadow,var(--graphkit-find-shadow,var(--bh-elevation-shadow-overlay))));border-color:var(--graphkit-focus-border,var(--graphkit-list-border,var(--bh-color-border)))}';
    style.textContent += `[data-workflow-find]{background:var(--graphkit-list-bg,var(--bh-color-surface-overlay));color:var(--graphkit-list-fg,var(--bh-color-text));border:var(--graphkit-find-border-width,0) solid var(--graphkit-list-border,var(--bh-color-border));border-radius:var(--graphkit-find-radius,var(--bh-radius-overlay));box-shadow:var(--graphkit-find-shadow,var(--bh-elevation-shadow-overlay));font:var(--bh-font-body-default)}
[data-workflow-find] input[type=search]{color:inherit;background:transparent;border:0;border-radius:0;padding:var(--graphkit-find-input-padding,var(--bh-space-075) var(--bh-space-control-x));outline:0}
[data-workflow-find] input[type=search]::placeholder{color:var(--graphkit-find-placeholder,var(--bh-color-text-subtlest))}
[data-workflow-find] [role=listbox]{padding:var(--graphkit-find-list-padding,var(--bh-space-overlay));border-top:var(--bh-border-width-default) solid var(--graphkit-list-border,var(--bh-color-border))}
[data-workflow-find] [role=status]{padding:var(--graphkit-find-empty-padding,var(--bh-space-075) var(--bh-space-control-x));border-top:var(--bh-border-width-default) solid var(--graphkit-list-border,var(--bh-color-border));color:var(--graphkit-list-muted,var(--bh-color-text-subtle))}
[data-workflow-find] li[role=option]{min-height:var(--graphkit-find-option-min-height,var(--bh-size-control-default));padding:var(--graphkit-find-option-padding,var(--bh-space-075) var(--bh-space-item-x));border-radius:var(--graphkit-find-option-radius,var(--bh-radius-item));white-space:normal;overflow-wrap:break-word}
[data-workflow-find] [data-find-name]{font:var(--bh-font-label-default)}[data-workflow-find] [data-find-id]{font:var(--bh-font-code-default)}[data-workflow-find] [data-find-detail]{font:var(--bh-font-body-small);color:var(--graphkit-list-muted,var(--bh-color-text-subtle))}
@media (pointer:coarse),(width < 768px){[data-workflow-find] li[role=option]{min-height:var(--graphkit-find-option-min-height,var(--bh-size-target-touch))}}`;
    parent.appendChild(style); entry = {style,users:0}; findStyles.set(parent,entry);
  }
  entry.users++; const owned=entry; let released=false;
  return () => {if(released)return;released=true;if(--owned.users===0){owned.style.remove();findStyles.delete(parent);}};
}

let sequence = 0;
/** Independent find control. The host owns preview, selection, viewport and history. */
export function createWorkflowFind<N extends { id: string }>(host: HTMLElement, initial: WorkflowFindOptions<N>): WorkflowFind<N> {
  const doc = host.ownerDocument; const id = `workflow-find-${++sequence}`;
  const root = doc.createElement('div'); root.dataset.workflowFind = ''; root.hidden = true;
  const label = doc.createElement('label'); label.htmlFor = `${id}-input`;
  const input = doc.createElement('input'); input.id = `${id}-input`; input.type = 'search'; input.autocomplete = 'off'; input.spellcheck = false; input.setAttribute('role', 'combobox'); input.setAttribute('aria-autocomplete', 'list'); input.setAttribute('aria-controls', `${id}-list`); input.setAttribute('aria-expanded', 'false');
  const close = doc.createElement('button'); close.type = 'button'; close.dataset.findClose = ''; close.textContent = '×';
  const list = doc.createElement('ul'); list.id = `${id}-list`; list.setAttribute('role', 'listbox');
  const empty = doc.createElement('div'); empty.setAttribute('role', 'status');
  Object.assign(list.style, { maxHeight: '16rem', overflowY: 'auto', listStyle: 'none', margin: '0' });
  root.append(label, input, close, list, empty); host.append(root);
  let releaseStyles: () => void; try { releaseStyles=acquireFindStyles(host); } catch(error) { root.remove(); throw error; }
  let options = initial; let results: N[] = []; let active = 0; let pointed = false; let preview: string | null = null; let previewRevision = 0; let previewUncertain = false; let previous: HTMLElement | null = null; let destroyed = false; let disposing = false; let pickGeneration = 0; let pendingPickId: string | null = null; let renderRevision = 0; let rendering = false; let queuedRender: boolean | undefined; let revealAfterQuery = false;
  type OptionEntry = { factory: WorkflowFindOptionFactory<N>; container: HTMLElement; renderer: WorkflowFindOptionRenderer<N> };
  const optionEntries = new Map<string, OptionEntry>();
  let renderedRows: HTMLElement[] = []; let activeRow: HTMLElement | undefined;
  const disposeEntries = (entries: readonly OptionEntry[]) => { const errors: unknown[] = []; for (const entry of entries) { try { entry.renderer.dispose(); } catch (error) { errors.push(error); } finally { entry.container.remove(); } } if (errors.length) throw new AggregateError(errors, 'Find option cleanup failed.'); };
  const clearEntries = () => { const entries = [...optionEntries.values()]; optionEntries.clear(); disposeEntries(entries); };
  const activeElement = (): Element | null => { let tree = root.getRootNode(); while (tree.nodeType === 11 && 'host' in tree) { const shadow = tree as ShadowRoot; if (shadow.activeElement) return shadow.activeElement; tree = shadow.host.getRootNode(); } return doc.activeElement; };
  const revealResult = (item: Element | undefined) => {
    if (!item) return;
    const outer = list.getBoundingClientRect(); const target = item.getBoundingClientRect();
    const scale = list.offsetHeight ? outer.height / list.offsetHeight : 0;
    if (!(scale > 0 && Number.isFinite(scale))) return;
    const top = outer.top + list.clientTop * scale; const bottom = top + list.clientHeight * scale;
    if (target.top < top) list.scrollTop -= (top - target.top) / scale;
    else if (target.bottom > bottom) list.scrollTop += (target.bottom - bottom) / scale;
  };
  const setPreview = (next: string | null) => {
    if (!previewUncertain && preview === next) return;
    const previousPreview = preview; const attempt = ++previewRevision; preview = next; previewUncertain = false;
    try { options.onPreview?.(next); }
    catch (error) { if (previewRevision === attempt) { preview = previousPreview; previewUncertain = true; previewRevision++; } throw error; }
  };
  const render = (keepActive = false) => {
    if (rendering) { queuedRender = (queuedRender ?? true) && keepActive; return; }
    rendering = true;
    try { let keep = keepActive; do { queuedRender = undefined; renderFrame(keep); keep = queuedRender ?? false; } while (queuedRender !== undefined && !destroyed && !root.hidden); }
    finally { rendering = false; }
  };
  const renderFrame = (keepActive: boolean) => {
    const frame = renderRevision; const source = options; const activeId = keepActive ? results[active]?.id : undefined;
    const words = { label: 'Find a node', noMatch: 'No match', close: 'Close find', unavailable: 'Unavailable', ...source.texts };
    const cancelledRender = Symbol('cancelled find render');
    const ensureCurrent = () => { if (destroyed || disposing || root.hidden || frame !== renderRevision) throw cancelledRender; };
    const readCurrent = <T>(read: () => T): T => { ensureCurrent(); const value = read(); ensureCurrent(); return value; };
    let next: N[];
    try {
      next = searchNodes(source.nodes, input.value, { text: node => [readCurrent(() => source.text?.(node)), readCurrent(() => source.detail?.(node))].filter(Boolean).join(' ') });
    } catch (error) { if (error === cancelledRender) return; throw error; }
    const preserved = activeId === undefined ? -1 : next.findIndex(node => node.id === activeId);
    const selected = preserved >= 0 ? preserved : Math.min(active, Math.max(next.length - 1, 0));
    const fragment = doc.createDocumentFragment(); const nextRows: HTMLElement[] = []; const entries = new Map<string, OptionEntry>(); const created: OptionEntry[] = []; const occurrences = new Map<string, number>(); const unavailableIds = new Set<string>(); const slots: { row: HTMLElement; entry: OptionEntry }[] = [];
    try {
      for (const [index, node] of next.entries()) {
        if (destroyed || root.hidden || frame !== renderRevision) break;
        const ordinal = occurrences.get(node.id) ?? 0; occurrences.set(node.id, ordinal + 1); const key = JSON.stringify([node.id, ordinal]);
        const row = doc.createElement('li'); row.id = `${id}-option-${index}`; row.setAttribute('role', 'option'); row.setAttribute('aria-selected', String(index === selected));
        if (source.renderOption) {
          let entry = optionEntries.get(key); const context = { node: copyValue(node, new WeakMap()), active: index === selected };
          if (!entry || entry.factory !== source.renderOption) {
            const container = doc.createElement('span'); const renderer = source.renderOption(container, context);
            if (!renderer || typeof renderer.update !== 'function' || typeof renderer.dispose !== 'function') { if (renderer && typeof renderer.dispose === 'function') renderer.dispose(); throw new TypeError('Find option renderer must provide update and dispose.'); }
            entry = { factory: source.renderOption, container, renderer }; created.push(entry);
          } else { const existing = entry; readCurrent(() => existing.renderer.update(context)); }
          ensureCurrent();
          if (!entry.container.textContent?.trim() && !entry.container.getAttribute('aria-label') && !entry.container.getAttribute('aria-labelledby')) row.setAttribute('aria-label', readCurrent(() => source.text?.(node)) || node.id);
          entries.set(key, entry); slots.push({ row, entry });
        } else {
          const name = doc.createElement('span'); const text = readCurrent(() => source.text?.(node)); name.textContent = text || node.id; name.dataset[text ? 'findName' : 'findId'] = ''; row.append(name);
          const detail = readCurrent(() => source.detail?.(node)); if (detail) { const sub = doc.createElement('span'); sub.dataset.findDetail = ''; sub.textContent = ` ${detail}`; row.append(sub); }
        }
        if (readCurrent(() => source.isUnavailable?.(node))) { unavailableIds.add(node.id); row.setAttribute('aria-disabled', 'true'); const unavailable = doc.createElement('span'); unavailable.textContent = ` · ${words.unavailable}`; row.append(unavailable); }
        row.addEventListener('pointerenter', () => { if (destroyed || disposing) return; const changed = active !== index; if (changed) pickGeneration++; active = index; pointed = true; if (options.renderOption && changed) render(true); else updateActive(); if (!destroyed && !root.hidden) setPreview(results[active]?.id ?? null); });
        row.addEventListener('mousedown', event => event.preventDefault()); row.addEventListener('click', () => pick(node)); fragment.append(row); nextRows.push(row);
      }
      if (destroyed || root.hidden || frame !== renderRevision) { const stale = created.splice(0); disposeEntries(stale); return; }
      label.textContent = words.label; list.setAttribute('aria-label', words.label); empty.textContent = words.noMatch; close.setAttribute('aria-label', words.close); close.title = words.close;
      for (const { row, entry } of slots) row.prepend(entry.container);
      const removed = [...optionEntries.entries()].filter(([key, entry]) => entries.get(key) !== entry).map(([, entry]) => entry);
      optionEntries.clear(); for (const [key, entry] of entries) optionEntries.set(key, entry);
      if ((results[active]?.id !== next[selected]?.id && results[active] !== undefined) || (pendingPickId !== null && (!next.some(node => node.id === pendingPickId) || unavailableIds.has(pendingPickId)))) { pickGeneration++; pendingPickId = null; }
      const activeChanged = active !== selected || results[active]?.id !== next[selected]?.id;
      results = next; active = selected; list.replaceChildren(fragment); renderedRows = nextRows; activeRow = undefined;
      empty.hidden = results.length > 0; list.hidden = results.length === 0; input.setAttribute('aria-expanded', String(results.length > 0)); updateActive();
      disposeEntries(removed);
      if (!destroyed && frame === renderRevision && pointed) setPreview(results[active]?.id ?? null);
      if (!destroyed && !root.hidden && frame === renderRevision && (revealAfterQuery || activeChanged)) { revealAfterQuery = false; revealResult(list.children[active]); }
    } catch (error) {
      const committed = new Set(optionEntries.values()); const uncommitted = created.splice(0).filter(entry => !committed.has(entry));
      try { disposeEntries(uncommitted); } catch (cleanup) { if (error === cancelledRender) throw cleanup; throw new AggregateError([error, cleanup], 'Find option render and cleanup failed.'); }
      if (error !== cancelledRender) throw error;
    }
  };
  function updateActive() {
    const next = renderedRows[active];
    if (activeRow && activeRow !== next) activeRow.setAttribute('aria-selected', 'false');
    if (next && next !== activeRow) next.setAttribute('aria-selected', 'true');
    activeRow = next;
    if (next) input.setAttribute('aria-activedescendant', next.id); else input.removeAttribute('aria-activedescendant');
  }
  const setOpen = (open: boolean) => {
    if (destroyed) throw new Error('Find control has been destroyed.');
    if (disposing && open) return;
    if (open === !root.hidden) { if (open) { input.focus(); input.select(); } return; }
    pickGeneration++; pendingPickId = null; renderRevision++;
    if (open) {
      const current = activeElement(); previous = current instanceof doc.defaultView!.HTMLElement && current !== doc.body ? current : null;
      root.hidden = false; input.value = '';
      // Results of the previous search must not look like a changed pick, which would skip the focus below.
      results = []; active = 0; pointed = false; input.setAttribute('aria-expanded', 'true'); const openingGeneration = pickGeneration; options.onOpenChange?.(true); if (destroyed || pickGeneration !== openingGeneration || root.hidden) return; render(); if (!destroyed && !root.hidden && pickGeneration === openingGeneration) input.focus();
    } else {
      const focused = activeElement(); const restore = !focused || focused === doc.body || root.contains(focused); const target = previous; previous = null;
      const closingGeneration = pickGeneration; pointed = false; revealAfterQuery = false; root.hidden = true; input.setAttribute('aria-expanded', 'false');
      const failures: unknown[] = [];
      try { options.onOpenChange?.(false); } catch (error) { failures.push(error); }
      if (destroyed || pickGeneration !== closingGeneration || !root.hidden) { if (failures.length) throw failures[0]; return; }
      try { clearEntries(); } catch (error) { failures.push(error); }
      if (!destroyed && pickGeneration === closingGeneration && root.hidden) {
        try { setPreview(null); } catch (error) { failures.push(error); }
        const now = activeElement();
        if (!destroyed && pickGeneration === closingGeneration && root.hidden && restore && (!now || now === doc.body || root.contains(now)) && target?.isConnected) try { target.focus({ preventScroll: true }); } catch (error) { failures.push(error); }
      }
      if (failures.length === 1) throw failures[0]; if (failures.length) throw new AggregateError(failures, 'Find close cleanup failed.');
    }
  };
  function pick(node: N) {
    if (destroyed || disposing || root.hidden || !results.includes(node)) return;
    const attempt = pickGeneration; const frame = renderRevision;
    if (options.isUnavailable?.(node)) return;
    if (destroyed || disposing || root.hidden || attempt !== pickGeneration || frame !== renderRevision || !results.includes(node)) return;
    const generation = ++pickGeneration; pendingPickId = node.id;
    const isCurrent = () => !destroyed && !root.hidden && generation === pickGeneration && results.some(item => item.id === node.id);
    const result = options.onPickWithContext ? options.onPickWithContext(node, { isCurrent }) : options.onPick(node);
    const rejected = (error: unknown) => { if (!isCurrent()) return; if (options.onPickError) options.onPickError(error); else queueMicrotask(() => { throw error; }); };
    let then: Promise<boolean | void>['then'] | false | void;
    try { then = result && (result as Promise<boolean | void>).then; }
    catch (error) { queueMicrotask(() => rejected(error)); return; }
    if (typeof then === 'function') {
      const accepted = (value: boolean | void) => { if (isCurrent() && value !== false) setOpen(false); };
      if (then === Promise.prototype.then) {
        try { void Reflect.apply(then, result, [accepted, rejected]); }
        catch (error) { queueMicrotask(() => rejected(error)); }
      } else {
        const wrapper = { then: (resolve: (value: boolean | void) => void, reject: (error: unknown) => void) => { Reflect.apply(then, result, [resolve, reject]); } };
        void Promise.resolve(wrapper as unknown as PromiseLike<boolean | void>).then(accepted, rejected);
      }
    } else if (isCurrent() && result !== false) setOpen(false);
  }
  close.addEventListener('click', () => { if (!destroyed && !disposing) setOpen(false); });
  close.addEventListener('focus', () => { close.style.outline = 'var(--graphkit-contrast-focus-width, var(--bh-border-width-focused)) solid var(--bh-color-border-focus)'; close.style.outlineOffset = 'var(--bh-state-focus-offset)'; });
  close.addEventListener('blur', () => { close.style.outline = ''; close.style.outlineOffset = ''; });
  input.addEventListener('input', () => { if (destroyed || disposing) return; pickGeneration++; renderRevision++; active = 0; pointed = false; revealAfterQuery = true; setPreview(null); render(); });
  input.addEventListener('keydown', event => {
    if (destroyed || disposing) return;
    if (event.defaultPrevented || event.isComposing || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (event.key === 'Escape') setOpen(false);
    else if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      pointed = results.length > 0;
      if (pointed) { const next = Math.max(0, Math.min(results.length - 1, active + (event.key === 'ArrowDown' ? 1 : -1))); if (next !== active) pickGeneration++; active = next; if (options.renderOption) render(true); else updateActive(); if (!destroyed && !root.hidden) setPreview(results[active]?.id ?? null); if (!destroyed && !root.hidden) revealResult(list.children[active]); }
      else setPreview(null);
    } else if (event.key === 'Enter') { const node = results[active]; if (node) pick(node); }
    else return;
    event.preventDefault(); event.stopPropagation();
  });
  root.addEventListener('keydown', event => { if (destroyed || disposing) return; if (event.key === 'Escape' && !event.isComposing && !event.defaultPrevented && !event.ctrlKey && !event.metaKey && !event.altKey && !event.shiftKey) { setOpen(false); event.preventDefault(); event.stopPropagation(); } });
  // Allow the browser to scroll the result list without also zooming the canvas.
  root.addEventListener('wheel', event => { if (!destroyed) event.stopPropagation(); });
  list.addEventListener('pointerleave', () => { if (destroyed || disposing) return; pointed = false; setPreview(null); });
  return {
    isOpen: () => !root.hidden,
    setOpen,
    update(next) {
      if (destroyed) throw new Error('Find control has been destroyed.');
      const attempt = ++renderRevision; const transfer = preview !== null && next.onPreview !== options.onPreview ? preview : null;
      if (transfer !== null) setPreview(null);
      if (destroyed || renderRevision !== attempt) return; const previousOptions = options; options = next;
      try { if (!root.hidden) render(true); } catch (error) { if (!destroyed && renderRevision === attempt) options = previousOptions; throw error; }
    },
    destroy() { if (destroyed || disposing) return; disposing = true; pickGeneration++; renderRevision++; const failures: unknown[] = []; try { if (!root.hidden) try { setOpen(false); } catch (error) { failures.push(error); } try { clearEntries(); } catch (error) { failures.push(error); } try { setPreview(null); } catch (error) { failures.push(error); } } finally { destroyed = true; disposing = false; root.remove(); releaseStyles(); } if (failures.length === 1) throw failures[0]; if (failures.length) throw new AggregateError(failures, 'Find control cleanup failed.'); },
  };
}
