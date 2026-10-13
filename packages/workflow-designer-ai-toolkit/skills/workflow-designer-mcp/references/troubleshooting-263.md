<!-- Canonical source: bwd://docs/troubleshooting; section 263 -->
### `DESIGNER_LOCAL_WORKSPACE_MIGRATION_FAILED`

**Symptom:** The saved workspace could not be upgraded to the current storage format, so it was left alone.

**Cause:** The legacy workspace was valid and usable, but the transaction that would publish its current-schema envelope failed; the admitted legacy revision and state remain active without a successful format upgrade.

**What to change:** Preserve the retained state and retry loading after IndexedDB can commit the migration. Changing the valid workspace contents is not the correction.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-indexeddb-unavailable"></a>
