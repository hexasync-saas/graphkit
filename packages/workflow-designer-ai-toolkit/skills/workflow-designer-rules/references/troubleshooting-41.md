<!-- Canonical source: bwd://docs/troubleshooting; section 41 -->
### `DESIGNER_MCP_DOCTOR_WORKSPACE_INACCESSIBLE`

**Symptom:** The working folder set for the connection cannot be reached; pick a folder that exists and is readable.

**Cause:** The effective working directory (launch.cwd when declared, otherwise the requested workspacePath; process.cwd() in an in-session check) is not an existing directory that the process can both read and traverse.

**What to change:** Set launch.cwd/workspacePath to an existing directory and grant the MCP process read and execute/traverse permission on it and its path components. Regenerate the registration if cwd changes, reinstall its exact entry, and run Doctor in that accessible workspace.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-mcp-doctor-baseline-call-failed"></a>
