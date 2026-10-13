<!-- Canonical source: bwd://docs/troubleshooting; section 264 -->
### `DESIGNER_LOCAL_WORKSPACE_INDEXEDDB_UNAVAILABLE`

**Symptom:** This browser offers no local database, so your work cannot be saved between visits.

**Cause:** Reading the IndexedDB factory threw, or the current runtime did not provide a factory with an open function, so browser-local persistence cannot begin.

**What to change:** Use a runtime that provides accessible IndexedDB and reopen the workspace; meanwhile export or otherwise preserve the work because this implementation has no durable local fallback.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-request-failed"></a>
