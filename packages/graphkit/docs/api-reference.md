# API reference

Look up every method, event, option and export of `@beehexa/graphkit`, grouped by the bounded context that owns it.

| Item | Detail |
| --- | --- |
| Use it when | You know what you need and want its exact name, signature or page |
| Entry point | `createWorkflowCanvas(host, graph, options?)` returns a `WorkflowCanvas` |
| Complete types | `dist/index.d.ts` in the package, including every exported type |
| Bounded contexts | [Graph model](#graph-model), [Layout](#layout), [Routing](#routing), [Presentation](#presentation), [Interaction](#interaction), [Export](#export) |
| FSD layer | shared |
| Related | [Concepts](concepts.md#bounded-contexts), [Tutorial](tutorial.md) |

In these tables, an outcome is `'committed'`, `'proposed'` or `'cancelled'`. A `listener` subscription returns a function that unsubscribes. Each row links to the page that explains the item.

## Canvas

### Canvas methods

| Method | Signature and result | Page |
| --- | --- | --- |
| `destroy` | `destroy()` returns `void`; calling it again does nothing | [Graph data](graph-data.md) |
| `on` | `on(type, listener)` returns Unsubscribe function | [Events](#canvas-events) on this page |
| `graphState` | Property: The canvas graph state | [Graph data](graph-data.md) |
| `lifecycle` | Property: Measurement readiness, for `observeWorkflowNodesInitialized` | [Graph data](graph-data.md) |
| `measurementSource` | Property: Source symbol of canvas measurement commits | [Large graphs](large-graphs.md) |
| `setDebugEnabled` | `setDebugEnabled(enabled)` returns `void` | [Diagnostics](#diagnostics) on this page |

`createWorkflowCanvas` reads its options once. Change them later with the canvas setters. The host element needs an explicit height.

### Canvas events

| Event | Payload | When |
| --- | --- | --- |
| `init` | `{ type, instance }` | The canvas is ready. It fires again when a zero-size viewport becomes measurable |
| `nodesInitialized` | `{ type, nodes }` | The nodes are measured |
| `updateNodeInternals` | `{ type, ids }` | Node internals were refreshed for the listed IDs |
| `error` | `{ type, diagnostic }` | A diagnostic `{ code, message, stage, elementId? }` |

### Canvas options

| Option | Type | Description |
| --- | --- | --- |
| `onDiagnostic` | `(diagnostic) => void` | Receives diagnostics, including those raised before `createWorkflowCanvas` returns |
| `diagnostics` | `{ missingRendererTypes?, visibleZeroViewport? }` | Opts into advisory signals |
| `debug` | `{ sink, enabled?, includePayload?, includeHighFrequency?, sanitize? }` | Sends debug events to your sink. Nothing is logged by default |

### Canvas exports

| Export | Kind | Purpose | Page |
| --- | --- | --- | --- |
| `createWorkflowCanvas` | function | Mounts a graph into a host element | [Tutorial](tutorial.md) |
| `createWorkflowLifecycle`, `createWorkflowLifecycleEvents` | function | Headless readiness lifecycle and its events | [Graph data](graph-data.md) |
| `createWorkflowCanvasEvents` | function | Pointer event observation without owning graph state | [Interaction](interaction.md) |
| `snapshotWorkflowEventData` | function | A detached, frozen copy of event data | [Interaction](interaction.md) |
| `createWorkflowDebugObserver` | function | Debug sink, disabled until enabled | [Diagnostics](#diagnostics) on this page |

### Diagnostics

| Code | Page |
| --- | --- |
| `ROUTING_GEOMETRY_FAILED` | [Edge routing](routing.md) |
| `LAYOUT_FALLBACK`, `AUTO_LAYOUT_GROUP_MEASUREMENT_FAILED`, `VIEWER_ACTION_FAILED` | [Layout](layout.md#auto-layout) |
| `DELETE_FAILED` | [Selection](interaction.md) |
| `CONNECTION_VALIDATOR_ASYNC_REJECTED` | [Connections](connections.md) |
| `FIND_REVEAL_FAILED` | [Find and trace](find-and-trace.md) |
| `PANEL_MODAL_UNAVAILABLE`, `CONTROL_FIT_FAILED` | [Controls and panels](controls-and-panels.md) |
| `CULLING_UNAVAILABLE` | [Large graphs](large-graphs.md#culling) |
| `COMPUTING_DEPENDENCY_ASYNC_REJECTED` | [Graph data](graph-data.md#derived-data) |
| `RESIZE_CONTROL_RENDERER_FAILED` | [Resize](resize.md) |

## Graph model

### Graph model methods

| Method | Signature and result | Page |
| --- | --- | --- |
| `setGraph` | `setGraph(graph)` returns `void` | [Graph data](graph-data.md#replace-the-graph-and-read-it-back) |
| `getSnapshot` | `getSnapshot()` returns `WorkflowCanvasGraph` | [Graph data](graph-data.md#replace-the-graph-and-read-it-back) |
| `toObject` | `toObject()` returns `{ nodes, edges, viewport }` | [Graph data](graph-data.md#canvas-methods) |
| `resetFlow` | `resetFlow(request, configuration?)` returns Outcome | [Graph data](graph-data.md#reset-the-graph-to-empty) |
| `getSelectedNodes`, `getSelectedEdges` | `getSelectedNodes()` returns Node or edge array | [Graph data](graph-data.md#queries) |
| `getVisibleNodes`, `getVisibleEdges` | `getVisibleNodes()` returns Node or edge array | [Graph data](graph-data.md#queries) |
| `getConnectedEdges` | `getConnectedEdges(nodes)` returns Edge array | [Graph data](graph-data.md#find-the-neighbours-of-a-node) |
| `getIncomers`, `getOutgoers` | `getIncomers(node)` returns Node array | [Graph data](graph-data.md#find-the-neighbours-of-a-node) |
| `getNodeConnections` | `getNodeConnections(filter)` returns Connection array | [Graph data](graph-data.md#queries) |
| `getInternalNode` | `getInternalNode(id)` returns Internal node or `undefined` | [Graph data](graph-data.md#queries) |
| `getNodeBounds`, `getNodeAbsoluteBounds` | `getNodeBounds(id)` returns Rectangle or `undefined` | [Graph data](graph-data.md#queries) |
| `getNodesBounds` | `getNodesBounds(items)` returns Rectangle | [Graph data](graph-data.md#queries) |
| `getNodesInside` | `getNodesInside(pane, options?)` returns Internal node array | [Graph data](graph-data.md#queries) |
| `getIntersectingNodes` | `getIntersectingNodes(input, partially?, mode?)` returns Internal node array | [Graph data](graph-data.md#queries) |
| `isNodeIntersecting` | `isNodeIntersecting(input, area, partially?, mode?)` returns `boolean` | [Graph data](graph-data.md#queries) |
| `changeParent` | `changeParent(id, parentId?)` returns `'unchanged'` or an outcome | [Groups](groups.md#move-a-node-into-or-out-of-a-group) |
| `requestGroupToggle` | `requestGroupToggle(id)` returns `number` or `undefined` | [Groups](groups.md#toggle-a-group-from-your-own-button) |
| `applyGroupLayout` | `applyGroupLayout(requestId, graph)` returns `boolean` | [Groups](groups.md#expand-and-collapse-a-group) |
| `getNodeGeometryPolicy` | `getNodeGeometryPolicy()` returns `{ nodeOrigin, nodeExtent?, parentPolicy? }` | [Groups](groups.md#canvas-methods) |
| `setNodeGeometryPolicy` | `setNodeGeometryPolicy({ nodeOrigin?, nodeExtent? })` returns `void` | [Groups](groups.md#canvas-methods) |

### Graph model events

| Event | Payload | When |
| --- | --- | --- |
| `change` | `WorkflowCanvasGraph` | A graph change commits. See [Graph data](graph-data.md#replace-the-graph-and-read-it-back) |
| `groupToggle` | `{ id, expanded, requestId }` | A group toggle is requested. See [Groups](groups.md#expand-and-collapse-a-group) |

### Graph model options

| Option | Page |
| --- | --- |
| `controlled`, `onChange`, `onBeforeDelete`, `elementsSelectable`, `dataIdentity`, `defaultEdgeDeletable` | [Graph data](graph-data.md#graph-state-options) |
| `parentPolicy`, `nodeOrigin`, `nodeExtent` | [Groups](groups.md#canvas-options) |

### Graph model exports

| Export | Kind | Purpose | Page |
| --- | --- | --- | --- |
| `createGraphState` | function | A graph state for an app that owns the store | [Graph data](graph-data.md) |
| `equivalentSelection` | function | Compares copied values; host objects compare by identity | [Graph data](graph-data.md) |
| `serializeWorkflowGraph`, `deserializeWorkflowGraph` | function | Save and parse the graph and viewport | [Graph data](graph-data.md#save-and-restore-a-graph) |
| `createWorkflowPersistence` | function | Runs storage operations in call order | [Graph data](graph-data.md) |
| `createWorkflowFlowLifecycle` | function | `toObject` and reset for a graph state without a canvas | [Graph data](graph-data.md#reset) |
| `observeWorkflowNodesData`, `observeWorkflowEdgesData` | function | Follow committed `data` | [Graph data](graph-data.md#follow-the-data-of-one-node) |
| `observeWorkflowNodeConnections`, `observeWorkflowNodesInitialized` | function | Follow connections and measurement readiness | [Graph data](graph-data.md#observers) |
| `createWorkflowFrameworkStore` | function | Revision store for `useSyncExternalStore` | [Graph data](graph-data.md#connect-the-graph-to-a-framework-store) |
| `createWorkflowComputing` | function | Derived values along edges | [Graph data](graph-data.md#compute-values-that-flow-along-edges) |
| `createWorkflowExternalState` | function | Bridges graph state to your sync transport | [Graph data](graph-data.md) |
| `createWorkflowChangeset` | function | Composes, inspects and applies graph changes offline | [Editing](editing.md) |
| `getConnectedEdges`, `getIncomers`, `getOutgoers`, `getNodeConnections` | function | Relationship queries over node and edge arrays | [Graph data](graph-data.md#queries) |
| `getSelectedNodes`, `getSelectedEdges`, `getVisibleNodes`, `getVisibleEdges` | function | Selection and visibility filters | [Graph data](graph-data.md#queries) |
| `getNodeRect`, `getNodesBounds`, `getBoundsOfRects`, `getBoundsOfBoxes` | function | Rectangles and unions in flow space; box unions accept the infinite empty box | [Graph data](graph-data.md#queries) |
| `getNodesInside`, `getNodesInRect`, `getIntersectingNodes`, `isNodeIntersecting` | function | Area and intersection queries | [Graph data](graph-data.md#intersection-modes) |
| `getWorkflowInternalNode`, `getWorkflowNodesBounds`, `getWorkflowIntersectingNodes`, `isWorkflowNodeIntersecting` | function | The same queries against your own geometry lookup | [Graph data](graph-data.md#queries) |
| `getWorkflowVisualNodesBounds`, `getWorkflowVisualNodesIntersecting`, `isWorkflowVisualNodeIntersecting` | function | Queries against rotated visual outlines | [Edge routing](routing.md) |
| `isNode`, `isEdge`, `isInternalNode`, `isEdgeInViewport` | function | Structural checks and Vue Flow's endpoint visibility test | [Graph data](graph-data.md#queries) |
| `createWorkflowGroup`, `reparentWorkflowNodes`, `ungroupWorkflowNode` | function | Pure group edits on a node list | [Groups](groups.md#standalone-helpers) |
| `resolveWorkflowHierarchy`, `applyWorkflowChildRect`, `clampWorkflowCoordinateExtent` | function | Parent chains, child rectangles and extents | [Groups](groups.md#standalone-helpers) |
| `changeWorkflowParent`, `planWorkflowUngroup` | function | Reparent on a graph state; plan an ungroup | [Groups](groups.md#remove-a-group-and-keep-its-edges) |
| `createWorkflowNestedQueries` | function | Queries over cards that own frames and members | [Groups](groups.md#nested-graph-queries) |
| `createWorkflowHistory` | function | Undo and redo transactions | [Editing](editing.md) |
| `copyWorkflowSelection`, `cutWorkflowSelection`, `pasteWorkflowSelection` | function | Clipboard | [Editing](editing.md) |
| `applyPathEdit` | function | Commits an edit plan, or keeps it as a proposal | [Editing](editing.md) |
| `planInsertNodeOnEdge`, `planInsertExistingNodeOnEdge`, `planInsertNodeOnConnection`, `planDeleteIntermediateNode` | function | Edit plans for paths | [Editing](editing.md) |
| `executeDeleteIntermediateNode`, `executeReconnectDrop`, `executeReconnectWithGhostCleanup` | function | Run a prepared deletion or reconnection as one transaction | [Editing](editing.md) |
| `installWorkflowEditorInteractions`, `WORKFLOW_NODE_MIME` | function, const | Context actions and typed drops; the drop MIME type | [Editing](editing.md) |
| `createWorkflowSourceAddPolicy`, `createWorkflowSourceUpdatePolicy`, `createWorkflowSourceChanges`, `createWorkflowSourceChangesDispatcher` | function | Vue Flow-style add, update and change notifications | [Interaction](interaction.md) |

## Layout

### Layout methods

| Method | Signature and result | Page |
| --- | --- | --- |
| `prepareGroupFlipLayout` | `prepareGroupFlipLayout(next, flippedIds, options?)` returns Group flip lease | [Layout](layout.md#lay-out-a-group-the-user-expanded) |
| `beginLayoutPreview` | `beginLayoutPreview(onCancel)` returns `{ update(frame), clear() }` | [Layout](layout.md#animate-a-layout) |

### Layout events

| Event | Payload | When |
| --- | --- | --- |
| `layoutApplied` | `{ first, fallback, anchor }` | A canvas-owned layout or an accepted group layout commits. See [Layout](layout.md#events) |

### Layout options

| Option | Page |
| --- | --- |
| `autoRelayout`, `initialPositions`, `hint` | [Layout](layout.md#canvas-options) |
| `viewerActions.relayout`, `viewerActions.layoutTransaction`, `viewerActions.onLayoutOutcome` | [Layout](layout.md#replace-the-auto-layout-action) |

### Layout exports

| Export | Kind | Purpose | Page |
| --- | --- | --- | --- |
| `createWorkflowLayeredLayout`, `createWorkflowTreeLayout` | const | Layered and tree adapters | [Layout](layout.md#layered-and-tree-options) |
| `createWorkflowGridLayout` | function | Grid adapter | [Layout](layout.md#grid-force-and-other-options) |
| `createForceLayoutAdapter` | function | Force adapter | [Layout](layout.md#grid-force-and-other-options) |
| `layoutWorkflowStaged`, `layoutWorkflowFallbackGrid` | function | Stage columns and the pinned fallback grid | [Layout](layout.md#place-nodes-in-stage-columns) |
| `layoutWorkflowHierarchy` | function | Cards that hold frames that hold members | [Layout](layout.md#lay-out-cards-that-hold-frames) |
| `withWorkflowPorts` | function | Pins edges between layers to the flow sides | [Layout](layout.md#pin-edges-to-the-flow-sides) |
| `createWorkflowLayoutController` | function | Runs adapters against graph revisions and your transactions | [Layout](layout.md#layout-controller-and-transition) |
| `createWorkflowLayoutTransition` | function | Animates a layout preview | [Layout](layout.md#animate-a-layout) |
| `layoutHint`, `hintedEdges` | const, function | Edges left out of placement | [Layout](layout.md#other-exports) |
| `planWorkflowGroupFlipLayout`, `resolveWorkflowGroupHeaderAnchor`, `mergeWorkflowInitialPositions` | function | Group flip plans for apps that measure headers | [Layout](layout.md#other-exports) |

## Routing

### Routing methods

| Method | Signature and result | Page |
| --- | --- | --- |
| `getEdgeRoute` | `getEdgeRoute(id)` returns `Route` or `undefined` | [Edge routing](routing.md) |
| `onRoutesChange` | `onRoutesChange(listener)` returns Unsubscribe function | [Edge routing](routing.md) |
| `onNodeGeometryChange` | `onNodeGeometryChange(listener)` returns Unsubscribe function | [Edge routing](routing.md) |
| `getNodeVisualBounds` | `getNodeVisualBounds(id)` returns Rectangle or `undefined` | [Edge routing](routing.md) |
| `isNodeVisualIntersecting` | `isNodeVisualIntersecting(id, area, partially?)` returns `boolean` | [Edge routing](routing.md) |
| `getConservativeRoutingNodes` | `getConservativeRoutingNodes()` returns Node ID array | [Edge routing](routing.md) |
| `setJumpsEnabled` | `setJumpsEnabled(enabled)` returns `void` | [Viewport](viewport.md) |
| `setJumpThreshold` | `setJumpThreshold(distance)` returns `void` | [Viewport](viewport.md) |
| `setJumpMaxChips` | `setJumpMaxChips(count)` returns `void` | [Viewport](viewport.md) |
| `addEdgeControlPoint` | `addEdgeControlPoint(id, point, index?)` returns Outcome | [Resize and edit geometry](resize.md) |
| `removeEdgeControlPoint` | `removeEdgeControlPoint(id, index)` returns Outcome | [Resize and edit geometry](resize.md) |

### Routing events

| Event | Payload | When |
| --- | --- | --- |
| `edgeGeometry` | `{ type, edgeId, controlPoints, outcome? }` | A control point edit starts, progresses, ends or is cancelled. See [Resize](resize.md) |

### Routing options

| Option | Page |
| --- | --- |
| `routing`, `edgeGeometry` | [Edge routing](routing.md) |
| `jumps`, `jumpThreshold`, `jumpMaxChips` | [Viewport](viewport.md) |

### Routing exports

| Export | Kind | Purpose | Page |
| --- | --- | --- | --- |
| `routeEdges` | function | Routes every edge from box geometry alone | [Edge routing](routing.md) |
| `preferredSides` | function | The sides of two boxes that face each other | [Edge routing](routing.md) |
| `routeThroughControlPoints`, `createCustomRouteResolver` | function | Routes through authored waypoints | [Edge routing](routing.md) |
| `bezierAt`, `sampleGeometry` | function | Points on a route's drawn geometry | [Edge routing](routing.md) |
| `shapeOutline`, `shapePadding`, `shapeBands`, `spreadPoint` | function | Node outlines, padding and endpoint spreading | [Edge routing](routing.md) |
| `HEXAGON_POINT`, `SUBROUTINE_BAND` | const | Shape dimensions in pixels | [Edge routing](routing.md) |
| `OBSTACLE_MARGIN`, `END_INSET`, `CURVE_SAMPLES`, `DRAWN_SAMPLE_SPACING`, `DRAWN_SAMPLES_MAX` | const | Blocked-route sampling | [Edge routing](routing.md) |
| `VERTICAL_GAP_MIN`, `VERTICAL_DOMINANCE`, `SAME_COLUMN_GAP` | const | Side choice between boxes | [Edge routing](routing.md) |
| `CONTROL_FACTOR`, `CONTROL_MIN`, `CONTROL_MAX` | const | Curve control-point distance | [Edge routing](routing.md) |
| `LANE_BASE_OFFSET`, `LANE_BAND_REACH`, `LANE_SPACING`, `LANE_CORNER_RADIUS` | const | Lane geometry | [Edge routing](routing.md) |
| `SELF_LOOP_REACH`, `SELF_LOOP_CORNER_OFFSET`, `SELF_LOOP_LABEL` | const | Self-loop geometry | [Edge routing](routing.md) |
| `SPREAD_INSET`, `SPREAD_INSET_WIDE`, `SPREAD_WIDE_ABOVE` | const | Endpoint spreading along a side | [Edge routing](routing.md) |
| `resolveWorkflowRoutingGeometry` | function | Converts a measured card outline to flow coordinates | [Edge routing](routing.md) |
| `createWorkflowRotatedGeometry`, `createWorkflowRotatedPolygonClearance`, `createWorkflowRotatedRouteVisual` | function | Routing around rotated nodes | [Edge routing](routing.md) |
| `mainArrows`, `decideJumps`, `decideClearness`, `classifyJumps` | function | Which edges become jump links | [Viewport](viewport.md) |
| `groupJumpLinks`, `revealedJumpLinks`, `gapBetween`, `JUMP_DRAW_BACK` | function, const | Jump chips, revealed links and thresholds | [Viewport](viewport.md) |
| `jumpViewport`, `fitJumpViewport`, `createJumpHistory`, `createJumpControls` | function | Following a jump link and going back | [Viewport](viewport.md) |

## Presentation

### Presentation methods

| Method | Signature and result | Page |
| --- | --- | --- |
| `setDefaultEdgeOptions` | `setDefaultEdgeOptions(options?)` returns `void` | [Rendering](rendering.md) |
| `setDefaultMarkerColor` | `setDefaultMarkerColor(color?)` returns `void` | [Rendering](rendering.md) |
| `setEdgeAnimationPaused` | `setEdgeAnimationPaused(paused)` returns `void` | [Rendering](rendering.md) |
| `refreshEdgeLabelMeasurements` | `refreshEdgeLabelMeasurements(ids?)` returns `void` | [Rendering](rendering.md) |
| `updateNodeInternals` | `updateNodeInternals(id)` returns `void` | [Rendering](rendering.md) |
| `updateNodeDimensions` | `updateNodeDimensions(updates)` returns `void` | [Rendering](rendering.md) |
| `getNodeStackingLevel`, `getEdgeStackingLevel` | `getNodeStackingLevel(id)` returns `number` or `undefined` | [Rendering](rendering.md) |
| `setBackground`, `setBackgroundRenderers` | `setBackground(options)` returns `void` | [Controls and panels](controls-and-panels.md) |
| `setComposition` | `setComposition(options)` returns `void` | [Controls and panels](controls-and-panels.md) |
| `setControlsPolicy`, `setControlsFitViewOptions` | `setControlsPolicy(options)` returns `void` | [Controls and panels](controls-and-panels.md) |
| `setDockRenderer`, `setDockIcons` | `setDockRenderer(factory)` returns `void` | [Controls and panels](controls-and-panels.md) |
| `setStatus` | `setStatus(state)` returns `void` | [Controls and panels](controls-and-panels.md) |
| `setViewerState` | `setViewerState({ fullscreenActive?, layoutPending? })` returns `void` | [Controls and panels](controls-and-panels.md) |
| `setLegendKinds` | `setLegendKinds(kinds)` returns `void` | [Controls and panels](controls-and-panels.md) |
| `openPanel`, `syncPanel` | `openPanel(id)` returns `boolean` | [Controls and panels](controls-and-panels.md) |
| `getPanelInset` | `getPanelInset()` returns `number` | [Controls and panels](controls-and-panels.md) |
| `createOverlayRenderer` | `createOverlayRenderer(options?)` returns Overlay renderer | [Controls and panels](controls-and-panels.md) |
| `bindNodeToolbar` | `bindNodeToolbar(ids, factory, options?)` returns Toolbar binding | [Controls and panels](controls-and-panels.md) |
| `setControlOccluders` | `setControlOccluders(occluders)` returns `void` | [Controls and panels](controls-and-panels.md) |
| `getUnresolvedControlOccluders` | `getUnresolvedControlOccluders()` returns Occluder array | [Controls and panels](controls-and-panels.md) |
| `setTexts` | `setTexts(texts)` returns `void` | [Accessibility](accessibility.md) |
| `isReducedMotion` | `isReducedMotion()` returns `boolean` | [Accessibility](accessibility.md) |
| `onReducedMotionChange` | `onReducedMotionChange(listener)` returns Unsubscribe function | [Accessibility](accessibility.md) |
| `refreshMotionContext` | `refreshMotionContext()` returns `void` | [Accessibility](accessibility.md) |

### Presentation events

| Event | Payload | When |
| --- | --- | --- |
| `panelInset` | `number` | The desktop panel width changes; 0 for a closed panel or a mobile drawer. See [Controls and panels](controls-and-panels.md) |

### Presentation options

| Option | Page |
| --- | --- |
| `defaultEdgeOptions`, `defaultMarkerColor`, `zIndexMode`, `elevateNodesOnSelect`, `elevateEdgesOnSelect`, `cardIconRenderer`, `onNodeContentOverflow` | [Rendering](rendering.md) |
| `cardTones`, `edgePresentation` | [Theming and tones](theming.md) |
| `renderers` | [Custom renderers](renderers.md) |
| `composition`, `controlsPolicy`, `controlsFitViewOptions`, `onControlAction`, `dockIcons`, `viewerActions`, `panel`, `status`, `legendKinds`, `backgroundRenderers` | [Controls and panels](controls-and-panels.md) |
| `texts` | [Accessibility](accessibility.md) |
| `onlyRenderVisibleElements`, `culling`, `progressive` | [Large graphs](large-graphs.md#canvas-options) |

| `controlsPolicy` and `setControlsPolicy` field | Default | Hides |
| --- | --- | --- |
| `showZoom`, `showZoomIn`, `showZoomOut`, `showFitView` | `true` | Zoom and fit buttons |
| `showInteractive` | `false` | The interaction toggle |
| `showResetView`, `showRelayout` | `true` | The Reset view and Auto layout buttons |
| `showFullscreen`, `showExport` | `true` | The Fullscreen and Export buttons, when they are mounted |

See [visibility policy](controls-and-panels.md#visibility-policy) for every field and rule.

### Presentation exports

| Export | Kind | Purpose | Page |
| --- | --- | --- | --- |
| `createWorkflowRendererRegistry`, `createWorkflowDomRenderer` | function | Custom renderer registry and the framework-free renderer | [Custom renderers](renderers.md) |
| `getStraightPath`, `getBezierPath`, `getSimpleBezierPath`, `getSmoothStepPath` | function | SVG paths for your own edges | [Custom renderers](renderers.md) |
| `getEdgeCenter`, `getBezierEdgeCenter` | function | Label points on straight and Bézier edges | [Custom renderers](renderers.md) |
| `createWorkflowNodeCardRenderer`, `resolveWorkflowNodeCardTone` | function | Built-in card content and safe card tones | [Rendering](rendering.md) |
| `buildWorkflowEdgeGeometry`, `createWorkflowBuiltinRouteResolver` | function | Built-in edge paths from measured anchors | [Rendering](rendering.md) |
| `normalizeWorkflowEdgeSemantics`, `resolveWorkflowEdgePresentation`, `workflowFailureMarkPosition` | function | Edge semantics, visual cues and failure mark placement | [Theming and tones](theming.md) |
| `resolveWorkflowMarker`, `requireWorkflowMarkerDefinitions` | function | Edge markers and their SVG definitions | [Rendering](rendering.md) |
| `resolveWorkflowStacking` | function | Stacking levels from a snapshot | [Rendering](rendering.md) |
| `measureWorkflowNodeOverflow`, `createWorkflowNodeOverflowAdvisory` | function | Whether card content fits its outline | [Rendering](rendering.md) |
| `attachWorkflowEdgeHoverCard`, `createWorkflowEdgeReveal` | function | Edge hover card and edges shown on hover | [Rendering](rendering.md) |
| `resolveWorkflowCanvasComposition`, `mergeWorkflowCanvasComposition` | function | Validated canvas composition | [Controls and panels](controls-and-panels.md) |
| `workflowCanvasPlacementStyle`, `applyWorkflowCanvasPlacement`, `createWorkflowCanvasBackground` | function | Placement of canvas parts and the SVG background | [Controls and panels](controls-and-panels.md) |
| `createWorkflowControlsOverlay`, `createWorkflowOverlayRenderer` | function | Controls above the graph in flow coordinates | [Controls and panels](controls-and-panels.md) |
| `createWorkflowControlOcclusion`, `createWorkflowStraightEdgeOccluder`, `serializeWorkflowControlHitPath` | function | Hit outlines that block controls | [Controls and panels](controls-and-panels.md) |
| `createWorkflowNodeToolbar`, `bindWorkflowNodeToolbar` | function | Node toolbar | [Controls and panels](controls-and-panels.md) |
| `createWorkflowEdgeToolbar`, `bindWorkflowEdgeToolbar` | function | Edge toolbar | [Controls and panels](controls-and-panels.md) |
| `createWorkflowDetailPanel`, `createWorkflowCanvasStatus` | function | Detail panel and status display | [Controls and panels](controls-and-panels.md) |
| `mountWorkflowViewerActions`, `resolveWorkflowControlsPolicy`, `applyWorkflowControlsPolicy` | function | Dock actions and control visibility | [Controls and panels](controls-and-panels.md) |
| `WorkflowControlsPolicy` | type | Fields of `controlsPolicy` and `setControlsPolicy` | [Controls and panels](controls-and-panels.md#visibility-policy) |
| `LegendKind`, `LegendTexts` | type | One `setLegendKinds` entry; the legend's text labels | [Controls and panels](controls-and-panels.md#legend) |
| `createWorkflowDockIcons`, `createWorkflowFullscreen` | function | Dock icons and fullscreen | [Controls and panels](controls-and-panels.md) |
| `createWorkflowProgressiveMount`, `createWorkflowProgressiveClock` | function | Mount a graph in priority order | [Large graphs](large-graphs.md#mount-a-graph-in-priority-order-in-your-own-renderer) |
| `createWorkflowProgressiveGeometryHost`, `prepareWorkflowProgressiveGeometry` | function | Geometry for progressive mounting | [Large graphs](large-graphs.md#show-a-large-graph-quickly-on-first-load) |
| `workflowCullingRouteBounds` | function | Route bounds for culling | [Large graphs](large-graphs.md#culling-capability) |

## Interaction

### Interaction methods

| Method | Signature and result | Page |
| --- | --- | --- |
| `interaction` | Property: `get`, `setInteractive`, `setFlags`, `subscribe` for the three interaction flags | [Interaction](interaction.md) |
| `selectNodesSource`, `selectEdgesSource` | `selectNodesSource(ids, multiSelectionActive?)` returns Dispatch result | [Interaction](interaction.md) |
| `alignSelected` | `alignSelected(mode)` returns Outcome | [Interaction](interaction.md) |
| `setGesturePolicy` | `setGesturePolicy(options)` returns `void` | [Interaction](interaction.md) |
| `getAutoPanPolicy`, `setAutoPanPolicy` | `setAutoPanPolicy(policy)` returns Policy or `void` | [Interaction](interaction.md) |
| `getConnectionState` | `getConnectionState()` returns Session state or `null` | [Connections](connections.md) |
| `createConnectionObserver`, `createConnectionGeometryObserver` | `createConnectionObserver()` returns Observer | [Connections](connections.md) |
| `setConnectionLineAppearance` | `setConnectionLineAppearance(options)` returns `void` | [Connections](connections.md) |
| `setReconnectPolicy` | `setReconnectPolicy(options)` returns `void` | [Connections](connections.md) |
| `getViewport`, `setViewport` | `setViewport(viewport, { proposalId? })` returns Viewport or `void` | [Viewport](viewport.md) |
| `isViewportInitialized` | `isViewportInitialized()` returns `boolean` | [Viewport](viewport.md) |
| `getViewportPolicy`, `setViewportPolicy` | `setViewportPolicy(policy)` returns Policy or `void` | [Viewport](viewport.md) |
| `panBy`, `zoomTo` | `panBy(delta)`, `zoomTo(zoom)` returns `void` | [Viewport](viewport.md) |
| `setCenter`, `fitBounds`, `fitView` | `fitView(options?)` returns `boolean` | [Viewport](viewport.md) |
| `animateViewport`, `setViewportAsync` | `setViewportAsync(viewport, options?)` returns Promise of an outcome | [Viewport](viewport.md) |
| `panByAsync`, `zoomToAsync`, `zoomIn`, `zoomOut` | `zoomIn(options?)` returns Promise of an outcome | [Viewport](viewport.md) |
| `setCenterAsync`, `fitBoundsAsync`, `fitViewAsync` | `fitViewAsync(options?)` returns Promise of an outcome | [Viewport](viewport.md) |
| `cancelFitView` | `cancelFitView()` returns `void` | [Viewport](viewport.md) |
| `screenToFlowPosition` | `screenToFlowPosition(point, options?)` returns Point | [Viewport](viewport.md) |
| `flowToScreenPosition` | `flowToScreenPosition(point)` returns Point | [Viewport](viewport.md) |
| `setNavigationGestures` | `setNavigationGestures(options)` returns `void` | [Viewport](viewport.md) |
| `setMinimapOptions` | `setMinimapOptions(options)` returns `void` | [Viewport](viewport.md) |
| `search` | `search(query)` returns Node array | [Find and trace](find-and-trace.md) |
| `setFindOpen`, `setFindRenderOption` | `setFindOpen(open)` returns `boolean` or `void` | [Find and trace](find-and-trace.md) |
| `previewNode`, `focusNode` | `focusNode(id, { trace? })` returns `boolean` | [Find and trace](find-and-trace.md) |
| `trace`, `clearTrace` | `trace(id, options?)` returns Trace or `null` | [Find and trace](find-and-trace.md) |
| `setKeymap` | `setKeymap(keys)` returns `void` | [Accessibility](accessibility.md) |
| `setAccessibility` | `setAccessibility(options)` returns `void` | [Accessibility](accessibility.md) |
| `setHelpOpen` | `setHelpOpen(open)` returns `boolean` | [Accessibility](accessibility.md) |

### Interaction events

| Event | Payload | When |
| --- | --- | --- |
| `selectionChange` | Node ID or `null` | The selected node changes |
| `selectionChangeNodes`, `selectionChangeEdges` | Node or edge array | The selected records change |
| `selectionGesture` | `{ kind, phase, selection, proposal?, nativeEvent, outcome? }` | A selection gesture starts, progresses, ends or is cancelled |
| `selectionContextMenu` | `{ instance, nativeEvent, nodes }` | The user opens the context menu on a selection |
| `nodeDragStart`, `nodeDrag`, `nodeDragStop` | `{ type, instance, nativeEvent, node, nodes, outcome? }` | A node drag starts, moves or stops |
| `move` | `{ type, positions }` | Nodes move by drag or keyboard; `type` is start, progress, end or cancel |
| `resize` | `{ type, state, outcome?, direction?, nativeEvent? }` | A resize starts, changes or ends. See [Resize](resize.md) |
| `connection` | `{ type, state, nativeEvent?, isValid?, ... }` | A connection or reconnection session changes. See [Connections](connections.md) |
| `viewportChange` | `{ x, y, zoom }` | The viewport commits. See [Viewport](viewport.md) |
| `viewport` | `{ type, session, viewport, proposed?, outcome?, nativeEvent }` | A viewport gesture starts, changes, ends or is cancelled |
| `command` | `{ action: 'open', nodeId }` or `{ action: 'find' \| 'help' \| 'legend' }` | A keyboard command asks your app to act. See [Accessibility](accessibility.md) |
| `nodeClick`, `nodeDoubleClick`, `nodeContextMenu` | `{ type, instance, nativeEvent, target }` | Pointer action on a node; `target` is `{ kind: 'node', node }` |
| `nodeMouseEnter`, `nodeMouseMove`, `nodeMouseLeave` | Same | The pointer enters, moves over or leaves a node |
| `edgeClick`, `edgeDoubleClick`, `edgeContextMenu` | Same | Pointer action on an edge; `target` is `{ kind: 'edge', edge }` |
| `edgeMouseEnter`, `edgeMouseMove`, `edgeMouseLeave` | Same | The pointer enters, moves over or leaves an edge |
| `paneClick`, `paneContextMenu`, `paneScroll` | Same | Pointer action on the empty pane; `target` is `{ kind: 'pane' }` |
| `paneMouseEnter`, `paneMouseMove`, `paneMouseLeave` | Same | The pointer enters, moves over or leaves the pane |
| `miniMapClick` | Same | A click on the minimap; `target` is `{ kind: 'miniMap', position }` in flow coordinates |
| `miniMapNodeClick`, `miniMapNodeDoubleClick` | Same | Pointer action on a minimap node; `target` has `node` and `connectedEdges` |
| `miniMapNodeMouseEnter`, `miniMapNodeMouseMove`, `miniMapNodeMouseLeave` | Same | The pointer enters, moves over or leaves a minimap node |

Selection, drag, move and pointer events are explained on [Selection, dragging and deletion](interaction.md). Minimap events are explained on [Viewport and navigation](viewport.md).

### Interaction options

| Option | Page |
| --- | --- |
| `gesture`, `snapGrid`, `snapToGrid`, `multiDragSnapReference`, `alignment`, `nodeAutoPan`, `selectionAutoPan`, `interaction`, `sourceSelection`, `onNodeDropOnEdge` | [Interaction](interaction.md) |
| `connection`, `defaultHandles`, `edgesReconnectable`, `reconnectRadius`, `reconnectAnchorMode`, `reconnectPresentation` | [Connections](connections.md) |
| `shouldResize`, `renderResizeControl`, `onResizeControlError` | [Resize and edit geometry](resize.md) |
| `navigation`, `minimap` | [Viewport](viewport.md) |
| `traceOnSelect`, `clearTraceOnPaneClick`, `findTrace`, `findReveal`, `findRenderOption` | [Find and trace](find-and-trace.md) |
| `keymap`, `onShortcut`, `accessibility`, `shortcutsScope` | [Accessibility](accessibility.md) |

### Interaction exports

| Export | Kind | Purpose | Page |
| --- | --- | --- | --- |
| `createWorkflowInteractionState` | function | The three interaction flags | [Interaction](interaction.md) |
| `createWorkflowSelectionGesturePublisher` | function | Publishes selection gesture states | [Interaction](interaction.md) |
| `createWorkflowSourceSelectionPolicy`, `planWorkflowSourceSelection` | function | Vue Flow-style selection notifications | [Interaction](interaction.md) |
| `planWorkflowNodePositions`, `proposeWorkflowNodePositionPlan`, `planWorkflowHierarchyMovement` | function | Drag position plans | [Interaction](interaction.md) |
| `alignWorkflowRects`, `findWorkflowAlignment` | function | Alignment of a selection and alignment guides | [Interaction](interaction.md) |
| `resolveWorkflowGesturePolicy`, `matchesWorkflowGestureBinding`, `createWorkflowGestureKeys` | function | Gesture bindings and held keys | [Interaction](interaction.md) |
| `chooseWorkflowPaneGesture`, `workflowSelectionThresholdReached` | function | Pane gesture choice and selection threshold | [Interaction](interaction.md) |
| `isWorkflowGestureTarget`, `workflowGestureExcluded`, `workflowGestureEventExcluded` | function | Elements that keep native behaviour | [Interaction](interaction.md) |
| `resolveWorkflowConnection`, `connectionExists` | function | Validate a connection; check for a duplicate | [Connections](connections.md) |
| `createWorkflowConnectionSession`, `observeWorkflowConnection`, `observeWorkflowConnectionGeometry` | function | Connection sessions and their observers | [Connections](connections.md) |
| `findProximityConnection`, `materializeConnectionPlan`, `planMultiConnection` | function | Connection plans | [Connections](connections.md) |
| `planGhostConnection`, `planGhostCleanup`, `planReconnectDrop`, `createWorkflowSourceSetReconnect` | function | Temporary endpoints and reconnect drops | [Connections](connections.md) |
| `createWorkflowHandleIndex`, `measureWorkflowHandle`, `workflowHandleAnchor`, `getWorkflowHandleCapacityAdvisory` | function | Handle measurement and capacity advice | [Connections](connections.md) |
| `createWorkflowResizeSession`, `resizeWorkflowRect` | function | Resize sessions and rectangles | [Resize and edit geometry](resize.md) |
| `bindWorkflowNodeRotation` | function | Node rotation gesture | [Resize and edit geometry](resize.md) |
| `createViewportController`, `createWorkflowViewportTransition` | function | Viewport decisions and animated transitions | [Viewport](viewport.md) |
| `pointToRendererPoint`, `rendererPointToPoint` | function | Screen and flow coordinates | [Viewport](viewport.md) |
| `getViewportForBounds`, `planWorkflowViewportFit` | function | Viewport that fits a rectangle | [Viewport](viewport.md) |
| `readableWorkflowFit`, `readableWorkflowFitOptions`, `READABLE_WORKFLOW_ZOOM`, `READABLE_WORKFLOW_FIT_PADDING` | function, const | Fit at a readable zoom | [Viewport](viewport.md) |
| `planWorkflowNodeNavigation` | function | Plans a keyboard move between nodes | [Accessibility](accessibility.md) |
| `createWorkflowZoomMenu`, `createWorkflowMinimap` | function | Zoom preset menu and minimap | [Viewport](viewport.md) |
| `createWorkflowFind`, `createWorkflowTraceControl` | function | Find and trace controls | [Find and trace](find-and-trace.md) |
| `searchNodes`, `traceNodes`, `loopEdges` | function | Search, trace and loop edges | [Find and trace](find-and-trace.md) |
| `bindWorkflowCanvasKeymap`, `workflowShortcutMatches`, `isWorkflowBrowserShortcut` | function | Keymap dispatch and shortcut matching | [Accessibility](accessibility.md) |
| `WORKFLOW_DEFAULT_KEYS`, `WORKFLOW_KEY_ACTIONS` | const | Default keys and ordered key actions | [Accessibility](accessibility.md) |
| `workflowFocusedCanvas`, `workflowCanvasActiveElement` | function | The canvas and element that own focus | [Accessibility](accessibility.md) |
| `createWorkflowKeyPress`, `createWorkflowShortcutsDialog`, `createWorkflowAccessibilityPanel` | function | Key state, shortcuts dialog and accessibility panel | [Accessibility](accessibility.md) |
| `createWorkflowWhiteboard`, `createWorkflowWhiteboardSession`, `bindWorkflowWhiteboardPointer` | function | Whiteboard annotations | [Whiteboard](whiteboard.md) |
| `registerWorkflowWhiteboardRenderers`, `createWhiteboardAnnotation`, `copyWhiteboardAnnotationStyle` | function | Annotation renderers, records and styles | [Whiteboard](whiteboard.md) |
| `whiteboardLassoHitsRect`, `whiteboardEraserHitsPath`, `whiteboardEraserHitsRect`, `whiteboardEraserHitsFilledEllipse` | function | Lasso and eraser hit tests | [Whiteboard](whiteboard.md) |
| `bindWhiteboardErasePreview`, `bindWhiteboardLassoPreview` | function | Eraser and lasso previews | [Whiteboard](whiteboard.md) |
| `runWhiteboardHitInWorker`, `createWhiteboardAttestedEdgeHit`, `WhiteboardEdgePaintUnresolvedError` | function, class | Hit tests in a worker and attested edge hits | [Whiteboard](whiteboard.md) |
| `bindWorkflowFreehandPointEditor`, `getWorkflowFreehandPoints`, `planWorkflowFreehandPoints` | function | Editing freehand points | [Whiteboard](whiteboard.md) |
| `whiteboardToneColors`, `whiteboardAnnotationAxisScale`, `WHITEBOARD_TONES` | function, const | Annotation colours and scaling | [Whiteboard](whiteboard.md) |

## Export

### Export methods

| Method | Signature and result | Page |
| --- | --- | --- |
| `exportPng` | `exportPng(options?)` returns `Promise<Blob>` | [Export to PNG](export.md) |

The Export context has no canvas events.

### Export options

| Option | Page |
| --- | --- |
| `viewerActions.exportButton`, `viewerActions.exportOptions`, `viewerActions.onExport`, `viewerActions.onExportReport` | [Export to PNG](export.md) |

### Export exports

| Export | Kind | Purpose | Page |
| --- | --- | --- | --- |
| `exportWorkflowPng` | function | Exports a scene without a live canvas | [Export to PNG](export.md) |
| `createBrowserPngRasterizer` | function | Converts SVG to PNG in the browser | [Export to PNG](export.md) |
| `captureWorkflowScene`, `captureWorkflowSceneWithScaleFactory` | function | Clones a rendered scene for export | [Export to PNG](export.md) |
| `hasUnresolvedGeneratedContent` | function | Detects CSS generated content that needs a resolver | [Export to PNG](export.md) |
| `PngCanvasCapacityError` | class | The browser cannot draw a canvas that large | [Export to PNG](export.md) |

## Package entry points

| Import | Content |
| --- | --- |
| `@beehexa/graphkit` | Every export on this page |
| `@beehexa/graphkit/theme.css` | The default theme; loads the Beehexa design tokens |
| `@beehexa/graphkit/whiteboard-geometry-worker` | The module worker for whiteboard hit tests; see [Whiteboard](whiteboard.md) |
