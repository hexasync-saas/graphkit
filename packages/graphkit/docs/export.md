# Export to PNG

| Reader need | Outcome |
| --- | --- |
| Save or share the whole graph as an image | `canvas.exportPng()` returns a PNG `Blob` of the full graph, independent of the current pan and zoom |
| Export content the browser cannot capture alone | Resolver callbacks let the host supply images, frames, bounds and styles; export fails explicitly instead of producing a wrong image |
| Export without a live canvas | `exportWorkflowPng` renders a graph with a host rasterizer, for example on a server |

## Export the canvas

```ts
import type { WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
const png = await canvas.exportPng({
  scale: 2,
  onReport: report => console.log(report.effectiveScale, report.fontFallback),
});
const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(png), download: 'graph.png' });
link.click();
```

The dock offers the same export as a `workflow.png` download; see [Controls and panels](controls-and-panels.md#dock-actions).

## How export works

```mermaid
sequenceDiagram
  participant H as Host
  participant C as Canvas
  participant F as Offscreen iframe
  participant R as Rasterizer
  H->>C: exportPng(options)
  C->>C: Wait for a pending route frame
  C->>F: Insert a script-free about:blank frame
  C->>F: Clone and measure the rendered scene
  C->>H: Call resolvers (images, bounds, styles)
  H-->>C: Data URLs and bounds
  C->>R: Serialized SVG, width, height
  R-->>C: PNG
  C->>F: Remove the frame
  C-->>H: Blob
```

| Step | Rule |
| --- | --- |
| Routes | If a route frame is pending, export waits for the first route-frame end with no route pending, at most one frame newer than the call, even during continuous zoom. A host that changes a routing input inside every route frame keeps export pending until abort or destroy |
| Capture | The rendered scene is captured without calling renderer updates or changing the live canvas |
| Measurement frame | A script-free, offscreen `about:blank` iframe is inserted into `document.body` and removed on success, failure or cancellation. Document-level mutation observers can see it |
| CSP | The host CSP must allow the local `about:blank` frame and inline styles. Embedded images and fonts must be self-contained data URLs |
| Cancellation | Rejects with `signal.reason` on abort. Destroying the canvas cancels an in-flight export |
| Graph changes | Detected changes during capture reject export |
| Failure | Rejects when a required resource cannot be embedded or the browser cannot produce a PNG |

## Options

| Option | Default | Use |
| --- | --- | --- |
| `scale` | 2 | Output scale; positive and finite |
| `signal` | none | Abort the export |
| `onReport(report)` | none | `{ requestedScale, effectiveScale, fontFallback, labelBoundsVerified, markerImageResampled? }` |
| `rasterize(svg, width, height, signal)` | browser rasterizer | Replace rasterization; runs after bounds are measured |
| `resolveImage` | automatic fetch | Host access to images and CSS backgrounds |
| `resolveImageSnapshot(element, { currentSrc, signal })` | none | A static frame for an HTML image |
| `resolveCanvasSnapshot(element, { signal })` | pixel capture | A static image for an HTML canvas |
| `resolveMediaSnapshot(element, { kind, signal })` | none | An image for a video or iframe |
| `fontCss`, `fontFallback` | automatic embedding | Self-contained font CSS, and whether a fallback was used |
| `resolveNodeExportStyle(id, { signal })` | none | Resting opacity and box shadow of a node |
| `resolveCustomEdgeOpacity(id, { signal })` | inline opacity | Resting opacity of a trace-dimmed custom edge |
| `resolveMarkerDefinitions(ids, context)` | none | Self-contained SVG definitions for explicit marker IDs |
| `resolveGeneratedText(element, { pseudo, content, signal })` | none | Text of `::before` and `::after` with unresolved counters or attributes |
| `resolvePseudoBounds(element, { pseudo, content, ownerBounds, signal })` | none | Bounds of generated content |
| `resolvePseudoTransform(element, { pseudo, computedTransform, signal })` | computed matrix | Exact transform CSS of a pseudo-element |
| `resolveAncestorInkBounds(element, { ownerBounds, tagName, effects, signal })` | none | Bounds of blurred or transformed ancestor effects |
| `resolveTextShadowBounds` | none | Bounds of unbounded HTML text shadows |
| `resolveMarkerBounds(element, { signal })` | none | Bounds of an outside list marker |

## Images and media

| Content | Behaviour |
| --- | --- |
| Images and CSS backgrounds | Fetched automatically when CORS permits. Supply `resolveImage` for host-specific access |
| Responsive `<picture>` | Uses the live browser-selected `currentSrc`. Alternate sources are disabled only in the detached clone |
| Light-DOM CSS images | Embeds CSS `content` image URLs, `image-set()` and `cross-fade()` resources, including alternative text |
| CSP check | Every image must load under the source document's CSP. An unavailable `image-set` candidate can fail capture even if the browser chose another |
| Gradient replacements | Preserved; rasterization can differ by one colour level |
| Video and iframe | `resolveMediaSnapshot` returns an image data URL. A ready, origin-clean video without native controls can otherwise be captured directly |
| Visible renderer content | Custom edge-label and host overlay content participate in capture |

### Static image frames

`resolveImageSnapshot` is an opt-in hook for a host that can supply the actual static frame of an HTML image, including data URLs.

```ts
import type { WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
const frames = new WeakMap<HTMLImageElement, string>();
// Populate frames from the host's own animation state before export.
await canvas.exportPng({ resolveImageSnapshot: element => frames.get(element) });
```

- It runs once per visible image and may run after other async capture work.
- It does not detect animation or read the displayed GIF or APNG frame. The host supplies the frame it intends.
- Return a data URL whose decoded pixel size matches the source, or `undefined` to use the normal resolver.
- The exporter checks the source's intrinsic size. For density-corrected images it checks a single `srcset` candidate to keep both pixel and intrinsic size.
- It uses `createImageBitmap` only to read pixel size. Capture fails if the size cannot be verified.
- Images replaced by CSS `content` use the CSS image path. Source or clone changes during the hook fail capture.

### Canvas elements

- `resolveCanvasSnapshot` returns an attested static data URL for an HTML canvas, or `undefined` to keep pixel capture. The image must match the canvas pixel size.
- The host owns frame selection and may save an image during its draw. The callback may run after other async work and must not assume the initial frame.
- With an isolated culling stage, the element is the staged canvas; associate it with its saved frame.
- Fallback pixels are captured before these callbacks. Changes a callback makes to other live canvas pixels are not rolled back.
- Browsers may discard a WebGL drawing buffer after compositing, so automatic `toDataURL` can return a transparent image. Use the resolver or a host stage that keeps the frame. A transparent 2D canvas is still a valid fallback.

## Fonts

- The exporter tries to embed loaded fonts declared in readable document stylesheets.
- Supply self-contained `fontCss` for fonts from inaccessible stylesheets, shadow roots or runtime `FontFace` objects.
- Report your own fallback with `fontFallback`. Automatic embedding keeps available sources in CSS order and reports a fallback when none remains. If some sources fail but others remain, the selected source is unknown.
- `onReport` receives that value and the effective scale. `null` means font rendering was not verified.

## Node and edge styles

| Case | Behaviour |
| --- | --- |
| Visible node opacity | Preserved, including an inline opacity restored after trace dimming |
| Stylesheet-only opacity under a trace | Can fall back to 1 when the trace masks it or the winning value equals the trace dim value |
| Default card shadow | Dropped, like the selection ring, unless the node `style` sets `box-shadow`, you pass `resolveAncestorInkBounds`, or `resolveNodeExportStyle` returns one |
| Trace-dimmed custom edges | Stylesheet opacity is hidden from computed style; use `resolveCustomEdgeOpacity` |

```ts
import type { WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
const restingStyles = new Map([
  ['node-id', { opacity: 0.4, boxShadow: '30px 0px 0px rgb(255, 0, 0)' }],
]);
const png = await canvas.exportPng({
  resolveNodeExportStyle: (id, { signal }) => {
    signal.throwIfAborted();
    return restingStyles.get(id);
  },
});
```

### Node export style rules

- The callback is synchronous and runs once per visible node wrapper before bounds are measured. Return `undefined` to keep the normal style.
- Supply a finite opacity between 0 and 1 and/or a valid, concrete CSS `box-shadow`. You own their accuracy.
- Do not mutate the live graph, viewport, DOM or styles while resolving. Detected changes, cancellation and invalid values reject export.
- The shadow is applied to the detached scene before ink bounds are measured. Unsupported shadow effects keep the `resolveAncestorInkBounds` or error behaviour.
- Ambiguous node wrappers in a custom stage reject export.
- It does not recover stylesheet values hidden by a trace or selection ring.
- The lower-level `rasterize` hook can also change opacity in the SVG, but it runs after bounds are measured and cannot safely add a shadow outside them.

### Custom edge opacity rules

- `resolveCustomEdgeOpacity` is synchronous and is called only for a dimmed custom edge without a semantic opacity override. Return a number from 0 to 1.
- It must not change the graph. Invalid values and callback errors reject export.
- Without it, the inline-opacity fallback is used, so stylesheet-only opacity may differ from the resting scene during a trace.

## Ink bounds

Export includes visual effects that extend beyond a box only when their bounds can be established.

| Effect | Automatic | Otherwise |
| --- | --- | --- |
| Sharp HTML box shadows | Included | |
| Blurred shadows inside a verified ancestor clip | Included | |
| Other blurred or transformed shadows | | `resolveAncestorInkBounds`, else an error |
| HTML outlines with pixel widths and offsets | Included when transforms and zoom are safe and there are no animations | Other outlines keep the earlier bounds limits |
| One sharp `drop-shadow()` | On an undecorated, empty HTML leaf or loaded image whose content stays in its box, with float32-exact pixel offsets | Other filters keep the earlier limits |
| HTML text shadows | Clip bounds, when the measurement document has no stylesheets or animations and the clip is stable | `resolveTextShadowBounds` for unbounded direct HTML text |
| Ancestor paint around resolved or clipped pseudos | Finite outlines, border-image outsets and sharp outer shadows | `resolveAncestorInkBounds` |
| Inset shadows | Stay within their box | |

### Requirements and limits

- Measurement needs `currentCSSZoom` and, with transforms, CSS Typed OM. The host resolver can supply bounds otherwise.
- Standalone capture without `measureClone` keeps its existing box-shadow limits and requires no measurement stylesheets.
- Images qualify for `drop-shadow()` when overflow clips to the box, or `object-fit` is `fill`, `contain` or `scale-down` with percentage positions within 0–100%. CSS content replacements and other arrangements keep the earlier limits. No measurement stylesheets or animations are allowed.
- Canvas PNG also accepts unchanged internal stylesheets with single class or ID selectors that match only captured descendants, subject to CSS resource and serialization checks. Standalone capture rejects measurement stylesheets or animations for such text.
- The canvas supplies a fixed SVG wrapper; a custom rasterizer that changes it must preserve it.
- A change to the observed source geometry rejects capture. SVG and form-control text are not covered.

### Text shadow resolver

`resolveTextShadowBounds` receives the source element, computed text shadow, projected owner bounds and an abort signal. It is called only for text whose clip cannot be certified, and returns host-attested visible bounds in scene coordinates.

### Ancestor ink resolver

| Rule | Detail |
| --- | --- |
| Return | Finite, positive-size graph-coordinate bounds that contain the complete visible ancestor subtree after its effects |
| `element` | The source ancestor, or `null` for an ancestor created in the export clone |
| `ownerBounds`, `effects` | Immutable projected snapshots |
| Calls | Only for effects that need host resolution; may be async and should honour cancellation |
| Mutation | Must not mutate the source or measurement scene; transient CSSOM or scroll changes cannot all be detected |
| Scene API | `captureWorkflowScene` requires `measureClone` with this resolver |
| Without it | Export reports an error instead of cropping |

## Generated content

| Case | Behaviour |
| --- | --- |
| `::before` and `::after` | Captured where their content can be measured |
| Unresolved counters or attributes | `resolveGeneratedText` returns the complete visible text in the element's counter context. May be async; honour the signal. Missing or failed resolution rejects export |
| Culled export | `element` belongs to the isolated staging document; preserve or rebuild the counter context there |
| Unmeasurable bounds | `resolvePseudoBounds` (see below) |
| Precise transforms | `resolvePseudoTransform` (see below) |
| Fixed or sticky generated boxes, unsupported generated counters, generated boxes on SVG or replaced elements, CSS paint worklets | Explicit error |
| Other pseudo-elements | Not reconstructed |

### Pseudo bounds

- Called for every captured `::before` and `::after` whose owner stays in the detached scene after projection, including an owner later hidden.
- `element` is the source element, `content` is the captured CSS content with images embedded, and `ownerBounds` is the projected owner box in graph coordinates.
- Return finite, positive-size bounds containing every visible pixel, including ink overflow, effects and transforms. You own their accuracy, including clipping and projection.
- The returned boxes are combined with the graph bounds. The callback may be async and should honour cancellation.
- It must not change the source or measurement scene; detected mutations reject export. A retained clone's transient CSSOM or scroll changes cannot all be detected.
- `captureWorkflowScene` requires `measureClone` with this resolver.

### Pseudo transforms

- Return the exact transform CSS when the authored transform needs more precision than the computed matrix, or `undefined` to keep the default.
- Verify the effective cascade, variables and animation state; matrix equality alone cannot prove precision.
- The clone checks that the returned CSS produces the captured computed transform before and after projection, and rejects a mismatch.
- May be async; must honour cancellation and must not mutate the scene. `captureWorkflowScene` requires `measureClone`.
- A proven ancestor clip or `resolvePseudoBounds` is still needed for bounds.

### Counters

Without a resolver, a limited counter subset resolves automatically. This is not complete CSS counter support.

| Case | Supported when |
| --- | --- |
| `counter(list-item)` in `::before` or `::after` | Standalone `captureWorkflowScene`, with an explicit numeric reset and explicit increments on every encountered list item |
| `counters()` | Every referenced scope meets that condition |
| With `prepareClone` or `prepareMeasuredClone` | The detached clone keeps the captured list-counter context |
| In a shadow root | The scene resets every referenced counter; decimal output only. `counters()` also needs a simple directly mounted shadow scene with no possible outer counter context |
| Not supported | Implicit or reversed list counters; host `fontCss` or clone stylesheets (use the resolver); slots, custom elements and other complex contexts |

### List markers

- For an outside list marker, provide `resolveMarkerBounds(element, { signal })`. Return finite, positive-size bounds in graph coordinates that enclose every visible marker pixel after transforms and clipping.
- You own accuracy, including font and layout changes. It may return a promise and should honour the signal.
- Export rejects when the callback is missing or returns invalid bounds. Native marker rendering and ancestor clipping are kept.
- Static linear, radial and conic gradient list images, including repeating gradients, are kept as browser-rendered markers. Unresolved resource or dynamic functions fail explicitly.

## Form controls

| Control | Behaviour |
| --- | --- |
| Text, selection and checked values | Recorded in the snapshot |
| Passwords | Masked before serialization |
| Populated file inputs, native indeterminate checkboxes | Error: their state cannot be reproduced reliably |
| Indeterminate checkbox with `appearance: none` | Captured from computed CSS when the clone has no embedded stylesheet, host font CSS or clone projection callback |
| Single-line `select` with no selection (`appearance: auto` or `none`) | The clone uses a hidden blank option so the first item is not selected. Font-only stylesheets are supported; other selector stylesheets, uninspectable rules or other appearances report an error. The live control is not changed |

Native controls can paint differently inside an SVG image even when values match. For a control you know uses unmodified browser borders and backgrounds, restore them in the exported SVG with `rasterize`:

- `rasterize` runs after bounds are measured, so your change must not alter size, ink bounds, other styles, resources or the intended look.
- Do not use it on controls with your own borders or backgrounds.

```ts
import { createBrowserPngRasterizer, type WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
const rasterizePng = createBrowserPngRasterizer(document);
await canvas.exportPng({
  rasterize: (svg, width, height, signal) => {
    signal?.throwIfAborted();
    const xml = new DOMParser().parseFromString(svg, 'image/svg+xml');
    const controls = xml.querySelectorAll<HTMLInputElement>('[data-native-form-example]');
    if (controls.length !== 1) throw new Error('Expected one export control.');
    const control = controls[0]!;
    for (const name of Array.from(control.style)) {
      if (name.startsWith('background') || name.startsWith('border')) control.style.removeProperty(name);
    }
    return rasterizePng(new XMLSerializer().serializeToString(xml), width, height, signal);
  },
});
```

The example targets one host-marked input and does not check whether it meets the contract. In the Chromium fixture, it matches the input's pixels in connected and certified culling-stage captures. Other controls, themes, CSS and engines need your own verification.

## Scrolling content

| Case | Behaviour |
| --- | --- |
| Nonzero scroll offsets in measured scrollboxes with hidden overflow and isolated stacking | Kept, when original and copy layouts match and contents pass the static-flow checks |
| `auto` or `scroll` overflow | Supported on either axis when both original and copy have `scrollbar-width:none`. The copy uses hidden overflow and keeps both offsets |
| Direct sticky children | Placed at their captured positions when surrounding content has no independent stacking contexts and offsets are exact integer CSS pixels |
| Root scroll, visible scrollbars, unsupported positioned or sticky descendants, direct text in a scroller, selector-dependent clone styles | Error |

The original scroll position never changes.

## Shadow DOM content

PNG capture can flatten simple open shadow renderers.

| Supported | Detail |
| --- | --- |
| Static HTML text | With computed styles, nested open shadow roots, default and named slots, and fallback content |
| Loaded HTML images | Must be decoded. An unloaded image with `display:none` is omitted |
| Hidden unloaded images | An unloaded `visibility:hidden` image with a measurable box and no generated content is kept when source and projected geometry match; its resource is omitted, and visibility, resource or geometry changes reject |
| Static SVG shapes | Clipped geometric shapes and self-contained linear or radial gradients, including acyclic local `href` and `xlink:href` inheritance |
| SVG `<use>` | Acyclic use of compatible static shapes in the captured scene, and simple static shape definitions outside it, within the same source root |
| Gradients | IDs are scoped to their source tree and rewritten. Supported external gradient chains in that tree are cloned in |
| CSS image replacements | On leaf HTML elements, when shadow geometry and ink checks pass. Standalone capture without projection callbacks also supports suppressed descendants |

| Requirement | Detail |
| --- | --- |
| Measurement | An isolated measurement document, scene scale 1, and system fonts with no loaded or uncertain web fonts |
| Geometry | Matching source and projected element rectangles and text fragments, and a verified clip around each text run. The clip counts towards export bounds because glyph ink can extend past a text box |
| External `<use>` | Inspectable stylesheets and no author rule selecting the definition or its descendants; inline styles must also be supported |
| Custom nodes | Open shadow content inside a host-certified custom node is captured only through its serializer and an isolated culling stage, which must keep the rendered content and pass the geometry, resource and revision checks. Live fallback and open shadow outside certified custom nodes reject |

These inputs cause an explicit error:

| Area | Refused input |
| --- | --- |
| Text and fonts | Unmeasured text or box ink effects, custom `fontCss`, shadow fonts |
| Shadow DOM | Nested slots, generated content; form and media controls and list elements in an open shadow renderer |
| SVG references | References outside the captured scene or source root, cyclic `<use>`, incompatible inherited `use` paint, cyclic gradient inheritance, duplicate IDs, unsupported SVG elements |
| Projection and styles | A projection that makes a hidden image visible; scene or projection stylesheets that would weaken style isolation |

Unsupported without an error: replacements with descendants plus projection callbacks, and fragment image references. Closed shadow roots are inaccessible and cannot be captured.

## SVG definitions

| Case | Behaviour |
| --- | --- |
| Local paint, clip, filter, mask, marker and `<use>` definitions outside the scene | Copied with supported same-tree dependencies |
| Missing, ambiguous, cyclic, external or unsafe references | Fail explicitly |
| Shared shape, group and symbol definitions with different inherited paints | Kept declaratively when accessible stylesheets can be checked and no rule affects the definitions, including typical canvas and Beehexa token styles |
| Unsupported selectors, inaccessible or pending stylesheets, host `fontCss`, variable or paint-server dependencies, animated definitions | Can need a fallback or fail explicitly |
| Other inherited-paint cases | May be rejected to avoid changing their look |

- Stylesheet and definition changes during capture are checked before serialization.
- A custom culling stage must keep referenced definitions in its own tree, rebuild the rendered scene, and let image selection and decoding settle before capture. See [Large graphs](large-graphs.md#export-with-culling).

## Export without a canvas

`exportWorkflowPng(graph, options)` exports a provided scene with a host rasterizer (`createBrowserPngRasterizer(document)` in a browser).

| Topic | Rule |
| --- | --- |
| Labels without `sceneSvg` | Labels can extend past node rectangles. Supply glyph bounds in each node's `labelBounds`, or `measureNodeLabel(node, { theme, signal })`; returned bounds are included in the image |
| `labelBoundsVerified` | `true` only when every non-empty fallback label has host bounds; `false` when any is unknown; `null` for a supplied scene. Unknown bounds keep the earlier behaviour and may clip long labels; no text-width estimate is assumed |
| `sceneSvgFactory` | For resolution-dependent resources. Receives the attempted pixel size, effective `scaleX` and `scaleY` and the signal; returns the scene SVG string or `{ svg, markerImageResampled }`. Wins over `sceneSvg` and is called again if canvas capacity needs a smaller attempt. `onReport` includes `markerImageResampled` for the successful attempt |
| SVG list markers | `captureWorkflowSceneWithScaleFactory` captures static, self-contained SVG list markers with explicit positive integer sizes (base64 or percent-encoded UTF-8 data URLs), rasterized at a density that keeps their CSS size under the output scales and unchanged 2D ancestor transforms, including `translate`, `rotate` and `scale`. `markerImageResampled` reports when antialiasing may change. Unsupported SVG ancestor viewports, 3D transforms and SVG content fail. `captureWorkflowScene` keeps its earlier behaviour and reports unsupported SVG markers |
| Empty graph | Rejected: there is nothing to export |
