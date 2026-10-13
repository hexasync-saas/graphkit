<!-- Canonical source: bwd://docs/examples; section 4 -->
## Retrieval snippet

An MCP client retrieves one validated example by sending these `tools/call` params. The `bwd_generate_example` tool and the `starter-profile` example are listed in [Current MCP contract surface](mcp-contract-surface-01.md).

```json
{
  "name": "bwd_generate_example",
  "arguments": {
    "exampleId": "starter-profile"
  }
}
```

The tool result is one text content part holding a JSON envelope whose `data` field is the example record. [`bwd://example/starter-profile`](bwd://example/starter-profile) serves the same example as a Markdown document through `resources/read`.

