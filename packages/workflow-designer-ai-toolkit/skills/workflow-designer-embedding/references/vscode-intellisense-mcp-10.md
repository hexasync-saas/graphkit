<!-- Canonical source: bwd://docs/vscode-intellisense-mcp; section 10 -->
## IntelliSense settings ownership

The command writes `yaml.schemas` and `files.associations` at the workspace layer. Physical installation and workspace-setting resolution differ in a multi-root workspace:

| Settings fact | Single-root workspace | Multi-root workspace |
| --- | --- | --- |
| Physical schema directory in selected folder | `.beehexa/workflow-designer/intellisense` | `.beehexa/workflow-designer/intellisense` |
| `yaml.schemas` key prefix | `.beehexa/workflow-designer/intellisense` | `<selected-folder-name>/.beehexa/workflow-designer/intellisense` |
| Owned schema-key scope | Exact prefix or descendants only | Exact selected-folder-prefixed path or descendants only |
| Stale-key removal and convergence | Scoped to the unprefixed owned path | Scoped to the selected folder's prefixed owned path |
| Association-glob scope | Unscoped; workspace-wide | Unscoped; workspace-wide |
| Unrelated `yaml.schemas` values | Retained unchanged | Retained unchanged, including other folder prefixes |
| `files.associations` merge | Retain unrelated entries; set current globs to `yaml` | Retain unrelated entries; set current globs to `yaml` |

The unscoped globs are exactly `**/designer.yaml`, `**/samples/*.yaml`, and `**/samples/*.yml`. A rerun removes stale keys only within the applicable owned prefix, writes the current two mappings, retains every unrelated key and value, and converges. Similarly named siblings such as `intellisense-local` are unrelated.

