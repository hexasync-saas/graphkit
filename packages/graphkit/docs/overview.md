# @beehexa/graphkit

A framework-free DOM and SVG canvas for node-and-edge graphs, with routed edges, automatic layout, full keyboard access and PNG export, in the beehexa.design look.

## Why graphkit

- **No framework, no imposed data model.** You give it a container and plain `{ nodes, edges }`, and it works in any page.
- **Edges that read well.** Every edge is routed around nodes. Long edges become jump links with a Back position.
- **Layout included.** Layered, staged, grid, force and group-aware layouts keep pinned nodes in place.
- **You control the data.** Run the canvas uncontrolled, or make every user edit a proposal that your store accepts.
- **Accessible by default.** Graph-order keyboard navigation, remappable shortcuts, localizable names, reduced motion and high contrast.
- **Finished look, fully themeable.** The beehexa.design look needs no styling work. Every colour is a `--graphkit-*` CSS variable you can override.

## Install

```sh
npm install @beehexa/graphkit
```

The package is ESM-only and ships its TypeScript types. It depends on `@beehexa/design-tokens` and `d3-interpolate`.

## Packages

| Package | What it gives you | Install |
| --- | --- | --- |
| `@beehexa/graphkit` | The canvas, layout, routing, interaction, theme and PNG export, for any page | `npm install @beehexa/graphkit` |
| `@beehexa/graphkit.vue` | For Vue 3.5 or later: the `GraphkitCanvas` component, the `useGraphkit` composable and `createVueRenderer` | `npm install @beehexa/graphkit @beehexa/graphkit.vue vue` |
| `@beehexa/graphkit.react` | For React 18.2 or 19: the `GraphkitCanvas` component, the `useGraphkit` hook and `createReactRenderer` | `npm install @beehexa/graphkit @beehexa/graphkit.react react react-dom` |

Each binding package has its own README with a quick start, props, events and limits.
