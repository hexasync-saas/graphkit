<!-- Canonical source: bwd://docs/troubleshooting; section 69 -->
### `DESIGNER_BUNDLE_IMPORT_PREVIEW_INVALID`

**Symptom:** The import preview you confirmed is stale, altered, or from another session; preview the bundle again.

**Cause:** activateImport received a preview that was not issued by this exchange session for its current active-state version, or activation could not atomically apply the canonical profile preview and bounded sections. Forged, copied, modified, cross-session, and stale previews are refused while retaining the active state.

**What to change:** Call prepareImport in the same exchange session, require an ok result, and pass its exact preview object unchanged to activateImport before any other import changes active state. If atomic activation still fails, discard that preview and correct the underlying session/profile integration before preparing a fresh one; retrying the same rejected preview is not valid.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-export-preview-invalid"></a>
