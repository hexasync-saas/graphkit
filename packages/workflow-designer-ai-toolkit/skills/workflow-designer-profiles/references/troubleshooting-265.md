<!-- Canonical source: bwd://docs/troubleshooting; section 265 -->
### `DESIGNER_LOCAL_WORKSPACE_REQUEST_FAILED`

**Symptom:** A single read or write against local storage failed; try the action again.

**Cause:** An individual object-store get or put request failed, or constructing the object-store request/transaction plan threw, so the enclosing transaction was aborted as a request failure.

**What to change:** Retry the whole load or save after the browser can complete IndexedDB requests; do not assume the failed request or any companion operation took effect.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-transaction-failed"></a>
