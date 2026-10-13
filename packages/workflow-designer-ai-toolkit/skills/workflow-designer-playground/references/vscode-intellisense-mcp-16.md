<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 16 -->
## Independent client setup

The stdio MCP server does not require VS Code. The AI toolkit offers explicit, independent client configuration and useful skills. A plugin bundles skills and MCP configuration; skills-only installation remains useful without an MCP process.

Build the Graphkit packages, then run the toolkit binary from the installed package. Preview any configuration change first:

```sh
workflow-designer-ai-toolkit install --client claude --scope project --skills-only --dry-run
workflow-designer-ai-toolkit install --client claude --scope project --skills-only
workflow-designer-ai-toolkit install --client codex --scope project --mcp-only --mcp-package=/absolute/path/to/workflow-designer-mcp.tgz --dry-run
workflow-designer-ai-toolkit install --client codex --scope project --mcp-only --mcp-package=/absolute/path/to/workflow-designer-mcp.tgz
```

Use a self-contained MCP archive, or supply its local dependency closure when launching package archives directly. The explicit local launch is `npx --yes --package=<absolute MCP archive> workflow-designer-mcp`, not a bare archive path.

The toolkit supports Claude, Codex, Cursor, Antigravity, pi, OpenClaw and VS Code configuration formats. Configuring a format does not certify every client version. Claude and Codex authenticate to their model providers independently; a client authentication failure does not show that the MCP server failed.

| Client | Project target | MCP entry key |
| --- | --- | --- |
| Claude Code | `.mcp.json` | `mcpServers` |
| Codex | `.codex/config.toml` | `mcp_servers` |
| Cursor | `.cursor/mcp.json` | `mcpServers` |
| VS Code without the dedicated extension | `.vscode/mcp.json` | `servers` |

Toolkit writes preserve unrelated client settings, support dry-run, and do not install the playground. Re-running the same installation is idempotent. External agents are not configured silently when an extension activates.

