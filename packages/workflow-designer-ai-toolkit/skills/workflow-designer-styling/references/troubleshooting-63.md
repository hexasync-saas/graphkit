<!-- Canonical source: bwd://docs/troubleshooting; section 63 -->
### `DESIGNER_BUNDLE_MALFORMED`

**Symptom:** The bundle file is damaged or not a bundle at all, so it could not be opened.

**Cause:** The import source is not a copyable Uint8Array, the configured decoder throws or returns non-inert data, or the decoded envelope is not an ordinary record with exactly schemaVersion, kind, and members and exact member records containing path, section, and value. A non-safe-integer schemaVersion, unknown kind, non-array members, accessors, or malformed member fields also produces this refusal.

**What to change:** Use intact bytes produced for the same container codec and restore the exact inert envelope shape. Set schemaVersion to a safe integer, kind to profile-only, samples-only, or complete, members to an array, and every member to enumerable data properties path, section, and value. If compatible artifacts consistently fail decoding, repair the configured decoder before retrying; editing bundle content cannot fix a broken codec.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-version-unsupported"></a>
