# Find and trace

Let users find a node by name in a large graph, and highlight everything that feeds into it or follows from it.

| Item | Detail |
| --- | --- |
| Use it when | The graph is too large to scan, or users ask "what does this step affect?" |
| Entry point | `canvas.search(query)`, `canvas.focusNode(id)` and `canvas.trace(id, options)` |
| Keyboard | `/` opens Find; `I`, `O`, `B` trace the focused node |
| Bounded context | [Interaction](concepts.md#bounded-contexts) |
| FSD layer | features |
| Related | [Viewport and navigation](viewport.md), [Theming](theming.md), [Custom renderers](renderers.md) |

A [trace](concepts.md#glossary) follows edges from a node. Its `direction` is `in`, `out` or `both`, and its `depth` is a number of edges or `'all'`.

## Guides

### Find a node by its label

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Search the graph. Matches on the node ID come first, then matches on the visible text.

   ```ts
   // find.ts
   const matches = canvas.search('order');
   ```

2. Move the view to the first match.

   ```ts
   // find.ts
   const first = matches[0];
   if (first) canvas.focusNode(first.id);
   ```

**Result:** the view moves to the first node whose ID or label contains "order", at a zoom of at least 1 when the limits allow.

### Open Find from your own button

**Before you start:** you have a `host`, a `graph` and a `canvas` from the [tutorial](tutorial.md).

1. Open the built-in Find box.

   ```ts
   // toolbar.ts
   const opened = canvas.setFindOpen(true);
   ```

2. Optional: trace the node the user picks.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const tracing = createWorkflowCanvas(host, graph, {
     findTrace: { direction: 'both', depth: 1 },
   });
   ```

**Result:** Find opens. `/` opens it too. `opened` is `false` when Find is hidden by the canvas composition.

### Reveal a hidden result

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

Find lists hidden nodes that are still in the drawn hierarchy, such as nodes in a collapsed group. Without `findReveal`, they are marked unavailable.

1. Pass `findReveal`. Make the node visible, then return `'committed'`.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     findReveal: (node) => {
       canvas.graphState.updateNode(node.id, { hidden: false });
       return 'committed';
     },
   });
   ```

**Result:** picking a hidden result shows the node and focuses it.

### Show your own content in Find results

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Set a renderer for each result row. Return `update` and `dispose`.

   ```ts
   // find-row.ts
   canvas.setFindRenderOption((container, context) => {
     container.textContent = `${context.node.label} (${context.node.id})`;
     return {
       update: (next) => {
         container.textContent = `${next.node.label} (${next.node.id})`;
       },
       dispose: () => container.replaceChildren(),
     };
   });
   ```

2. Optional: restore the built-in rows.

   ```ts
   // find-row.ts
   canvas.setFindRenderOption(null);
   ```

**Result:** each result shows its label and ID. Find keeps its list, preview, keyboard and selection behaviour.

### Highlight everything downstream of a node

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Trace the node outward, to any depth.

   ```ts
   // trace.ts
   const trace = canvas.trace('check', { direction: 'out', depth: 'all' });
   console.log(trace?.nodes.size);
   ```

2. Clear the trace when you are done.

   ```ts
   // trace.ts
   canvas.clearTrace();
   ```

**Result:** node `check` and every node after it stay bright, and the rest of the graph is dimmed. A trace bar shows the direction and depth.

### Trace only when your code asks

**Before you start:** you have a `host` and a `graph` from the [tutorial](tutorial.md).

By default, selecting a node traces it one step in both directions.

1. Turn off tracing on select.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     traceOnSelect: false,
   });
   ```

2. Optional: keep a trace when the user clicks empty canvas.

   ```ts
   // main.ts
   const pinned = createWorkflowCanvas(host, graph, {
     clearTraceOnPaneClick: false,
   });
   ```

**Result:** a trace appears only when your code calls `trace`, or the user presses a trace key.

### Trace a graph without a canvas

Use this on a server, in a worker or in a test.

1. Call `traceNodes` with the nodes, the edges and the start node.

   ```ts
   // impact.ts
   import { traceNodes } from '@beehexa/graphkit';

   const nodes = [{ id: 'a' }, { id: 'b' }, { id: 'c' }];
   const edges = [
     { id: 'a-b', source: 'a', target: 'b' },
     { id: 'b-c', source: 'b', target: 'c' },
   ];
   const trace = traceNodes(nodes, edges, 'a', {
     direction: 'out',
     depth: 'all',
   });
   ```

**Result:** `trace.nodes` holds `a`, `b` and `c`, and `trace.edges` holds both edges.

## How it works

```mermaid
flowchart LR
  Open[User presses / or you call setFindOpen] --> Type[User types a query]
  Type --> Preview[Find previews the highlighted result]
  Preview --> Selectable{Is the node selectable?}
  Selectable -->|Yes| Select[Select the node, then focus it and close Find]
  Selectable -->|No| Focus[Focus the node without changing selection]
  Select --> Trace[Trace it when findTrace is set]
```

Find searches node IDs and the text shown on each card. Picking a result selects it, moves the view to it, and records a Back position.

A trace walks edges from the node up to the chosen depth. It dims everything outside the trace. With `traceOnSelect`, selecting another node moves the trace there.

## Reference

### Find

| Method or option | Behaviour |
| --- | --- |
| `setFindOpen(open)` | Open or close Find. Returns `false` when Find is hidden |
| `search(query)` | Matching nodes, without opening Find |
| `previewNode(id)` | Highlight a node as a preview; `null` clears it. Returns `false` for an unknown ID |
| `focusNode(id, { trace? })` | Move the view to a node, optionally tracing it |
| `findTrace` option | Trace a result picked in Find |
| `findReveal(node)` option | Reveal a hidden result |
| `findRenderOption` option, `setFindRenderOption(factory)` | Your content for each result |
| `setTexts({ find })` | Localize `label`, `noMatch`, `close` and `unavailable` |

| Search rule | Behaviour |
| --- | --- |
| Case | Case-insensitive; the query is trimmed |
| Order | IDs that start with the query, then IDs that contain it, then card text that contains it |
| Card text | The label or card title, subtitle, caption and kind label |
| Empty query | Returns every node |
| Scope | The full committed graph, including hidden nodes |

### Find rules

| Rule | Behaviour |
| --- | --- |
| Hidden results | Listed when they stay in the drawn hierarchy. Marked unavailable unless you supply `findReveal` |
| `findReveal` return | `committed`, `proposed` or `cancelled`, or a promise of one |
| Committed reveal | The node must be visible before it returns. Otherwise the canvas reports `FIND_REVEAL_FAILED` |
| Zoom | Find focuses at a zoom of at least 1 when the limits allow. Back restores the previous view |
| Selectable result | Find closes only after the selection is committed. A controlled host can reject or defer without moving the view |
| Unselectable result | Focused without changing selection |
| Not focusable either | Find focuses the canvas and keeps a virtual navigation cursor on the node |
| Pending or rejected reveal | Find stays open. You own graph changes |
| Late results | Closing Find or changing the query stops a late result from selecting or focusing |

### Custom result content

| Rule | Behaviour |
| --- | --- |
| Factory | Receives a container and `{ node, active }`; returns `update(context)` and `dispose()` |
| Kept behaviour | Find keeps its listbox, preview, keyboard and selection behaviour |
| Reset | `setFindRenderOption(null)` restores the built-in text |
| Accessibility | Give meaningful accessible content. An empty row falls back to the node label |

### Trace

| Method or option | Default | Effect |
| --- | --- | --- |
| `trace(id, options?)` | last used; first `both` and `1` | Trace a drawn node. Returns `{ nodeId, nodes, edges }` or `null` |
| `clearTrace()` | — | Clear the trace. The direction and depth are kept |
| `traceOnSelect` | `true` | Trace a node selected by click, focus or keyboard |
| `clearTraceOnPaneClick` | same as `traceOnSelect` | `true` clears a pinned trace on an empty-canvas click |
| `traceNodes(nodes, edges, id, options)` | — | Compute a trace without a canvas |

| Rule | Behaviour |
| --- | --- |
| Deselection | A trace started by your callback during deselection is kept |
| Hover | While a trace is pinned, hovering a node restores it and its visible neighbours to full opacity |
| Hover end | Trace membership does not change. Moving away restores the dimming |

### Trace bar

An active trace shows a bar with direction and depth controls.

| Feature | Behaviour |
| --- | --- |
| Labels | Localize with `setTexts({ trace })` |
| Clear hint | Shows the first key bound to Clear. It follows keymap and label changes and disappears when Clear is unbound |
| Standalone control | A standalone trace control can supply its own `clearShortcut`. The hint never changes key matching |
| Status ID | The node ID is in its own span, styled by `--graphkit-font-mono`. Your `status` formatter is called once |
| `texts.trace.statusIdMode: 'vue-flow'` | Calls your `status` formatter a second time with a private marker, to isolate the ID |
| Marker check | The ID is isolated only on an exact match. Otherwise the status stays plain text. Errors for the real ID still propagate |
| Styling | `--graphkit-trace-bar-*` and `--graphkit-segment-*` variables; see [Theming](theming.md#trace-bar) |

### Keyboard shortcuts

| Action | Default keys | Option to change it |
| --- | --- | --- |
| Open Find | `/` | `keymap.find` |
| Trace the focused node in | `I` | `keymap.traceIn` |
| Trace the focused node out | `O` | `keymap.traceOut` |
| Trace both ways | `B` | `keymap.traceBoth` |
| One step less deep | `[` | `keymap.depthDown` |
| One step deeper | `]` | `keymap.depthUp` |
| All depths, or back | `A` | `keymap.depthAll` |
| Clear selection and trace | `Esc` | `keymap.clear` |
| Jump Back after Find | `Backspace` or `Alt+←` | Not configurable |

### Events

| Event | Payload |
| --- | --- |
| `command` | `{ action: 'find' }` when the Find key is pressed |
| `selectionChange` | Fires when Find commits a selection |

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| A committed reveal leaves the node hidden | Error `FIND_REVEAL_FAILED` | Show the node before you return `committed` |
| A hidden result without `findReveal` | Shown as unavailable | Supply `findReveal` |
| `trace` gets a node that is not drawn | Returns `null` | Expand its group first |
| Find is hidden by the canvas composition | `setFindOpen(true)` returns `false` | Show Find in the composition |
| `setFindRenderOption` gets a non-function | Throws `TypeError` | Pass a factory or `null` |

## Related

- [Viewport and navigation](viewport.md): Back history and zoom.
- [Theming](theming.md#trace-bar): trace bar colours.
- [Custom renderers](renderers.md): your own node content.
