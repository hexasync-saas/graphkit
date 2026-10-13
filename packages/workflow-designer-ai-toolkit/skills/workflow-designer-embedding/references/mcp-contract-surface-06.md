<!-- Canonical source: bwd://docs/mcp-contract-surface; section 6 -->
### Resource templates

`bwd://catalog/documentation` is a navigation index, not the lookup bodies. Each row names one `{topicId, kind, key}` lookup identity and the URI of its fragment; `resources/templates/list` advertises the one template below, and `resources/read` returns each fragment as one JSON part.

| URI template | MIME type |
| --- | --- |
| `bwd://catalog/documentation/{topicId}/{kind}/{key}` | `application/json` |

