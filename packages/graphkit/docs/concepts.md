# Concepts

Learn the terms graphkit uses, which part of graphkit owns each rule, and how your data becomes a drawn graph.

| Item | Detail |
| --- | --- |
| Use it when | You meet an unknown term, or you want to know which page owns a rule |
| Page type | Explanation |
| Bounded contexts | Graph model, Layout, Routing, Presentation, Interaction, Export |
| Related | [Tutorial](tutorial.md), [API reference](api-reference.md) |

## Glossary

Every page uses these terms with these meanings. The host is your application: it embeds the canvas and owns persistence.

| Term | Meaning | Bounded context | Page |
| --- | --- | --- | --- |
| Canvas | One mounted graph view and its controls: `createWorkflowCanvas` returns a `WorkflowCanvas` | All | [Tutorial](tutorial.md) |
| Card | The built-in node look: title, kind line, icon tile and badges, set with node `cardLook` | Presentation | [Rendering](rendering.md) |
| Change | A committed edit of the graph. `canvas.on('change')` receives a copy of the graph after it | Graph model | [Graph data](graph-data.md) |
| Connection | A user gesture that draws an edge from one handle to another, or moves an edge end | Interaction | [Connections](connections.md) |
| Direction | The flow axis a layout adapter places nodes along: `down` or `right` | Layout | [Layout](layout.md) |
| Drag | Moving nodes with the pointer, with optional snapping and auto-pan | Interaction | [Selection and dragging](interaction.md) |
| Edge | A directed link from a `source` node to a `target` node (`WorkflowCanvasEdge`) | Graph model | [Graph data](graph-data.md) |
| Flow coordinates | Graph coordinates, independent of pan and zoom. Screen coordinates are browser pixels | Interaction | [Viewport](viewport.md) |
| Graph | Plain data: a list of nodes and a list of edges (`WorkflowCanvasGraph`) | Graph model | [Graph data](graph-data.md) |
| Graph snapshot | A detached copy of the graph, from `canvas.getSnapshot()` | Graph model | [Graph data](graph-data.md) |
| Graph state | The committed graph inside the canvas, with change and proposal events (`canvas.graphState`) | Graph model | [Graph data](graph-data.md) |
| Group and frame | A group is a node with `group: { expanded }`; its children set `parentId`. The canvas draws it as a frame | Graph model | [Groups](groups.md) |
| Handle | A connection point on a node side, of kind `source` or `target` (node `handles`) | Interaction | [Connections](connections.md) |
| Jump link | A long edge drawn as a chip that moves the view to its target and records a Back position | Routing | [Viewport](viewport.md) |
| Layout adapter | A function that returns node positions for a graph (`WorkflowLayoutAdapter`) | Layout | [Layout](layout.md) |
| Node | A positioned element with an `id`, a `label` and a `position` (`WorkflowCanvasNode`) | Graph model | [Graph data](graph-data.md) |
| Obstacle | A node box that an edge route goes around | Routing | [Routing](routing.md) |
| Pinned node | A node that a layout keeps in place while it places the others | Layout | [Layout](layout.md) |
| Port | The node side an edge leaves or enters (edge `sourcePort` and `targetPort`) | Graph model | [Graph data](graph-data.md) |
| Proposal | A user edit the host accepts, defers or rejects. Outcomes are `committed`, `proposed` or `cancelled` | Graph model | [Graph data](graph-data.md) |
| Rasterizer | The function that turns the exported SVG into a PNG | Export | [Export to PNG](export.md) |
| Renderer | Your drawing code, with the contract `mount(element, context)` returning `{ update, dispose }` | Presentation | [Custom renderers](renderers.md) |
| Resolver | A function you supply so export can capture content the browser cannot read back | Export | [Export to PNG](export.md) |
| Route | The computed path of an edge around node obstacles (`canvas.getEdgeRoute(id)`) | Routing | [Routing](routing.md) |
| Scene capture | The copy of the drawn scene that export measures in a hidden frame | Export | [Export to PNG](export.md) |
| Selection | The nodes and edges the user has selected | Interaction | [Selection and dragging](interaction.md) |
| Shortcut | A key binding for a canvas command, remappable with `keymap` | Interaction | [Accessibility](accessibility.md) |
| Spacing | The gaps a layout keeps between nodes and between layers | Layout | [Layout](layout.md) |
| Stage | An ordered column a node belongs to in staged or layered layout (node `layer`) | Layout | [Layout](layout.md) |
| Theme variable | A `--graphkit-*` CSS variable that falls back to a `--bh-*` design token from `theme.css` | Presentation | [Theming](theming.md) |
| Tone | A named colour role for badges, edges and annotations (`cardLook.tone`, edge `tone`) | Presentation | [Theming](theming.md) |
| Trace | The upstream, downstream or both-way neighbourhood of a node, highlighted to a depth | Interaction | [Find and trace](find-and-trace.md) |
| Viewport | The visible window `{ x, y, zoom }` over flow coordinates | Interaction | [Viewport](viewport.md) |
| Waypoint | A point you set that an edge route passes through (edge `controlPoints`) | Routing | [Resize and geometry](resize.md) |

## Bounded contexts

graphkit has six bounded contexts. Each owns one set of terms and rules, and the other pages link to the owner.

| Bounded context | Owns | Key terms | Pages |
| --- | --- | --- | --- |
| Graph model | The data the host gives and receives | node, edge, group, port, graph snapshot, change, proposal | [Graph data](graph-data.md), [Groups](groups.md), [Editing](editing.md) |
| Layout | Where nodes are placed | layout adapter, pinned node, spacing, direction, stage | [Layout](layout.md) |
| Routing | How edges travel between nodes | route, obstacle, waypoint, jump link | [Routing](routing.md), [Viewport](viewport.md) for jump links |
| Presentation | How nodes, edges and the controls look | card, tone, theme variable, renderer | [Rendering](rendering.md), [Theming](theming.md), [Renderers](renderers.md), [Controls](controls-and-panels.md) for the chrome, [Large graphs](large-graphs.md) |
| Interaction | What the user does with pointer and keyboard | viewport, selection, drag, connection, shortcut, trace | [Selection](interaction.md), [Viewport](viewport.md), [Connections](connections.md), [Resize](resize.md), [Find](find-and-trace.md), [Whiteboard](whiteboard.md), [Controls](controls-and-panels.md) for the controls |
| Export | How the scene becomes an image | scene capture, rasterizer, resolver | [Export to PNG](export.md) |

[Accessibility](accessibility.md) belongs to Interaction. The [API reference](api-reference.md) covers all six contexts.

## Context map

<!-- readme: omit-diagram -->
```mermaid
flowchart TB
  Host[Host app] -->|graph data| Model[Graph model]
  Model -->|graph snapshot| Layout[Layout]
  Layout -->|node positions| Model
  Model -->|node boxes and edges| Routing[Routing]
  Routing -->|edge routes| Presentation[Presentation]
  Model -->|nodes and edges to draw| Presentation
  Interaction[Interaction] -->|changes or proposals| Model
  Interaction -->|viewport| Presentation
  Presentation -->|drawn scene| Export[Export]
  Model -->|change events| Host
  Export -->|PNG Blob| Host
```

| From | To | What is handed over | API |
| --- | --- | --- | --- |
| Host | Graph model | The graph data | `createWorkflowCanvas(host, graph)`, `canvas.setGraph(graph)` |
| Graph model | Layout | A graph snapshot, a direction and an abort signal | `WorkflowLayoutAdapter` |
| Layout | Graph model | Node positions, proposed through the graph state | `WorkflowLayoutPosition`, `layoutApplied` event |
| Graph model | Routing | Node boxes, edges and waypoints | `routing` option, edge `controlPoints` |
| Routing | Presentation | One route per edge | `canvas.getEdgeRoute(id)`, `canvas.onRoutesChange(listener)` |
| Graph model | Presentation | The nodes and edges to draw | node `cardLook` and `type`, `renderers` option |
| Interaction | Graph model | A change, or a proposal when the graph is controlled | `controlled`, `onChange`, `canvas.graphState.sync(snapshot)` |
| Interaction | Presentation | The viewport | `canvas.setViewport(viewport)`, `viewportChange` event |
| Presentation | Export | The drawn scene | `canvas.exportPng(options)` |
| Graph model | Host | A copy of the committed graph | `canvas.on('change', listener)` |
| Export | Host | A PNG `Blob` | `canvas.exportPng(options)`, `viewerActions.onExport` |

## How host data reaches the screen

```mermaid
sequenceDiagram
  participant Host as Host app
  participant State as Graph state
  participant Layout as Layout adapter
  participant Routing as Edge routing
  participant Draw as Renderers
  participant User as User
  Host->>State: createWorkflowCanvas or setGraph
  State->>Layout: Graph snapshot, when automatic layout is on
  Layout-->>State: Node positions
  State->>Routing: Node boxes and edges
  Routing-->>Draw: Edge routes
  State->>Draw: Nodes and edges
  Draw->>User: Cards and edges in DOM and SVG
  User->>State: Gesture, such as a drag
  State->>State: Uncontrolled graph: commit the change
  State->>Host: Controlled graph: proposal through onChange
  Host->>State: Controlled graph: graphState.sync with the accepted graph
  State-->>Host: change event with a copy of the graph
```

You hand plain graph data to the canvas. The graph state holds the committed copy, a layout adapter can place the nodes, and the router computes a route for each edge.

Renderers draw cards and edges as DOM and SVG elements. The built-in card is the default; your own renderers replace it per node or edge `type`.

A user gesture changes the graph state directly when the graph is uncontrolled. When it is controlled, the gesture becomes a proposal, and nothing changes until your store accepts it with `graphState.sync`.
