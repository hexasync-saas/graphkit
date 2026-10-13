<!-- Canonical source: bwd://docs/troubleshooting; section 72 -->
### `DESIGNER_BUNDLE_SAMPLE_INVALID`

**Symptom:** A sample inside the bundle is invalid or filed under the wrong name.

**Cause:** A sample member is not an exact inert {design,id,workflow} record, its ID is unsafe or differs from samples/<id>.yaml, its workflow identity/name or nested ownership is invalid, its design workflowPath does not match the resolved workflow path, or it contains forbidden runtime fields or raw markup/style text.

**What to change:** At each samples/<id>.yaml member, keep exactly design, id, and workflow; make id equal the safe filename ID and the resolved workflow identity, give every workflow a nonblank name and unambiguous nested owner, align design.workflowPath with that workflow, and remove callbacks, components, code/style/markup fields and raw HTML, script, or style content.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-designer-bundle-state-limit-exceeded"></a>
