<!-- Canonical source: bwd://docs/troubleshooting; section 255 -->
### `DESIGNER_LOCAL_WORKSPACE_OPEN_FAILED`

**Symptom:** The saved workspace could not be opened in this browser, so you are starting empty.

**Cause:** Opening or upgrading the configured IndexedDB database threw, was blocked, emitted an error, returned no database, or failed while creating the required object store.

**What to change:** Retry from a fresh page or store after the browser can open and upgrade the local database without being blocked; until then, preserve work outside this unavailable local store because the load falls back to the supplied starting state.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-revision-conflict"></a>
