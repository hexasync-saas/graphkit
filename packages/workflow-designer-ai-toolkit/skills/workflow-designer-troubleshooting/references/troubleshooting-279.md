<!-- Canonical source: bwd://docs/troubleshooting; section 279 -->
### `DESIGNER_PROFILE_FOLDER_RECOVERY_STALE`

**Symptom:** The unfinished earlier save no longer matches the folder, so it cannot simply be applied.

**Cause:** The selected stage was absent or changed, no recovery selection remained, its expected snapshot no longer matched the published folder, its revision or rehashed candidate was invalid, reinspection moved before commit, or discard failed.

**What to change:** Reload the published folder and reselect a currently offered stage; recover only when that stage still matches the current published snapshot, otherwise discard the stale stage. Reusing the stale recovery selection is not valid.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

<a id="troubleshooting-designer-profile-folder-confirmation-required"></a>
