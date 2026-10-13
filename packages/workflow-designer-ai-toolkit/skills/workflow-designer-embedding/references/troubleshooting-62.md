<!-- Canonical source: bwd://docs/troubleshooting; section 62 -->
### `DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_STALE`

**Symptom:** Your work changed after the export preview, so the confirmation no longer applies; preview again.

**Cause:** The active profile/sample bundle state changed after previewExport issued the supplied preview, so its recorded active-state version no longer equals the session's current version.

**What to change:** Discard the stale preview and acknowledgement, preview the current active state again, review its findings, obtain a new acknowledgement when required, and emit using those new objects.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-malformed"></a>
