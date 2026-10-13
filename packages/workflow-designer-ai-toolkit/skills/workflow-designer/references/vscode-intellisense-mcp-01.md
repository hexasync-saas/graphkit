<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 1 -->
# The VS Code extension, IntelliSense, and MCP

The `beehexa-corp.workflow-designer-vscode@2608.20.17` extension targets VS Code `^1.90.0` and runs as a `workspace` extension. Capability follows the workspace extension-host runtime, not the UI location: process commands require an observed Node runtime, while filesystem commands require observed `workspace.fs`.

