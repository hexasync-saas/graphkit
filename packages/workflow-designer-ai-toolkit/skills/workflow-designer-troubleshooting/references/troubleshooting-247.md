<!-- Canonical source: bwd://docs/troubleshooting; section 247 -->
### `DESIGNER_PLAYGROUND_PROFILE_SOURCE_UNAVAILABLE`

**Symptom:** The shareable text of the accepted profile is not available to copy or export right now.

**Cause:** A profile-studio apply reported success, but the accepted snapshot has no retained portable DesignerProfile source, so history cannot record a replayable/exportable profile for that transition.

**What to change:** There is no supported repair for the missing source inside the current transition. Recreate the coordinated profile studio, composition session, and history session from the original portable profile source, and apply future profile changes through that profile-studio/history boundary rather than introducing only compiled snapshots.

**Related Guidelines topic:** [`playground`](bwd://topic/playground)

<a id="troubleshooting-designer-playground-history-undo-unavailable"></a>
