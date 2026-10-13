<!-- Canonical source: bwd://docs/troubleshooting; section 68 -->
### `DESIGNER_BUNDLE_PROFILE_INVALID`

**Symptom:** The profile inside the bundle is not valid, so the bundle could not be used.

**Cause:** The designer.yaml member could not be cloned and admitted as inert profile data, exported/prepared through the canonical profile YAML boundary, or validated as a DesignerProfile. The bundle diagnostic's safeDetails may carry the underlying profileCode and diagnosticIndex.

**What to change:** Correct designer.yaml according to each underlying profileCode and its profile diagnostic path, including portability, schema, size, theme, and rule failures, then prepare the bundle again. Keep the member as inert portable data rather than compiled objects, functions, handles, or host state.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-import-preview-invalid"></a>
