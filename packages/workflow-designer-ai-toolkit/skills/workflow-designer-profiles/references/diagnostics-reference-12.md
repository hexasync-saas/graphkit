<!-- Canonical source: bwd://docs/diagnostics-reference; section 12 -->
## Supplemental extension command codes

These are reported by VS Code commands rather than by the versioned model catalogue, so they do not contribute to its 270 entries or topic counts. There are 10.

| Code | What it means |
| --- | --- |
| `DESIGNER_PROFILE_COMMAND_NO_TARGET` | Supply a profile or bundle file as this command’s target, or open a profile folder first. |
| `DESIGNER_PROFILE_COMMAND_NO_SESSION` | This profile folder opened without saving, so it cannot be changed from the editor. |
| `DESIGNER_PROFILE_COMMAND_CANCELLED` | The operation was cancelled, so nothing was written. |
| `DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE` | The open profile folder could not be read as canonical profile and sample state. |
| `DESIGNER_MCP_COMMAND_NO_TARGET` | Supply the MCP client configuration file as this command’s target. |
| `DESIGNER_MCP_COMMAND_TARGET_NOT_LOCAL` | MCP client configuration can only be written to a local file on this machine. |
| `DESIGNER_MCP_COMMAND_NO_WORKSPACE` | Open a workspace folder before running the Workflow Designer MCP doctor. |
| `DESIGNER_MCP_COMMAND_PACKAGE_UNAVAILABLE` | The bundled Workflow Designer MCP package could not be loaded in this extension host. |
| `DESIGNER_MCP_COMMAND_PACKAGE_FAILED` | The bundled Workflow Designer MCP package failed while handling this command. |
| `DESIGNER_MCP_COMMAND_TARGET_UNREADABLE` | The MCP client configuration file exists but could not be read. |

