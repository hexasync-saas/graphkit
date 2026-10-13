<!-- Canonical source: bwd://docs/troubleshooting; section 266 -->
### `DESIGNER_LOCAL_WORKSPACE_TRANSACTION_FAILED`

**Symptom:** A group of local storage operations failed together, so none of them took effect.

**Cause:** The store could not create the read-write transaction, the transaction failed or aborted before a request-specific or commit-specific failure applied, or it completed without a planned result.

**What to change:** Retry the complete operation after IndexedDB transactions are available. Treat the group as atomic: none of its intended state should be assumed durable.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-session-disposed"></a>
