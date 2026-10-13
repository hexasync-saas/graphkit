<!-- Canonical source: bwd://docs/mcp-contract-surface; section 11 -->
### Request policy

| Request kind | Outcome | Returned revision or error |
| --- | --- | --- |
| recognized revision string | echo | requested revision |
| schema-valid unrecognized revision string | fallback | `2025-06-18` |
| malformed initialize request | reject | `-32602 InvalidParams` |

