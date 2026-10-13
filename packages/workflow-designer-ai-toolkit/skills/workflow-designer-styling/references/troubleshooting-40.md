<!-- Canonical source: bwd://docs/troubleshooting; section 40 -->
### `DESIGNER_MCP_DOCTOR_PROTOCOL_NEGOTIATION_FAILED`

**Symptom:** The configured program would not agree on a shared conversation protocol, so the connection check failed.

**Cause:** The executable was launched and probed, but initialize did not return a result that admits the required MCP protocol; in-session Doctor emits the same code when the transport reports a negotiated protocol different from WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION.

**What to change:** Replace or re-register the server with the Workflow Designer MCP package that supports the registration's WORKFLOW_DESIGNER_MCP_PROTOCOL_VERSION, and ensure the client actually launches that generated descriptor. Do not force a protocol literal in the config; client and server must negotiate one of the server's implemented protocol versions.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-mcp-doctor-workspace-inaccessible"></a>
