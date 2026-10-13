<!-- Canonical source: bwd://docs/troubleshooting; section 267 -->
### `DESIGNER_LOCAL_WORKSPACE_SESSION_DISPOSED`

**Symptom:** This saving session has been closed and can no longer read or write your work.

**Cause:** A persistence-session operation was requested after that session had been disposed, so it is no longer permitted to read or write through its store coordination state.

**What to change:** Open a new persistence session from the durable workspace and apply the operation there. Retrying on the disposed session cannot succeed.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-insecure-context"></a>
