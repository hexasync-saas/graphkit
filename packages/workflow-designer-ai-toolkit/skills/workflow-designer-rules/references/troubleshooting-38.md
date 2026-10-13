<!-- Canonical source: bwd://docs/troubleshooting; section 38 -->
### `DESIGNER_MCP_DOCTOR_EXECUTABLE_NOT_FOUND`

**Symptom:** The configured program could not be found on this machine; check the path in your settings.

**Cause:** Doctor had a trusted launch descriptor but could not resolve its command to an executable regular file: extension-owned mode checks the absolute runtime path, while published-npx and global-bin modes search the Doctor process's PATH. In-session Doctor emits the same code when process.execPath cannot be resolved.

**What to change:** Restore the executable required by the selected launch mode: use a built package-owned dist/stdio.js with the extension runtime, put npx on PATH for published-npx, or put workflow-designer-mcp on PATH for global-bin. Regenerate and reinstall the registration with resolveWorkflowDesignerMcpLaunchDescriptor rather than editing command/args to an unrecognised program, then rerun Doctor from the same environment the client uses.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-mcp-doctor-version-mismatch"></a>
