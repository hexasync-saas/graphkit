<!-- Canonical source: bwd://docs/troubleshooting; section 28 -->
### `DESIGNER_PROFILE_VERSION_UNSUPPORTED`

**Symptom:** The profile declares a version this designer does not support; update the profile to the supported version.

**Cause:** The profile presented to the direct profile compiler or core compatibility gate has no schemaVersion or a schemaVersion that is not exactly the supported DESIGNER_PROFILE_SCHEMA_VERSION (currently 1). YAML import emits the same code for an explicitly declared version other than 0 or 1; version 0 is the only legacy version the importer migrates automatically.

**What to change:** Produce a complete DesignerProfile v1 and set schemaVersion to 1; use the onboarding $.starterProfile/canonical starter-profile example as the known-valid base rather than only relabelling an incompatible document. For YAML v0, use prepareDesignerProfileYamlImport so its implemented v0-to-v1 migration runs. No automatic migration exists for any other version, so such a profile must be converted to the v1 contract before retrying.

**Related Guidelines topic:** [`onboarding`](bwd://topic/onboarding)

<a id="troubleshooting-designer-guideline-topic-not-found"></a>
