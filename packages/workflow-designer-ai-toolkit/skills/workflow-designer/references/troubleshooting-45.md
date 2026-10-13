<!-- Canonical source: bwd://docs/troubleshooting; section 45 -->
### `DESIGNER_RELEASE_COHORT_INCOMPATIBLE`

**Symptom:** The pieces in play come from releases that are not meant to run together; align their versions.

**Cause:** The extension's actual bundled component version, protocol version, or BOM hash differs byte-for-byte from the generated expected release cohort. Missing/non-string values are treated as mismatches, and every mismatched component/protocol plus the BOM hash receives its own diagnostic.

**What to change:** Use safeDetails.component or safeDetails.protocol and the expected/actual values to replace the mixed artifact with one coherent generated release cohort: align every package and protocol to the expected exact versions and regenerate/rebuild the BOM when producing a release. At runtime, reinstall the matching extension/package set; do not select a semver fallback, download a substitute dynamically, or suppress the fail-closed gate.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)

<a id="troubleshooting-designer-host-registration-invalid"></a>
