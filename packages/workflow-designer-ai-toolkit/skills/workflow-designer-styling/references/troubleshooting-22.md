<!-- Canonical source: bwd://docs/troubleshooting; section 22 -->
### `DESIGNER_PROFILE_THEME_UNSUPPORTED`

**Symptom:** The theme chosen as active is not one of the built-in light or dark themes.

**Cause:** At activeThemeId, the selected ID is neither the built-in light/dark ID nor a declared custom theme; at a themes declaration path, a custom declaration is trying to shadow the reserved light or dark ID. The built-in-only assertion API also uses this code for any ID other than light or dark.

**What to change:** Follow the path: set activeThemeId to light, dark, or an existing custom theme key; or rename a custom theme whose key is light/dark and update its references. When calling the built-in-only resolver, pass only light or dark.

**Related Guidelines topic:** [`customization`](bwd://topic/customization)

<a id="troubleshooting-designer-profile-theme-parent-missing"></a>
