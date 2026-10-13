# Package selection and per-package reference

Choose one consumer entrypoint for the host: Core for framework-neutral/headless compilation, Vue for Vue, React for React, vanilla for plain DOM, MCP for an MCP client, or the VS Code extension for VS Code. The other packages are low-level extension points, not silently internal packages.

The dependency direction is `model -> profile -> core -> adapters -> playground/docs/mcp/intellisense -> extension`. This is a branching summary, not a claim that every edge is linear; the table lists every direct Workflow Designer dependency.

“Qualified neutral” means the package requires no product-specific package dependency or contract. It does not mean that every possible consumer or fixture is product-neutral.

<!-- package-reference-table:start -->
| Package | Version | Exports | Direct Workflow Designer dependencies | Peers | Graph position / direct edges | Role | Domain neutrality |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `@beehexa/workflow-designer-model` | `2608.7.4` | `.`<br>`./internal/release-identity`<br>`./internal/scoped-routing`<br>`./internal/workflow-design`<br>`./internal/renderer-design-commit`<br>`./internal/initial-layout`<br>`./internal/edge-readability`<br>`./internal/renderer-point` | none | none | Root contract layer; no direct Workflow Designer dependency | Low-level extension point | Qualified neutral |
| `@beehexa/workflow-designer-profile` | `2608.7.4` | `.`<br>`./internal/release-identity` | `@beehexa/workflow-designer-model@workspace:*` | none | Profile layer; directly depends on Model | Low-level extension point | Qualified neutral |
| `@beehexa/workflow-designer-core` | `2608.7.4` | `.`<br>`./internal/release-identity`<br>`./internal/renderer-node-geometry`<br>`./internal/renderer-projection-snapshot` | `@beehexa/workflow-designer-model@workspace:*`<br>`@beehexa/workflow-designer-profile@workspace:*` | none | Compiler/core layer; directly depends on Model and Profile | Consumer entrypoint | Qualified neutral |
| `@beehexa/workflow-designer-vue` | `2608.20.17` | `.`<br>`./packageVersion` | `@beehexa/workflow-designer-core@workspace:*`<br>`@beehexa/workflow-designer-model@workspace:*` | `@vue-flow/core@^1.47.0` required<br>`vue@^3.5.0` required | Renderer adapter; directly depends on Core and Model | Consumer entrypoint | Qualified neutral |
| `@beehexa/workflow-designer-react` | `2608.20.17` | `.`<br>`./packageVersion` | `@beehexa/workflow-designer-core@workspace:*`<br>`@beehexa/workflow-designer-model@workspace:*` | `@xyflow/react@^12.11.6` required<br>`react@^19.0.0` required<br>`react-dom@^19.0.0` required | Renderer adapter; directly depends on Core and Model | Consumer entrypoint | Qualified neutral |
| `@beehexa/workflow-designer-vanilla` | `2608.20.17` | `.`<br>`./packageVersion` | `@beehexa/workflow-designer-core@workspace:*`<br>`@beehexa/workflow-designer-model@workspace:*` | none | Renderer adapter; directly depends on Core and Model | Consumer entrypoint | Qualified neutral |
| `@beehexa/workflow-designer-sources` | `2608.20.17` | `.`<br>`./hexasync` | `@beehexa/workflow-designer-model@workspace:*` | `@beehexa/hexasync-template-engine@workspace:*` optional<br>`@beehexa/hexasync-template-frontend-flow@workspace:*` optional<br>`@beehexa/hexasync-template-worker-flow@workspace:*` optional | Source-adapter branch; directly depends on Model | Low-level extension point | Not neutral: opt-in `./hexasync` adapter has the three exact optional peers shown |
| `@beehexa/workflow-designer-docs` | `2608.20.17` | `.`<br>`./packageVersion` | `@beehexa/workflow-designer-profile@workspace:*` | none | Documentation branch; directly depends on Profile | Low-level extension point | Qualified neutral |
| `@beehexa/workflow-designer-intellisense` | `2608.20.17` | `.`<br>`./packageVersion` | `@beehexa/workflow-designer-profile@workspace:*` | none | Editor-tooling branch; directly depends on Profile | Low-level extension point | Qualified neutral |
| `@beehexa/workflow-designer-mcp` | `2608.20.17` | `.`<br>`./protocolVersion`<br>`./packageVersion` | `@beehexa/workflow-designer-core@workspace:*`<br>`@beehexa/workflow-designer-docs@workspace:*`<br>`@beehexa/workflow-designer-profile@workspace:*` | none | MCP host branch; directly depends on Core, Docs, and Profile | Consumer entrypoint | Qualified neutral |
| `@beehexa/workflow-designer-playground` | `2608.20.17` | `.`<br>`./packageVersion`<br>`./profileFolderSession`<br>`./react`<br>`./vue`<br>`./vanilla`<br>`./application` | `@beehexa/workflow-designer-core@workspace:*`<br>`@beehexa/workflow-designer-docs@workspace:*`<br>`@beehexa/workflow-designer-react@workspace:*`<br>`@beehexa/workflow-designer-vanilla@workspace:*`<br>`@beehexa/workflow-designer-vue@workspace:*` | `@vue-flow/core@^1.47.0` required<br>`@xyflow/react@^12.11.6` required<br>`react@^19.0.0` required<br>`react-dom@^19.0.0` required<br>`vue@^3.5.0` required | Composition/session branch; directly depends on Core, Docs, React, vanilla, and Vue | Low-level extension point | Not neutral: real-fixture parity and development context use the HexaSync template-engine/source path |
| `@beehexa/workflow-designer-vscode` | `2608.20.17` | `.` | `@beehexa/workflow-designer-core@workspace:*`<br>`@beehexa/workflow-designer-docs@workspace:*`<br>`@beehexa/workflow-designer-intellisense@workspace:*`<br>`@beehexa/workflow-designer-mcp@workspace:*`<br>`@beehexa/workflow-designer-model@workspace:*`<br>`@beehexa/workflow-designer-playground@workspace:*`<br>`@beehexa/workflow-designer-profile@workspace:*`<br>`@beehexa/workflow-designer-react@workspace:*`<br>`@beehexa/workflow-designer-vanilla@workspace:*`<br>`@beehexa/workflow-designer-vue@workspace:*` | none | Private extension host; directly depends on the ten packages shown | Consumer entrypoint | Not claimed for this dedicated host product |
<!-- package-reference-table:end -->

Every `workspace:*` range above is the exact source-manifest value; package packing may rewrite workspace protocols. Playground is an embeddable library and headless mount-session surface, not an app; the shipped playground app belongs to the VS Code extension.

## [release cohort](bwd://docs/glossary#release-cohort "The exact component-version and protocol set qualified to work together.") and separate product family

<!-- package-reference-release:start -->
The cohort BOM is `sha256:bb78ff3b1e8e8bfa1186630583ab7088fa02814f120f9188cc674dfba0212d3f`. Sources is intentionally outside BOM membership; the other 11 rows map to the cohort, with Model mapped to `core` and Core mapped to `compiler`.

## Buyer package-version contract

These identities answer different questions. For support and evidence, quote the cohort `bomHash` above together with the per-component table below: it identifies which cohort was built, not a single product version. For dependency resolution, quote the exact package name and its packed manifest version or buyer caret range. A package version does not identify a cohort; multiple cohorts can contain that package version.

The npm scheme is `yymm.dd.count`, reconciled with the repository’s existing `releaseVersion` date-stamping convention: `yymm` is a four-digit year/month with no leading zero and month 1–12, `dd` is day 1–31, and `count` is a positive release counter for that day. The stamping parser removes day/count padding so every npm numeric segment is canonical semver. The release stamp decides the shipped package version; committed manifest values are floors, not authoritative release versions. The split `2608.7.4` and `2608.20.17` floors are intentional and must not be hand-reconciled.

Write `^x.y.z` using the packed version of the package you choose. npm caret permits versions greater than or equal to that floor with the same numeric major (`yymm`), and excludes the next month. For example, `^2608.7.4` permits `2608.20.17` and excludes `2609.1.1`; `^2608.20.17` excludes `2608.7.4`. This date-based range is a resolution/upgrade window, not a promise about API stability or that independently chosen packages form a qualified cohort. Retain a lockfile and qualify the chosen cohort.

| Packed Designer package | Candidate packed-version floor | Buyer caret range |
| --- | --- | --- |
| `@beehexa/workflow-designer-model` | `2608.7.4` | `^2608.7.4` |
| `@beehexa/workflow-designer-profile` | `2608.7.4` | `^2608.7.4` |
| `@beehexa/workflow-designer-core` | `2608.7.4` | `^2608.7.4` |
| `@beehexa/workflow-designer-vue` | `2608.20.17` | `^2608.20.17` |
| `@beehexa/workflow-designer-react` | `2608.20.17` | `^2608.20.17` |
| `@beehexa/workflow-designer-vanilla` | `2608.20.17` | `^2608.20.17` |
| `@beehexa/workflow-designer-sources` | `2608.20.17` | `^2608.20.17` |
| `@beehexa/workflow-designer-docs` | `2608.20.17` | `^2608.20.17` |
| `@beehexa/workflow-designer-intellisense` | `2608.20.17` | `^2608.20.17` |
| `@beehexa/workflow-designer-mcp` | `2608.20.17` | `^2608.20.17` |
| `@beehexa/workflow-designer-playground` | `2608.20.17` | `^2608.20.17` |
| `@beehexa/workflow-designer-vscode` | `2608.20.17` | `^2608.20.17` |

The private VS Code extension is installed as a VSIX, not a published npm dependency. Its caret is checked against a local proof tarball only. All twelve Designer manifests are packed and range-checked; this does not claim a registry route for the extension.

| Cohort component | Candidate value |
| --- | --- |
| `profile` | `2608.7.4` |
| `compiler` | `2608.7.4` |
| `core` | `2608.7.4` |
| `rendererVue` | `2608.20.17` |
| `rendererReact` | `2608.20.17` |
| `rendererVanilla` | `2608.20.17` |
| `docs` | `2608.20.17` |
| `mcp` | `2608.20.17` |
| `intellisense` | `2608.20.17` |
| `playground` | `2608.20.17` |
| `extension` | `2608.20.17` |
| `parityCorpus` | `sha256:68c8727bbf1f6a16ca0aa0bdf57a7983db8f9007753ed78a8e2c09dceddfa30f` |

| Protocol | Candidate value |
| --- | --- |
| `profileSchema` | `1` |
| `compiler` | `1` |
| `diagnostics` | `1` |
| `mcp` | `2025-06-18` |

The installed MCP tool `bwd_version_status` and resource `bwd://status/version` return the same candidate cohort `bomHash`, components and protocols. An unavailable cohort has status `unavailable` and a named `cohort-artifact-unavailable` or `cohort-artifact-invalid` reason, never a silent null. These are local candidate facts, not registry publication evidence.

No `@beehexa/workflow-designer-*` name collides with an `@beehexa/hexasync-workflow-*` name. The latter family at registry version `2610.4.7` is the different pre-designer product, not a higher Designer version and not a substitute dependency.

These are a different, separately published product: `@beehexa/hexasync-workflow-playground@2608.20.17`, `@beehexa/hexasync-workflow-profile-flow@2608.7.4`, `@beehexa/hexasync-workflow-react@2608.20.17`, `@beehexa/hexasync-workflow-vanilla@2608.20.17`, `@beehexa/hexasync-workflow-vue@2608.20.17`, and the `@beehexa/hexasync-template-*` family. Do not substitute them for Workflow Designer packages.
<!-- package-reference-release:end -->

Only source-checkout installation is documented; registry and Marketplace resolution are not claimed.

For the only documented installation route, read [Install and distribution](bwd://docs/install-and-distribution). For the extension, YAML prerequisite, and source-built MCP stdio launch, read [VS Code, IntelliSense, and MCP](bwd://docs/vscode-intellisense-mcp).
