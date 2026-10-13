<!-- Canonical source: bwd://docs/troubleshooting; section 262 -->
### `DESIGNER_LOCAL_WORKSPACE_STORE_CLOSED`

**Symptom:** Local saving is shut down for this page; reload before trying to save again.

**Cause:** A load or save reached a store whose close had begun or completed, or the database open completed only after the store had closed.

**What to change:** Create or reload a live persistence store and repeat the operation there. The closed store cannot be reopened by retrying the same instance.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-migration-failed"></a>
