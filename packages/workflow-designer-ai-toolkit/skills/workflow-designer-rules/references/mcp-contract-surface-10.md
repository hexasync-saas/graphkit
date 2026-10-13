<!-- Canonical source: bwd://docs/mcp-contract-surface; section 10 -->
## Protocol negotiation

`2025-06-18` is the preferred revision and the fallback for a schema-valid unrecognized revision string; it is not the only supported revision. A request for any recognized revision in the closed set is echoed rather than rewritten or rejected. A malformed initialize request does not negotiate: it is rejected with `-32602 InvalidParams`.

| Revision | Preferred | Fallback | Recognized | On request |
| --- | --- | --- | --- | --- |
| `2025-06-18` | yes | yes | yes | echo |
| `2025-03-26` | no | no | yes | echo |
| `2024-11-05` | no | no | yes | echo |

