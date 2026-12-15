# Controls and panels

Let users zoom, fit, lay out, export and go fullscreen from the built-in dock, and show your own node details, legend and status beside the graph.

| Item | Detail |
| --- | --- |
| Use it when | You want to change the dock, place the minimap or legend, show a form for the selected node, or show loading and error states |
| Entry point | The `controlsPolicy`, `viewerActions`, `composition`, `panel` and `status` options of `createWorkflowCanvas(host, graph, options)` |
| At runtime | `canvas.setControlsPolicy`, `canvas.setDockRenderer`, `canvas.setDockIcons`, `canvas.setComposition`, `canvas.openPanel`, `canvas.setStatus` |
| Bounded context | [Interaction](concepts.md#bounded-contexts) for the controls, [Presentation](concepts.md#bounded-contexts) for the chrome |
| FSD layer | widgets |
| Related | [Export to PNG](export.md), [Viewport and navigation](viewport.md), [Theming](theming.md), [Custom renderers](renderers.md) |

The canvas mounts every part for you. You choose which parts are visible, where they sit and what your own controls do.

## Guides

### Hide a dock button

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Hide built-in zoom, fit or interaction buttons with the controls policy.

   ```ts
   // main.ts
   canvas.setControlsPolicy({ showZoomOut: false, showFitView: false });
   ```

2. Hide the reset view, auto layout, fullscreen or export button with the same policy.

   ```ts
   // main.ts
   canvas.setControlsPolicy({
     showResetView: false,
     showRelayout: false,
     showFullscreen: false,
     showExport: false,
   });
   ```

3. Hide the find, keyboard help and legend buttons through the composition.

   ```ts
   // main.ts
   canvas.setComposition({
     find: { visible: false },
     help: { visible: false },
     legend: { visible: false },
   });
   ```

4. Optional: pass the same fields as `controlsPolicy` when you create the canvas, so the button never appears.
5. Optional: hide the whole dock with `canvas.setComposition({ controls: { visible: false } })`.
6. Optional: show a hidden button again by setting its field to `true`.

   ```ts
   // main.ts
   canvas.setControlsPolicy({ showFitView: true, showExport: true });
   ```

**Result:** the dock shows only the buttons you keep, and Tab skips the hidden ones. A runtime update keeps the fields you set earlier.

### Add your own button to the dock

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Write a dock renderer. It creates your control and returns `update` and `dispose`.

   ```ts
   // main.ts
   import type { WorkflowDockRendererFactory } from '@beehexa/graphkit';

   const copyButton: WorkflowDockRendererFactory = (container) => {
     const button = document.createElement('button');
     button.type = 'button';
     button.textContent = 'Copy';
     button.setAttribute('aria-label', 'Copy the graph as JSON');
     button.onclick = () => {
       const json = JSON.stringify(canvas.getSnapshot());
       void navigator.clipboard.writeText(json);
     };
     container.append(button);
     return {
       update: ({ layoutPending }) => { button.disabled = layoutPending; },
       dispose: () => button.remove(),
     };
   };
   ```

2. Mount it in the dock.

   ```ts
   // main.ts
   canvas.setDockRenderer(copyButton);
   ```

3. Optional: place controls next to a built-in button. Create the canvas with `controlSlots: true` and use the third argument.

   ```ts
   // main.ts
   import {
     createWorkflowCanvas,
     type WorkflowDockRendererFactory,
   } from '@beehexa/graphkit';

   const besideFit: WorkflowDockRendererFactory = (_trailing, _ctx, slots) => {
     const button = document.createElement('button');
     button.type = 'button';
     button.textContent = 'Centre';
     button.onclick = () => canvas.fitView();
     slots?.fitView.append(button);
     return { update: () => {}, dispose: () => button.remove() };
   };

   const canvas = createWorkflowCanvas(host, graph, {
     viewerActions: { controlSlots: true, dockRenderer: besideFit },
   });
   ```

4. Optional: remove your controls with `canvas.setDockRenderer(null)`.

**Result:** your button sits in the dock with the built-in look. You own its action, accessible name and cleanup.

### Replace a dock icon

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Give an icon factory for each icon you replace. Set an entry to `null` to show the text label instead.

   ```ts
   // main.ts
   canvas.setDockIcons({
     exportImage: (container) => {
       const image = document.createElement('img');
       image.src = '/icons/download.svg';
       image.alt = '';
       container.append(image);
       return { update: () => {}, dispose: () => image.remove() };
     },
     relayout: null,
   });
   ```

2. Optional: restore a built-in icon by calling `setDockIcons` again without its key.

**Result:** the export button shows your icon and the layout button shows its text. Each button keeps its label, focus, handler and accessible name.

### Show a detail panel for the selected node

**Before you start:** you have the `host` and `graph` from the [tutorial](tutorial.md).

1. Write the form that the panel shows. It returns `update` and `destroy`.

   ```ts
   // node-form.ts
   import type {
     WorkflowCanvasNode,
     WorkflowDetailFormContext,
   } from '@beehexa/graphkit';

   export function mountNodeForm(
     container: HTMLElement,
     node: WorkflowCanvasNode,
     { close }: WorkflowDetailFormContext,
   ) {
     const title = document.createElement('p');
     title.textContent = node.label;
     const done = document.createElement('button');
     done.type = 'button';
     done.textContent = 'Done';
     done.onclick = () => close();
     container.append(title, done);
     return {
       update: (next: WorkflowCanvasNode) => {
         title.textContent = next.label;
       },
       destroy: () => container.replaceChildren(),
     };
   }
   ```

2. Pass the form as the `panel` option when you create the canvas.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';
   import { mountNodeForm } from './node-form';

   const canvas = createWorkflowCanvas(host, graph, {
     panel: { mount: mountNodeForm, texts: { title: 'Step details' } },
   });
   ```

3. Optional: open the panel from your own code.

   ```ts
   // main.ts
   const first = graph.nodes[0];
   if (first) canvas.openPanel(first.id);
   ```

**Result:** a click on a node selects it and opens the panel with your form. The panel follows the selection and closes when its node is removed.

### Show the minimap

**Before you start:** you have the `host` and `graph` from the [tutorial](tutorial.md).

1. Keep the minimap visible even when the whole graph fits on screen. By default it hides itself then.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     minimap: { autoHide: false },
   });
   ```

2. Optional: move it to another corner or edge centre.

   ```ts
   // main.ts
   canvas.setComposition({
     minimap: { placement: { horizontal: 'left', vertical: 'top' } },
   });
   ```

3. Optional: remove it with `canvas.setComposition({ minimap: { visible: false } })`.

**Result:** the minimap shows the graph and the current view in the corner you chose. See [Viewport and navigation](viewport.md) for its size, colours and events.

### Show your node kinds in the legend

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Give the legend one entry for each node kind. Type the list with `LegendKind`.

   ```ts
   // main.ts
   import type { LegendKind } from '@beehexa/graphkit';

   const kinds: LegendKind[] = [
     { kind: 'task', label: 'Task', shape: 'rect' },
     { kind: 'decision', label: 'Decision', shape: 'diamond' },
   ];
   canvas.setLegendKinds(kinds);
   ```

2. Optional: move the legend with `canvas.setComposition({ legend: { placement } })`.

**Result:** the legend button opens a panel that lists your kinds and the edge styles in the graph.

### Show loading and error states

**Before you start:** you have the `host` and `graph` from the [tutorial](tutorial.md).

1. Create the canvas with your initial status and a retry action.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     status: {
       initial: {
         loading: true,
         layoutPending: false,
         firstLayoutComplete: false,
         layoutFailure: null,
       },
       onRetry: () => window.location.reload(),
       onError: (error) => console.error(error),
     },
   });
   ```

2. Update the status when your data has loaded.

   ```ts
   // main.ts
   canvas.setStatus({
     loading: false,
     layoutPending: false,
     firstLayoutComplete: true,
     layoutFailure: null,
   });
   ```

**Result:** the canvas shows a loading message, then the graph. It shows an empty state for a graph without nodes.

### Use your own fullscreen button

The dock already has a fullscreen button. Use this adapter when the button lives in your own toolbar.

**Before you start:** you have the `host` and `canvas` from the [tutorial](tutorial.md).

1. Create the adapter. Its `refit` runs your fit after the browser finishes the change.

   ```ts
   // fullscreen-button.ts
   import { createWorkflowFullscreen } from '@beehexa/graphkit';

   const button = document.createElement('button');
   button.type = 'button';
   button.textContent = 'Fullscreen';

   const fullscreen = createWorkflowFullscreen({
     root: host,
     onChange: (active) => {
       button.setAttribute('aria-pressed', String(active));
     },
     refit: async (signal) => {
       await canvas.fitViewAsync({ signal });
     },
     onError: (error) => console.error(error),
   });
   ```

2. Offer the button only when the browser supports fullscreen, and request it from the click.

   ```ts
   // fullscreen-button.ts
   button.hidden = !fullscreen.supported;
   button.onclick = () => {
     void fullscreen.request(!fullscreen.isTargetFullscreen());
   };
   ```

3. Call `fullscreen.cancelRefit()` when the user pans, zooms or starts a gesture before the refit runs.
4. Destroy the adapter when you unmount the button.

   ```ts
   // fullscreen-button.ts
   fullscreen.destroy();
   ```

**Result:** the button enters and leaves fullscreen, and the graph fits the new size.

### Show a toolbar on the selected node

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Bind a toolbar to a node ID. The factory receives the bound nodes.

   ```ts
   // node-toolbar.ts
   const toolbar = canvas.bindNodeToolbar('a', (container, nodes) => {
     const button = document.createElement('button');
     button.type = 'button';
     button.textContent = `Run ${nodes[0]?.label ?? ''}`;
     container.append(button);
     return {
       update: (next) => { button.textContent = `Run ${next[0]?.label}`; },
       dispose: () => button.remove(),
     };
   }, { position: 'top', align: 'center', offset: 10 });
   ```

2. Destroy the binding when you no longer need it.

   ```ts
   // node-toolbar.ts
   toolbar.destroy();
   ```

**Result:** the toolbar appears above node `a` while it is the only selected node. It follows the node and the zoom.

## How it works

```mermaid
flowchart LR
  Policy["controlsPolicy: built-in buttons"] --> Dock["Control dock"]
  Actions["viewerActions: dock actions and your controls"] --> Dock
  Icons["dockIcons: button icons"] --> Dock
  Composition["composition: show and place each part"] --> Dock
  Composition --> Minimap["Minimap"]
  Composition --> Legend["Legend"]
  Composition --> Panel["Detail panel"]
  Composition --> Status["Status surface"]
  PanelOption["panel: your form"] --> Panel
  StatusOption["status: your load state"] --> Status
```

The canvas owns every part and its place in the page. The composition decides whether a part may appear and where. It never changes the graph or the viewport.

Your code owns what goes inside: dock controls, icons, the panel form and the status values. Each renderer returns `update` and `dispose`, so the canvas can refresh it and clean it up on destroy.

## Reference

### Dock options

| Option or method | Effect |
| --- | --- |
| `controlsPolicy`, `setControlsPolicy(options)` | Shows or hides built-in controls. See [visibility policy](#visibility-policy) |
| `controlsFitViewOptions`, `setControlsFitViewOptions(options)` | Options of the Fit button. See [Viewport and navigation](viewport.md) |
| `dockIcons`, `setDockIcons(icons)` | Replaces or removes button icons. See [dock icons](#dock-icons) |
| `viewerActions.dockRenderer`, `setDockRenderer(factory)` | Mounts your own controls in the dock. See [dock extensions](#dock-extensions) |
| `viewerActions.controlSlots` | Gives your renderer containers next to individual controls |
| `onControlAction(event)` | Reports `zoomIn`, `zoomOut`, `fitView` or `interactionChange` after the action is requested |
| `setViewerState({ fullscreenActive, layoutPending })` | Tells the dock about state that your app owns |

`onControlAction` does not mean that a controlled viewport accepted the change.

### Visibility policy

| Field | Default | Effect |
| --- | --- | --- |
| `showZoom` | `true` | Both zoom buttons and their custom slots |
| `showZoomIn`, `showZoomOut` | `true` | One built-in zoom button while `showZoom` is on. Custom slots are not affected |
| `showFitView` | `true` | The Fit button and its custom slot |
| `showInteractive` | `false`, or `true` with `accessibility.showInteractiveControl` | The interaction toggle and its custom slot |
| `showResetView` | `true` | The Reset view button |
| `showRelayout` | `true` | The Auto layout button |
| `showFullscreen` | `true` | The Fullscreen button, when the browser supports it or you pass `viewerActions.fullscreen` |
| `showExport` | `true` | The Export button. `viewerActions.exportButton: false` removes it whatever this field says |
| `disableZoomAtBounds` | `false` | Disables a zoom button at the minimum or maximum zoom |
| `orientation` | `'horizontal'` | `'horizontal'` or `'vertical'` dock |
| `sourceDefaults` | `false` | Uses Vue Flow defaults: interaction toggle on, zoom disabled at bounds, vertical dock |

With `sourceDefaults`, the DOM and keyboard order is zoom in, zoom out, fit, interactive. The zoom menu stays between zoom out and fit. Changing it at runtime reorders the controls and keeps focus when possible.

### Dock actions

| Action | Default | Options |
| --- | --- | --- |
| Reset view | Shown | Hide it with `showResetView: false` |
| Auto layout | The built-in layered layout | `viewerActions.relayout`. See [Layout](layout.md) |
| Fullscreen | Shown when the browser supports it | `viewerActions.fullscreen(enter)` replaces it; `viewerActions.fullscreenTarget` sets the element |
| Export | Downloads `workflow.png` | See [dock export settings](export.md#dock-export-settings) |
| Errors | Reported as lifecycle error `VIEWER_ACTION_FAILED` | `viewerActions.onError(error, action)` receives export and action errors |

The built-in fullscreen button tracks the browser state. After the change, it requests a fit that the user can cancel. A controlled viewport still decides whether to accept it.

### Dock extensions

| Item | Detail |
| --- | --- |
| Factory | `dockRenderer(container, { fullscreenActive, layoutPending }, slots?)` returns `update(context)` and `dispose()` |
| First argument | The trailing container at the end of the dock |
| `slots` | With `controlSlots: true`: `top`, `zoomIn`, `zoomOut`, `fitView` and `interactive` containers |
| Removal | `setDockRenderer(null)` removes your controls. The canvas also cleans them up on destroy |
| Ownership | You own your controls, their actions, accessible names and cleanup |

To replace a built-in button, hide it with the [visibility policy](#visibility-policy) and add your own.

### Dock icons

| Key | Button |
| --- | --- |
| `zoomIn`, `zoomOut`, `fitView` | Zoom and fit |
| `interactive`, `nonInteractive` | The two states of the interaction toggle |
| `resetView`, `relayout`, `exportImage` | Reset view, auto layout and export |
| `fullscreen`, `exitFullscreen` | The two states of the fullscreen button |
| `pauseMotion`, `resumeMotion` | The two states of the edge animation button |
| `find`, `back`, `legend`, `shortcuts` | Find, back, legend and keyboard help |

A factory `(container, { icon }) => { update, dispose }` mounts into a span inside the button. A `null` entry removes the icon so the button shows its text. Use colours inherited from the theme.

### Composition

| Part | Fields | Default placement |
| --- | --- | --- |
| `controls` | `visible`, `placement` | Bottom right, 8 px from each edge |
| `minimap` | `visible`, `placement` | Bottom right, 8 px from the right and 44 px from the bottom |
| `legend` | `visible`, `placement` | Bottom left, 8 px from each edge |
| `find`, `trace`, `help` | `visible` | Fixed |
| `panel` | `visible` | Fixed. Hiding keeps the panel's node |
| `status` | `visible` | Fixed |
| `labels` | `canvas`, `nodes`, `connections`, `legend`, `zoomOut`, `zoomIn`, `fitView`, `back` | Non-empty strings |
| `background` | Pattern, spacing, colours and offsets | See [Theming](theming.md) |

Every part is visible by default. A placement is `{ horizontal, vertical, x, y }`, where `x` and `y` are edge offsets in pixels.

| Related method | Effect |
| --- | --- |
| `setComposition(options)` | Updates only the fields you pass |
| `setBackground(options)`, `setBackgroundRenderers(renderers)` | Changes the background |
| `setTexts(texts)` | Changes the legend, find, trace, status, panel and shortcut labels |

These methods keep the graph and the viewport.

### Detail panel

| Option or method | Behaviour |
| --- | --- |
| `panel.mount(container, node, { close })` | Your form. Returns `{ update(node), destroy() }` |
| `panel.controlled`, `panel.onNodeChange(node)` | Your app owns which node the panel shows |
| `panel.initialNodeId` | Opens the panel on this node at start |
| `panel.nodeKey(node)` | Form identity. Default: the node ID. `null` reuses one form for all nodes |
| `panel.headerLook(node)` | `title`, `kindLabel`, `icon` glyph and `tone` of the header |
| `panel.headerIcon(container, node)` | A decorative icon. Returns `{ dispose }`, or `null` to keep the glyph |
| `panel.headerTones` | Colours for header tones. See [Theming](theming.md) |
| `panel.texts` | `title` is the accessible label, default `Details`; `close` labels the close button |
| `panel.focusOnOpen`, `panel.focusFallback()` | Focus on open, and the element that gets focus when the opener is gone |
| `panel.fallbackHost` | An element for the mobile fallback. See [panel rules](#panel-rules) |
| `openPanel(id)` | Requests the panel for a node, or closes it with `null`. Returns `false` without a panel |
| `syncPanel(id)` | Applies your app's choice without a new request. Returns `false` for an unknown node |
| `getPanelInset()`, `on('panelInset', listener)` | Measured desktop width of the open panel; zero when closed or on mobile |

### Panel rules

| Rule | Detail |
| --- | --- |
| Opening | The panel selects the node first and waits until the selection is committed |
| Following | An open panel follows the selection. A controlled panel sends each change to your app |
| Forms | Switching nodes mounts a new form, so unsaved input stays with its node. Updates to the same node reuse the form |
| `close()` | Requests closing without clearing the selection. A controlled panel sends the request to your app |
| Stale `close()` | A `close` kept by a replaced or destroyed form does nothing. A request made during mount runs after mount |
| Header | Header mounts are replaced on node updates and disposed on close. The form stays yours |
| Layout | Beehexa 12-column grid: 4 columns on desktop, 3 at the large breakpoint, a native full-window dialog on small screens |
| `fallbackHost` | Connected, outside the canvas and in the same document. You own its theme tokens, clipping and stacking |
| Return | The panel moves back to its grid wrapper on desktop or on close |

### Legend

| Item | Detail |
| --- | --- |
| Kinds | `legendKinds` and `setLegendKinds(kinds)`. Each entry has `kind`, `label` and an optional `shape` |
| Icons | `renderIcon(container)` mounts decorative content and returns `{ dispose }`. The older `icon()` node factory still works |
| Lifecycle | The legend remounts icons when it rebuilds, and disposes replaced mounts |
| Layout | With a `shape`, the icon is centred over it. The label is the accessible text |
| Copies | The canvas copies the kind records you pass |
| Styling | See [Theming](theming.md) |

### Status

| Field of `status` | Type | Meaning |
| --- | --- | --- |
| `initial` | `{ loading, layoutPending, firstLayoutComplete, layoutFailure }` | The first state |
| `onRetry()` | `() => void \| Promise<void>` | Runs from the retry button. Takes precedence over the default layout retry |
| `onError(error)` | `(error) => void` | Receives a failed retry |

| Situation | What the canvas shows |
| --- | --- |
| `loading: true` | `Loading…` |
| A layout is running | `Laying out N nodes…` |
| The graph has no nodes | `Nothing to show` |
| `layoutFailure: 'error'`, or the default layout fails | A retryable error banner |
| `layoutFailure: 'fallback'`, or the grid fallback succeeds | A banner that says the nodes are in a grid |
| A controlled layout proposal | Not reported as applied |

`setStatus(state)` replaces the state. `layoutFailure: null` clears the banner. Change the texts with `setTexts({ status })`.

### Fullscreen

`createWorkflowFullscreen(options)` is a browser adapter for your own fullscreen button.

| Option or method | Meaning |
| --- | --- |
| `root` | The element whose size the refit waits for |
| `target` | The element that goes fullscreen. Default: `root` |
| `onChange(active)` | Runs when the browser enters or leaves fullscreen |
| `refit(signal)` | Your fit. Honour the signal |
| `onError(error)` | Receives fullscreen and refit errors |
| `supported` | `false` when the browser cannot go fullscreen |
| `request(enter)` | Enters or leaves fullscreen. Call it from a user gesture |
| `isTargetFullscreen()` | Whether the target is fullscreen now |
| `cancelRefit()` | Cancels a pending refit |
| `notifyLayoutChange()` | Reports a size change that the adapter cannot observe |
| `destroy()` | Removes the listeners |

The refit runs after two equal, measurable frames. This is a heuristic, not proof that layout has finished. Without `ResizeObserver`, the adapter watches intersection and ancestor changes; it does not poll.

### Overlays

| API | Use |
| --- | --- |
| `canvas.createOverlayRenderer({ passThrough })` | Your interactive overlay in flow coordinates. Methods: `mount`, `update`, `remove`, `batch`, `destroy` |
| `createWorkflowOverlayRenderer(scene, options)` | Manages the lifecycle of overlays you render |
| `createWorkflowControlsOverlay(scene)` | Places your own controls without recreating them |
| `canvas.bindNodeToolbar(ids, factory, options)` | A toolbar that follows one or more nodes. Returns `setOptions`, `setNodeIds` and `destroy` |
| `createWorkflowControlOcclusion(scene)` | Decides which control gets a pointer when overlays and controls overlap |

| Node toolbar option | Default | Meaning |
| --- | --- | --- |
| `visible` | Only one bound node, selected, and the only selection | Forces the toolbar on or off |
| `position` | `'top'` | `'top'`, `'right'`, `'bottom'` or `'left'` |
| `align` | `'center'` | `'start'`, `'center'` or `'end'` |
| `offset` | `10` | Distance from the node in screen pixels |

| Overlay rule | Detail |
| --- | --- |
| Stacking | The placement `zIndex` uses the same levels as nodes and edges. At an equal level the overlay is above graph elements |
| `passThrough: true` | Blank space passes input to the graph. Set `pointer-events: auto` on your interactive controls |
| Default | The whole overlay is interactive |
| Updates | Update the placement when its node moves. Remove the overlay when the node is removed or hidden |
| Export | Visible overlay content is inside the PNG export bounds. Hidden content is left out |

### Control occlusion

| Rule | Detail |
| --- | --- |
| Input | Resolved node levels, plus external hit regions, in the same transformed flow coordinates |
| Region kinds | A polygon, a simple closed filled path with a bounding box that contains it, or an `unresolvedReason` |
| IDs | Use separate IDs for separate shapes. For a pass-through overlay, supply only its interactive children |
| Priority | At equal levels an overlay wins over a control. An edge needs a higher level to win |
| Updates | Update the regions when geometry, visibility, ownership or stacking changes |
| Canvas | `setControlOccluders(regions)` updates built-in controls. `getUnresolvedControlOccluders()` lists unresolved entries |
| Straight edges | `createWorkflowStraightEdgeOccluder(id, zIndex, from, to, width)` gives an exact region for a straight, butt-capped stroke |

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| A placement uses `center` on both axes, or a negative or non-finite offset | Throws `TypeError` | Use a corner or one centred axis |
| A centred axis has an offset | The offset is ignored on that axis | Nothing; the other axis keeps its offset |
| A composition label is empty | Throws `TypeError` | Pass non-empty strings |
| A controls policy field is not a boolean | Throws `Invalid controls policy.` | Pass booleans |
| `showExport: true` with `viewerActions.exportButton: false` | No export button | Remove `exportButton: false` |
| `showFullscreen: true` in a browser without fullscreen | No fullscreen button | Pass `viewerActions.fullscreen` to use your own |
| The browser does not support fullscreen | No built-in fullscreen button; `supported` is `false` | Hide your button |
| `edgePresentation.reducedMotion` is `true` | No Pause edge animation button; edges stay still | See [Rendering](rendering.md) |
| A fullscreen change cannot be observed, such as inside a closed shadow root | No refit | Call `notifyLayoutChange()` or `canvas.fitViewAsync()` |
| Neither a modal dialog nor a popover top layer is available | The panel isolates background focus and reports `PANEL_MODAL_UNAVAILABLE` | Supply `panel.fallbackHost` |
| Clipping or stacking of an ancestor | Can still hide the panel | Give the panel a surface outside clipped ancestors |
| A curved stroke has no exact outline | The control keeps its previous hit behaviour | Pass an unresolved region, not a guessed box |
| A hit path has holes or crosses itself | Wrong hit results | Split it into simple filled shapes |
| Custom CSS transforms or overflow on overlays | Hit regions do not match | Supply matching flow-coordinate geometry |
| The canvas is destroyed | `openPanel`, `syncPanel` and `setStatus` throw | Stop calling them after destroy |

## Related

- [Export to PNG](export.md): the export button and its settings.
- [Viewport and navigation](viewport.md): fit options, the zoom menu and every minimap option.
- [Layout](layout.md): the auto layout button.
- [Theming](theming.md): colours of the dock, legend, panel and minimap.
- [Custom renderers](renderers.md): other places where you mount your own content.
