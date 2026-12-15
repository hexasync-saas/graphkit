# Export to PNG

Let users save the whole graph as a PNG image, from the dock button or from your own code.

| Item | Detail |
| --- | --- |
| Use it when | A user wants to share, print or attach the graph as an image |
| Entry point | `canvas.exportPng(options)` returns a PNG `Blob` |
| Without a live canvas | `exportWorkflowPng(graph, options)`, for example in a worker or test |
| Bounded context | [Export](concepts.md#bounded-contexts) |
| FSD layer | features |
| Related | [Controls and panels](controls-and-panels.md), [Large graphs](large-graphs.md), [Custom renderers](renderers.md) |

The image always contains the full graph. The current pan and zoom do not change it.

## Guides

### Let users download from the dock

**Before you start:** you have a canvas from the [tutorial](tutorial.md).

The dock shows an export button by default. A click downloads `workflow.png`. You only configure it when you want a different scale or your own save action.

1. Set the image scale in `viewerActions.exportOptions`.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     viewerActions: { exportOptions: { scale: 3 } },
   });
   ```

2. Optional: replace the download with your own action, such as an upload.

   ```ts
   // main.ts
   const canvas = createWorkflowCanvas(host, graph, {
     viewerActions: {
       onExport: async (png) => {
         await fetch('/api/diagrams', { method: 'POST', body: png });
       },
     },
   });
   ```

3. Optional: hide the button with `viewerActions: { exportButton: false }`.

**Result:** the dock button saves `workflow.png`, or calls your `onExport` with the PNG `Blob`.

### Download the graph from your own button

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Call `exportPng` with the scale you need. A scale of 2 gives a sharp image on high-density screens.

   ```ts
   // export-button.ts
   const png = await canvas.exportPng({ scale: 2 });
   ```

2. Save the `Blob` as a file.

   ```ts
   // export-button.ts
   const link = document.createElement('a');
   link.href = URL.createObjectURL(png);
   link.download = 'graph.png';
   link.click();
   setTimeout(() => URL.revokeObjectURL(link.href), 0);
   ```

**Result:** the browser downloads `graph.png` with the whole graph.

### Cancel a slow export

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Create an `AbortController` and pass its signal.

   ```ts
   // export-button.ts
   const controller = new AbortController();
   const pending = canvas.exportPng({ signal: controller.signal });
   ```

2. Abort when the user cancels. The promise rejects with `signal.reason`.

   ```ts
   // export-button.ts
   cancelButton.onclick = () => controller.abort();
   ```

**Result:** the export stops and no file is produced. Destroying the canvas also cancels an export in progress.

### Check the quality of an export

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Pass `onReport` to receive the export report.

   ```ts
   // export-button.ts
   const png = await canvas.exportPng({
     scale: 4,
     onReport: (report) => {
       if (report.effectiveScale < report.requestedScale) {
         console.warn('The image was exported at a lower scale.');
       }
       if (report.fontFallback) {
         console.warn('A fallback font was used.');
       }
     },
   });
   ```

**Result:** you know when the browser reduced the scale or a font could not be embedded. See the [export report](#export-report) for every field.

### Export a graph without a live canvas

Use this in a worker, a test, or a page that never shows the canvas.

1. Create a rasterizer for the current document.

   ```ts
   // export-offscreen.ts
   import {
     createBrowserPngRasterizer,
     exportWorkflowPng,
   } from '@beehexa/graphkit';

   const rasterize = createBrowserPngRasterizer(document);
   ```

2. Describe the scene: node boxes, edge paths and theme colours.

   ```ts
   // export-offscreen.ts
   const scene = {
     nodes: [{ id: 'a', label: 'Start', x: 0, y: 0, width: 160, height: 56 }],
     edges: [],
     theme: {
       background: '#ffffff',
       nodeFill: '#ffffff',
       nodeBorder: '#d0d0d0',
       nodeText: '#1a1a1a',
       edge: '#8a8a8a',
       font: '14px system-ui',
     },
   };
   ```

3. Export the scene.

   ```ts
   // export-offscreen.ts
   const png = await exportWorkflowPng(scene, { rasterize, scale: 2 });
   ```

**Result:** a PNG `Blob` of the scene. Supply `labelBounds` or `measureNodeLabel` when long labels must not be clipped.

### Export content the browser cannot capture alone

Some content cannot be read back by the browser, such as cross-origin images, a WebGL canvas or a video frame. Give the exporter that content through a resolver.

1. Pick the resolver for your content from the [resolver table](#resolvers).
2. Return a data URL or bounds from it.

   ```ts
   // export-button.ts
   const frames = new WeakMap<HTMLCanvasElement, string>();

   const png = await canvas.exportPng({
     resolveCanvasSnapshot: (element) => frames.get(element),
   });
   ```

**Result:** the image contains your content. When a resolver is missing for content that needs one, export fails with an error instead of producing a wrong image.

## How it works

```mermaid
sequenceDiagram
  participant App as Your app
  participant Canvas as Canvas
  participant Frame as Offscreen frame
  participant Raster as Rasterizer
  App->>Canvas: exportPng(options)
  Canvas->>Canvas: Wait for pending edge routes
  Canvas->>Frame: Copy and measure the scene
  Canvas->>App: Call resolvers you supplied
  App-->>Canvas: Images and bounds
  Canvas->>Raster: SVG, width, height
  Raster-->>Canvas: PNG
  Canvas->>Frame: Remove the frame
  Canvas-->>App: Blob
```

The canvas copies the scene into a hidden, script-free `about:blank` frame and measures it there. Your live canvas is never changed.

The copy becomes one SVG image, which the rasterizer turns into a PNG. If the graph changes during the export, the export fails so the image never mixes two states.

## Reference

### Export options

| Option | Type | Default | Description |
| --- | --- | --- | --- |
| `scale` | `number` | `2` | Pixel scale of the image. Must be positive and finite |
| `signal` | `AbortSignal` | none | Cancels the export |
| `onReport` | `(report) => void` | none | Receives the [export report](#export-report) |
| `rasterize` | `(svg, width, height, signal) => Promise<Blob>` | browser rasterizer | Replaces SVG-to-PNG conversion |
| `fontCss` | `string` | automatic | Self-contained `@font-face` CSS for fonts the exporter cannot read |
| `fontFallback` | `boolean` | automatic | Tells the report whether your `fontCss` used a fallback |

### Export report

| Field | Type | Meaning |
| --- | --- | --- |
| `requestedScale` | `number` | The `scale` you asked for |
| `effectiveScale` | `number` | The scale used; lower when the browser cannot draw a canvas that large |
| `fontFallback` | `boolean \| null` | `true` when a fallback font was used, `null` when not verified |
| `labelBoundsVerified` | `boolean \| null` | `exportWorkflowPng` only: `true` when every label has measured bounds |
| `markerImageResampled` | `boolean` | Present when list marker images were redrawn at a new density |

### Resolvers

Pass a resolver only for content that needs it. Each resolver receives an `AbortSignal` and must not change the page.

| Content | Resolver | Return |
| --- | --- | --- |
| Images the browser cannot fetch | `resolveImage` | A data URL |
| One frame of an animated image | `resolveImageSnapshot(element, { currentSrc, signal })` | A data URL of the same pixel size |
| An HTML canvas, such as WebGL | `resolveCanvasSnapshot(element, { signal })` | A data URL of the same pixel size |
| A video or iframe | `resolveMediaSnapshot(element, { kind, signal })` | A data URL |
| Node opacity or shadow hidden by a trace | `resolveNodeExportStyle(id, { signal })` | `{ opacity?, boxShadow? }` |
| Custom edge opacity hidden by a trace | `resolveCustomEdgeOpacity(id, { signal })` | A number from 0 to 1 |
| SVG markers defined outside the scene | `resolveMarkerDefinitions(ids, context)` | Self-contained SVG definitions |
| `::before` or `::after` text with counters | `resolveGeneratedText(element, { pseudo, content, signal })` | The visible text |
| Bounds of `::before` or `::after` content | `resolvePseudoBounds(element, { pseudo, content, ownerBounds, signal })` | Bounds in graph coordinates |
| Exact transform of a pseudo-element | `resolvePseudoTransform(element, { pseudo, computedTransform, signal })` | Transform CSS |
| Blurred or transformed effects around a node | `resolveAncestorInkBounds(element, { ownerBounds, tagName, effects, signal })` | Bounds in graph coordinates |
| Text shadows that leave their box | `resolveTextShadowBounds` | Bounds in graph coordinates |
| Outside list markers | `resolveMarkerBounds(element, { signal })` | Bounds in graph coordinates |

### Dock export settings

These are fields of `viewerActions` in the canvas options.

| Field | Type | Default | Description |
| --- | --- | --- | --- |
| `exportButton` | `boolean` | `true` | Shows the export button in the dock |
| `exportOptions` | Export options | `{}` | Options used by the dock button |
| `onExport` | `(png: Blob) => void \| Promise<void>` | download `workflow.png` | Replaces the download |
| `onExportReport` | `(report) => void` | none | Receives the [export report](#export-report) of dock exports |

## Limits and errors

Export fails with an error rather than produce an image that differs from the screen.

### General

| Condition | Result | What to do |
| --- | --- | --- |
| The graph changes during export | Rejects | Export again after the change |
| The signal is aborted, or the canvas is destroyed | Rejects with `signal.reason` | Nothing; this is a cancellation |
| An image or font cannot be embedded | Rejects | Supply `resolveImage` or `fontCss` |
| The browser cannot draw a canvas that large | Exports at a lower scale | Read `effectiveScale` in the report |
| The browser cannot draw even the smallest attempt | Rejects with `PngCanvasCapacityError` | Lower `scale` |
| The graph is empty | Rejects | Nothing to export |
| Your Content Security Policy blocks `about:blank` frames or inline styles | Rejects | Allow both for the page |

### Content inside nodes

| Content | Result | What to do |
| --- | --- | --- |
| Password fields | Masked in the image | Nothing |
| A file input with a selected file, or a native indeterminate checkbox | Rejects | Hide it before export |
| A WebGL canvas | Can be transparent | Supply `resolveCanvasSnapshot` |
| A video or iframe | Rejects unless capturable | Supply `resolveMediaSnapshot` |
| A blurred or transformed shadow without known bounds | Rejects | Supply `resolveAncestorInkBounds` |
| `::before` or `::after` with counters or `attr()` | Rejects | Supply `resolveGeneratedText` |
| An outside list marker | Rejects | Supply `resolveMarkerBounds` |
| A scroll container with a visible scrollbar | Rejects | Set `scrollbar-width: none` |
| A closed shadow root | Not captured | Use an open shadow root |
| A nested slot or generated content inside a shadow root | Rejects | Flatten the custom element |
| A cyclic or external SVG reference | Rejects | Keep SVG definitions inside the scene |

## Related

- [Controls and panels](controls-and-panels.md): the dock that holds the export button.
- [Large graphs](large-graphs.md): export when only visible nodes are rendered.
- [Custom renderers](renderers.md): make custom node content exportable.
