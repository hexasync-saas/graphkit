<!-- Canonical source: bwd://docs/troubleshooting; section 37 -->
### `DESIGNER_MCP_CLIENT_CONFIG_WRITE_FAILED`

**Symptom:** The editor settings could not be saved safely, so your existing settings were left untouched.

**Cause:** Atomic publication failed with an I/O error not classified as an unsafe target/config or stale compare-and-swap: for example, the lock, temporary file, fsync, directory open, or rename could not be completed. The installer removes its temporary file and does not report installation unless rename committed.

**What to change:** Make the explicit target's parent directory present and writable and ensure the filesystem permits creating the lock and temporary files and atomically renaming within that directory. Then read and review the target again and retry with its current SHA-256; do not bypass atomic publication or overwrite the file directly.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-mcp-doctor-executable-not-found"></a>
