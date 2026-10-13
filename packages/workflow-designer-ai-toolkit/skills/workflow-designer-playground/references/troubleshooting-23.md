<!-- Canonical source: bwd://docs/troubleshooting; section 23 -->
### `DESIGNER_PROFILE_THEME_PARENT_MISSING`

**Symptom:** A custom theme inherits from a theme that was never declared anywhere; declare it or pick another parent.

**Cause:** Following a custom theme's parentId reaches an ID that is neither light/dark nor a key in the custom theme catalogue. The diagnostic's inheritancePath records the chain through the missing terminal ID.

**What to change:** Change the reported parentId to light, dark, or an existing custom theme ID, or declare the intended parent under that exact ID. Ensure the repaired chain ultimately terminates at light or dark.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-theme-parent-multiple"></a>
