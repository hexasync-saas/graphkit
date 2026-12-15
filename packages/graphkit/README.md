# @beehexa/graphkit

**A framework-free DOM and SVG canvas for node-and-edge graphs: routed edges, automatic layout, full keyboard access and PNG export, in the beehexa.design look out of the box.**

[Why graphkit](#why-graphkit) · [Install](#install) · [Quick start](#quick-start) · [Domain model](#domain-model) · [Capabilities](#capability-index) · [Theming](#theming-in-brief) · [Requirements](#browser-support-and-requirements) · [Migration](#migration) · [Licence](#licence)

## Why graphkit

- **No framework, no data model imposed.** Give it a container and plain `{ nodes, edges }`; it works in any page. Thin [Vue and React bindings](#vue-and-react) are available.
- **Edges that read well.** Every edge is routed around nodes, and long edges become jump links with a Back position.
- **Layout included.** Layered, staged, grid, force and group-aware layouts, with pinned nodes kept in place.
- **You stay in control of the data.** Run it uncontrolled, or make every user edit a proposal your store accepts.
- **Accessible by default.** Graph-order keyboard navigation, remappable shortcuts, localizable names, reduced motion and high contrast.
- **Finished look, fully themeable.** The beehexa.design look with no styling work; every colour is a `--graphkit-*` CSS variable you can override.

## Install

```sh
npm install @beehexa/graphkit
```

The package is ESM-only and ships its TypeScript types. It depends on `@beehexa/design-tokens` and `d3-interpolate`.

## Quick start

```ts
import '@beehexa/graphkit/theme.css';
import { createWorkflowCanvas } from '@beehexa/graphkit';

const host = document.querySelector<HTMLElement>('#graph')!;
host.style.height = '480px'; // the canvas fills its container, so give it a height

const canvas = createWorkflowCanvas(host, {
  nodes: [
    { id: 'start', label: 'Start', cardLook: { kindLabel: 'Trigger' }, position: { x: 0, y: 0 } },
    { id: 'finish', label: 'Finish', cardLook: { kindLabel: 'Action' }, position: { x: 320, y: 0 } },
  ],
  edges: [{ id: 'next', source: 'start', target: 'finish', label: 'then' }],
});
canvas.fitView();

// Release the canvas when the host unmounts.
canvas.destroy();
```

1. Import `@beehexa/graphkit/theme.css` once. It loads the Beehexa design tokens that the default look reads.
2. Call `createWorkflowCanvas(container, graph, options?)`. It returns the canvas handle.
3. Change the graph with `canvas.setGraph(graph)`, read it with `canvas.getSnapshot()`, and listen with `canvas.on('change', listener)`.

### Vue and React

| Framework | Package | Gives you |
| --- | --- | --- |
| Vue 3 | `@beehexa/graphkit.vue` | `GraphkitCanvas` component, `useGraphkit` composable, `createVueRenderer` |
| React 18 or 19 | `@beehexa/graphkit.react` | `GraphkitCanvas` component, `useGraphkit` hook, `createReactRenderer` |

Each binding has its own README with a component example, props, events and slots.

## Domain model

These terms are used the same way in every page of the documentation.

| Term | Meaning | API |
| --- | --- | --- |
| Host | The application that embeds the canvas and owns persistence | |
| Canvas | One mounted graph view and its controls | `createWorkflowCanvas`, `WorkflowCanvas` |
| Graph | Plain data: a list of nodes and a list of edges | `WorkflowCanvasGraph` |
| Node | A positioned element with an `id` and a `label` | `WorkflowCanvasNode` |
| Card | The built-in node look: title, kind line, icon tile, badges | node `cardLook` |
| Edge | A directed link from a `source` node to a `target` node | `WorkflowCanvasEdge` |
| Handle | A connection point on a node side, of kind `source` or `target` | `WorkflowCanvasHandle` |
| Group and frame | A group is a node with `group: { expanded }`; children set `parentId`. The canvas draws it as a frame with a header and a toggle | node `group`, `parentId` |
| Stage | An ordered column a node belongs to in staged or layered layout | node `layer`, `layoutWorkflowStaged` |
| Graph state | The committed graph inside the canvas, with change and proposal events | `canvas.graphState`, `GraphState` |
| Proposal | A change the user made that the host accepts, defers or rejects. Outcomes are `committed`, `proposed` or `cancelled` | `controlled`, `graphState.sync` |
| Viewport | The visible window `{ x, y, zoom }` over flow coordinates | `getViewport`, `setViewport` |
| Flow coordinates | Graph coordinates, independent of pan and zoom; screen coordinates are browser pixels | `screenToFlowPosition` |
| Route | The computed path of an edge around node obstacles | `getEdgeRoute` |
| Jump link | A long edge drawn as a chip that moves the view to its target | `jumps`, `jumpThreshold` |
| Layout adapter | A function that returns node positions for a graph | `createWorkflowLayeredLayout` |
| Trace | The upstream, downstream or both-way neighbourhood of a node, highlighted to a depth | `canvas.trace` |
| Renderer | Host drawing code with the contract `mount(element, context) → { update, dispose }` | `renderers`, `createWorkflowRendererRegistry` |
| Tone | A named colour role for badges, edges and annotations | `cardLook.tone`, edge `tone` |
| Theme | `theme.css`, the `--graphkit-*` variables and the `--bh-*` design tokens they fall back to | `@beehexa/graphkit/theme.css` |

### How host data reaches the screen

```mermaid
flowchart LR
  H[Host graph data] -->|createWorkflowCanvas or setGraph| S[Graph state]
  S --> L[Layout adapter]
  L -->|positions| S
  S --> R[Edge routing]
  R --> D[Renderers: cards, edges, custom]
  D --> C[Canvas DOM and SVG]
  U[User gesture] --> C
  C -->|proposal| P{Controlled?}
  P -->|no| S
  P -->|yes| H2[Host store accepts]
  H2 -->|graphState.sync| S
  S -->|change events| H
```

## Capability index

Each page lives in the package under `docs/` (they are not links here because this page is also shown on npm). The index of all pages is `docs/README.md`.

| Capability | What it gives you | Key API | Page |
| --- | --- | --- | --- |
| Rendering and the default look | Cards, edges, labels, markers, stacking and measurement in the beehexa.design look | `cardLook`, `defaultEdgeOptions`, `zIndexMode` | `docs/rendering.md` |
| Graph data and updates | Load, replace, control, save, reset and observe the graph | `setGraph`, `getSnapshot`, `graphState`, `serializeWorkflowGraph` | `docs/graph-data.md` |
| Editing | Undo and redo, copy and paste, insert or remove nodes in one transaction | `createWorkflowHistory`, `copyWorkflowSelection`, `planInsertNodeOnEdge` | `docs/editing.md` |
| Groups and frames | Collapsible groups, reparenting and ungrouping | node `group`, `changeParent`, `planWorkflowUngroup` | `docs/groups.md` |
| Layout | Automatic, staged, grid, force and group-aware layout with pinned nodes | `autoRelayout`, `layoutWorkflowStaged`, `createWorkflowLayeredLayout` | `docs/layout.md` |
| Edge routing | Edges routed around nodes, measured outlines, rotated nodes | `routing`, `getEdgeRoute` | `docs/routing.md` |
| Viewport and navigation | Fit, zoom, controlled viewport, jump links and Back, minimap | `fitView`, `fitViewAsync`, `navigation`, `minimap` | `docs/viewport.md` |
| Find and trace | Search a node; highlight what feeds it or follows it | `setFindOpen`, `search`, `trace` | `docs/find-and-trace.md` |
| Selection, dragging and deletion | Select, box-select, drag with snapping and auto-pan, delete with a key | `gesture`, `alignment`, `interaction`, `keymap.delete` | `docs/interaction.md` |
| Connections and handles | Draw, validate and reconnect edges; style the connection line | `connection`, `handles`, `edgesReconnectable` | `docs/connections.md` |
| Resize and edit geometry | Resize nodes, bend edges, rotate nodes | `resizable`, `addEdgeControlPoint`, `bindWorkflowNodeRotation` | `docs/resize.md` |
| Whiteboard | Annotations, lasso selection and an exact eraser | `createWorkflowWhiteboard` | `docs/whiteboard.md` |
| Controls, panels and overlays | Control dock, detail panel, legend, status and host overlays | `controlsPolicy`, `viewerActions`, `panel`, `createOverlayRenderer` | `docs/controls-and-panels.md` |
| Accessibility and keyboard | Keymap, keyboard navigation, names, reduced motion | `keymap`, `accessibility`, `texts` | `docs/accessibility.md` |
| Export to PNG | Full-graph PNG with resolvers for hard content | `exportPng`, `exportWorkflowPng` | `docs/export.md` |
| Theming and tones | CSS variables, tones, dark mode and high contrast | `--graphkit-*`, `cardTones`, `edgePresentation.tones` | `docs/theming.md` |
| Custom renderers | Your own nodes, edges, labels and handles | `renderers`, `createWorkflowDomRenderer` | `docs/renderers.md` |
| Large graphs | Viewport culling and progressive mounting | `onlyRenderVisibleElements`, `culling`, `progressive` | `docs/large-graphs.md` |
| API reference | Every event, options and methods by capability, standalone utilities | `canvas.on` | `docs/api-reference.md` |

## Theming in brief

| Layer | What to do |
| --- | --- |
| Default look | Import `@beehexa/graphkit/theme.css`. Light and dark follow `data-theme` or the system colour scheme |
| Your colours | Set `--graphkit-*` variables on the canvas container or an ancestor, for example `--graphkit-edge` or `--graphkit-dock-radius` |
| High contrast | Set `data-bh-contrast="high"`; the canvas switches to the `--graphkit-contrast-*` roles |
| Tones | Use `blue`, `red`, `green`, `yellow` or `success`, `warning`, `danger`, `info`; add your own with `cardTones` and `edgePresentation.tones` |

Every default is a zero-specificity `:where()` rule or a `var()` fallback, so your CSS always wins. `theme.css` lists every variable; `docs/theming.md` groups them by component.

## Browser support and requirements

| Requirement | Detail |
| --- | --- |
| Module format | ESM only, compiled to current ECMAScript (`ESNext`). Bundle it for your browser targets |
| Browsers | Current evergreen browsers. Browser tests run in Chromium; some export and hit-testing paths are verified in Chromium only, as noted on their pages |
| Optional browser APIs | `ResizeObserver`, the Popover API, CSS Typed OM and `currentCSSZoom` improve measurement and placement; the canvas has documented fallbacks when they are missing |
| Container | An element with an explicit height |
| Stylesheet | `@beehexa/graphkit/theme.css`, loaded once |
| Content Security Policy | PNG export needs a local `about:blank` frame and inline styles (see `docs/export.md`) |
| Vue binding | Vue 3.5 or later |
| React binding | React and React DOM 18.2 or 19 |

graphkit does not claim feature parity with Vue Flow. Several options offer Vue Flow semantics as an opt-in value `'vue-flow'`.

## Migration

Moving from `@beehexa/hexasync-workflow-vanilla`? `MIGRATION.md`, shipped in this package, lists every renamed class, CSS variable, attribute and tone, every removed export, and how to restore each earlier default.

## Licence

Source-available; see `LICENSE` in the package. Website: https://www.beehexa.com/

The built-in icons (`src/default-icons.ts`) come from two icon sets. Both notices are kept in full in that file and in the built JavaScript.

| Icon set | Icons | Licence | Copyright |
| --- | --- | --- | --- |
| [Lucide](https://lucide.dev) 1.62.0 | All other built-in icons (path data) | ISC | (c) 2026 Lucide Icons and Contributors |
| [Feather](https://feathericons.com) | plus, minus, download, search, minimize-2, lock, chevron-down, chevron-right | MIT | (c) 2013-present Cole Bemis |
