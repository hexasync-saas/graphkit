<!-- Canonical source: bwd://docs/troubleshooting; section 32 -->
### `DESIGNER_MCP_CLIENT_UNSUPPORTED`

**Symptom:** The editor or assistant you named is not one of the hosts this designer is known to support.

**Cause:** MCP registration generation could not find the requested clientId in workflowDesignerMcpClientProfiles, or found a profile explicitly labelled unsupported. The current explicitly unsupported ids are claude-desktop, antigravity, and gemini-compatible; an arbitrary model or product name is also unsupported because it has no matrix row.

**What to change:** Use the exact id of a matrix host that is not labelled unsupported. For evidence-backed automatic registration/install, use vscode-copilot, claude-code, or codex and supply the truthful installed version and platform; cursor, windsurf, qwencode, and generic-stdio only produce manual guidance. Changing the version or retrying cannot make an unknown or explicitly unsupported client supported; that requires new admitted host evidence and a product matrix change.

**Related Guidelines topic:** [`onboarding`](bwd://topic/onboarding)

<a id="troubleshooting-designer-mcp-client-version-untested"></a>
