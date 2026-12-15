# Changelog: @beehexa/graphkit.vue

## Unreleased

First release. A thin Vue 3 binding over `@beehexa/graphkit`:

- `GraphkitCanvas` mounts `createWorkflowCanvas`, follows the `graph` prop and
  exposes the canvas handle.
- `useGraphkit` follows a canvas or graph state through `shallowRef`s.
- `createVueRenderer` draws a node, edge, edge label or handle with a Vue
  component.
