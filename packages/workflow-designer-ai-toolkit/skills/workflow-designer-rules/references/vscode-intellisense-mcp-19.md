<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 19 -->
## Safe configuration write

The installer uses an optimistic SHA-256 precondition and an atomic replacement. Never guess the precondition or retry a rejected write with a new value before inspecting the file.

| Existing target | `--expected-sha256` | Observable result | Action |
| --- | --- | --- | --- |
| Absent | absent | Install creates the target | Use `absent` only after confirming `<repository-root>/.mcp.json` does not exist. |
| Present and unchanged | Current file SHA-256 | Install merges the server and retains unrelated entries | Run `sha256sum <repository-root>/.mcp.json`, inspect the file, and pass the displayed 64-character lowercase digest. An existing object under `beehexa-workflow-designer`, including a foreign object-valued registration, is replaced by the exact generated entry; unrelated keys and servers are retained. |
| Present but changed | Stale SHA-256 | Install rejects the write and changes nothing | On `DESIGNER_MCP_CLIENT_CONFIG_STALE`, reopen the file, review the concurrent change, calculate its new digest, and deliberately retry only if the replacement is still wanted. |

| Rejection | Diagnostic | Repair or relocation |
| --- | --- | --- |
| Malformed JSON or an unsafe decoded configuration shape | `DESIGNER_MCP_CLIENT_CONFIG_INVALID` | Repair the JSON and inspect every retained entry, or move it aside and create a reviewed regular `.mcp.json`; then calculate the current hash. |
| Target or any path component is a symlink, or the target is not a regular file | `DESIGNER_MCP_CLIENT_CONFIG_INVALID` | Relocate to a canonical, symlink-free absolute parent and regular file; do not replace the symlink or special file in place. |
| Existing or merged configuration exceeds the public byte/depth/key/string limits | `DESIGNER_MCP_CLIENT_CONFIG_INVALID` | Remove reviewed obsolete data or choose a separate supported target; never truncate the file. |
| Non-absolute, non-canonical, colliding, or otherwise unsafe target | `DESIGNER_MCP_CLIENT_CONFIG_INVALID` | Resolve the canonical repository root and use its absolute regular `.mcp.json` target. |
| Atomic staging, rename, or publication fails | `DESIGNER_MCP_CLIENT_CONFIG_WRITE_FAILED` | Check parent-directory write permission, free space, and filesystem support for atomic rename; repair or relocate, then rerun with a freshly reviewed precondition. |

