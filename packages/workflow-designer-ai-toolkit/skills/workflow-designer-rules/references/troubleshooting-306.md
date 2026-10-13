<!-- Canonical source: bwd://docs/troubleshooting; section 306 -->
### `DESIGNER_PROFILE_COMMAND_STATE_UNAVAILABLE`

**Symptom:** The open profile folder cannot be read as canonical profile and sample state.

**Cause:** A folder member read or canonical profile/sample projection failed, so the command has no safe active state to return.

**What to change:** Check the profile-folder members (`check-profile-folder-members`) and run the command again after they can be read and projected.

**Related Guidelines topic:** [`host-integration`](bwd://topic/host-integration)
