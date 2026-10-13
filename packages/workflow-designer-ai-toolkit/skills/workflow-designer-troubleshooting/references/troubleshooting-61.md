<!-- Canonical source: bwd://docs/troubleshooting; section 61 -->
### `DESIGNER_BUNDLE_SECRET_ACKNOWLEDGEMENT_MISMATCH`

**Symptom:** The confirmation you gave does not match what is in the current export preview.

**Cause:** The export preview is not an issued preview with its original contentDigest, or the supplied acknowledgement was not issued for that exact preview, active-state version, and digest. Reusing an acknowledgement from another preview or constructing either object cannot satisfy the identity checks.

**What to change:** Generate a preview from the same exchange session, leave its digest unchanged, acknowledge that exact preview after reviewing its findings, and pass both exact returned objects to emitExport. Do not clone, reconstruct, edit, or mix preview and acknowledgement objects.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-secret-acknowledgement-stale"></a>
