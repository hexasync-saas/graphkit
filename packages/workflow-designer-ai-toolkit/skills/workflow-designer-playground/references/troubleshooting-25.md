<!-- Canonical source: bwd://docs/troubleshooting; section 25 -->
### `DESIGNER_PROFILE_THEME_INHERITANCE_CYCLE`

**Symptom:** Custom themes inherit from each other in a loop that never reaches a built-in theme.

**Cause:** The single-parent walk revisits a custom theme already in the active inheritance chain, including a theme that names itself, so the chain cannot terminate at light or dark. involvedThemeIds and inheritancePath identify the loop.

**What to change:** Change at least one parentId in the reported loop so the chain leaves the cycle and eventually reaches light or dark. Retrying the unchanged declarations cannot resolve the deterministic cycle.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-theme-style-not-projected"></a>
