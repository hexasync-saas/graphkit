# Accessibility and keyboard

| Reader need | Outcome |
| --- | --- |
| Use the whole canvas from the keyboard | Graph-order navigation, configurable shortcuts, a shortcuts dialog and keyboard move, resize and connect |
| Give screen-reader users meaningful names | Localizable node, edge, handle and control names, relation descriptions and live announcements |
| Respect motion and contrast preferences | Reduced motion and high contrast follow the page and the system |

Verify these behaviours with your target assistive technology.

## Keyboard map

| Action | Default key | Action | Default key |
| --- | --- | --- | --- |
| `next`, `previous` | ↓, ↑ | `zoomIn`, `zoomOut` | `+` or `=`, `-` |
| `nextSibling`, `prevSibling` | →, ← | `resetView`, `fit` | `0`, `1` |
| `open` | Enter | `legend` | `l` |
| `toggleGroup` | Shift+Enter | `traceIn`, `traceOut`, `traceBoth` | `i`, `o`, `b` |
| `clear` | Escape | `depthDown`, `depthUp`, `depthAll` | `[`, `]`, `a` |
| `delete` | Delete | `moveUp`, `moveDown`, `moveLeft`, `moveRight` | Shift+arrow |
| `find` | `/` | `help` | `?` |

- Override bindings with the `keymap` option or `setKeymap(keys)`. A binding is a key, a list of keys or `null` to disable. When bindings collide, the first action in this list wins.
- Shortcut syntax matches `KeyboardEvent.key` with exact modifiers. `mod` accepts Ctrl or Meta; `ctrl`/`control` and `meta`/`cmd` are aliases; `space` names the space key.
- `WORKFLOW_DEFAULT_KEYS` exports the defaults.

```ts
import type { WorkflowCanvas } from '@beehexa/graphkit';

declare const canvas: WorkflowCanvas;
canvas.setKeymap({ delete: ['delete', 'backspace'], legend: null });
const stop = canvas.on('command', command => {
  if (command.action === 'open') console.log('open', command.nodeId);
});
stop();
```

## Keyboard navigation

| Feature | Behaviour |
| --- | --- |
| Commands | `canvas.on('command', listener)` receives `open` with the focused node ID, and `find`, `help` or `legend`. Unsubscribe with the returned function |
| Interceptor | `onShortcut(action, event)` runs first and can consume a key before the command is emitted |
| Entry node | `navigation.entryNode` sets the opening node for a large graph |
| Non-selectable nodes | Navigation moves through a node whose `selectable` is `false` without changing selection. A focusable node gets focus; otherwise the canvas announces it and keeps a virtual position. This respects your selection policy |
| Selection instruction | Omitted for nodes that cannot be selected. Host `ariaLabelConfig` descriptions stay on those nodes so you can supply your own |
| Offscreen focus | `accessibility.autoPanOnNodeFocus` (default `true`) centres an entirely offscreen node on keyboard-visible focus |

## Accessibility options

| `accessibility` option | Effect |
| --- | --- |
| `nodesFocusable`, `edgesFocusable` | Focusability; per-node and per-edge `focusable` override |
| `disableKeyboardA11y` | Turn keyboard accessibility off |
| `keyboardMode` | `'beehexa'` (default) or `'vue-flow'` arrow movement |
| `showInteractiveControl` | Add the dock control that switches the interaction flags |
| `ariaLabelConfig` | Override built-in descriptions and control names, and the live message for keyboard movement |
| `autoPanOnNodeFocus` | See above |

- Change them at runtime with `setAccessibility(options)`.
- Committed keyboard movement can be announced through the live region.

## Accessible names

| Source | Precedence |
| --- | --- |
| `node.ariaLabel`, `edge.ariaLabel`, `edgePresentation.name` | Explicit names win |
| `ariaLabel: null` | Removes the generated `aria-label`; omitting the property keeps the default name |
| `texts.accessibility` | Localizes node relations, handles, edge names, resize, reconnect and control-point actions, trace descriptions and the selection rectangle. Callbacks receive the current labels or IDs |
| `domAttributes['aria-labelledby']` on an edge | Also applied to its focusable hit target; you own the referenced content |

Call `setTexts` to update mounted controls.

## Shortcuts dialog

- Open it with `?` or `setHelpOpen(true)`. It isolates the canvas and returns focus when closed.
- Unmodified Escape closes it. Modified Escape is left to the host unless configured as the help shortcut.
- `shortcutsScope` (an element containing the canvas) widens modal isolation to the rest of your application.
- In light DOM or open shadow roots, an ancestor capture listener can prevent Escape or the help binding before the dialog sees it. In a closed shadow root, document capture keeps precedence because the inner event path is hidden.
- Tab stays handled at document capture, so focus stays trapped even when a descendant stops propagation.
- Shortcut alternatives render as semantic `<kbd>` elements; see [Theming](theming.md#shortcuts-dialog-and-keycaps).

## Focus in panels

- `focusContent()` follows composed document order through open shadow roots and slots, skipping hidden, inert and disabled controls.
- Closed shadow roots cannot be inspected. A custom element can expose a focusable host or manage its own focus.

## Reduced motion

| Source | Effect |
| --- | --- |
| Page class `bh-motion-reduced` | Honoured, including through exposed ancestry across shadow roots and open slots |
| System preference | Honoured |
| `reducedMotion: true` in a transition's options (for example `fitViewAsync`, `setViewportAsync`) | Suppresses motion additionally; `false` cannot override the page or system |

- Viewport, fit, jump and zoom actions honour reduced motion. If it turns on during a transition, the canvas completes it immediately; a controlled host receives the final proposal without an implicit commit.
- `canvas.isReducedMotion()` gives host-owned previews the same decision. Standalone scheduler transitions have no DOM context; pass the policy yourself.
- For an active layout preview, subscribe with `canvas.onReducedMotionChange` and call `layoutTransition.finishToEnd()` when it becomes true. This checks cancellation and staleness, shows the final frame and keeps the preview lease until released. Unsubscribe when the preview ends.
- The canvas shares one motion-class observer per document and updates one root attribute for edge CSS. Class changes, observed slot reassignment and ordinary relocation update it.
- After moving a canvas into a previously unknown closed shadow root, call `canvas.refreshMotionContext()`. The DOM does not expose that insertion, and it hides `assignedSlot` for slots in closed roots, so expose the motion class on an observable ancestor.
- Motion actions refresh their context when invoked. `destroy()` releases the observer.
- The loading skeleton shimmer stops under reduced motion.

## High contrast

Set `data-bh-contrast="high"` on the canvas, an ancestor or its shadow host. See [Theming and tones](theming.md#high-contrast).

## Accessibility panel

`createWorkflowAccessibilityPanel(root, controls, callbacks, { texts, storageKey })` adds two modal dialogs.

| Dialog | Key | Content |
| --- | --- | --- |
| Graph navigator | Alt+N | A searchable node list and an edge table |
| Accessibility settings | Alt+A | High contrast, reduced motion, large text, increased spacing and developer details |

- Settings are kept in `localStorage` under `storageKey`.
- A system reduced-motion preference takes precedence while it applies.
- The host supplies every word through `texts`; there is no built-in text.

## Observe keys

`createWorkflowKeyPress` watches keys or chords on any `EventTarget`, with subscriptions and cleanup. It needs no UI framework.

| Rule | Detail |
| --- | --- |
| Window | DOM targets use their own window. Other targets use the browser window, or an explicit `window` option when there is no browser global |
| Reset | Generic targets reset on window blur, not on focus leaving a subtree |
| `setOptions` | Replaces the configuration without removing subscribers. Changing the target or window resets held keys |
| Cleanup failure | If old-target cleanup fails after a switch, the new scope stays active, held keys reset and the failure is reported |
| Native defaults | Kept unless you opt into `preventDefault`. Browser modifier shortcuts, editable controls and native summary controls keep their behaviour |
| Closed shadow roots | Attach the observer to that root to see a summary inside it |
