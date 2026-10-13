<!-- Canonical source: bwd://docs/troubleshooting; section 58 -->
### `DESIGNER_PROFILE_IMPORT_PREVIEW_INVALID`

**Symptom:** The import preview you confirmed did not come from this session, so the import was refused.

**Cause:** activateDesignerProfileImport received an object that is not the exact preview object issued by a successful prepareDesignerProfileYamlImport call in this loaded module. A reconstructed, copied, forged, or modified-looking object has no issuance identity even if its fields match.

**What to change:** Call prepareDesignerProfileYamlImport again, require an ok result, and pass result.preview unchanged and by identity directly to activateDesignerProfileImport. Do not serialize, clone, or rebuild the preview.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-likely-secret"></a>
