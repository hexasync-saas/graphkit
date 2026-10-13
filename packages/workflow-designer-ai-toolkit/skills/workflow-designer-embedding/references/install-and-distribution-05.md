<!-- Canonical source: bwd://docs/install-and-distribution; section 5 -->
## Build from Graphkit

From the Graphkit repository root, use Node `>=22.13` for development and the repository-pinned Yarn `4.18.0`:

```sh
corepack yarn install
corepack yarn build:packages
```

Run the standalone playground with `corepack yarn playground`, or run the standalone stdio server with `corepack yarn mcp`. Neither command requires an extension. MCP stdout carries protocol messages; do not use it as an interactive shell.

