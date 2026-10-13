<!-- Canonical source: bwd://docs/troubleshooting; section 60 -->
### `DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_REQUIRED`

**Symptom:** Confirm you accept the possible secrets flagged in this bundle before it can be exported.

**Cause:** emitExport was called for a current preview with one or more likely-secret findings but no acknowledgement was supplied.

**What to change:** After reviewing every finding, call acknowledgeExport with that exact current preview and pass the returned acknowledgement together with the same preview to emitExport. Prefer removing real credentials and generating a fresh preview rather than acknowledging them.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-secret-acknowledgement-mismatch"></a>
