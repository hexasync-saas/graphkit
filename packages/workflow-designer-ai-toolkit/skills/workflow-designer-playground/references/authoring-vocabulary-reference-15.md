<!-- Canonical source: bwd://docs/authoring-vocabulary-reference; section 15 -->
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

