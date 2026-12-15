# Changelog: @beehexa/graphkit.react

## Unreleased

First release. A thin React binding over `@beehexa/graphkit`, for React 18
and 19:

- `GraphkitCanvas` mounts `createWorkflowCanvas`, follows the `graph` prop and
  passes the canvas handle to its `ref`.
- `useGraphkit` follows a canvas or graph state through
  `useSyncExternalStore`.
- `createReactRenderer` draws a node, edge, edge label or handle with a React
  component.
