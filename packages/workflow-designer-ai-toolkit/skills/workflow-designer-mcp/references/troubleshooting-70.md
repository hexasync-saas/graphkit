<!-- Canonical source: bwd://docs/troubleshooting; section 70 -->
### `DESIGNER_BUNDLE_EXPORT_PREVIEW_INVALID`

**Symptom:** The export preview you confirmed did not come from this session, so the export was refused.

**Cause:** emitExport could not read its request as an ordinary record with an enumerable data property named preview, for example because the request is missing, malformed, accessor-backed, or has no preview property. An ordinary but unissued preview reaches the separate acknowledgement-mismatch diagnostic instead.

**What to change:** Pass an ordinary object whose preview data property is the exact object returned by this session's previewExport; include the acknowledgement data property only when required. Do not pass an accessor, omit preview, or wrap the preview under another field.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-codec-failed"></a>
