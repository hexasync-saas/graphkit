<!-- Canonical source: bwd://docs/troubleshooting; section 257 -->
### `DESIGNER_LOCAL_WORKSPACE_REVISION_EXHAUSTED`

**Symptom:** The workspace cannot record further saves safely; export your work and reset its local storage.

**Cause:** Advancing the current durable revision would produce a value outside the non-negative safe-integer revision contract, so no further save can be ordered safely.

**What to change:** Export the workspace and reset its browser-local storage, then start from a fresh revision. Retrying this workspace without resetting it is not valid.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-migrated"></a>
