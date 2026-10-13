<!-- Canonical source: bwd://docs/troubleshooting; section 71 -->
### `DESIGNER_BUNDLE_CODEC_FAILED`

**Symptom:** The bundle could not be packed or unpacked by the configured container format.

**Cause:** The configured container codec's encode method threw while encoding the already validated canonical envelope, or returned a value that is not a copyable intrinsic Uint8Array.

**What to change:** Repair or replace the host-supplied codec so encode accepts the canonical envelope and deterministically returns a real Uint8Array. Changing bundle content or blindly retrying cannot correct a codec that throws or returns the wrong type; retry export only after the codec implementation or configuration is fixed.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-sample-invalid"></a>
