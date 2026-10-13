<!-- Canonical source: bwd://docs/troubleshooting; section 55 -->
### `DESIGNER_PROFILE_YAML_ALIAS_FORBIDDEN`

**Symptom:** The profile text reuses a block by reference, which imports do not allow; write the values out in full.

**Cause:** The parsed YAML tree contains an alias or declares an anchor. Profile imports deliberately disable YAML reference reuse even when the referenced values would otherwise be valid.

**What to change:** Remove every &anchor and *alias at the reported paths and write each referenced value out in full, then prepare a new import preview.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-profile-yaml-tag-forbidden"></a>
