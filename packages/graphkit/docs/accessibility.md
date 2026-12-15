# Accessibility and keyboard

Let people use the whole canvas from the keyboard and a screen reader, in their own language, with their motion and contrast preferences.

| Item | Detail |
| --- | --- |
| Use it when | You change shortcuts or their labels, name things for screen readers, or honour reduced motion |
| Entry point | The `keymap`, `texts` and `accessibility` canvas options, and `canvas.on('command', listener)` |
| Extra tools | `createWorkflowAccessibilityPanel`, `createWorkflowKeyPress` |
| Bounded context | [Interaction](concepts.md#bounded-contexts) for keys and focus, [Presentation](concepts.md#bounded-contexts) for names |
| FSD layer | shared |
| Related | [Theming](theming.md#high-contrast), [Viewport](viewport.md), [Find and trace](find-and-trace.md), [Controls and panels](controls-and-panels.md) |

Verify every behaviour on this page with the assistive technology your users have.

## Guides

### Change a keyboard shortcut

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Pass the bindings you want to change. A binding is a key, a list of keys, or `null` to turn the shortcut off.

   ```ts
   // shortcuts.ts
   canvas.setKeymap({
     delete: ['delete', 'backspace'],
     legend: null,
     fit: 'f',
   });
   ```

**Result:** Backspace also deletes, `l` no longer toggles the legend, and `f` fits the graph. Each call replaces your earlier overrides; actions you leave out return to their defaults.

### Rename a keyboard shortcut label

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Set the label of an action in `texts.shortcuts.actions`. Labels appear in the shortcuts dialog.

   ```ts
   // texts.ts
   canvas.setTexts({
     shortcuts: {
       actions: { delete: 'Remove the selection', fit: 'Show everything' },
       keys: { mod: 'Ctrl' },
     },
   });
   ```

2. Open the dialog to check the result.

   ```ts
   // texts.ts
   canvas.setHelpOpen(true);
   ```

**Result:** the dialog lists "Remove the selection" and "Show everything", and shows Ctrl for `mod`. Bindings do not change.

### Open your own UI from a keyboard command

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Listen to `command`. Enter on a node sends `open` with its ID; `/`, `?` and `l` send `find`, `help` and `legend`.

   ```ts
   // commands.ts
   const stop = canvas.on('command', (command) => {
     if (command.action === 'open') {
       console.log('Open the editor for', command.nodeId);
     }
   });
   ```

2. Stop listening when your page unmounts.

   ```ts
   // commands.ts
   stop();
   ```

**Result:** pressing Enter on a focused node opens your editor.

### Handle a shortcut before the canvas does

**Before you start:** you have the `host` and the `graph` from the [tutorial](tutorial.md).

1. Pass `onShortcut`. Return `true` when you handled the key; the canvas then does nothing.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     onShortcut: (action) => {
       if (action !== 'delete') return false;
       return !window.confirm('Delete the selection?');
     },
   });
   ```

**Result:** Delete asks for confirmation first. Cancelling keeps the selection.

### Name a node for screen readers

**Before you start:** you have a `canvas` and a `graph` from the [tutorial](tutorial.md).

1. Set `ariaLabel` on the node. `null` removes the generated name.

   ```ts
   // names.ts
   const nodes = graph.nodes.map((node) =>
     node.id === 'start'
       ? { ...node, ariaLabel: 'Start: runs when an order arrives' }
       : node,
   );
   canvas.setGraph({ ...graph, nodes });
   ```

**Result:** screen readers announce your name for the Start node.

### Translate accessible names and descriptions

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Pass `texts.accessibility`. Callbacks receive the current labels or IDs.

   ```ts
   // texts.ts
   canvas.setTexts({
     accessibility: {
       nodeRelations: (label, incoming, outgoing) =>
         `${label}: ${incoming.length} entrantes, ${outgoing.length} salientes`,
       handle: (kind) => (kind === 'source' ? 'Salida' : 'Entrada'),
       traceIncluded: 'En la traza',
       traceOutside: 'Fuera de la traza',
     },
   });
   ```

**Result:** node descriptions, handles and trace states are announced in Spanish. See [Accessibility texts](#accessibility-texts) for every field.

### Start keyboard navigation at a chosen node

**Before you start:** you have the `host` and the `graph` from the [tutorial](tutorial.md).

1. Set `navigation.entryNode`.

   ```ts
   // main.ts
   import { createWorkflowCanvas } from '@beehexa/graphkit';

   const canvas = createWorkflowCanvas(host, graph, {
     navigation: { entryNode: 'finish' },
   });
   ```

**Result:** the first arrow key in a large graph starts at Finish instead of the first node.

### Honour reduced motion in your own animation

**Before you start:** you have a `canvas` from the [tutorial](tutorial.md).

1. Ask the canvas before you animate.

   ```ts
   // motion.ts
   const duration = canvas.isReducedMotion() ? 0 : 300;
   ```

2. React when the preference changes while your animation runs.

   ```ts
   // motion.ts
   const stopWatching = canvas.onReducedMotionChange((reduced) => {
     if (reduced) console.log('Jump to the final frame now.');
   });
   ```

**Result:** your animation follows the same decision as the canvas. Call `stopWatching()` when the animation ends.

### Add the accessibility panel

**Before you start:** you have a `host` and a `canvas` from the [tutorial](tutorial.md).

1. Write every word the panel shows. It has no built-in text.

   ```ts
   // a11y-panel.ts
   import type { WorkflowAccessibilityPanelTexts } from '@beehexa/graphkit';

   export const texts: WorkflowAccessibilityPanelTexts = {
     navigator: 'Graph navigator',
     settings: 'Accessibility settings',
     search: 'Search nodes',
     relationships: 'Relationships',
     source: 'From',
     type: 'Type',
     target: 'To',
     close: 'Close',
     scope: 'These settings apply to this canvas.',
     highContrast: 'High contrast',
     reducedMotion: 'Reduce motion',
     largeText: 'Large text',
     increasedSpacing: 'More spacing',
     developerMode: 'Developer details',
     saveFailed: 'Your settings could not be saved.',
     systemMotion: 'Your system asks for reduced motion.',
   };
   ```

2. Create the panel. Its two buttons go into `controls`; its dialogs go into the root.

   ```ts
   // main.ts
   import { createWorkflowAccessibilityPanel } from '@beehexa/graphkit';
   import { texts } from './a11y-panel';

   const controls = document.createElement('div');
   host.before(controls);

   const panel = createWorkflowAccessibilityPanel(host, controls, {
     graph: () => canvas.getSnapshot(),
     activate: (id) => canvas.focusNode(id),
     apply: (value) => {
       host.dataset.bhContrast = value.highContrast ? 'high' : 'normal';
     },
   }, { texts, storageKey: 'graph-a11y' });
   ```

**Result:** Alt+N opens a searchable node list and an edge table; Alt+A opens the settings. Settings persist in `localStorage`.

### Watch a key on your own element

**Before you start:** you have a `host` from the [tutorial](tutorial.md).

1. Create a key observer for a key or chord on a target.

   ```ts
   // keys.ts
   import { createWorkflowKeyPress } from '@beehexa/graphkit';

   const shift = createWorkflowKeyPress('shift', { target: host });
   ```

2. Subscribe to presses and releases.

   ```ts
   // keys.ts
   const unsubscribe = shift.subscribe(({ pressed }) => {
     host.classList.toggle('shift-held', pressed);
   });
   ```

3. Clean up when you are done.

   ```ts
   // keys.ts
   unsubscribe();
   shift.destroy();
   ```

**Result:** the container gets `shift-held` while Shift is held inside it. Browser shortcuts are never cancelled.

## How it works

```mermaid
sequenceDiagram
  participant User as Keyboard user
  participant Canvas as Canvas keymap
  participant Hook as Your onShortcut
  participant App as Your command listener
  User->>Canvas: Press a key while the canvas has focus
  Canvas->>Canvas: Match the key to the first action that binds it
  Canvas->>Hook: Offer the action and the key event
  Hook-->>Canvas: true when you handled it
  Canvas->>Canvas: Otherwise run the action, such as move or zoom
  Canvas->>App: Send open, find, help or legend as a command
```

The keymap listens only while focus is inside the canvas. When two actions bind the same key, the action earlier in the [keyboard map](#keyboard-map) wins.

Names and descriptions come from your data first (`ariaLabel`), then from your `texts`, then from built-in English. Motion follows the page class `bh-motion-reduced` and the system preference.

## Reference

### Keyboard map

The order of this table is the collision order. `WORKFLOW_DEFAULT_KEYS` exports these defaults.

| Action | Default key | Default label |
| --- | --- | --- |
| `next`, `previous` | ↓, ↑ | Next node, Previous node |
| `prevSibling`, `nextSibling` | ←, → | Previous sibling, Next sibling |
| `open` | Enter | Open node |
| `toggleGroup` | Shift+Enter | Toggle group |
| `clear` | Escape | Clear selection and trace |
| `delete` | Delete | Delete selected elements |
| `find`, `help` | `/`, `?` | Find a node, Show shortcuts |
| `zoomIn`, `zoomOut` | `+` or `=`, `-` | Zoom in, Zoom out |
| `resetView`, `fit` | `0`, `1` | Reset view, Fit graph |
| `legend` | `l` | Toggle legend |
| `traceIn`, `traceOut`, `traceBoth` | `i`, `o`, `b` | Trace in, Trace out, Trace both |
| `depthDown`, `depthUp`, `depthAll` | `[`, `]`, `a` | Decrease and increase trace depth, Trace all |
| `moveUp`, `moveDown`, `moveLeft`, `moveRight` | Shift+arrow | Move up, down, left, right |

### Shortcut syntax

| Rule | Detail |
| --- | --- |
| Key | Matches `KeyboardEvent.key`, case-insensitive, for example `arrowdown` or `/` |
| Modifiers | Joined with `+` and matched exactly, for example `shift+enter` |
| `mod` | Ctrl or Meta |
| Aliases | `ctrl` and `control`; `meta` and `cmd` |
| `space` | The space key |
| `keymap` option, `setKeymap(keys)` | Set bindings; each `setKeymap` call replaces the earlier overrides |

### Keyboard navigation

| Feature | Behaviour |
| --- | --- |
| Commands | `canvas.on('command', listener)` receives `{ action: 'open', nodeId }`, or `find`, `help` or `legend`. It returns an unsubscribe function |
| Interceptor | `onShortcut(action, event)` runs first; returning `true` consumes the key |
| Entry node | `navigation.entryNode` sets the opening node of a large graph |
| Non-selectable nodes | Navigation moves through a node with `selectable: false` without selecting it. A focusable node gets focus; otherwise it is announced at a virtual position |
| Selection instruction | Left out for nodes that cannot be selected. Your `ariaLabelConfig` descriptions stay on them |
| Offscreen focus | `accessibility.autoPanOnNodeFocus` (default `true`) centres a fully offscreen node on keyboard-visible focus |

### Accessibility options

These are fields of the `accessibility` canvas option. `canvas.setAccessibility(options)` merges a change at runtime.

| Field | Type | Effect |
| --- | --- | --- |
| `nodesFocusable`, `edgesFocusable` | `boolean` | Focusability; a node's or edge's own `focusable` wins |
| `disableKeyboardA11y` | `boolean` | Turns keyboard accessibility off |
| `keyboardMode` | `'beehexa'` or `'vue-flow'` | Arrow-key behaviour; `'beehexa'` by default |
| `showInteractiveControl` | `boolean` | Adds the dock control that switches the interaction flags |
| `ariaLabelConfig` | object | Built-in descriptions and control names; see the next table |
| `autoPanOnNodeFocus` | `boolean` | Centres an offscreen node on keyboard focus; default `true` |

| `ariaLabelConfig` key | Text it replaces |
| --- | --- |
| `node.a11yDescription.default`, `node.a11yDescription.keyboardDisabled` | Node description, with and without keyboard support |
| `node.a11yDescription.ariaLiveMessage` | A function `({ direction, x, y }) => string` announced after a keyboard move |
| `edge.a11yDescription.default` | Edge description |
| `handle.ariaLabel` | Handle name |
| `controls.ariaLabel`, `controls.zoomIn.ariaLabel`, `controls.zoomOut.ariaLabel` | Dock and zoom control names |
| `controls.fitView.ariaLabel`, `controls.interactive.ariaLabel` | Fit and interaction control names |
| `minimap.ariaLabel` | Minimap name |

### Accessible names

| Source | Precedence |
| --- | --- |
| `node.ariaLabel`, `edge.ariaLabel`, `edgePresentation.name` | Explicit names win |
| `ariaLabel: null` | Removes the generated `aria-label`; leaving the field out keeps the default name |
| `texts.accessibility` | Localizes the generated names and descriptions |
| Edge `domAttributes['aria-labelledby']` | Also applied to the edge's focusable hit target; you own the referenced content |

### Accessibility texts

Fields of `texts.accessibility`. Call `canvas.setTexts(texts)` to update mounted controls; each call replaces all earlier texts.

| Field | Type | Names |
| --- | --- | --- |
| `selectionGroup` | `string` | The selection rectangle |
| `nodeRelations` | `(label, incoming, outgoing) => string` | A node with its incoming and outgoing nodes |
| `handle` | `(kind, id) => string` | A source or target handle |
| `edgeName` | `(edge, defaultName) => string` | An edge |
| `resize`, `resizeDescription` | `(label, direction, axis?) => string` | Resize controls |
| `reconnect` | `(endpoint, edgeId) => string` | Reconnect controls |
| `moveControlPoint` | `(index, edgeId) => string` | Edge control points |
| `traceIncluded`, `traceOutside` | `string` | Trace descriptions |

### Shortcuts dialog

| Rule | Detail |
| --- | --- |
| Open | `?` or `canvas.setHelpOpen(true)`. It isolates the canvas and returns focus when closed |
| Close | Unmodified Escape. Modified Escape is left to you unless it is the help shortcut |
| Isolation | `shortcutsScope`, an element that contains the canvas, widens modal isolation to the rest of your app |
| Tab | Handled at document capture, so focus stays trapped even when a descendant stops propagation |
| Keys | Alternatives render as `<kbd>` elements; see [Theming](theming.md#shortcuts-dialog-and-keycaps) |

| `texts.shortcuts` field | Default |
| --- | --- |
| `title`, `description`, `close` | Keyboard shortcuts, a one-line description, Close |
| `nodes`, `view`, `trace`, `pointer`, `builtIn` | Section titles: Nodes, Find and view, Trace, Mouse, Built in |
| `pan`, `boxSelect`, `toggleSelect`, `moveSelection`, `back` | Pointer rows |
| `move` | The keyboard move row; defaults to `moveSelection` |
| `actions` | Labels per action; see [Keyboard map](#keyboard-map) |
| `keys` | Key names: `shift`, `ctrl`, `meta`, `mod` (Ctrl/⌘), `alt`, `escape`, `space`, `enter`, `backspace` |
| `gestures` | Gesture names: `drag`, `shiftDrag`, `modClick`, `backArrow` |

### Focus in panels

| Rule | Detail |
| --- | --- |
| `focusContent()` | Follows document order through open shadow roots and slots, and skips hidden, inert and disabled controls |
| Closed shadow roots | Cannot be inspected; a custom element can expose a focusable host or manage its own focus |

### Reduced motion

| Source | Effect |
| --- | --- |
| Page class `bh-motion-reduced` | Honoured, also through exposed ancestors across shadow roots and open slots |
| System preference | Honoured |
| `reducedMotion: true` in a transition's options, such as `fitViewAsync` | Suppresses motion too; `false` cannot override the page or the system |
| `edgePresentation.reducedMotion: true` when you create the canvas | Edges of that canvas never animate, and the dock hides its Pause edge animation button. Default `false` |

| Method | Description |
| --- | --- |
| `canvas.isReducedMotion()` | The page and system preference at the time of the call |
| `canvas.onReducedMotionChange(listener)` | Calls `listener(reduced)` on change; returns an unsubscribe function |
| `canvas.refreshMotionContext()` | Reads the preference again after you move the canvas into a closed shadow root |

Viewport, fit, jump and zoom actions honour reduced motion. If it turns on during a transition, the transition completes at once; a controlled host receives the final proposal without an implicit commit.

| Motion observation | Detail |
| --- | --- |
| Observer | One per document, shared by every canvas. It updates one root attribute that edge CSS reads |
| Updates | Class changes, observed slot reassignment and ordinary moves of the canvas |
| Motion actions | Read the preference again when you invoke them |
| `destroy()` | Releases the observer |

For a layout preview of your own, call `layoutTransition.finishToEnd()` when the preference turns on. It checks cancellation and staleness, shows the final frame and keeps the preview until you release it.

### High contrast

Set `data-bh-contrast="high"` on the canvas, an ancestor or its shadow host. See [Theming](theming.md#high-contrast).

### Accessibility panel

`createWorkflowAccessibilityPanel(root, controls, callbacks, options)` appends two buttons to `controls` and two modal dialogs to `root`.

| Dialog | Key | Content |
| --- | --- | --- |
| Graph navigator | Alt+N | A searchable node list, where a click activates a node, and an edge table |
| Accessibility settings | Alt+A | High contrast, reduced motion, large text, increased spacing and developer details |

| Argument | Fields |
| --- | --- |
| `callbacks` | `graph()` returns the graph to list, `activate(id)` focuses a node, `apply(preferences)` applies the settings |
| `options` | `texts` (every word), `storageKey` (the `localStorage` key), `buttonAttributes` (attributes for its buttons) |
| Return | `navigatorButton`, `settingsButton`, `update()`, `setTexts(texts)`, `getPreferences()`, `destroy()` |

`apply` runs at start, on every change and when the system motion setting changes. Escape closes a dialog and returns focus. The shortcuts ignore typing in a field.

### Observe keys

`createWorkflowKeyPress(filter, options)` watches a key or chord on any `EventTarget`. It needs no UI framework.

| Option or method | Detail |
| --- | --- |
| `filter` | A key, a list of keys, `true`, `null` or `(event) => boolean` |
| `target` | The listener scope; `document` by default in a browser |
| `window` | The browser window for a target without a document, for example in server rendering |
| `actInsideInputWithModifier` | Observes modifier chords inside editable controls; default `true` |
| `preventDefault` | Cancels matched keys, except browser chords and editable or native controls |
| `get()`, `subscribe(listener)`, `reset()`, `destroy()` | Read, observe, clear held keys, remove |
| `setFilter(filter)`, `setOptions(options)` | Replace the filter or the options; subscribers stay |

## Limits and errors

| Condition | Result | What to do |
| --- | --- | --- |
| A browser shortcut, such as F5, Alt+← or Ctrl+digit | Stays with the browser even when you map it | Choose another key |
| Two actions bind the same key | The action earlier in the keyboard map wins | Change one binding |
| `setKeymap` without an action you changed earlier | That action returns to its default | Pass every override each time |
| `setTexts` without a group you set earlier | That group returns to its defaults | Pass all texts each time |
| `autoPanOnNodeFocus` is not a boolean | Throws `TypeError` | Pass `true` or `false` |
| `setKeymap`, `setTexts` or `setAccessibility` after `destroy()` | Throws `Error` | Stop using the canvas |
| An ancestor capture listener in light DOM or an open shadow root | Can take Escape or the help key before the dialog | Let those keys through |
| The canvas is in a closed shadow root | Document capture keeps precedence, because the inner event path is hidden | Nothing |
| You move the canvas into a closed shadow root | Motion changes are not observed | Call `canvas.refreshMotionContext()`, or put `bh-motion-reduced` on an observable ancestor |
| `reducedMotion: false` on a transition | Cannot override the page or system preference | Nothing |
| You change `edgePresentation.reducedMotion` after creation | No effect; the canvas reads it once | Create the canvas again, or call `canvas.setEdgeAnimationPaused(true)` |
| A standalone scheduler transition | Has no DOM context for motion | Pass `reducedMotion` yourself |
| A system reduced-motion preference and the panel setting | The system wins while it applies; the user's choice returns after | Nothing |
| The panel cannot write `localStorage` | Shows your `saveFailed` text | Nothing |
| `createWorkflowKeyPress` on a generic target | Held keys reset on window blur, not when focus leaves a subtree | Call `reset()` yourself |
| `setOptions` changes the target or window | Held keys reset | Nothing |
| Cleanup of the old target fails after `setOptions` | The new scope stays active, held keys reset and the failure is reported | Nothing |
| A native summary control inside a closed shadow root | `createWorkflowKeyPress` on the document cannot see it | Attach the observer to that shadow root |

## Related

- [Theming](theming.md#high-contrast): high contrast and keycap styling.
- [Viewport](viewport.md): transitions that honour reduced motion.
- [Find and trace](find-and-trace.md): the find and trace shortcuts.
- [Controls and panels](controls-and-panels.md): the dock and detail panel.
