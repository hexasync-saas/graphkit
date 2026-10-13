<!-- Canonical source: bwd://docs/troubleshooting; section 261 -->
### `DESIGNER_LOCAL_WORKSPACE_QUARANTINE_FAILED`

**Symptom:** A damaged saved state could not be set aside, so it may be reported again.

**Cause:** The store identified an inadmissible current record but the IndexedDB transaction that would replace it with a quarantined record and usable restored state did not complete.

**What to change:** Retry the load after IndexedDB can write transactions, or export the retained usable state and reset local storage. The damaged record can be reported again until quarantine succeeds.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-store-closed"></a>
