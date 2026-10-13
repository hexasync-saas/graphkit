<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 14 -->
## Installed versus active

| Red Hat YAML state | Workspace `yaml.schemas` write in the real host | Installation outcome | Workflow Designer IntelliSense | Stable diagnostic |
| --- | --- | --- | --- | --- |
| `missing` | `rejected:unregistered-configuration` | `not-completed` | `inactive` | `DESIGNER_INTELLISENSE_WRITE_FAILED` |
| `present:<1.22.0` | `accepted` | `installed` | `inactive` | `DESIGNER_INTELLISENSE_LANGUAGE_SERVICE_UNAVAILABLE` |
| `present:>=1.22.0` | `accepted` | `installed` | `active` | `none` |

When Red Hat YAML is missing, the real host rejects `yaml.schemas` because it is not a registered configuration. Although schema file copies precede that rejected setting write, the command reports a failed, not completed, installation and does not promise completed settings. A present but too-old service can leave files and settings installed, but cannot resolve the Draft 2020-12 schema capability safely, so the pack remains inactive. The extension still activates and unrelated commands remain available in either case.

