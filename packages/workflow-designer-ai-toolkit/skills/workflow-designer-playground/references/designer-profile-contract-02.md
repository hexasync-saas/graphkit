<!-- Canonical source: bwd://docs/designer-profile-contract; section 2 -->
## Non-coding reading path

- **Audience:** People who want to customize the current workflow appearance with the opened profile folder.
- **Prerequisites:** Keep the profile folder and playground open, install or update the Red Hat YAML extension to version 1.22.0 or newer because it supplies the YAML language service that reads profile rules, then use the VS Code Command Palette, the searchable command menu, to run Beehexa Workflow Designer: Install IntelliSense Pack; YAML IntelliSense is the resulting editor guidance, and its schema guidance means suggestions and checks derived from the permitted profile fields.
- **Outcome:** In `designer.yaml`, the main profile file, change `activeThemeId`, the setting that selects the active theme, from `light` to `dark`, which are built-in theme names; save the file, run Beehexa Workflow Designer: Validate Profile from the Command Palette, and after successful validation observe the already-open playground update the rendered workflow to the dark theme.
- **Current limitations:** Standalone rule and theme files do not receive the same schema guidance as the main profile file, and a validation failure leaves the last valid playground rendering in place.
- **Next step:** The non-coding reading path is complete.

