# Workflow Designer Authoring Vocabularies

Generated from the shipped constants. Edit the constants and semantic metadata, not this projection.

Theme vocabulary version: `1`

Five closed lists decide what a Designer Profile or content registration may say. Nothing outside them is accepted:

| Vocabulary | Entries | Where you write it |
| --- | --- | --- |
| Semantic tokens | 44 | a theme’s `tokens` |
| Theme style regions | 21 | a theme’s `styles` |
| Theme style properties | 22 | inside each `styles` region |
| Node-rule match fields | 7 | a node rule’s matcher |
| Content slots | 8 | a content registration |

## Semantic tokens (44 entries)

These are all keys a theme may set. A theme that sets any other key is rejected.

### `canvas.*` (6 entries)

The drawing surface itself — its background, grid, minimap and on-canvas controls.

| Token | Value type | Description |
| --- | --- | --- |
| `canvas.background` | paint text | The background paint of the workflow canvas. |
| `canvas.grid.dot` | paint text | The paint used for each canvas grid dot. |
| `canvas.minimap.background` | paint text | The background paint of the minimap. |
| `canvas.controls.background` | paint text | The background paint of the canvas controls. |
| `canvas.controls.border` | paint text | The border paint of the canvas controls. |
| `canvas.controls.icon` | paint text | The icon paint used by the canvas controls. |

### `node.*` (13 entries)

Every part of a node box: its fill, border, shadow, corner rounding, icons and text.

| Token | Value type | Description |
| --- | --- | --- |
| `node.background` | paint text | The default background paint of a node. |
| `node.border` | paint text | The default border paint of a node. |
| `node.shadow` | paint text | The default shadow paint of a node. |
| `node.radius` | number at least 0 | The default corner radius of a node. |
| `node.leadingIcon.background` | paint text | The background paint behind a node’s leading icon. |
| `node.leadingIcon.foreground` | paint text | The foreground paint of a node’s leading icon. |
| `node.trailingIcon.background` | paint text | The background paint behind a node’s trailing icon. |
| `node.trailingIcon.foreground` | paint text | The foreground paint of a node’s trailing icon. |
| `node.eyebrow.text` | paint text | The text paint of a node eyebrow. |
| `node.title.text` | paint text | The text paint of a node title. |
| `node.body.text` | paint text | The text paint of a node body. |
| `node.badge.background` | paint text | The background paint of a node badge. |
| `node.badge.text` | paint text | The text paint of a node badge. |

### `typography.*` (4 entries)

The one type scale the whole diagram is drawn with.

| Token | Value type | Description |
| --- | --- | --- |
| `typography.fontFamily` | font-family text | The default font family used throughout the diagram. |
| `typography.fontSize` | number greater than 0 | The default font size used throughout the diagram. |
| `typography.fontWeight` | number from 1 to 1000 | The default numeric font weight used throughout the diagram. |
| `typography.lineHeight` | number greater than 0 | The default line height used throughout the diagram. |

### `connection.*` (5 entries)

The arrows between nodes, their labels and their arrowheads.

| Token | Value type | Description |
| --- | --- | --- |
| `connection.stroke` | paint text | The default stroke paint of a connection. |
| `connection.strokeWidth` | number greater than 0 | The default stroke width of a connection. |
| `connection.label.background` | paint text | The background paint behind a connection label. |
| `connection.label.text` | paint text | The text paint of a connection label. |
| `connection.marker.fill` | paint text | The fill paint of a connection marker. |

### `handle.*` (2 entries)

The small dots on a node where a connection may start or end.

| Token | Value type | Description |
| --- | --- | --- |
| `handle.background` | paint text | The background paint of a connection handle. |
| `handle.border` | paint text | The border paint of a connection handle. |

### `selection.*` (1 entries)

How a selected node or connection is marked.

| Token | Value type | Description |
| --- | --- | --- |
| `selection.outline` | paint text | The outline paint used for a selected item. |

### `focus.*` (2 entries)

How the keyboard focus ring is drawn.

| Token | Value type | Description |
| --- | --- | --- |
| `focus.outline` | paint text | The outline paint used for keyboard focus. |
| `focus.ringStyle` | text: `none`, `solid`, `dashed`, `dotted`, `double` | The line style used for the keyboard focus ring. |

### `resize.*` (2 entries)

The grab handles shown when a node can be resized.

| Token | Value type | Description |
| --- | --- | --- |
| `resize.handle.background` | paint text | The background paint of a resize handle. |
| `resize.handle.border` | paint text | The border paint of a resize handle. |

### `diagnostic.*` (9 entries)

The warning, error and conflict decorations drawn on top of a node.

| Token | Value type | Description |
| --- | --- | --- |
| `diagnostic.warning.background` | paint text | The background paint of a warning decoration. |
| `diagnostic.warning.border` | paint text | The border paint of a warning decoration. |
| `diagnostic.warning.text` | paint text | The text paint of a warning decoration. |
| `diagnostic.error.background` | paint text | The background paint of an error decoration. |
| `diagnostic.error.border` | paint text | The border paint of an error decoration. |
| `diagnostic.error.text` | paint text | The text paint of an error decoration. |
| `diagnostic.conflict.background` | paint text | The background paint of a conflict decoration. |
| `diagnostic.conflict.border` | paint text | The border paint of a conflict decoration. |
| `diagnostic.conflict.text` | paint text | The text paint of a conflict decoration. |

## Theme style regions (21 entries)

These are the named parts of the diagram a theme’s `styles` block may address.

| Region | Value type | Description |
| --- | --- | --- |
| `canvas` | theme style object | The drawing surface. |
| `canvasGrid` | theme style object | The grid dots drawn on the surface. |
| `minimap` | theme style object | The overview map. |
| `controls` | theme style object | The zoom and fit controls. |
| `node` | theme style object | The node box as a whole. |
| `nodeLeadingIcon` | theme style object | The icon at the start of a node. |
| `nodeEyebrow` | theme style object | The small line of text above a node title. |
| `nodeTitle` | theme style object | A node title. |
| `nodeBody` | theme style object | A node body. |
| `nodeTrailingIcon` | theme style object | The icon at the end of a node. |
| `nodeBadge` | theme style object | A badge on a node. |
| `nodePort` | theme style object | A connection point on a node. |
| `nodeResizeHandle` | theme style object | A resize grab handle. |
| `connection` | theme style object | A connection line. |
| `connectionLabel` | theme style object | The label on a connection. |
| `connectionMarker` | theme style object | A connection arrowhead. |
| `selection` | theme style object | The selected-item decoration. |
| `focus` | theme style object | The keyboard focus decoration. |
| `diagnosticWarning` | theme style object | The warning decoration. |
| `diagnosticError` | theme style object | The error decoration. |
| `diagnosticConflict` | theme style object | The conflict decoration. |

## Theme style properties (22 entries)

Each style region accepts these properties and their stated value domains.

| Property | Value type | Description |
| --- | --- | --- |
| `backgroundColor` | paint text | The background paint of the addressed region. |
| `borderColor` | paint text | The border paint of the addressed region. |
| `borderStyle` | text: `none`, `solid`, `dashed`, `dotted`, `double` | The line style of the addressed region’s border. |
| `borderWidth` | number at least 0 | The width of the addressed region’s border. |
| `color` | paint text | The foreground or text paint of the addressed region. |
| `fontFamily` | font-family text | The font family used by text in the addressed region. |
| `fontSize` | number greater than 0 | The font size used by text in the addressed region. |
| `fontStyle` | text: `normal`, `italic`, `oblique` | The font style used by text in the addressed region. |
| `fontWeight` | number from 1 to 1000 or text: `normal`, `bold`, `bolder`, `lighter` | The numeric or named font weight used by text in the addressed region. |
| `lineHeight` | number greater than 0 | The line height used by text in the addressed region. |
| `opacity` | number from 0 to 1 | The opacity of the addressed region. |
| `shadowBlur` | number at least 0 | The blur radius of the addressed region’s shadow. |
| `shadowColor` | paint text | The paint of the addressed region’s shadow. |
| `shadowOffsetX` | number | The horizontal offset of the addressed region’s shadow. |
| `shadowOffsetY` | number | The vertical offset of the addressed region’s shadow. |
| `strokeColor` | paint text | The stroke paint of the addressed region. |
| `strokeDashArray` | numeric dash-array text | The renderer-neutral numeric dash pattern of the addressed region. |
| `strokeLineCap` | text: `butt`, `round`, `square` | The shape used at the ends of the addressed region’s stroke. |
| `strokeLineJoin` | text: `miter`, `round`, `bevel` | The shape used where segments of the addressed region’s stroke meet. |
| `strokeWidth` | number at least 0 | The width of the addressed region’s stroke. |
| `textDecoration` | text: `none`, `underline`, `overline`, `line-through` | The decoration applied to text in the addressed region. |
| `textTransform` | text: `none`, `capitalize`, `uppercase`, `lowercase` | The capitalization transform applied to text in the addressed region. |

## Node-rule match fields (7 entries)

A simple node-rule matcher may test these workflow-step fields.

| Field | Value type | Description |
| --- | --- | --- |
| `id` | JSON primitive | The step’s own identifier. |
| `key` | JSON primitive | The step’s authoring key. |
| `type` | JSON primitive | The step’s type. |
| `displayType` | JSON primitive | The type the step asks to be shown as when it differs from its real type. |
| `provider` | JSON primitive | The provider the step belongs to. |
| `next` | JSON primitive | The identifier of the step this step hands off to. |
| `rootStep` | JSON primitive | The boolean `true` marker for the workflow’s root or entry step. |

A matching rule may set: `shapeId`, `contentKey`, `styleKey`, `connectivityKey`, `semanticRole`.

When several rules match, they are ordered by: `priority:desc`, then `specificity:desc`, then `declarationIndex:asc`, then `ruleId:asc`.

## Content slots (8 entries)

These are the places registered content can be drawn in a node, in drawing order.

| Slot | Value type | Description |
| --- | --- | --- |
| `full-content` | React render prop, Vue component, or Vanilla DOM renderer | Replaces only the clipped content-safe interior. When it is filled, no other registered region is drawn and the designer-owned shell remains. |
| `leading-icon` | React render prop, Vue component, or Vanilla DOM renderer | The icon at the start of the node. |
| `trailing-icon` | React render prop, Vue component, or Vanilla DOM renderer | The icon at the end of the node. |
| `eyebrow` | React render prop, Vue component, or Vanilla DOM renderer | A small line of text above the title. |
| `title` | React render prop, Vue component, or Vanilla DOM renderer | The node’s main line of text. |
| `body` | React render prop, Vue component, or Vanilla DOM renderer | The node’s descriptive text. |
| `badges` | React render prop, Vue component, or Vanilla DOM renderer | Short status markers on the node. |
| `footer` | React render prop, Vue component, or Vanilla DOM renderer | A line of text below the body. |

When more than one source offers content for the same slot, the first of these wins: `inline`, `custom`, `shape`, `global`.

