<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 17 -->
## Extension MCP provider

The dedicated extension attempts native-provider registration in a Node extension host when the VS Code MCP API is available. It supplies definitions for eligible file-backed workspace folders. A browser-only host cannot launch the Node process. Missing provider availability does not disable profile commands, Guidelines or the standalone MCP server.

Do not add a second VS Code MCP registration when the dedicated extension already offers the server. The toolkit's extension-aware route avoids that duplication.

