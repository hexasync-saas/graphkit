<!-- Canonical source: bwd://docs/troubleshooting; section 258 -->
### `DESIGNER_LOCAL_WORKSPACE_MIGRATED`

**Symptom:** The saved workspace was upgraded to the current storage format and is ready to use.

**Cause:** A valid legacy version-0 workspace record was loaded and atomically rewritten in the current local storage envelope while preserving its revision and admitted state.

**What to change:** No correction or retry is required. Review the restored workspace before continuing, as requested by the diagnostic's action detail.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-local-workspace-record-quarantined"></a>
