# Rendering and the default look

| Reader need | Outcome |
| --- | --- |
| Show a graph that looks finished without writing CSS | The canvas draws nodes as cards and edges as routed lines in the beehexa.design look, in light, dark and high contrast |
| Adjust how one node or edge looks | Per-node and per-edge fields change the card, label, marker, stacking and DOM attributes without a custom renderer |

To replace a node or edge drawing entirely, see [Custom renderers](renderers.md). To recolour the look, see [Theming and tones](theming.md).

## Draw a graph

```ts
import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas } from '@beehexa/graphkit';

const host = document.querySelector<HTMLElement>('#graph')!;
host.style.height = '480px'; // the container needs an explicit height

const canvas = createWorkflowCanvas(host, {
  nodes: [
    { id: 'receive', label: 'Receive order', cardLook: { kindLabel: 'Trigger' }, position: { x: 0, y: 0 } },
    { id: 'ship', label: 'Ship order', cardLook: { kindLabel: 'Action', tone: 'green' }, position: { x: 320, y: 0 } },
  ],
  edges: [{ id: 'receive-ship', source: 'receive', target: 'ship', label: 'paid' }],
});
canvas.fitView();
```

- Import `@beehexa/graphkit/theme.css` once. It loads the Beehexa design tokens that every default reads.
- Give the container an explicit height. The canvas fills its container.
- Call `canvas.destroy()` when the host unmounts. It is idempotent.

## Default look

With no styling option, the canvas draws the [beehexa.design](https://beehexa.design) look.

| Part | Default look | Override |
| --- | --- | --- |
| Control dock | One raised surface of 32 px icon buttons. Each icon's label is its accessible name and its tooltip | `--graphkit-dock-*` variables, `dockIcons` (see [Controls and panels](controls-and-panels.md#dock-icons)) |
| Node and card | Surface colour, card border, card radius, raised shadow at rest and overlay shadow on hover | `--graphkit-node-stroke`, `--graphkit-node-shadow`, `--graphkit-node-shadow-hover` |
| Card icon | An info tile with a box icon on a card that sets no icon and no tone | `cardLook.icon` (`''` draws no tile), `--graphkit-card-tile-bg`, `--graphkit-card-tile-fg`, `--graphkit-card-icon-size` |
| Group toggle | Chevron icon button (down when expanded, right when collapsed) | `--graphkit-group-toggle-bg`, `--graphkit-group-toggle-fg`, `--graphkit-group-toggle-hover`, `--graphkit-group-toggle-radius`, `--graphkit-group-toggle-icon-size` |
| Edge and arrowhead | Brand blue (`--bh-color-border-info`) | `--graphkit-edge`, edge `style` |
| Edge label | Pill (radius half the height) in the small label font | `labelBgPadding`, `labelBgBorderRadius`, `--graphkit-label-font` |

- Light and dark follow the design tokens: `data-theme` or the system colour scheme.
- High contrast uses the `--graphkit-contrast-*` roles. See [Theming and tones](theming.md#high-contrast).
- Every part reads a `--graphkit-*` variable before its token, and every rule is a zero-specificity `:where()` rule. Host CSS always wins.
- `theme.css` lists the variables. `MIGRATION.md` in the package lists how to restore each earlier default (section "Default look").

## Built-in cards

A node with `cardLook` is drawn as a rich card. An explicitly registered node renderer takes precedence over the card.

| `cardLook` field | Type | Effect |
| --- | --- | --- |
| `title` | `string` | Card title; defaults to the node `label` |
| `groupName` | `string` | Overrides the title in a group's expand or collapse accessible name |
| `subtitle`, `caption` | `string` | Secondary text lines |
| `kindLabel` | `string` | The kind line under the title, for example `Trigger` |
| `icon` | `string` | Short decorative text or glyph beside the title. Without it the default look draws its built-in icon; `''` draws no tile |
| `tone` | `string` | Icon badge tone. See [Tones](theming.md#tones). Unknown or unsafe names use neutral roles |
| `sizing` | `'content'` | Lets an ordinary card grow with its content (see below) |
| `logos` | `{ src, alt, role?, fallback? }[]` | Logo images; `fallback` is drawn when an image cannot load (the `alt` text by default) |
| `indicators` | `{ label, icon? }[]` | Small indicator icons |
| `execution` | `{ state, label, icon? }` | Execution state cue (see below) |
| `ariaLabel`, `a11yNodeId` | `string` | Accessible name and an accessibility identifier independent of the node ID |

### Content sizing

- `cardLook.sizing: 'content'` lets an ordinary card without an explicit node `width` grow between the Beehexa card width and twice that width.
- Stadium cards without an explicit width use their native intrinsic size and bounds. Diamond and ellipse cards ignore content sizing.
- Explicit host widths take precedence.
- The canvas observer measures changes in rendered size. Verify measurement, routing and export with your own fonts and custom content.

### Card icons

`cardIconRenderer` mounts your own decorative icons into built-in cards.

| Item | Contract |
| --- | --- |
| Factory input | A decorative container and `{ role, node, compact, glyph?, indicatorIndex? }`; `role` is `main`, `execution` or `indicator` |
| Return | `{ update, dispose }`, or `null` to keep the text glyph |
| Instances | Main and execution icons have separate full and overview instances |
| Accessibility | Containers are hidden from assistive technology; the card's accessible label carries the text |
| Styling | Inherit theme colours; clean up framework content in `dispose` |

The standalone card renderer offers the same facility as `renderIcon`. The playground's presentation page shows an SVG example.

### Execution states

- Execution states on built-in cards use the Beehexa workflow state roles for fill, outline and text.
- `reached` and `unfinished` keep the normal fill.
- `unfinished` and `branchNotTaken` add a dashed outline. Selection and keyboard focus keep separate cues.
- SVG outlines use the Beehexa dash patterns. Rectangular CSS borders use the browser's dashed-border rendering.

### Subroutine bands

- Subroutine nodes draw their bands and divider lines from the same outline geometry as routing.
- Bands use the card tone background when supplied, otherwise the neutral diagram tile role.
- The outline and dividers use the node border role.

### Content overflow

`onNodeContentOverflow` reports, for every rendered built-in card, whether its content fits the rendered outline.

| Result | Meaning |
| --- | --- |
| `fits` | Content fits |
| `overflow` | Content is clipped or ellipsized |
| `unresolved` | The canvas could not measure it |

- The callback is advisory. The host owns any resize or layout decision.
- Measurement is conservative for line boxes and assumes no CSS transform beyond the canvas viewport.

## Node presentation fields

| Node field | Effect |
| --- | --- |
| `style` | Host CSS on the node wrapper; geometry-affecting properties remain the host's responsibility |
| `shape` | Built-in node shape |
| `zIndex` | Stacking level (see [Stacking](#stacking)) |
| `initialWidth`, `initialHeight` | Size for layout and routing before the first browser measurement (see [Measurement](#measurement)) |
| `ariaRole` | Wrapper role; default `option` |
| `ariaLabel` | Accessible name; `null` removes the generated `aria-label` (see [Accessibility](accessibility.md#accessible-names)) |
| `domAttributes` | Extra wrapper attributes and DOM listeners (see below) |

### DOM attributes and listeners

Node `domAttributes` adds wrapper attributes and `onEventName` listener functions. Edge `domAttributes` applies to the SVG group that holds the path, hit path, custom renderer, label and reconnect controls. `defaultEdgeOptions` can supply edge `domAttributes` too.

| Rule | Detail |
| --- | --- |
| Reserved attributes | `id`, `style`, `class`, `draggable`, `role`, `tabindex`, `aria-label`, `aria-selected`, `aria-disabled`, `aria-describedby`, the canvas node, preview and trace data attributes, and `data-workflow-*`. Use the matching canvas option instead |
| Reserved node events | Click, double-click, context menu, mouse enter, move and leave, keydown and focus |
| Reserved edge events | The same as nodes except focus, plus canvas-owned edge identifiers |
| Listener values | Functions and arrays of functions, including `Capture`, `Once` and `Passive` suffixes. Reserved events stay reserved with any suffix |
| Event names | `onEventName` uses the lowercase native name. `on:CustomEvent` keeps an exact custom event name |
| Invalid input | Unsupported names and string event handlers throw |
| Trace | A trace temporarily replaces a node's host `aria-description` and restores it afterwards. An edge group's host `aria-description` stays independent of trace descriptions on its children |
| Accessible name | An edge's host `domAttributes['aria-labelledby']` is also applied to its focusable hit target |
| Persistence | Listener functions are runtime values and cannot be saved as JSON graph data |

These types cover native attribute values and event functions. They do not implement the complete Vue `HTMLAttributes` or `SVGAttributes` contracts. Host overlays outside the edge group are independent.

## Edge presentation fields

| Edge field | Type | Effect |
| --- | --- | --- |
| `label` | `string` | Label text |
| `labelType` | `string` | A registered edge-label renderer (see [Custom renderers](renderers.md#edge-labels)) |
| `labelShowBg` | `boolean` | Show the label background; default `true` |
| `labelBgPadding` | `[number, number]` | Background padding; default look `[8, 2]` |
| `labelBgBorderRadius` | `number` | Background radius; without one the default look draws a pill |
| `labelStyle`, `labelBgStyle` | style record | CSS on the label and its background |
| `markerStart`, `markerEnd` | descriptor, ID string or `null` | Arrowheads (see below) |
| `tone` | `string` | Stroke tone (see [Tones](theming.md#tones)) |
| `variant` | `'default'`, `'failure'` | Failure edges get a failure cue |
| `animated` | `boolean` | Animated stroke; the dock offers pause and resume |
| `style` | style record | CSS on the edge path; semantic interaction states keep precedence |
| `hidden` | `boolean` | Hide the edge |

`defaultEdgeOptions` (and `setDefaultEdgeOptions`) supplies these as defaults. Stored host edges are never rewritten. An explicit edge value overrides the default.

### Edge labels

- Built-in edge labels show a background by default. Set `labelShowBg: false` on an edge or in `defaultEdgeOptions` to hide it.
- Empty labels draw no background.
- Label backgrounds follow text-size changes through one shared `ResizeObserver`.
- Without `ResizeObserver`, ancestor attribute changes and font loading trigger remeasurement. After other stylesheet changes, call `canvas.refreshEdgeLabelMeasurements(ids?)`. Only the requested labels are remeasured.

### Edge markers

| Marker descriptor field | Default |
| --- | --- |
| `type` | `'arrow'` or `'arrowclosed'` (required) |
| `width`, `height` | 12.5 |
| `strokeWidth` | 1 |
| `markerUnits` | `'strokeWidth'` |
| `orient` | `'auto-start-reverse'` |
| `color` | The edge's semantic colour when empty |

- Zero dimensions or stroke width are accepted. Negative values are rejected.
- Omitted descriptors keep the default presentation's markers.
- A string refers to a host-owned SVG marker ID.
- `defaultMarkerColor` (and `setDefaultMarkerColor`) colours ordinary markers; semantic highlights keep their own colours.

## Stacking

| Option | Values | Effect |
| --- | --- | --- |
| Node and edge `zIndex` | number | Logical stacking level |
| `zIndexMode` | `basic` (default), `auto`, `manual` | Hierarchy and selection elevation rules |
| `elevateNodesOnSelect`, `elevateEdgesOnSelect` | boolean | Selection elevation outside `manual` mode |

- Built-in group and resize controls sit in a scene overlay. They identify their node with `data-workflow-control-owner`.
- Do not rely on controls being descendants of a node element.

## Measurement

| Situation | Behaviour |
| --- | --- |
| Before the first browser measurement | `initialWidth` and `initialHeight` size the node for layout and routing. Explicit `width`, `height` and host CSS dimensions take precedence |
| After the node and its handles are measured | The initial CSS dimensions are released and the rendered size is measured again. The initial values stay in graph data |
| Hidden or unmeasurable nodes | Keep the initial dimensions until measurement succeeds |
| `ResizeObserver` unavailable, culling disabled | Completed or failed font loads schedule a node remeasurement and refresh built-in shape padding |
| `ResizeObserver` unavailable, `onlyRenderVisibleElements` enabled | The font fallback is not installed, because re-rendering can resume host-owned culled content. Call `updateNodeInternals` after font or style changes |
| Other stylesheet changes without `ResizeObserver` | Need host notification in either mode |

Call `canvas.updateNodeInternals(id)` when host geometry changes. See [Edge routing](routing.md#measured-node-geometry) for routing measurements.

## Edge hover card and edge reveal

| Helper | What it does |
| --- | --- |
| `attachWorkflowEdgeHoverCard(viewport, contentOf, { className })` | Shows a decorative card next to the pointer for the edge under it, with the host's `title`, optional `category` and `detail` |
| `createWorkflowEdgeReveal(viewport)` | Keeps the edges given to `setEdges` hidden until a node at either end is hovered, focused or selected (`setSelected`) |

- `theme.css` styles `.graphkit-edge-hover-card` through `--graphkit-hover-card-bg`, `--graphkit-hover-card-fg`, `--graphkit-hover-card-muted`, `--graphkit-hover-card-border` and `--graphkit-hover-card-shadow`. Pass `className` to use your own class.
- The edge reveal uses a generated stylesheet scoped to the viewport, so a hover never re-renders the canvas.

## Edge cases

- Edges whose endpoints are missing stay in the graph and emit a diagnostic. They appear when their endpoints exist. See [Graph data](graph-data.md#validation).
- A custom node renderer owns its handles and its presentation; the fields above apply to built-in drawing.
