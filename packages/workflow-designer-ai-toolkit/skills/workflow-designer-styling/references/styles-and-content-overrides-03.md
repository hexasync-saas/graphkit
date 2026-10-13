<!-- Canonical source: bwd://docs/styles-and-content-overrides; section 3 -->
## Node anatomy

A [content slot](bwd://docs/glossary#content-slot "A published location in a node where resolved content can render.") is one ordered location for resolved node content. The diagram below is the canonical anatomy reference.

```text
┌ shell ─────────────────────────────────────────────┐
│ leading icon  eyebrow  title       trailing icon  │
│               description/content                 │
│ badges                           diagnostic badge  │
│ ports                              resize handles  │
└────────────────────────────────────────────────────┘
```

The diagram is conceptual: [shape geometry](bwd://docs/glossary#shape-geometry "The portable geometric primitive used to draw a node outline.") changes the outline, and not every slot is simultaneously populated.

| content slot in draw order | Current theme region | Behavior |
| --- | --- | --- |
| `full-content` | none | Replacement-only: replaces the clipped content-safe interior and suppresses all seven structured slots; it is not a published theme region. |
| `leading-icon` | `nodeLeadingIcon` | Styles the leading icon slot. |
| `trailing-icon` | `nodeTrailingIcon` | Styles the trailing icon slot. |
| `eyebrow` | `nodeEyebrow` | Styles the eyebrow slot. |
| `title` | `nodeTitle` | Styles the title slot and fallback title. |
| `body` | `nodeBody` | Styles description/content in the body slot. |
| `badges` | `nodeBadge` | The singular region styles the plural badges slot. |
| `footer` | none | Structured slot with a current vocabulary gap; there is no `nodeFooter` region. |

The table is draw order, not content-resolution order. When an admitted `full-content` implementation exists, only it mounts. It replaces the clipped content-safe interior; the designer-owned shell remains responsible for shape geometry, ports, accessibility, selection and focus, diagnostics, actions, styling, and resize behavior. A failing `full-content` implementation uses the whole-content text fallback rather than retrying structured slots. Without `full-content`, admitted structured implementations draw in table order; one failing slot is isolated, and the title retains its text fallback.

