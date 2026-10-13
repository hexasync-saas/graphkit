<!-- Canonical source: bwd://docs/install-and-distribution; section 7 -->
## Dedicated extension

An installed VS Code `^1.90.0` and Red Hat YAML extension `>=1.22.0` provide the editor and YAML language service. Build the dedicated VSIX locally:

```sh
corepack yarn package:local
code --install-extension <generated-vsix> --force
```

Use the generated path printed by the packaging command. The VSIX includes the MCP server, playground and AI toolkit assets. Configure external clients explicitly through its commands; avoid duplicate VS Code server registration when the extension already provides the server.

