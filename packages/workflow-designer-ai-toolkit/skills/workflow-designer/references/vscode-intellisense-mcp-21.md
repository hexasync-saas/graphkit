<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 21 -->
## Read the knowledge index

After changing configuration, restart the affected agent session so it loads the new MCP server entry. Start it from the consumer project that owns the configuration, not from a required source checkout.

Request the knowledge index through the configured client's MCP connection:

```json
{
  "method": "resources/read",
  "params": {
    "uri": "bwd://index"
  }
}
```

Inspect the protocol response: it comes from server `beehexa-workflow-designer`, identifies `bwd://index`, has `text/markdown` media type, and contains non-empty Markdown headed “Workflow Designer MCP — complete resource index.” If the client surface cannot issue or expose that protocol read, the read remains unverified; use an MCP protocol client against this saved registration rather than claiming Claude Code UI success. An unreadable or empty response is also unverified. Recover by rebuilding, rerunning Doctor, and issuing `resources/read` for `bwd://index` again before trusting the client.
