<!-- Canonical source: bwd://docs/troubleshooting; section 36 -->
### `DESIGNER_MCP_CLIENT_CONFIG_STALE`

**Symptom:** Your editor settings changed after you reviewed them; review the new version before saving again.

**Cause:** The target config no longer matches the reviewed expectedTargetSha256 (or it now exists when 'absent' was reviewed), either immediately after locking or in the second compare-and-swap check just before rename; the same code is used when the config lock stays busy through all acquisition attempts.

**What to change:** Read and review the current target again, regenerate the proposed merged registration against those bytes, and call installWorkflowDesignerMcpRegistration with the current SHA-256 (or 'absent' only if the target is still absent). Do not reuse the old preview/hash; if the lock remained busy, let the active writer finish and then review the resulting current file before a new install attempt.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-mcp-client-config-write-failed"></a>
