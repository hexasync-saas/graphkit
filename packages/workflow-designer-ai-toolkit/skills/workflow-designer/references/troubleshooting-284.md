<!-- Canonical source: bwd://docs/troubleshooting; section 284 -->
### `DESIGNER_PROFILE_FOLDER_SNAPSHOT_STALE`

**Symptom:** The folder changed while it was being read, so what you are seeing is out of date.

**Cause:** The folder could not be authoritatively inspected or its revision/file-hash snapshot changed from the save baseline before staging or commit, including another change after an overwrite confirmation was issued.

**What to change:** Reload to adopt the current published folder, or review the conflict and use its current single-use overwrite confirmation. If the folder moves again, use the newly issued confirmation; no write is guaranteed.

**Related Guidelines topic:** [`storage`](bwd://topic/storage)

