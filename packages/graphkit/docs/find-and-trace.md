# Find and trace

| Reader need | Outcome |
| --- | --- |
| Jump to a node by name in a large graph | Find (`/`) searches, previews and focuses a node, and Back returns to the previous view |
| See what feeds into or follows from a node | A trace highlights a node's upstream, downstream or both, to a chosen depth, and dims the rest |

A **trace** follows edges from a node: `direction` is `in`, `out` or `both`, and `depth` is a number of arrows or `'all'`.

```mermaid
flowchart LR
  F[Press / or setFindOpen] --> Q[Type a query]
  Q --> P[Preview a result]
  P --> S{Selectable?}
  S -->|yes| C[Select, then focus and close]
  S -->|no| N[Focus without changing selection]
  C --> T[Optional trace: findTrace]
```

## Find a node

```ts
import type { WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
canvas.setFindOpen(true);
const matches = canvas.search('order');
canvas.focusNode(matches[0]!.id, { trace: { direction: 'both', depth: 1 } });
```

| API | Behaviour |
| --- | --- |
| `/` key, `setFindOpen(open)` | Open or close Find |
| `search(query)` | Matching nodes, without opening Find |
| `previewNode(id)` | Preview a node; `null` clears |
| `focusNode(id, { trace? })` | Focus a node, optionally tracing it |
| `findTrace` option | Trace a result selected from Find |
| `findReveal(node)` option | Reveal a hidden result (see below) |
| `findRenderOption` option, `setFindRenderOption(factory)` | Host content for each result |
| `setTexts({ find })` | Localize Find, including `find.unavailable` |

### Find rules

- Find includes hidden nodes that remain in the drawn hierarchy. A hidden result is marked unavailable unless the host supplies `findReveal`.
- `findReveal(node)` returns `committed`, `proposed` or `cancelled`, or a promise of one. A committed reveal must make the node visible before it returns; otherwise the canvas reports `FIND_REVEAL_FAILED`.
- Find focuses with a zoom of at least 1 when the zoom bounds allow it. The Back action restores the previous viewport.
- For selectable results, Find closes only after the selection is committed. A controlled host can reject or defer it without moving the viewport.
- An unselectable result can still be focused without changing selection. If it is also not focusable, Find focuses the canvas and keeps a virtual navigation cursor.
- The host owns graph changes. A pending or rejected reveal leaves Find open.
- Closing Find or changing the query stops a late result from selecting or focusing a node.

### Custom result content

- The factory receives a container and `{ node, active }`, and returns `update(context)` and `dispose()`.
- Find keeps its listbox, preview, keyboard and selection behaviour.
- `setFindRenderOption(null)` restores built-in text.
- Provide meaningful accessible content. The node label is the fallback for an empty option.

## Trace a node

```ts
import type { WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
const trace = canvas.trace('check', { direction: 'out', depth: 'all' });
console.log(trace?.nodes.size);
canvas.clearTrace();
```

| Option or method | Default | Effect |
| --- | --- | --- |
| `trace(id, options?)` | last used, initially `both` and `1` | Trace a node; returns the trace or `null` |
| `clearTrace()` | | Clear the trace; the direction and depth settings are kept |
| `traceOnSelect` | `true` | Trace selected nodes on click, focus and keyboard navigation |
| `clearTraceOnPaneClick` | follows `traceOnSelect` | `true` clears a pinned trace on an empty-canvas click; `false` keeps it |
| Keys `i`, `o`, `b` | | Trace in, out, both |
| Keys `[`, `]`, `a` | | Depth down, up, all |

- A trace started by a host callback during deselection is kept.
- While a trace is pinned, hovering a node restores that node and its visible connected neighbours to normal opacity. Their trace membership does not change; moving away restores the dimming.
- `traceNodes` from the package computes a trace without a canvas.

## Trace bar

An active trace shows a bar with direction and depth controls.

| Feature | Detail |
| --- | --- |
| Labels | Localize with `setTexts({ trace })` |
| Clear hint | Shows the first active Clear key binding beside Clear. It updates when the keymap or shortcut labels change and disappears when Clear is unbound. A standalone trace control may supply its own `clearShortcut`. The hint does not change key matching |
| Status ID | Renders the node ID in a separate span styled by `--graphkit-font-mono`. A host `status` formatter is called once by default |
| `texts.trace.statusIdMode: 'vue-flow'` | Calls a custom `status` formatter a second time with a private marker, and isolates the ID only when the rebuilt text matches exactly. If the marker is absent, repeated, transformed or rejected, the status stays plain text. Formatter errors for the real ID still propagate |
| Styling | `--graphkit-trace-bar-*` and `--graphkit-segment-*` variables; see [Theming](theming.md#trace-bar) |

## Events

| Event | Payload |
| --- | --- |
| `command` | `{ action: 'find' }` when the Find key is pressed |
| `selectionChange` | Fires when Find commits a selection |
