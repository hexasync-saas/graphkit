# API reference

| Reader need | Outcome |
| --- | --- |
| Find which event, option or method does what | Tables of every canvas event and option group, each with a link to the capability page that explains it |
| Use graphkit helpers without a mounted canvas | A list of standalone utilities |

The TypeScript declarations shipped in `dist/index.d.ts` are the complete reference. This page routes you to the right capability page.

## Create and destroy

```ts
import { createWorkflowCanvas, type WorkflowCanvas, type WorkflowCanvasGraph, type WorkflowCanvasOptions } from '@beehexa/graphkit';

const graph: WorkflowCanvasGraph = { nodes: [], edges: [] };
const options: WorkflowCanvasOptions = { jumps: true };
const canvas: WorkflowCanvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, graph, options);
canvas.destroy();
```

| Signature | Notes |
| --- | --- |
| `createWorkflowCanvas(host, graph, options?)` | `host` needs an explicit height. Options are read at creation; change them later with the canvas setters |
| `canvas.destroy()` | Idempotent. Cancels in-flight exports and releases observers |

## Events

Subscribe with `canvas.on(type, listener)`. Every call returns an unsubscribe function.

| Event | Payload | Page |
| --- | --- | --- |
| `change` | The committed graph | [Graph data](graph-data.md#read-and-replace-the-graph) |
| `selectionChange` | Selected node ID or `null` | [Interaction](interaction.md#selection) |
| `selectionChangeNodes`, `selectionChangeEdges` | Selected records | [Interaction](interaction.md#selection) |
| `selectionGesture` | Selection gesture progress | [Interaction](interaction.md#selection) |
| `selectionContextMenu` | `{ nativeEvent, nodes }` | [Interaction](interaction.md#selection-rectangle) |
| `nodeDragStart`, `nodeDrag`, `nodeDragStop` | `{ node, nodes, nativeEvent, outcome? }` | [Interaction](interaction.md#drag-events) |
| `move` | Keyboard movement positions | [Interaction](interaction.md#drag-events) |
| `nodeClick`, `nodeDoubleClick`, `nodeContextMenu`, `nodeMouseEnter`, `nodeMouseMove`, `nodeMouseLeave` | Pointer event on a node | [Interaction](interaction.md#hover-events) |
| `edgeClick`, `edgeDoubleClick`, `edgeContextMenu`, `edgeMouseEnter`, `edgeMouseMove`, `edgeMouseLeave` | Pointer event on an edge | [Interaction](interaction.md#events) |
| `miniMapClick` | Flow position and native event | [Viewport](viewport.md#minimap-events) |
| `resize` | `{ type, state, outcome?, direction? }` | [Resize](resize.md#resize-a-node) |
| `edgeGeometry` | Control point edits | [Resize](resize.md#edit-edge-control-points) |
| `groupToggle` | `{ id, expanded, requestId }` | [Groups](groups.md#define-a-group) |
| `connection` | Connection and reconnect session events | [Connections](connections.md#events) |
| `viewportChange` | The committed viewport | [Viewport](viewport.md) |
| `viewport` | Viewport gesture `start`, `change`, `end`, `cancel` | [Viewport](viewport.md) |
| `layoutApplied` | `{ first, fallback, anchor }` | [Layout](layout.md#automatic-layout-on-the-canvas) |
| `command` | `open` with a node ID, `find`, `help` or `legend` | [Accessibility](accessibility.md#keyboard-navigation) |
| `panelInset` | Desktop panel width | [Controls and panels](controls-and-panels.md#detail-panel) |
| `init`, `nodesInitialized`, `updateNodeInternals`, `error` | Lifecycle events (below) | This page |

### Lifecycle events

| Event | When |
| --- | --- |
| `init` | The canvas is ready. It can fire again when a zero-size viewport becomes measurable |
| `nodesInitialized` | Nodes are measured |
| `updateNodeInternals` | Node internals were refreshed for the listed IDs |
| `error` | A diagnostic `{ code, message, stage, elementId? }` |

- Diagnostics raised before `createWorkflowCanvas` returns are available through the `onDiagnostic` option.
- `diagnostics: { missingRendererTypes, visibleZeroViewport }` opts into advisory signals.
- `debug: { sink, enabled, includePayload, includeHighFrequency, sanitize }` sends debug events to a host sink. Nothing is logged by default. Toggle it with `setDebugEnabled`.

### Diagnostic codes in these docs

| Code | Page |
| --- | --- |
| `ROUTING_GEOMETRY_FAILED` | [Edge routing](routing.md#measured-node-geometry) |
| `LAYOUT_FALLBACK`, `AUTO_LAYOUT_GROUP_MEASUREMENT_FAILED` | [Layout](layout.md#default-auto-layout-rules) |
| `DELETE_FAILED` | [Interaction](interaction.md#delete) |
| `CONNECTION_VALIDATOR_ASYNC_REJECTED` | [Connections](connections.md#validation) |
| `FIND_REVEAL_FAILED` | [Find and trace](find-and-trace.md#find-rules) |
| `PANEL_MODAL_UNAVAILABLE` | [Controls and panels](controls-and-panels.md#panel-rules) |
| `CULLING_UNAVAILABLE` | [Large graphs](large-graphs.md#fallback-rules) |
| `COMPUTING_DEPENDENCY_ASYNC_REJECTED` | [Graph data](graph-data.md#derived-data) |
| `RESIZE_CONTROL_RENDERER_FAILED` | [Resize](resize.md#resize-a-node) |

## Options by capability

| Options | Page |
| --- | --- |
| `controlled`, `onChange`, `onBeforeDelete`, `elementsSelectable`, `dataIdentity` | [Graph data](graph-data.md#control-the-graph-from-your-store) |
| `cardLook` (node), `cardIconRenderer`, `onNodeContentOverflow`, `defaultEdgeOptions`, `defaultMarkerColor`, `zIndexMode`, `elevateNodesOnSelect`, `elevateEdgesOnSelect` | [Rendering](rendering.md) |
| `cardTones`, `edgePresentation` | [Theming and tones](theming.md#tones) |
| `routing`, `edgeGeometry` | [Edge routing](routing.md#routing-options) |
| `autoRelayout`, `initialPositions`, `hint` | [Layout](layout.md#automatic-layout-on-the-canvas) |
| `navigation`, `jumps`, `jumpThreshold`, `jumpMaxChips`, `minimap` | [Viewport and navigation](viewport.md) |
| `gesture`, `snapGrid`, `snapToGrid`, `multiDragSnapReference`, `alignment`, `nodeAutoPan`, `selectionAutoPan`, `interaction`, `sourceSelection`, `onNodeDropOnEdge` | [Interaction](interaction.md) |
| `connection`, `defaultHandles`, `edgesReconnectable`, `reconnectRadius`, `reconnectAnchorMode`, `reconnectPresentation` | [Connections](connections.md) |
| `shouldResize`, `renderResizeControl`, `onResizeControlError` | [Resize](resize.md) |
| `parentPolicy`, `nodeOrigin`, `nodeExtent` | [Groups](groups.md#define-a-group) |
| `traceOnSelect`, `clearTraceOnPaneClick`, `findTrace`, `findReveal`, `findRenderOption` | [Find and trace](find-and-trace.md) |
| `keymap`, `onShortcut`, `accessibility`, `shortcutsScope`, `texts` | [Accessibility](accessibility.md) |
| `composition`, `controlsPolicy`, `controlsFitViewOptions`, `onControlAction`, `dockIcons`, `viewerActions`, `panel`, `status`, `legendKinds`, `backgroundRenderers` | [Controls and panels](controls-and-panels.md) |
| `onlyRenderVisibleElements`, `culling`, `progressive` | [Large graphs](large-graphs.md) |
| `renderers` | [Custom renderers](renderers.md) |
| `onDiagnostic`, `diagnostics`, `debug` | [Lifecycle events](#lifecycle-events) |

## Methods by capability

| Methods | Page |
| --- | --- |
| `setGraph`, `getSnapshot`, `toObject`, `resetFlow`, `graphState`, queries such as `getInternalNode`, `getNodesInside`, `getIntersectingNodes` | [Graph data](graph-data.md) |
| `refreshEdgeLabelMeasurements`, `setDefaultEdgeOptions`, `setDefaultMarkerColor`, `setEdgeAnimationPaused`, `updateNodeInternals`, `updateNodeDimensions` | [Rendering](rendering.md) |
| `getEdgeRoute`, `onRoutesChange`, `onNodeGeometryChange`, `getNodeVisualBounds`, `getConservativeRoutingNodes` | [Edge routing](routing.md) |
| `prepareGroupFlipLayout`, `applyGroupLayout`, `beginLayoutPreview` | [Layout](layout.md) |
| `getViewport`, `setViewport`, `fitView`, `fitViewAsync`, transitions, `screenToFlowPosition`, `flowToScreenPosition`, `setJumpsEnabled`, `setMinimapOptions`, `setNavigationGestures` | [Viewport and navigation](viewport.md) |
| `getSelectedNodes`, `selectNodesSource`, `alignSelected`, `setGesturePolicy`, `getAutoPanPolicy`, `setAutoPanPolicy`, `interaction` | [Interaction](interaction.md) |
| `setConnectionLineAppearance`, `setReconnectPolicy`, `getConnectionState`, `createConnectionObserver`, `createConnectionGeometryObserver` | [Connections](connections.md) |
| `addEdgeControlPoint`, `removeEdgeControlPoint` | [Resize](resize.md) |
| `changeParent`, `requestGroupToggle`, `setNodeGeometryPolicy` | [Groups](groups.md) |
| `search`, `setFindOpen`, `previewNode`, `focusNode`, `trace`, `clearTrace` | [Find and trace](find-and-trace.md) |
| `setKeymap`, `setAccessibility`, `setTexts`, `setHelpOpen`, `isReducedMotion`, `onReducedMotionChange`, `refreshMotionContext` | [Accessibility](accessibility.md) |
| `exportPng` | [Export](export.md) |
| `setComposition`, `setControlsPolicy`, `setDockIcons`, `setDockRenderer`, `setStatus`, `openPanel`, `syncPanel`, `createOverlayRenderer`, `bindNodeToolbar`, `setControlOccluders` | [Controls and panels](controls-and-panels.md) |

## Standalone utilities

These work without a mounted canvas.

| Utility | Page or behaviour |
| --- | --- |
| `createGraphState` | A graph state for hosts that own the store |
| `serializeWorkflowGraph`, `deserializeWorkflowGraph` | [Graph data](graph-data.md#save-and-restore) |
| `observeWorkflowNodesData`, `observeWorkflowEdgesData`, `observeWorkflowNodeConnections`, `observeWorkflowNodesInitialized`, `createWorkflowFrameworkStore`, `createWorkflowComputing` | [Graph data](graph-data.md#observe-committed-data) |
| `getNodesInside`, `getViewportForBounds`, `planWorkflowNodeNavigation` | [Graph data](graph-data.md#query-nodes-and-geometry) |
| `getBoundsOfRects`, `getBoundsOfBoxes` | Combine two flow-space bounds without mutating the inputs; box unions support the infinite empty-box sentinel |
| `pointToRendererPoint`, `rendererPointToPoint` | [Viewport](viewport.md#coordinates) |
| `getStraightPath`, `getBezierPath`, `getSimpleBezierPath`, `getSmoothStepPath`, `getEdgeCenter`, `getBezierEdgeCenter` | [Custom renderers](renderers.md#path-helpers) |
| `connectionExists` | [Connections](connections.md#validation) |
| `traceNodes`, `searchNodes`, `loopEdges` | [Find and trace](find-and-trace.md) |
| Layout adapters and `layoutWorkflow*` | [Layout](layout.md#choose-a-layout) |
| `readableWorkflowFit`, `createWorkflowZoomMenu`, `createWorkflowFullscreen` | [Viewport](viewport.md), [Controls and panels](controls-and-panels.md#fullscreen) |
| `createWorkflowHistory`, clipboard helpers, plans, `installWorkflowEditorInteractions` | [Editing](editing.md) |
| `createWorkflowKeyPress`, `createWorkflowAccessibilityPanel` | [Accessibility](accessibility.md) |
| `createWorkflowRendererRegistry`, `createWorkflowDomRenderer` | [Custom renderers](renderers.md) |
| `exportWorkflowPng`, `createBrowserPngRasterizer`, `captureWorkflowScene`, `captureWorkflowSceneWithScaleFactory` | [Export](export.md#export-without-a-canvas) |
| `createWorkflowWhiteboard` and whiteboard helpers | [Whiteboard](whiteboard.md) |
| `createWorkflowProgressiveMount`, `createWorkflowProgressiveClock`, `createWorkflowProgressiveGeometryHost` | [Large graphs](large-graphs.md#progressive-mounting) |
| `attachWorkflowEdgeHoverCard`, `createWorkflowEdgeReveal` | [Rendering](rendering.md#edge-hover-card-and-edge-reveal) |
| `createWorkflowNestedQueries`, `planWorkflowUngroup`, `changeWorkflowParent` | [Groups](groups.md) |

## Package entry points

| Import | Content |
| --- | --- |
| `@beehexa/graphkit` | Every API on this page |
| `@beehexa/graphkit/theme.css` | The default theme; loads the Beehexa design tokens |
| `@beehexa/graphkit/whiteboard-geometry-worker` | The module worker for whiteboard hit tests ([Whiteboard](whiteboard.md#geometry-worker)) |
