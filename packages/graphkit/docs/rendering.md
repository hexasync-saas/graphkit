# Rendering and the default look

Show nodes as finished cards and edges as routed lines without writing CSS, and change how one node or edge looks through its own fields.

| Item | Detail |
| --- | --- |
| Use it when | You want the default look, or need to change one node or edge without a custom renderer |
| Entry point | Node `cardLook`, and the presentation fields of nodes and edges |
| Stylesheet | `@beehexa/graphkit/theme.css`, imported once |
| Bounded context | [Presentation](concepts.md#bounded-contexts) |
| FSD layer | entities |
| Related | [Theming](theming.md), [Custom renderers](renderers.md), [Accessibility](accessibility.md), [Graph data](graph-data.md) |

With no styling option, the canvas draws the Beehexa design look in light, dark and high contrast. To replace a drawing entirely, see [Custom renderers](renderers.md). To recolour it, see [Theming](theming.md).

## Guides

### Show a node as a rich card

**Before you start:** you have a `canvas` and a `graph` from the [tutorial](tutorial.md).

1. Describe the [card](concepts.md#glossary) in the node's `cardLook`.

   ```ts
   // cards.ts
   const nodes = graph.nodes.map((node) =>
     node.id === 'start'
       ? {
           ...node,
           cardLook: {
             title: 'Receive order',
             kindLabel: 'Trigger',
             subtitle: 'Every new order',
             tone: 'blue',
             indicators: [{ label: 'Scheduled', icon: '⏱' }],
           },
         }
       : node,
   );
   ```

2. Give the canvas the new graph.

   ```ts
   // cards.ts
   canvas.setGraph({ ...graph, nodes });
   ```

**Result:** the Start node shows a titled card with a kind line, a subtitle, a blue icon badge and an indicator. See [Built-in cards](#built-in-cards) for every field.

### Let a card grow with its content

**Before you start:** you have a `canvas` and a `graph` from the [tutorial](tutorial.md).

1. Set `cardLook.sizing` to `'content'` and leave the node `width` unset.

   ```ts
   // cards.ts
   const nodes = graph.nodes.map((node) => ({
     ...node,
     cardLook: { ...node.cardLook, sizing: 'content' as const },
   }));
   canvas.setGraph({ ...graph, nodes });
   ```

**Result:** a card with a long title grows up to twice the standard card width. Check measurement, routing and export with your own fonts.

### Show an execution state on a card

**Before you start:** you have a `canvas` and a `graph` from the [tutorial](tutorial.md).

1. Set `cardLook.execution` with a state and a label.

   ```ts
   // run-state.ts
   const nodes = graph.nodes.map((node) =>
     node.id === 'finish'
       ? {
           ...node,
           cardLook: {
             ...node.cardLook,
             execution: { state: 'unfinished' as const, label: 'Waiting' },
           },
         }
       : node,
   );
   canvas.setGraph({ ...graph, nodes });
   ```

**Result:** the Finish card shows "Waiting" with a dashed outline. See [Execution states](#execution-states).

### Draw your own icons in cards

**Before you start:** you have the `host` and the `graph` from the [tutorial](tutorial.md).

1. Write an icon factory. Return `null` to keep the text glyph.

   ```ts
   // card-icons.ts
   import type { WorkflowNodeCardIconFactory } from '@beehexa/graphkit';

   export const cardIcon: WorkflowNodeCardIconFactory = (container, context) => {
     if (context.role !== 'main') return null;
     const icon = document.createElement('span');
     icon.textContent = context.glyph ?? '◆';
     container.append(icon);
     return {
       update: (next) => {
         icon.textContent = next.glyph ?? '◆';
       },
       dispose: () => icon.remove(),
     };
   };
   ```

2. Pass it as `cardIconRenderer` when you create the canvas.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';
   import { cardIcon } from './card-icons';

   const canvas = createWorkflowCanvas(host, graph, {
     cardIconRenderer: cardIcon,
   });
   ```

**Result:** every card's main icon is your element. Execution and indicator icons keep their text glyphs.

### Find cards whose content does not fit

**Before you start:** you have the `host` and the `graph` from the [tutorial](tutorial.md).

1. Pass `onNodeContentOverflow`. It runs for every rendered built-in card.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     onNodeContentOverflow: (result) => {
       if (result.status === 'overflow') {
         console.warn(`Card ${result.id} clips its content.`);
       }
     },
   });
   ```

**Result:** you know which cards clip or ellipsize text. The canvas does not resize them; you decide.

### Style every edge label

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Set label fields in the default edge options.

   ```ts
   // edges.ts
   canvas.setDefaultEdgeOptions({
     labelBgPadding: [6, 2],
     labelBgBorderRadius: 4,
     labelStyle: { fontWeight: 600 },
   });
   ```

2. Optional: hide the background of one edge's label.

   ```ts
   // edges.ts
   const edges = graph.edges.map((edge) => ({ ...edge, labelShowBg: false }));
   canvas.setGraph({ ...graph, edges });
   ```

**Result:** labels draw as rounded rectangles in bold text. An explicit value on an edge wins over the default.

### Change an edge's arrowheads

**Before you start:** you have a `canvas` and a `graph` from the [tutorial](tutorial.md).

1. Set `markerEnd`, and optionally `markerStart`, to a marker descriptor.

   ```ts
   // edges.ts
   const edges = graph.edges.map((edge) => ({
     ...edge,
     markerEnd: { type: 'arrowclosed' as const, width: 16, height: 16 },
     markerStart: null,
   }));
   canvas.setGraph({ ...graph, edges });
   ```

2. Optional: set one colour for every ordinary arrowhead.

   ```ts
   // edges.ts
   canvas.setDefaultMarkerColor('#64748b');
   ```

**Result:** the edges end in larger filled arrows. Highlighted edges keep their own marker colours.

### Add your own attributes and listeners to a node

**Before you start:** you have a `canvas` and a `graph` from the [tutorial](tutorial.md).

1. Set `domAttributes` on the node. Attribute values are strings, numbers or booleans. A listener is a function named `on` plus the event name, such as `onPointerOver`.

   ```ts
   // node-hooks.ts
   const nodes = graph.nodes.map((node) => ({
     ...node,
     domAttributes: {
       'data-test-id': `node-${node.id}`,
       onPointerOver: () => console.log('Pointer over', node.id),
     },
   }));
   canvas.setGraph({ ...graph, nodes });
   ```

**Result:** each node wrapper carries your test ID and logs pointer-over. See [DOM attributes and listeners](#dom-attributes-and-listeners) for reserved names.

### Bring a node to the front

**Before you start:** you have a `canvas` and a `graph` from the [tutorial](tutorial.md).

1. Give the node a higher `zIndex`.

   ```ts
   // stacking.ts
   const nodes = graph.nodes.map((node) =>
     node.id === 'finish' ? { ...node, zIndex: 10 } : node,
   );
   canvas.setGraph({ ...graph, nodes });
   ```

**Result:** Finish draws above overlapping nodes. Outside `manual` mode, a selected node also rises above the rest; see [Stacking](#stacking).

### Size a node before the browser measures it

**Before you start:** you have a `canvas` and a `graph` from the [tutorial](tutorial.md).

1. Set `initialWidth` and `initialHeight`. Layout and routing use them until the first measurement.

   ```ts
   // sizes.ts
   const nodes = graph.nodes.map((node) => ({
     ...node,
     initialWidth: 240,
     initialHeight: 72,
   }));
   canvas.setGraph({ ...graph, nodes });
   ```

**Result:** the first layout and routes use your sizes. After measurement, the rendered size wins and your values stay in the graph data.

### Measure again after a font or style change

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Measure the nodes whose size your change affected.

   ```ts
   // fonts.ts
   canvas.updateNodeInternals(['start', 'finish']);
   ```

2. Measure the edge labels again. Omit the IDs to measure every label.

   ```ts
   // fonts.ts
   canvas.refreshEdgeLabelMeasurements(['next']);
   ```

**Result:** nodes, routes and label backgrounds fit the new size. You need this only where the browser gives no automatic signal; see [Measurement](#measurement).

### Show a card when the pointer is over an edge

**Before you start:** you have a `host` from the [tutorial](tutorial.md).

1. Attach the hover card to the container and say what each edge shows.

   ```ts
   // edge-hover.ts
   import { attachWorkflowEdgeHoverCard } from '@beehexa/graphkit';

   const detach = attachWorkflowEdgeHoverCard(host, (edgeId) =>
     edgeId === 'next'
       ? { title: 'Then', category: 'default', detail: 'Start → Finish' }
       : undefined,
   );
   ```

2. Remove it when you no longer need it.

   ```ts
   // edge-hover.ts
   detach();
   ```

**Result:** a card appears 14 px below and right of the pointer over the edge. Return `undefined` for edges without a card.

### Hide secondary edges until a node is hovered

**Before you start:** you have a `host` and a `canvas` from the [tutorial](tutorial.md).

1. Create an edge reveal on the container and give it the edges to hide.

   ```ts
   // edge-reveal.ts
   import { createWorkflowEdgeReveal } from '@beehexa/graphkit';

   const reveal = createWorkflowEdgeReveal(host);
   reveal.setEdges([{ id: 'next', source: 'start', target: 'finish' }]);
   ```

2. Keep the reveal informed of the selection, so edges of selected nodes stay shown.

   ```ts
   // edge-reveal.ts
   canvas.on('selectionChangeNodes', (nodes) => {
     reveal.setSelected(nodes.map((node) => node.id));
   });
   ```

**Result:** the `next` edge appears only while Start or Finish is hovered, focused or selected. Call `reveal.dispose()` to remove it.

## How it works

```mermaid
flowchart LR
  Node["Node in the graph"] --> Custom{"A renderer is registered for its type?"}
  Custom -- "Yes" --> Yours["Your renderer draws it"]
  Custom -- "No" --> Card{"The node has a cardLook?"}
  Card -- "Yes" --> Rich["Built-in rich card"]
  Card -- "No" --> Plain["Built-in default node"]
  Yours --> Measure["The browser measures the size"]
  Rich --> Measure
  Plain --> Measure
  Measure --> Route["Edges are routed against the measured size"]
```

The default look reads `--graphkit-*` variables first and design tokens second, through zero-specificity `:where()` rules. Your CSS always wins.

Until the browser measures a node, layout and routing use its `width` and `height`, then `initialWidth` and `initialHeight`. After the measurement, the rendered size is used.

The fields on this page apply to built-in drawing. A custom node renderer owns its own handles and presentation.

## Reference

### Default look

| Part | Default look | Override |
| --- | --- | --- |
| Control dock | One raised surface of 32 px icon buttons. Each icon's label is its accessible name and its tooltip | `--graphkit-dock-*` variables, `dockIcons` |
| Node and card | Surface colour, card border, card radius, raised shadow at rest and overlay shadow on hover | `--graphkit-node-stroke`, `--graphkit-node-shadow`, `--graphkit-node-shadow-hover` |
| Card icon | An info tile with a box icon, on a card without an icon and a tone | `cardLook.icon` (`''` draws no tile), `--graphkit-card-tile-*`, `--graphkit-card-icon-size` |
| Group toggle | Chevron icon button: down when expanded, right when collapsed | `--graphkit-group-toggle-*` variables |
| Edge and arrowhead | Brand blue, `--bh-color-border-info` | `--graphkit-edge`, edge `style` |
| Edge label | Pill, radius half the height, in the small label font | `labelBgPadding`, `labelBgBorderRadius`, `--graphkit-label-font` |

| Mode | Source |
| --- | --- |
| Light and dark | The design tokens: `data-theme` or the system colour scheme |
| High contrast | The `--graphkit-contrast-*` roles; see [Theming](theming.md#high-contrast) |

`theme.css` lists the variables. `MIGRATION.md` in the package tells you how to restore each earlier default, in its "Default look" section.

### Built-in cards

A node with `cardLook` is drawn as a rich card. A renderer registered for the node's type wins over the card.

| `cardLook` field | Type | Effect |
| --- | --- | --- |
| `title` | `string` | Card title; defaults to the node `label` |
| `groupName` | `string` | Replaces the title in a group's expand or collapse accessible name |
| `subtitle`, `caption` | `string` | Secondary text lines |
| `kindLabel` | `string` | The kind line under the title, for example `Trigger` |
| `icon` | `string` | Short decorative text or glyph beside the title. Without it, the built-in icon; `''` draws no tile |
| `tone` | `string` | Icon badge tone; see [Tones](theming.md#tones). Unknown or unsafe names use neutral roles |
| `sizing` | `'content'` | Lets an ordinary card grow with its content; see [Content sizing](#content-sizing) |
| `logos` | `{ src, alt, role?, fallback? }[]` | Logo images. `role` is `'source'` or `'destination'`. `fallback` shows when an image fails; `alt` by default |
| `indicators` | `{ label, icon? }[]` | Small indicator icons |
| `execution` | `{ state, label, icon? }` | Execution state cue; see [Execution states](#execution-states) |
| `ariaLabel` | `string` | Accessible name of the card |
| `a11yNodeId` | `string` | An accessibility identifier, independent of the node ID |

### Content sizing

| Card | With `sizing: 'content'` and no node `width` |
| --- | --- |
| Ordinary card | Grows from the standard card width up to twice that width |
| Stadium card | Uses its own intrinsic size and bounds |
| Diamond and ellipse cards | Ignore content sizing |

An explicit node `width` wins. The canvas observer measures each change of rendered size.

### Card icons

`cardIconRenderer(container, context)` mounts your decorative icons into built-in cards.

| Item | Contract |
| --- | --- |
| `container` | A decorative element, hidden from assistive technology. The card's accessible label carries the text |
| `context` | `{ role, node, compact, glyph?, indicatorIndex? }`; `role` is `'main'`, `'execution'` or `'indicator'` |
| Return | `{ update, dispose }`, or `null` to keep the text glyph |
| Instances | Main and execution icons have separate full and overview instances |
| Styling | Inherit theme colours; clean up framework content in `dispose` |

`createWorkflowNodeCardRenderer` offers the same facility as its `renderIcon` option.

### Execution states

| `state` | Look |
| --- | --- |
| `ranOk`, `ranFailed`, `neverReached`, `indeterminate` | Beehexa workflow state roles for fill, outline and text |
| `reached` | Normal fill |
| `unfinished` | Normal fill and a dashed outline |
| `branchNotTaken` | Dashed outline |

Selection and keyboard focus keep separate cues. SVG outlines use the Beehexa dash patterns; rectangular CSS borders use the browser's dashed border.

### Subroutine bands

| Part | Colour |
| --- | --- |
| Bands | The card tone background when set, otherwise the neutral diagram tile role |
| Outline and dividers | The node border role |

Bands and divider lines use the same outline geometry as routing.

### Content overflow

`onNodeContentOverflow(result)` reports, for every rendered built-in card, whether its content fits the rendered outline.

| `result.status` | Meaning |
| --- | --- |
| `'fits'` | The content fits |
| `'overflow'` | The content is clipped or ellipsized |
| `'unresolved'` | The canvas could not measure it |

`result` also carries `id`, the outline `bounds` and the measured `contentBounds`.

### Node presentation fields

| Node field | Effect |
| --- | --- |
| `style` | Your CSS on the node wrapper. Properties that change geometry remain your responsibility |
| `shape` | Built-in shape: `rect`, `stadium`, `hexagon`, `diamond`, `ellipse`, `delay` or `subroutine` |
| `zIndex` | Stacking level; see [Stacking](#stacking) |
| `initialWidth`, `initialHeight` | Size before the first measurement; see [Measurement](#measurement) |
| `ariaRole` | Wrapper role; default `option` |
| `ariaLabel` | Accessible name. `null` removes the generated `aria-label`; see [Accessibility](accessibility.md#accessible-names) |
| `domAttributes` | Extra wrapper attributes and DOM listeners; see below |

### DOM attributes and listeners

Node `domAttributes` sets wrapper attributes and `on<event>` listener functions. Edge `domAttributes` applies to the SVG group that holds the path, hit path, custom renderer, label and reconnect controls. `defaultEdgeOptions` can supply edge `domAttributes` too.

| Rule | Detail |
| --- | --- |
| Reserved attributes | `id`, `style`, `class`, `classname`, `draggable`, `role`, `tabindex`, `aria-label`, `aria-selected`, `aria-disabled`, `aria-describedby` |
| Reserved data attributes | `data-node-id`, `data-previewed`, `data-traced` and `data-workflow-*`. Use the matching canvas option instead |
| Reserved on edges too | `data-edge-id`, `data-edge-hit`, `data-edge-label`, `data-renderer-edge`, `data-renderer-edge-label` |
| Attribute names | Lowercase: a letter, then letters, digits, `_`, `.` or `-` |
| `false` values | Omitted, except on `aria-*` and `data-*` attributes, where they become `"false"` |
| Reserved node events | Click, double-click, context menu, mouse enter, move and leave, keydown and focus |
| Reserved edge events | The node events except focus |
| Listener values | A function or an array of functions. `Capture`, `Once` and `Passive` suffixes work; a reserved event stays reserved with any suffix |
| Event names | `onPointerOver` listens to `pointerover`: the name after `on`, in lowercase. `on:CustomEvent` keeps an exact custom event name |
| Trace | A trace replaces a node's `aria-description` for a while and restores it. An edge group's `aria-description` stays independent |
| Edge name | An edge's `domAttributes['aria-labelledby']` also applies to its focusable hit target |

These types cover native attribute values and event functions. They do not implement the full Vue `HTMLAttributes` or `SVGAttributes` contracts. Overlays you place outside the edge group are independent.

### Edge presentation fields

| Edge field | Type | Effect |
| --- | --- | --- |
| `label` | `string` | Label text |
| `labelType` | `string` | A registered edge-label renderer; see [Custom renderers](renderers.md#edge-labels) |
| `labelShowBg` | `boolean` | Shows the label background; default `true` |
| `labelBgPadding` | `[number, number]` | Horizontal and vertical background padding; default look `[8, 2]` |
| `labelBgBorderRadius` | `number` | Background radius; without one, the default look draws a pill |
| `labelStyle`, `labelBgStyle` | style record | CSS on the label and on its background |
| `markerStart`, `markerEnd` | descriptor, ID string or `null` | Arrowheads; see [Edge markers](#edge-markers) |
| `tone` | `string` | Stroke tone; see [Tones](theming.md#tones) |
| `variant` | `'default'`, `'failure'` | A failure edge gets a failure cue |
| `animated` | `boolean` | Animated stroke; the dock offers pause and resume. [`edgePresentation.reducedMotion`](accessibility.md#reduced-motion) keeps it still |
| `style` | style record | CSS on the edge path. Semantic interaction states keep precedence |
| `hidden` | `boolean` | Hides the edge |

`defaultEdgeOptions` and `canvas.setDefaultEdgeOptions(options)` supply these as defaults. An explicit edge value wins, and stored edges are never rewritten.

### Edge labels

| Situation | Behaviour |
| --- | --- |
| Default | A background is shown; `labelShowBg: false` hides it |
| Empty label | No background |
| Text size changes | One shared `ResizeObserver` keeps every background fitted |
| No `ResizeObserver` | Ancestor attribute changes and font loading trigger a new measurement |
| Other stylesheet changes without `ResizeObserver` | Call `canvas.refreshEdgeLabelMeasurements(ids?)`; only those labels are measured again |

### Edge markers

| Descriptor field | Default |
| --- | --- |
| `type` | Required: `'arrow'` or `'arrowclosed'` |
| `width`, `height` | `12.5` |
| `strokeWidth` | `1` |
| `markerUnits` | `'strokeWidth'`; or `'userSpaceOnUse'` |
| `orient` | `'auto-start-reverse'` |
| `color` | The edge's semantic colour when empty or `null` |

| Value | Meaning |
| --- | --- |
| Omitted | The default look's markers |
| A string | The ID of an SVG marker your page owns |
| `null` | No marker |
| `defaultMarkerColor`, `setDefaultMarkerColor(color)` | Colour of ordinary markers; highlighted edges keep their own colours |

### Stacking

| Option | Values | Effect |
| --- | --- | --- |
| Node and edge `zIndex` | number | Logical stacking level |
| `zIndexMode` | `'basic'` (default), `'auto'`, `'manual'` | How hierarchy and selection raise items; `manual` uses `zIndex` only |
| `elevateNodesOnSelect` | `boolean`, default `true` | Raises a selected node outside `manual` mode |
| `elevateEdgesOnSelect` | `boolean` | Raises a selected edge outside `manual` mode. Unset: off for a flat graph, on for a grouped one |

A child node always stacks above its parent. Built-in group and resize controls sit in a scene overlay and name their node in `data-workflow-control-owner`; they are not inside the node element.

### Measurement

| Situation | Behaviour |
| --- | --- |
| Before the first measurement | `initialWidth` and `initialHeight` size the node for layout and routing. `width`, `height` and your CSS sizes win |
| After the node and its handles are measured | The initial CSS sizes are released and the rendered size is measured again. The initial values stay in the graph data |
| Hidden or unmeasurable node | Keeps the initial size until measurement succeeds |
| No `ResizeObserver`, culling off | Finished or failed font loads measure the nodes again and refresh built-in shape padding |
| No `ResizeObserver`, `onlyRenderVisibleElements` on | No font fallback, because a new render can resume culled content. Call `updateNodeInternals` after font or style changes |
| Other stylesheet changes without `ResizeObserver` | Call `updateNodeInternals`, in either mode |

Call `canvas.updateNodeInternals(id)` when your geometry changes. Routing uses these sizes; see [Edge routing](routing.md#measured-node-geometry).

### Edge hover card and edge reveal

| Helper | What it does |
| --- | --- |
| `attachWorkflowEdgeHoverCard(viewport, contentOf, { className? })` | Shows a card for the edge under the pointer, with your `title`, optional `category` and `detail`. Returns a remove function |
| `createWorkflowEdgeReveal(viewport)` | Hides the edges given to `setEdges` until a node at either end is hovered, focused or selected |

| Rule | Detail |
| --- | --- |
| Hover card position | 14 px below and right of the pointer, kept inside the viewport |
| Hover card accessibility | Decorative (`aria-hidden`); the edge keeps its own accessible name |
| Hover card hides | When the pointer leaves the viewport, presses, or moves over anything that is not an edge with content |
| Hover card styling | `theme.css` styles `.graphkit-edge-hover-card` through the `--graphkit-hover-card-*` variables; `className` uses yours |
| Reveal styling | A generated stylesheet scoped to the viewport hides path, hit area and marker, so a hover never re-renders the canvas |
| Reveal methods | `setEdges(edges)` replaces the set, `setSelected(ids)` keeps edges of selected nodes shown, `dispose()` removes it |

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| The container has no height | The canvas shows nothing | Give the container an explicit height |
| An edge's source or target node is missing | The edge stays in the graph, is not drawn, and a diagnostic is emitted | Add the node; see [Graph data](graph-data.md) |
| A reserved `domAttributes` name or event | Throws `TypeError` | Use the matching canvas option |
| An invalid attribute name, or a string event handler | Throws `TypeError` | Use a lowercase name; pass a function |
| Listener functions in `domAttributes` | Cannot be saved as JSON graph data | Add them again when you load the graph |
| A marker with a negative size or stroke width | Throws `TypeError` | Use zero or more |
| An unknown or unsafe card `tone` | The badge uses neutral roles | Use a safe tone name |
| `cardLook` on a node whose type has a registered renderer | The renderer wins; the card is not drawn | Remove one of them |
| A custom font loads after the first measurement | Sizes can be stale without `ResizeObserver` | Call `updateNodeInternals` and `refreshEdgeLabelMeasurements` |
| `onNodeContentOverflow` with CSS transforms other than the canvas zoom | The result can be wrong | Measure such cards yourself |
| Text lines in `onNodeContentOverflow` | Measurement is conservative and can report `overflow` for empty space in a line box | Treat it as advice |
| Relying on built-in controls being inside a node element | They sit in a scene overlay | Use `data-workflow-control-owner` |

## Related

- [Theming](theming.md): colours, tones and high contrast.
- [Custom renderers](renderers.md): replace a node, edge, label or handle drawing.
- [Accessibility](accessibility.md): accessible names and keyboard use.
- [Edge routing](routing.md): how measured sizes shape routes.
