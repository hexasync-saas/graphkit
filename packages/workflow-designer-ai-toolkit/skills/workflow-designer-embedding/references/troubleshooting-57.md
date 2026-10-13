<!-- Canonical source: bwd://docs/troubleshooting; section 57 -->
### `DESIGNER_PROFILE_YAML_SIZE_LIMIT_EXCEEDED`

**Symptom:** The profile text is larger than the fixed size limit for an import or export.

**Cause:** Imported YAML is larger than DESIGNER_PROFILE_LIMITS.maxYamlBytes (2 MiB), or exporting the compiled profile would produce canonical UTF-8 YAML beyond that same fixed limit.

**What to change:** Reduce the profile's serialized content until its canonical UTF-8 YAML is at most 2 MiB, then prepare or export it again. The limit is a fixed contract, not a per-request setting.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-profile-import-preview-invalid"></a>
