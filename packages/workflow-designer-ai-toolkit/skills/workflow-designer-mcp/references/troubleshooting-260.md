<!-- Canonical source: bwd://docs/troubleshooting; section 260 -->
### `DESIGNER_LOCAL_WORKSPACE_RECORD_CORRUPT`

**Symptom:** The most recent saved state is damaged; an earlier usable state was kept instead.

**Cause:** The current stored workspace record failed admission and the attempt to publish its quarantine also failed, so only the usable prior revision or fallback remains active.

**What to change:** Keep and export the retained usable state, then retry loading after IndexedDB writes work so the damaged record can be quarantined, or reset the local workspace. Do not treat the corrupt current record as recoverable workspace data.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-quarantine-failed"></a>
