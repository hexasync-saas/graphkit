<!-- Canonical source: bwd://docs/troubleshooting; section 67 -->
### `DESIGNER_BUNDLE_MEMBER_DUPLICATE`

**Symptom:** The same file appears twice inside the bundle, so its contents are ambiguous.

**Cause:** Two or more decoded members have the same canonical path, leaving more than one value for one bundle identity.

**What to change:** Keep exactly one member for each path, including at most one designer.yaml and one samples/<id>.yaml per sample ID. Rename a genuinely distinct sample with a new safe ID and update its internal identity, or remove the duplicate.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-profile-invalid"></a>
