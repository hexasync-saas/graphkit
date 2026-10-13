<!-- Canonical source: bwd://docs/troubleshooting; section 259 -->
### `DESIGNER_LOCAL_WORKSPACE_RECORD_QUARANTINED`

**Symptom:** A damaged saved state was set aside and a known-good starting state was restored for you.

**Cause:** The current stored workspace could not be admitted, so its raw value was retained in the bounded quarantine and the last valid revision, or the validated bootstrap when no last-valid state existed, was restored.

**What to change:** Inspect the quarantine or reset the local workspace, and review the restored state before editing. The quarantine already succeeded, so retrying the same load is not a required correction.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-record-corrupt"></a>
