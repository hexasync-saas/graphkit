/** Runtime policy for the canvas's existing controls, without creating another toolbar. */
export interface WorkflowControlsPolicy {
  showZoom: boolean;
  /** Hide an individual zoom action while leaving the other one enabled. */
  showZoomIn?: boolean;
  showZoomOut?: boolean;
  showFitView: boolean;
  showInteractive: boolean;
  /**
   * Hide a viewer action in the control dock. Each defaults to `true` (shown). A hidden button is removed from the
   * layout and the tab order. A button that is not mounted stays absent whatever its flag says: export when
   * `viewerActions.exportButton` is `false` or no export path exists, fullscreen when the browser cannot enter it.
   */
  showResetView?: boolean;
  showRelayout?: boolean;
  showFullscreen?: boolean;
  showExport?: boolean;
  disableZoomAtBounds: boolean;
  orientation: 'horizontal' | 'vertical';
}

const viewerActionFlags = ['showResetView', 'showRelayout', 'showFullscreen', 'showExport'] as const;

/** The legacy defaults retain the existing Beehexa controls; source defaults are opt-in. */
export function resolveWorkflowControlsPolicy(options: Partial<WorkflowControlsPolicy> = {}, sourceDefaults = false): WorkflowControlsPolicy {
  const result = { showZoom: true, showFitView: true, showInteractive: sourceDefaults, disableZoomAtBounds: sourceDefaults, orientation: sourceDefaults ? 'vertical' as const : 'horizontal' as const, ...options };
  if (typeof result.showZoom !== 'boolean' || (result.showZoomIn !== undefined && typeof result.showZoomIn !== 'boolean') || (result.showZoomOut !== undefined && typeof result.showZoomOut !== 'boolean') || viewerActionFlags.some(key => result[key] !== undefined && typeof result[key] !== 'boolean') || typeof result.showFitView !== 'boolean' || typeof result.showInteractive !== 'boolean' || typeof result.disableZoomAtBounds !== 'boolean' || (result.orientation !== 'horizontal' && result.orientation !== 'vertical')) throw new TypeError('Invalid controls policy.');
  return result;
}

export interface WorkflowControlsElements {
  container: HTMLElement;
  zoomIn: HTMLButtonElement;
  zoomOut: HTMLButtonElement;
  fitView: HTMLButtonElement;
  interactive: HTMLButtonElement;
  focusFallback: HTMLElement;
}
export interface WorkflowControlsState {
  zoom: number;
  minZoom: number;
  maxZoom: number;
  nodesDraggable: boolean;
  nodesConnectable: boolean;
  elementsSelectable: boolean;
}
export type WorkflowControlsLabels = Partial<Record<'zoomIn' | 'zoomOut' | 'fitView' | 'interactive', string>>;

/** Apply only standard control fields; callers own handlers, placement and custom buttons. */
export function applyWorkflowControlsPolicy(elements: WorkflowControlsElements, policy: WorkflowControlsPolicy, state: WorkflowControlsState, labels: WorkflowControlsLabels = {}): void {
  const checked = resolveWorkflowControlsPolicy(policy);
  if (![state.zoom, state.minZoom, state.maxZoom].every(Number.isFinite) || state.minZoom <= 0 || state.maxZoom < state.minZoom || state.zoom <= 0 || [state.nodesDraggable, state.nodesConnectable, state.elementsSelectable].some(value => typeof value !== 'boolean')) throw new TypeError('Invalid controls state.');
  for (const key of ['zoomIn', 'zoomOut', 'fitView', 'interactive'] as const) if (labels[key] !== undefined && typeof labels[key] !== 'string') throw new TypeError('Invalid controls label.');
  const updates = [[elements.zoomIn, !checked.showZoom || checked.showZoomIn === false], [elements.zoomOut, !checked.showZoom || checked.showZoomOut === false], [elements.fitView, !checked.showFitView], [elements.interactive, !checked.showInteractive]] as const;
  const tree = elements.container.getRootNode();
  const active = tree.nodeType === 11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : elements.container.ownerDocument.activeElement;
  const moveFocus = updates.some(([button, hidden]) => hidden && button.contains(active)) || (checked.disableZoomAtBounds && active === elements.zoomIn && state.zoom >= state.maxZoom) || (checked.disableZoomAtBounds && active === elements.zoomOut && state.zoom <= state.minZoom);
  for (const [button, hidden] of updates) button.hidden = hidden;
  elements.container.style.flexDirection = checked.orientation === 'vertical' ? 'column' : 'row';
  elements.zoomIn.disabled = checked.disableZoomAtBounds && state.zoom >= state.maxZoom;
  elements.zoomOut.disabled = checked.disableZoomAtBounds && state.zoom <= state.minZoom;
  elements.interactive.setAttribute('aria-pressed', String(state.nodesDraggable || state.nodesConnectable || state.elementsSelectable));
  for (const key of ['zoomIn', 'zoomOut', 'fitView', 'interactive'] as const) if (labels[key] !== undefined) { elements[key].type = 'button'; elements[key].setAttribute('aria-label', labels[key]); elements[key].title = labels[key]; }
  if (moveFocus) {
    const document = elements.container.ownerDocument;
    const current = tree.nodeType === 11 && 'activeElement' in tree ? (tree as ShadowRoot).activeElement : document.activeElement;
    if (current === active || (!current && (!document.activeElement || document.activeElement === document.body)) || current === document.body) elements.focusFallback.focus({ preventScroll: true });
  }
}
