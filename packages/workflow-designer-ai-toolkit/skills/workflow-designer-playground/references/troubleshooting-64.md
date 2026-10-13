<!-- Canonical source: bwd://docs/troubleshooting; section 64 -->
### `DESIGNER_BUNDLE_VERSION_UNSUPPORTED`

**Symptom:** The bundle was written in a format version this designer does not support.

**Cause:** The decoded bundle declares a safe-integer schemaVersion other than the only implemented bundle schema version, 1.

**What to change:** Provide a bundle with schemaVersion 1, normally by exporting it with a compatible current producer. The bundle importer implements no migration for another bundle schema version, so retrying the unchanged artifact is not valid; it must be converted or re-exported outside this import attempt.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-member-path-unsafe"></a>
