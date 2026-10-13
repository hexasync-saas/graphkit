<!-- Canonical source: bwd://docs/troubleshooting; section 254 -->
### `DESIGNER_LOCAL_WORKSPACE_COMMIT_FAILED`

**Symptom:** Saving the workspace did not complete, so the previously saved state is still in place.

**Cause:** An IndexedDB write was issued, but the read-write transaction aborted before commit; the store therefore reports failure and retains the prior durable revision.

**What to change:** Keep the retained revision and retry the complete save or flush after IndexedDB can commit transactions again; do not assume any part of the candidate became durable.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-open-failed"></a>
