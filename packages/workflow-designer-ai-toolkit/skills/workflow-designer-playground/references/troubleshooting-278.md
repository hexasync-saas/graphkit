<!-- Canonical source: bwd://docs/troubleshooting; section 278 -->
### `DESIGNER_PROFILE_FOLDER_RECOVERY_REQUIRED`

**Symptom:** An earlier save was prepared but never finished; decide whether to complete or discard it.

**Cause:** Inspection found one or more staging records that were prepared but are not proven to be the current published folder, including an interrupted save or an unexpected additional stage.

**What to change:** Resolve the offered recovery view explicitly: recover the selected stage only if reinspection still matches its expected published snapshot, or discard it or reload. A normal save remains blocked while unresolved staging exists.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-recovery-stale"></a>
