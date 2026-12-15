import type { WorkflowCanvas } from './canvas.js';

/** Canvas event names. The default sink receives only names; payload delivery is explicitly opt-in. */
export type WorkflowDebugEvent =
  | 'init'
  | 'nodesInitialized'
  | 'updateNodeInternals'
  | 'error'
  | 'selectionChange'
  | 'selectionChangeNodes'
  | 'selectionChangeEdges'
  | 'selectionContextMenu'
  | 'nodeDragStart'
  | 'nodeDragStop'
  | 'nodeClick'
  | 'nodeDoubleClick'
  | 'nodeContextMenu'
  | 'edgeClick'
  | 'edgeDoubleClick'
  | 'edgeContextMenu'
  | 'miniMapNodeClick'
  | 'miniMapNodeDoubleClick'
  | 'paneClick'
  | 'paneContextMenu'
  | 'nodeMouseEnter'
  | 'nodeMouseLeave'
  | 'edgeMouseEnter'
  | 'edgeMouseMove'
  | 'edgeMouseLeave'
  | 'miniMapNodeMouseEnter'
  | 'miniMapNodeMouseMove'
  | 'miniMapNodeMouseLeave'
  | 'paneMouseEnter'
  | 'paneMouseLeave'
  | 'paneScroll'
  | 'move'
  | 'nodeDrag'
  | 'viewportChange'
  | 'nodeMouseMove'
  | 'paneMouseMove'
  | 'change'
  | 'selectionGesture'
  | 'connection'
  | 'resize'
  | 'groupToggle'
  | 'edgeGeometry'
  | 'viewport';

/**
 * Disabled until enabled by the host. The sink receives only a fixed event name by default;
 * includePayload forwards the host-owned raw event and sanitize receives it before the sink.
 * The host owns their handling and any resulting disclosure. No console output is emitted.
 * Combined canvas streams retain start/end by default and omit progress; includeHighFrequency
 * adds progress and other high-volume streams. Canvas and Vue Flow hook names are not identical.
 */
export function createWorkflowDebugObserver(
  canvas: Pick<WorkflowCanvas, 'on'>,
  sink: (event: WorkflowDebugEvent, payload?: unknown) => void,
  options: {
    includePayload?: boolean;
    sanitize?: (event: WorkflowDebugEvent, payload: unknown) => unknown;
    includeHighFrequency?: boolean;
  } = {},
) {
  if (!canvas || typeof canvas.on !== 'function' || typeof sink !== 'function')
    throw new TypeError('A canvas event source and debug sink are required.');
  if (
    !options ||
    (options.includePayload !== undefined &&
      typeof options.includePayload !== 'boolean') ||
    (options.includeHighFrequency !== undefined &&
      typeof options.includeHighFrequency !== 'boolean') ||
    (options.sanitize !== undefined && typeof options.sanitize !== 'function')
  )
    throw new TypeError('Invalid debug options.');
  const { sanitize, includePayload, includeHighFrequency } = options;
  let disposed = false;
  let enabled = false;
  let generation = 0;
  let cleanups: (() => void)[] = [];
  const disable = () => {
    enabled = false;
    generation++;
    const previous = cleanups;
    cleanups = [];
    let failed = false;
    let failure: unknown;
    for (const off of previous)
      try {
        off();
      } catch (error) {
        if (!failed) {
          failed = true;
          failure = error;
        }
      }
    if (failed) throw failure;
  };
  const setEnabled = (next: boolean) => {
    if (disposed) throw new Error('Debug observer is disposed.');
    if (typeof next !== 'boolean')
      throw new TypeError('Debug enabled state must be boolean.');
    if (next === enabled) return;
    if (!next) {
      disable();
      return;
    }
    enabled = true;
    const current = ++generation;
    const observe = (name: WorkflowDebugEvent) => (payload?: unknown) => {
      if (!enabled || disposed || generation !== current) return;
      if (sanitize) {
        const value = sanitize(name, payload);
        if (enabled && !disposed && generation === current) sink(name, value);
      } else if (includePayload) sink(name, payload);
      else sink(name);
    };
    const registrations = [
      () => canvas.on('init', observe('init')),
      () => canvas.on('nodesInitialized', observe('nodesInitialized')),
      () => canvas.on('updateNodeInternals', observe('updateNodeInternals')),
      () => canvas.on('error', observe('error')),
      () => canvas.on('selectionChange', observe('selectionChange')),
      () => canvas.on('selectionContextMenu', observe('selectionContextMenu')),
      () => canvas.on('nodeDragStart', observe('nodeDragStart')),
      () => canvas.on('nodeDragStop', observe('nodeDragStop')),
      () => canvas.on('nodeClick', observe('nodeClick')),
      () => canvas.on('nodeDoubleClick', observe('nodeDoubleClick')),
      () => canvas.on('nodeContextMenu', observe('nodeContextMenu')),
      () => canvas.on('edgeClick', observe('edgeClick')),
      () => canvas.on('edgeDoubleClick', observe('edgeDoubleClick')),
      () => canvas.on('edgeContextMenu', observe('edgeContextMenu')),
      () => canvas.on('miniMapNodeClick', observe('miniMapNodeClick')),
      () =>
        canvas.on('miniMapNodeDoubleClick', observe('miniMapNodeDoubleClick')),
      () => canvas.on('paneClick', observe('paneClick')),
      () => canvas.on('paneContextMenu', observe('paneContextMenu')),
      () => canvas.on('nodeMouseEnter', observe('nodeMouseEnter')),
      () => canvas.on('nodeMouseLeave', observe('nodeMouseLeave')),
      () => canvas.on('edgeMouseEnter', observe('edgeMouseEnter')),
      () => canvas.on('edgeMouseMove', observe('edgeMouseMove')),
      () => canvas.on('edgeMouseLeave', observe('edgeMouseLeave')),
      () =>
        canvas.on('miniMapNodeMouseEnter', observe('miniMapNodeMouseEnter')),
      () => canvas.on('miniMapNodeMouseMove', observe('miniMapNodeMouseMove')),
      () =>
        canvas.on('miniMapNodeMouseLeave', observe('miniMapNodeMouseLeave')),
      () => canvas.on('paneMouseEnter', observe('paneMouseEnter')),
      () => canvas.on('paneMouseLeave', observe('paneMouseLeave')),
      () => canvas.on('paneScroll', observe('paneScroll')),
      () => canvas.on('groupToggle', observe('groupToggle')),
      () => canvas.on('edgeGeometry', event => { if (includeHighFrequency || event.type !== 'progress') observe('edgeGeometry')(event); }),
      () => canvas.on('change', observe('change')),
      () =>
        canvas.on('move', (event) => {
          if (includeHighFrequency || event.type !== 'progress')
            observe('move')(event);
        }),
      () =>
        canvas.on('selectionGesture', (event) => {
          if (includeHighFrequency || event.phase !== 'progress')
            observe('selectionGesture')(event);
        }),
      () =>
        canvas.on('connection', (event) => {
          if (includeHighFrequency || event.type !== 'connectionProgress')
            observe('connection')(event);
        }),
      () =>
        canvas.on('viewport', (event) => {
          if (includeHighFrequency || event.type !== 'change')
            observe('viewport')(event);
        }),
      ...(includeHighFrequency
        ? [
            () => canvas.on('nodeDrag', observe('nodeDrag')),
            () => canvas.on('selectionChangeNodes', observe('selectionChangeNodes')),
            () => canvas.on('selectionChangeEdges', observe('selectionChangeEdges')),
            () => canvas.on('viewportChange', observe('viewportChange')),
            () => canvas.on('nodeMouseMove', observe('nodeMouseMove')),
            () => canvas.on('paneMouseMove', observe('paneMouseMove')),
            () => canvas.on('resize', observe('resize')),
          ]
        : []),
    ];
    try {
      for (const register of registrations) {
        if (!enabled || generation !== current || disposed) break;
        const off = register();
        if (!enabled || generation !== current || disposed) off();
        else cleanups.push(off);
      }
    } catch (error) {
      if (generation === current) {
        try {
          disable();
        } catch (cleanup) {
          throw new AggregateError(
            [error, cleanup],
            'Debug subscription and cleanup failed.',
          );
        }
      }
      throw error;
    }
  };
  return {
    setEnabled,
    isEnabled: () => enabled && !disposed,
    destroy() {
      if (disposed) return;
      disposed = true;
      disable();
    },
  };
}
