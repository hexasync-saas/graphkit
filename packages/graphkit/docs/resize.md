# Resize and edit geometry

| Reader need | Outcome |
| --- | --- |
| Let users resize a node | Resize handles and side lines with constraints, axis locks, custom appearance and keyboard support |
| Let users bend an edge | Editable control points on an edge path |
| Let users rotate a node | A rotation binding with pointer and keyboard control |

## Resize a node

```ts
import { createWorkflowCanvas } from '@beehexa/graphkit';

const canvas = createWorkflowCanvas(document.querySelector<HTMLElement>('#graph')!, {
  nodes: [{
    id: 'note', label: 'Note', position: { x: 0, y: 0 }, width: 200, height: 120,
    resizable: true,
    resizeControls: { handles: ['se'], lines: ['e', 's'] },
    resizeAxes: { lines: { e: 'horizontal', s: 'vertical' } },
  }],
  edges: [],
});
canvas.on('resize', event => console.log(event.type));
```

| Node field | Default | Effect |
| --- | --- | --- |
| `resizable` | `false` | Show resize controls |
| `resizeVisible` | selection-based | `true` or `false` overrides when controls show |
| `resizeAutoScale` | `true` | Keep the handle glyph at least its base screen size when zooming out, as Vue Flow does. `false` lets it scale with the canvas |
| `resizeControls` | all | `{ handles, lines }`: visible handle directions (`n`, `ne`, `e`, `se`, `s`, `sw`, `w`, `nw`) and side lines (`n`, `e`, `s`, `w`) |
| `resizeAxes` | two-axis | `'horizontal'` or `'vertical'` per handle and per line |
| `resizeConstraints` | none | Size limits |
| `resizeAppearance` | Beehexa tokens | `color`, `handleClassName`, `lineClassName`, `handleStyle`, `lineStyle`, and per-control `positions` |

| Canvas option | Effect |
| --- | --- |
| `shouldResize(rect, state, direction, nativeEvent)` | Return `false` to refuse a resize step |
| `renderResizeControl(container, context)` | Host content inside every resize control |
| `onResizeControlError(failure)` | Receives renderer failures; without it they are lifecycle error `RESIZE_CONTROL_RENDERER_FAILED` |

### Controls and visibility

- An omitted `resizeControls` list keeps all defaults; an empty list hides that kind.
- Updating `resizeControls` keeps unchanged controls and cancels a gesture whose active control is removed. Appearance and constraints still apply to enabled controls.
- Hiding controls during a gesture cancels the resize without committing, and focus moves to the node. This cancellation policy is specific to graphkit.
- The pointer target stays at least the Beehexa minimum or touch target and follows runtime zoom. Token and pointer-capability changes at a fixed zoom update clipping when `ResizeObserver` is available.

### Axis locks

- Example: `{ handles: { nw: 'horizontal' }, lines: { e: 'vertical' } }`. An omitted control keeps two-axis behaviour.
- Position follows the source candidate even when the other dimension is locked, except that extents and constrained children take precedence.
- Group resize keeps children at their absolute positions, including with a nonzero origin.
- When these rules adjust a candidate, resize events expose `state.axisPlan.extentAdjusted` or `childAdjusted`.
- A change to the node's constraints, an ancestor's geometry or a direct child's geometry during a gesture cancels it. Unrelated metadata changes do not. A dependent element's measured size is checked again just before commit.

### Appearance

- `color` applies to the handle surface and the four visible side lines; a matching style can override it.
- Styles accept the same declarations as node styles.
- Classes and styles apply to decorative elements. The canvas keeps the accessible buttons and their pointer targets.
- Omitting the appearance keeps the Beehexa-token presentation; removing it restores that presentation.

### Custom control content

| Rule | Detail |
| --- | --- |
| Ownership | The canvas owns `container`; you own its children. The container lets pointer events through, so a drag on your content still resizes |
| Glyph | While content is mounted, the control carries `data-resize-content`. Hide the default glyph with `[data-resize-content] > [data-resize-glyph] { visibility: hidden }` |
| Updates | `update` runs only when width, height or `enabled` changes |
| Interactive content | A child with `pointer-events: auto` receives input. Call `stopPropagation()` or `preventDefault()` on its `pointerdown` to keep a press; otherwise the resize takes pointer capture |
| Failures | Mount and update failures empty the control; it gets no further calls. A dispose failure is reported and cleanup continues |

### Resize from a clipped edge

- For an untransformed node clipped by `overflow: hidden` or `clip`, an exposed resize line can also be dragged from empty canvas space when its expanded target is clipped by the node.
- This fallback yields to host content and other controls, and never starts for a multi-touch gesture.
- The original pointer event still targets the canvas scene. When pane panning had started, the viewport gesture emits its cancellation before the resize begins.
- Cases whose stacking or transforms cannot be verified keep native hit behaviour.

### Keyboard resize

- Resize buttons expose keyboard instructions through an accessible description.
- `texts.accessibility.resizeDescription(label, direction, axis)` localizes that guidance, separately from the `resize` name formatter.

## Edit edge control points

| API | Effect |
| --- | --- |
| Edge `editable` | Show control points on that edge |
| Edge `controlPoints` | The stored points |
| `addEdgeControlPoint(id, point, index?)`, `removeEdgeControlPoint(id, index)` | Edit from code; return `committed`, `proposed` or `cancelled` |
| `on('edgeGeometry')` | `{ type, edgeId, controlPoints, outcome? }` for start, progress, end and cancel |

### Pointer targets

- A mouse, pen or primary touch gesture that starts on empty pane can also reach a point through a screen-sized target: at least 24 px, or 44 px for touch and coarse pointers.
- The drag starts on movement. A stationary pane click, and native host, node and edge targets, keep their behaviour.
- This works only when the canvas can certify the point's visible native target, clipping and transform. Otherwise the ordinary control hit behaviour applies.
- A second touch can turn an active point drag into pinch navigation. A host-cancelled second touch leaves the point drag active.
- Candidates use a lazily rebuilt spatial index: a rebuild costs O(P log P), and a query is expected O(log P + K + U), worst case O(P), for P points, K matches and U unindexed coordinates.
- There is no graph-size cutoff.

## Rotate a node

`bindWorkflowNodeRotation` adds pointer and keyboard rotation to a host-selected node element.

- The host adapter reads and writes the angle in its own node data and supplies the request and history policy.
- Use a centred CSS transform origin and destroy the binding when finished.
- Handle positions are remeasured after rotation.
- The legacy intersection queries use unrotated rectangles. For rotated queries and routing, see [Edge routing](routing.md#rotated-nodes).
- Rotation controls enlarge their target on coarse pointers, and update with zoom and pointer capability.
- Set the binding's `label` option, or call `setLabel(label)` on locale changes. `setLabel(undefined)` restores the default name, which follows node label updates.
