<!-- Canonical source: bwd://docs/troubleshooting; section 74 -->
### `DESIGNER_BUNDLE_KIND_MEMBERS_INVALID`

**Symptom:** The files in the bundle do not match the kind of bundle it claims to be.

**Cause:** The declared bundle kind and admitted members disagree: samples-only contains designer.yaml, profile-only contains any sample member, or the bundle contains more than one profile member. Missing required profiles and duplicate paths may also be reported separately before import stops.

**What to change:** For profile-only, include exactly one designer.yaml and no samples; for samples-only, include only samples/<id>.yaml members; for complete, include exactly one designer.yaml plus zero or more sample members. Remove extra profile members and resolve any duplicate-path diagnostic as well.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)


<a id="troubleshooting-topic-node-rules"></a>
