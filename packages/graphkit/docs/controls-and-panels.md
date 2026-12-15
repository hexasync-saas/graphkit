# Controls, panels and overlays

| Reader need | Outcome |
| --- | --- |
| Give users zoom, fit, layout, fullscreen and export buttons | The built-in control dock, configurable or extended with your own controls |
| Show details of a selected node | A detail panel with your own form, as a desktop side panel or a mobile full-screen dialog |
| Place your own UI on the graph | Overlay renderers in flow coordinates, with pointer pass-through and occlusion |
| Show loading, empty and error states | A built-in status surface you can drive or replace |

## Control dock

The dock is one raised surface of icon buttons. Each button's label is its accessible name and tooltip.

| Option or method | Effect |
| --- | --- |
| `controlsPolicy`, `setControlsPolicy(options)` | Show or hide built-in controls |
| `controlsFitViewOptions`, `setControlsFitViewOptions` | Options of the Fit button (see [Fit options](viewport.md#fit-options)) |
| `dockIcons`, `setDockIcons(icons)` | Replace or remove button icons |
| `viewerActions.dockRenderer`, `setDockRenderer(factory)` | Mount your own controls in the dock |
| `viewerActions.controlSlots` | Get containers next to individual controls |
| `onControlAction(event)` | Reports a control activation after its action is requested; it does not imply a controlled proposal committed |
| `setViewerState({ fullscreenActive, layoutPending })` | Tell the dock about host state |

### Visibility policy

| Policy field | Effect |
| --- | --- |
| `showZoom` | Both zoom buttons and their custom slots |
| `showZoomIn`, `showZoomOut` | One built-in button each, while `showZoom` is on; custom slots are not affected |
| `showFitView`, `showInteractive` | The button and its custom slot |
| `sourceDefaults` | Order the DOM and keyboard as zoom-in, zoom-out, fit, interactive; the zoom menu stays between zoom-out and fit. Changing it at runtime reorders the controls and keeps focus when possible |

- Both zoom buttons are visible by default.
- Runtime updates keep previously supplied fields. Set a field to `true` to show the button again.
- Hide a built-in action and supply your own through `viewerActions.dockRenderer`.

### Dock extensions

- `dockRenderer(container, { fullscreenActive, layoutPending })` returns `update(context)` and `dispose()`. You own its controls and their accessible names.
- `setDockRenderer(null)` removes it. The canvas owns the slot and cleans it up on destroy.
- With `controlSlots: true`, the factory gets a third argument with `top`, `zoomIn`, `zoomOut`, `fitView` and `interactive` containers next to those controls. The first argument stays the trailing container.
- Use the visibility policy to hide a built-in button when you supply its replacement. You own the replacement's action, accessible name and cleanup.

### Dock icons

- Each built-in action shows a built-in icon by default. A `dockIcons` factory replaces it; a `null` entry removes the icon so the button shows its text label.
- Each factory mounts into a span with `{ icon }` and returns `update(context)` and `dispose()`. The button keeps its label, focus, handlers and accessible name.
- `setDockIcons(icons)` replaces the mapping; omit a key to restore its built-in icon.
- Fullscreen and exit-fullscreen use separate keys, as do `interactive` and `nonInteractive`. `pauseMotion` and `resumeMotion` name the edge-animation button's two states.
- Use theme-inherited colours for your icons.

### Dock actions

| Action | Default | Options |
| --- | --- | --- |
| Auto layout | Built-in layered layout | See [Layout](layout.md#automatic-layout-on-the-canvas) |
| Fullscreen | Offered when the browser supports it and no `viewerActions.fullscreen` override exists | `viewerActions.fullscreen(enter)`, `viewerActions.fullscreenTarget` |
| Export | A `workflow.png` download when the host supports blob URLs and the download attribute | `viewerActions.exportButton`, `exportOptions`, `onExportReport`; `onExport(blob)` replaces the download |
| Errors | | `viewerActions.onError(error, action)` receives export and action errors |

- Fullscreen tracks the browser state and requests a cancellable fit after the transition. Controlled viewport hosts still decide whether to accept it.

### Fullscreen

`createWorkflowFullscreen` is a browser adapter for your own fullscreen button.

| Step | Rule |
| --- | --- |
| Offer | Check `supported` first |
| Enter | Call `request` from the user's gesture |
| Track | `onChange` updates your button when the browser changes fullscreen |
| Refit | A containing fullscreen change schedules `refit(signal)` after two stable, measurable frames. This is a heuristic, not proof that layout finished |
| No `ResizeObserver` | The adapter uses intersection and ancestor-mutation observation, without polling |
| Unobservable changes | For example an offscreen element in an inaccessible closed slot: call `notifyLayoutChange()` (standalone) or `fitViewAsync()` (canvas) when layout is measurable |
| Cancel | Call `cancelRefit()` when the user changes the view; honour its signal in your fit |
| Clean up | Call `destroy()` on unmount. Fullscreen and refit errors reach the caller or `onError` |

## Composition

`composition` and `setComposition(options)` control the visibility and placement of controls, minimap, legend, panel and status, plus canvas labels and background. They keep graph and viewport state.

- Placement supports corners and edge centres: `horizontal: 'center'` with `vertical: 'top'` or `'bottom'`, or `vertical: 'center'` with `horizontal: 'left'` or `'right'`.
- The centred axis ignores its edge offset; the other axis keeps its offset.
- `setBackground(options)` and `setBackgroundRenderers(renderers)` change the background. `setTexts` changes legend, find, trace, status and shortcut labels. These setters keep graph and viewport state.

## Status and empty state

| Situation | Default |
| --- | --- |
| Empty graph | An empty state |
| Default layout fails | A retryable error banner |
| Grid fallback succeeds | Labelled as a fallback |
| Controlled layout proposal | Not reported as applied |

- `status` and `setStatus` supply host loading, pending and failure states. A configured host `onRetry` takes precedence.
- Hide the status surface through composition when you supply your own.

## Legend

| Feature | Detail |
| --- | --- |
| Kinds | `legendKinds` and `setLegendKinds(kinds)`; input records are snapshotted |
| Icons | A kind may supply `renderIcon(container)` that mounts decorative content and returns a `dispose` callback. Existing `icon()` node factories stay supported |
| Lifecycle | The legend remounts icons when it rebuilds and disposes replaced or abandoned mounts |
| Layout | With a shape, the icon is centred over it. The legend label is the accessible text |
| Styling | See [Theming](theming.md#chrome-and-controls) |

## Detail panel

```ts
import { createWorkflowCanvas } from '@beehexa/graphkit';

const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, { nodes: [], edges: [] }, {
  panel: {
    mount: (container, node, { close }) => {
      container.textContent = node.label;
      const button = Object.assign(document.createElement('button'), { textContent: 'Done', onclick: () => close() });
      container.append(button);
      return { update: next => { container.firstChild!.textContent = next.label; }, destroy: () => container.replaceChildren() };
    },
  },
});
canvas.openPanel('a');
```

| API | Behaviour |
| --- | --- |
| `panel.mount(container, node, { close })` | Your form; returns `{ update(node), destroy() }` |
| `panel.controlled`, `panel.onNodeChange` | Host-owned panel selection |
| `openPanel(id)`, `syncPanel(id)` | Request or synchronize the open node |
| `getPanelInset()`, `on('panelInset')` | Measured desktop inset; zero when closed or on mobile |
| `panel.headerLook(node)` | Title, kind label, glyph and tone of the header |
| `panel.headerIcon(container, node)` | A decorative icon; returns `dispose`, or `null` to use the glyph |
| `panel.headerTones` | Header icon tones (see [Card tones](theming.md#card-tones)) |
| `panel.nodeKey` | Form identity (see below) |
| `panel.fallbackHost` | A same-document element outside the canvas for the mobile fallback |
| `panel.texts.title` | The panel's accessible label |

### Panel rules

- Opening the panel selects the node first and waits for a committed selection. Controlled panel selection stays host-owned.
- An open panel follows selection and closes when its node is removed. A controlled panel keeps requesting changes through its host.
- Composition can hide the panel without discarding its node.
- Layout follows Beehexa's 12-column grid: 4 columns at the default desktop breakpoint, 3 at the large breakpoint, and a native full-window modal dialog on smaller screens.
- When neither a modal nor a popover top layer is available, the panel isolates background focus and reports `PANEL_MODAL_UNAVAILABLE`.
- `fallbackHost` must be connected, outside the canvas and in the same document. You own its theme tokens, clipping and stacking.
- The panel returns to its grid wrapper on desktop or close. Without a suitable surface, ancestor clipping or stacking can still hide it.
- Header mounts are replaced on node updates and disposed on close. The form stays host-owned.

### Detail forms

- Canvas forms are keyed by node ID: switching nodes mounts a new form, so unsaved local state does not move to another node. Updates to the same node reuse its form.
- `panel.nodeKey` chooses another identity; `null` reuses one renderer across nodes. Standalone panels reuse the renderer unless `nodeKey` is supplied.
- `mount` receives `{ close() }` as its third argument. It requests closure without clearing selection; a controlled panel sends the request to its host.
- A `close` kept by a replaced or destroyed form does nothing. Requests made during mount are delivered after the form is installed.

## Overlays

| API | Use |
| --- | --- |
| `canvas.createOverlayRenderer({ passThrough })` | A host-owned interactive overlay in flow coordinates |
| `createWorkflowOverlayRenderer` | Manages host-rendered overlay lifecycle |
| `createWorkflowControlsOverlay` | Manages placement of custom controls without recreating them |
| `canvas.bindNodeToolbar(ids, factory, options)` | A toolbar overlay that follows one or more nodes |
| `createWorkflowControlOcclusion(scene)` | Decides which control receives a pointer when overlays and controls overlap |

### Overlay rules

- The overlay's placement `zIndex` uses the same logical levels as node and edge `zIndex`. At equal levels the host overlay is above graph elements.
- With `passThrough: true`, set `pointer-events: auto` on your interactive controls; blank space lets input reach the graph. The default leaves the whole overlay interactive.
- Update the overlay's placement when its node moves, and remove it when no longer needed, including after node removal or hiding.
- Visible overlay content is included in full-scene PNG export bounds; hidden content is omitted.

### Control occlusion

| Rule | Detail |
| --- | --- |
| Input | Resolved node levels, plus external hit regions through `setExternalOccluders`, in the same transformed flow coordinates |
| Region kinds | A polygon, a simple closed filled path with a containing bounding box, or an `unresolvedReason` |
| IDs | Use separate IDs for disjoint components. Supply only regions that receive pointer input; for a pass-through overlay, its interactive children |
| Priority | At equal logical levels an overlay wins over a control; an edge must have a higher level |
| Updates | Update the snapshot when geometry, visibility, ownership or stacking changes |
| Canvas | `setControlOccluders` updates built-in controls; `getUnresolvedControlOccluders` lists unresolved entries |

- `createWorkflowStraightEdgeOccluder` creates an exact region for one straight, uniform-width SVG stroke with butt caps.
- For a curved stroke without an exact outline, pass an unresolved entry; the control keeps its previous hit behaviour instead of using a guessed box.
- Path bounds must contain the entire hit outline. Decompose paths with holes or self-intersections into simple filled components.
- Custom CSS transforms and overflow need matching flow-coordinate geometry from the host.
