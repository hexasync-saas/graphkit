import { createWorkflowDefaultIcon } from './default-icons.js';

export type WorkflowDockIcon = 'zoomOut' | 'zoomIn' | 'fitView' | 'resetView' | 'relayout' | 'find' | 'back' | 'legend' | 'shortcuts' | 'fullscreen' | 'exitFullscreen' | 'exportImage' | 'interactive' | 'nonInteractive' | 'pauseMotion' | 'resumeMotion';
export interface WorkflowDockIconContext { readonly icon: WorkflowDockIcon }
export interface WorkflowDockIconRenderer { update(context: WorkflowDockIconContext): void; dispose(): void }
export type WorkflowDockIconFactory = (container: HTMLElement, context: WorkflowDockIconContext) => WorkflowDockIconRenderer;
/**
 * Icons for the dock buttons. A missing entry draws the built-in icon (the default look); a factory replaces it; `null`
 * draws no icon, so the button shows its text label.
 */
export type WorkflowDockIcons = Partial<Record<WorkflowDockIcon, WorkflowDockIconFactory | null>>;
type DockButton = Exclude<WorkflowDockIcon, 'exitFullscreen' | 'nonInteractive' | 'resumeMotion'>;

/** The built-in icon factories, one per name, so an unchanged default is never mounted again. */
const builtinFactories = new Map<WorkflowDockIcon, WorkflowDockIconFactory>();
const builtinFactory = (name: WorkflowDockIcon): WorkflowDockIconFactory => {
  let factory = builtinFactories.get(name);
  if (!factory) {
    factory = container => {
      const svg = createWorkflowDefaultIcon(container.ownerDocument, name, 'var(--graphkit-dock-icon-size, var(--bh-size-icon-default, 1rem))');
      container.append(svg);
      return { update() {}, dispose() { svg.remove(); } };
    };
    builtinFactories.set(name, factory);
  }
  return factory;
};

/** Mount decorative icons inside the host's existing buttons; labels and buttons remain host-owned. */
export function createWorkflowDockIcons(buttons: Partial<Record<DockButton, HTMLButtonElement>>) {
  const names: readonly WorkflowDockIcon[] = ['zoomOut','zoomIn','fitView','resetView','relayout','find','back','legend','shortcuts','fullscreen','exitFullscreen','exportImage','interactive','nonInteractive','pauseMotion','resumeMotion'];
  type Entry = { name: WorkflowDockIcon; factory: WorkflowDockIconFactory; slot: HTMLElement; renderer: WorkflowDockIconRenderer };
  const entries = new Map<HTMLButtonElement, Entry>(); let factories: WorkflowDockIcons = {}; let fullscreen = false; let interactive = true; let motionPaused = false; let revision = 0; let destroyed = false;
  const dispose = (entry: Entry) => { try { entry.renderer.dispose(); } finally { entry.slot.remove(); } };
  const sync = () => {
    const attempt = ++revision;
    for (const [key, button] of Object.entries(buttons) as [DockButton, HTMLButtonElement | undefined][]) {
      if (destroyed || attempt !== revision) return; if (!button) continue;
      const name: WorkflowDockIcon = key === 'fullscreen' && fullscreen ? 'exitFullscreen' : key === 'interactive' && !interactive ? 'nonInteractive' : key === 'pauseMotion' && motionPaused ? 'resumeMotion' : key;
      const chosen = factories[name]; const factory = chosen === null ? undefined : chosen ?? builtinFactory(name); const old = entries.get(button);
      if (old?.name === name && old.factory === factory) { old.renderer.update({ icon: name }); continue; }
      let next: Entry | undefined;
      if (factory) {
        const slot = button.ownerDocument.createElement('span'); slot.dataset.workflowDockIcon = name; slot.setAttribute('aria-hidden', 'true'); slot.style.display = 'inline-flex';
        const renderer = factory(slot, { icon: name });
        if (!renderer || typeof renderer.update !== 'function' || typeof renderer.dispose !== 'function') { if (renderer && typeof renderer.dispose === 'function') renderer.dispose(); throw new TypeError('Dock icon renderer must provide update and dispose.'); }
        next = { name, factory, slot, renderer };
        if (destroyed || attempt !== revision) { dispose(next); return; }
      }
      if (next) { entries.set(button, next); button.prepend(next.slot); } else entries.delete(button);
      if (old) dispose(old);
    }
  };
  return {
    set(next: WorkflowDockIcons) {
      if (destroyed) throw new Error('Dock icons are destroyed.');
      if (!next || typeof next !== 'object' || Array.isArray(next) || Object.keys(next).some(key => !names.includes(key as WorkflowDockIcon)) || Object.values(next).some(value => value !== undefined && value !== null && typeof value !== 'function')) throw new TypeError('Invalid dock icons.');
      factories = { ...next }; sync();
    },
    setFullscreen(active: boolean) { if (destroyed) throw new Error('Dock icons are destroyed.'); if (typeof active !== 'boolean') throw new TypeError('Invalid fullscreen state.'); if (fullscreen !== active) { fullscreen = active; sync(); } },
    setInteractive(active: boolean) { if (destroyed) throw new Error('Dock icons are destroyed.'); if (typeof active !== 'boolean') throw new TypeError('Invalid interactive state.'); if (interactive !== active) { interactive = active; sync(); } },
    setMotionPaused(paused: boolean) { if (destroyed) throw new Error('Dock icons are destroyed.'); if (typeof paused !== 'boolean') throw new TypeError('Invalid motion state.'); if (motionPaused !== paused) { motionPaused = paused; sync(); } },
    destroy() { if (destroyed) return; destroyed = true; revision++; const current = [...entries.values()]; entries.clear(); const errors: unknown[] = []; for (const entry of current) try { dispose(entry); } catch (error) { errors.push(error); } if (errors.length === 1) throw errors[0]; if (errors.length) throw new AggregateError(errors, 'Dock icon cleanup failed.'); },
  };
}
