# graphkit documentation

graphkit is a framework-free DOM and SVG canvas for node-and-edge graphs. These pages document `@beehexa/graphkit`, one page per user capability. Start with the package README for install, quick start and the domain model.

| You want to | Read |
| --- | --- |
| Draw a graph that looks finished | [Rendering and the default look](rendering.md) |
| Load, save and react to graph changes | [Graph data and updates](graph-data.md) |
| Arrange nodes automatically | [Layout](layout.md) |
| Pan, zoom, fit and follow long edges | [Viewport and navigation](viewport.md) |
| Let users select, drag and delete | [Selection, dragging and deletion](interaction.md) |
| Let users draw and reconnect edges | [Connections and handles](connections.md) |
| Export an image | [Export to PNG](export.md) |
| Restyle the canvas | [Theming and tones](theming.md) |
| Look up an event, option or method | [API reference](api-reference.md) |

## Capability map

Scope: everything a host application does with one graph canvas. Pages are grouped by what the user or host is trying to achieve. Each child link points to the authoritative section.

- **Draw the graph**
  - [Rendering and the default look](rendering.md): cards, edges, labels, markers, stacking, measurement
    - [Default look](rendering.md#default-look)
    - [Built-in cards](rendering.md#built-in-cards): content sizing, card icons, execution states, content overflow
    - [Node presentation fields](rendering.md#node-presentation-fields) and [DOM attributes](rendering.md#dom-attributes-and-listeners)
    - [Edge presentation fields](rendering.md#edge-presentation-fields): labels and markers
    - [Stacking](rendering.md#stacking) and [measurement](rendering.md#measurement)
    - [Edge hover card and edge reveal](rendering.md#edge-hover-card-and-edge-reveal)
  - [Edge routing](routing.md): obstacle-avoiding routes, measured geometry, rotated nodes
  - [Theming and tones](theming.md): `--graphkit-*` variables, design tokens, high contrast, tones
    - [High contrast](theming.md#high-contrast)
    - [Tones](theming.md#tones): card tones and edge tones
    - [Component variables](theming.md#component-variables)
  - [Custom renderers](renderers.md): the renderer contract, context, custom edges, labels and handles, render order
- **Own the data**
  - [Graph data and updates](graph-data.md): read, replace, control, save, reset, observe, query
    - [Control the graph from your store](graph-data.md#control-the-graph-from-your-store)
    - [Save and restore](graph-data.md#save-and-restore)
    - [Observe committed data](graph-data.md#observe-committed-data)
    - [Query nodes and geometry](graph-data.md#query-nodes-and-geometry)
  - [Editing](editing.md): undo and redo, clipboard, editor interactions, edit plans
  - [Groups and frames](groups.md): define groups, reparent, ungroup, nested queries
- **Arrange the graph**
  - [Layout](layout.md): automatic layout, groups and extents, group flip, staged columns, hierarchy, force, animation
- **Navigate**
  - [Viewport and navigation](viewport.md): fit, controlled viewport, coordinates, jump links, zoom menu, minimap
  - [Find and trace](find-and-trace.md): search a node, trace upstream and downstream
- **Interact**
  - [Selection, dragging and deletion](interaction.md): selection, drag, auto-pan, flags, Delete, gesture markers
  - [Connections and handles](connections.md): handles, validation, host commit, reconnect, connection line
  - [Resize and edit geometry](resize.md): resize controls, edge control points, rotation
  - [Whiteboard](whiteboard.md): annotations, lasso, eraser, geometry worker
- **Host interface**
  - [Controls, panels and overlays](controls-and-panels.md): dock, composition, status, legend, detail panel, overlays
  - [Accessibility and keyboard](accessibility.md): keymap, navigation, names, shortcuts dialog, reduced motion
- **Output and scale**
  - [Export to PNG](export.md): canvas export, resolvers, ink bounds, server-side export
  - [Large graphs](large-graphs.md): viewport culling and progressive mounting
- **Reference**
  - [API reference](api-reference.md): events, lifecycle, options and methods by capability, standalone utilities

**Related packages**

- `@beehexa/graphkit.vue`: Vue 3 component, composable and renderer adapter (its own README).
- `@beehexa/graphkit.react`: React 18 and 19 component, hook and renderer adapter (its own README).
- `MIGRATION.md` in this package: every renamed name and default from the previous package.
