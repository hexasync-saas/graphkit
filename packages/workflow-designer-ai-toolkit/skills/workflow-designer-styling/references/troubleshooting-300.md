<!-- Canonical source: bwd://docs/troubleshooting; section 300 -->
### An imported profile, bundle, or design snapshot declares an unsupported version.

**Symptom:** An imported profile, bundle, or design snapshot declares an unsupported version.

**Cause:** The current contract cannot interpret a different version without an explicit supported migration.

**What to change:** Preview and migrate a supported profile source, or provide a design snapshot with the exact current schema version; retain the unchanged current/default view after refusal.

**Related Guidelines topic:** [`import-export`](bwd://topic/import-export)

<a id="troubleshooting-ux-dr16-stale-topology"></a>
