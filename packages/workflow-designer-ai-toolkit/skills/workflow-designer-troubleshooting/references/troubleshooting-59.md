<!-- Canonical source: bwd://docs/troubleshooting; section 59 -->
### `DESIGNER_BUNDLE_LIKELY_SECRET`

**Symptom:** A value stored under a sensitive-looking name may be a secret; check before sharing this bundle.

**Cause:** A complete export preview found a non-empty value below a field whose normalized name looks sensitive, or found a string matching a supported credential shape such as a bearer token, common API key, AWS access key, GitHub token, JWT, or private-key header. Profile-only and samples-only previews are not scanned for these findings.

**What to change:** Inspect the finding's memberPath, valuePath, and reason without exposing the value. Remove or replace an actual credential before sharing; if the value is intentionally included and is not a secret, explicitly acknowledge that exact current export preview before emission.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-secret-acknowledgement-required"></a>
