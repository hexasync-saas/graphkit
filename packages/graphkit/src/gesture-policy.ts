export type WorkflowGestureBinding = string | readonly string[] | null;
export interface WorkflowGesturePolicyOptions {
  selectionKey?: WorkflowGestureBinding;
  multiSelectionKey?: WorkflowGestureBinding;
  panActivationKey?: WorkflowGestureBinding;
  zoomActivationKey?: WorkflowGestureBinding;
  selectionOnDrag?: boolean;
  /** Select an unselected node when its drag starts. */
  selectNodesOnDrag?: boolean;
  /** Explicit dragHandle selectors may start from interactive descendants. */
  interactiveDragHandle?: 'legacy' | 'vue-flow';
  selectionMode?: 'full' | 'partial';
  /** Defer box selection until movement and apply the source selection-key threshold. */
  selectionThresholdMode?: 'legacy' | 'vue-flow';
  panOnDrag?: boolean | readonly number[];
  paneDragThreshold?: number;
  nodeDragThreshold?: number;
  noDragClassName?: string;
  noWheelClassName?: string;
  noPanClassName?: string;
}
export interface WorkflowGesturePolicy {
  readonly selectionKey: WorkflowGestureBinding;
  readonly multiSelectionKey: WorkflowGestureBinding;
  readonly panActivationKey: WorkflowGestureBinding;
  readonly zoomActivationKey: WorkflowGestureBinding;
  readonly selectionOnDrag: boolean;
  readonly selectNodesOnDrag: boolean;
  readonly interactiveDragHandle: 'legacy' | 'vue-flow';
  readonly selectionMode: 'full' | 'partial';
  readonly selectionThresholdMode: 'legacy' | 'vue-flow';
  readonly panOnDrag: boolean | readonly number[];
  readonly paneDragThreshold: number;
  readonly nodeDragThreshold: number;
  readonly noDragClassName: string;
  readonly noWheelClassName: string;
  readonly noPanClassName: string;
}

/** Source defaults use Meta on macOS; the host supplies its platform explicitly. */
export function resolveWorkflowGesturePolicy(options: WorkflowGesturePolicyOptions = {}, platform: 'mac' | 'other' = 'other'): WorkflowGesturePolicy {
  if (!options || typeof options !== 'object' || Array.isArray(options) || !['mac', 'other'].includes(platform)) throw new TypeError('Invalid gesture policy.');
  const binding = (value: WorkflowGestureBinding | undefined, fallback: string): WorkflowGestureBinding => {
    const result = value === undefined ? fallback : value;
    if (result === null) return null;
    const keys = typeof result === 'string' ? [result] : Array.isArray(result) ? [...result] : null;
    if (!keys || !keys.length || keys.some(key => typeof key !== 'string' || (key !== ' ' && (!key.trim() || key.split('+').some(part => !part.trim()))))) throw new TypeError('Invalid gesture key binding.');
    return typeof result === 'string' ? (result === ' ' ? result : result.trim()) : Object.freeze(keys.map(key => key === ' ' ? key : key.trim()));
  };
  const selectionOnDrag = options.selectionOnDrag === undefined ? false : options.selectionOnDrag; const selectNodesOnDrag = options.selectNodesOnDrag === undefined ? true : options.selectNodesOnDrag; const selectionMode = options.selectionMode === undefined ? 'full' : options.selectionMode;
  const selectionThresholdMode = options.selectionThresholdMode ?? 'legacy';
  const interactiveDragHandle = options.interactiveDragHandle ?? 'legacy';
  const paneDragThreshold = options.paneDragThreshold === undefined ? 1 : options.paneDragThreshold; const nodeDragThreshold = options.nodeDragThreshold === undefined ? 1 : options.nodeDragThreshold;
  const panOnDrag = options.panOnDrag === undefined ? true : options.panOnDrag;
  if (typeof selectionOnDrag !== 'boolean' || typeof selectNodesOnDrag !== 'boolean' || !['full', 'partial'].includes(selectionMode) || !['legacy', 'vue-flow'].includes(selectionThresholdMode) || !['legacy', 'vue-flow'].includes(interactiveDragHandle) || ![paneDragThreshold, nodeDragThreshold].every(value => Number.isFinite(value) && value >= 0)) throw new TypeError('Invalid gesture selection or threshold.');
  if (typeof panOnDrag !== 'boolean' && (!Array.isArray(panOnDrag) || panOnDrag.some(button => !Number.isInteger(button) || button < 0 || button > 4) || new Set(panOnDrag).size !== panOnDrag.length)) throw new TypeError('Invalid pan buttons.');
  const className = (value: string | undefined, fallback: string) => {
    const result = value === undefined ? fallback : value;
    if (typeof result !== 'string' || !result || /\s/.test(result)) throw new TypeError('Invalid gesture opt-out class.');
    return result;
  };
  return Object.freeze({ selectionKey: binding(options.selectionKey, 'Shift'), multiSelectionKey: binding(options.multiSelectionKey, platform === 'mac' ? 'Meta' : 'Control'), panActivationKey: binding(options.panActivationKey, 'Space'), zoomActivationKey: binding(options.zoomActivationKey, platform === 'mac' ? 'Meta' : 'Control'), selectionOnDrag, selectNodesOnDrag, interactiveDragHandle, selectionMode, selectionThresholdMode, panOnDrag: Array.isArray(panOnDrag) ? Object.freeze([...panOnDrag]) : panOnDrag as boolean, paneDragThreshold, nodeDragThreshold, noDragClassName: className(options.noDragClassName, 'nodrag'), noWheelClassName: className(options.noWheelClassName, 'nowheel'), noPanClassName: className(options.noPanClassName, 'nopan') });
}

/** Only descendants of this canvas can opt out of its gesture handling. */
export function workflowGestureExcluded(target: EventTarget | null, root: HTMLElement, className: string): boolean {
  const view = root.ownerDocument.defaultView;
  if (!view || !(target instanceof view.Element) || !root.contains(target)) return false;
  for (let element: Element | null = target; element && element !== root; element = element.parentElement) {
    if (element.classList.contains(className)) return true;
  }
  return root.classList.contains(className);
}

/** Inspect the event path through shadow roots, restricted to this canvas and its descendants. */
export function workflowGestureEventExcluded(event: Event, root: HTMLElement, className: string): boolean {
  const view = root.ownerDocument.defaultView;
  if (!view) return false;
  const path = event.composedPath(); const index = path.indexOf(root);
  if (index < 0) return false;
  return path.slice(0, index + 1).some(item => item instanceof view.Element && item.classList.contains(className));
}

const canonical = (key: string) => ({ ctrl: 'control', cmd: 'meta', spacebar: 'space', ' ': 'space' }[key.toLowerCase()] ?? key.toLowerCase());
/** An array means alternative bindings; plus joins keys held together. */
export function matchesWorkflowGestureBinding(binding: WorkflowGestureBinding, pressed: ReadonlySet<string>): boolean {
  if (binding === null) return false;
  const normalized = new Set([...pressed].map(canonical));
  return (typeof binding === 'string' ? [binding] : binding).some(shortcut => shortcut === ' ' ? normalized.has('space') : shortcut.split('+').map(part => canonical(part.trim())).every(key => normalized.has(key)));
}

const gestureInputSelector = 'input,textarea,select,option,[contenteditable]:not([contenteditable="false"]),[role="textbox"],[role="combobox"],button,a[href],[role="button"],[data-workflow-no-keys],.nokey';

/** Editable/interactive descendants retain native keyboard and pointer behavior. */
export function isWorkflowGestureTarget(target: EventTarget | null, root: HTMLElement): boolean {
  const view = root.ownerDocument.defaultView;
  if (!view || !(target instanceof view.Element) || !root.contains(target)) return false;
  return !target.closest(gestureInputSelector);
}

/** The host forwards key events; this tracker never prevents defaults or installs global listeners. */
export function createWorkflowGestureKeys(root: HTMLElement): { keyDown(event: KeyboardEvent): void; keyUp(event: KeyboardEvent): void; reset(): void; matches(binding: WorkflowGestureBinding, modifiers?: { shiftKey?: boolean; ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean }): boolean } {
  const pressed = new Set<string>();
  const modifier = (key: string) => ['shift', 'control', 'meta', 'alt'].includes(canonical(key));
  return {
    keyDown(event) {
      if (event.defaultPrevented || event.isComposing || typeof event.key !== 'string' || !isWorkflowGestureTarget(event.target, root)) return;
      // A shadow-root event is retargeted to its host at this listener; inspect
      // the visible composed path as well so embedded editors keep their keys.
      const path = event.composedPath(); const rootIndex = path.indexOf(root);
      const view = root.ownerDocument.defaultView;
      if (rootIndex >= 0 && view && path.slice(0, rootIndex + 1).some(item => item instanceof view.Element && item.matches(gestureInputSelector))) return;
      // Never capture browser command chords, even when a host configured the same text.
      if ((event.ctrlKey || event.metaKey || event.altKey) && !modifier(event.key)) return;
      pressed.add(canonical(event.key)); if (event.code) pressed.add(canonical(event.code));
    },
    keyUp(event) { if (typeof event.key === 'string') pressed.delete(canonical(event.key)); if (event.code) pressed.delete(canonical(event.code)); if (event.key === 'Meta') pressed.clear(); },
    reset() { pressed.clear(); },
    matches: (binding, modifiers = {}) => { const keys = new Set(pressed); if (modifiers.shiftKey) keys.add('shift'); if (modifiers.ctrlKey) keys.add('control'); if (modifiers.metaKey) keys.add('meta'); if (modifiers.altKey) keys.add('alt'); return matchesWorkflowGestureBinding(binding, keys); },
  };
}

/** Resolve pane selection before panning, leaving the host to own pointer capture and lifecycle. */
export function chooseWorkflowPaneGesture(policy: WorkflowGesturePolicy, input: { button: number; pointerType: string; primary: boolean; onPane: boolean; selectionPressed: boolean; panPressed: boolean; selectable: boolean }): 'selection' | 'pan' | null {
  if (!input.primary) return null;
  const selection = input.selectable && input.button === 0 && (input.selectionPressed || (policy.selectionOnDrag && input.onPane));
  const panButton = policy.panOnDrag === true ? input.button === 0 : Array.isArray(policy.panOnDrag) ? policy.panOnDrag.includes(input.button) : false;
  if (input.pointerType === 'touch' && !input.selectionPressed && panButton) return 'pan';
  if (selection) return 'selection';
  if (input.onPane && (input.panPressed ? input.button === 0 : panButton)) return 'pan';
  return null;
}

/** Vue Flow starts selection only after movement exceeds its screen-pixel threshold. */
export function workflowSelectionThresholdReached(distance: number, policy: WorkflowGesturePolicy, selectionKeyPressed: boolean): boolean {
  if (!Number.isFinite(distance) || distance < 0) throw new TypeError('Invalid gesture distance.');
  return distance > (selectionKeyPressed ? 0 : policy.paneDragThreshold);
}
