# `@beehexa/workflow-designer-mcp`

A local stdio MCP server for Beehexa Workflow Designer knowledge and profile tools. It validates, compiles, imports, and exports Designer Profiles on the local machine and makes no network calls. Choose it as the consumer entrypoint for an MCP-capable host.

It speaks MCP `2025-06-18` and negotiates `2025-03-26` and `2024-11-05` for older clients. Example discovery remains in the canonical knowledge base: `bwd://examples/profiles` includes prompt recipes, and `bwd_generate_example` returns both canonical example data and applicable recipes.

## Package facts

<!-- package-reference-version:start -->
- **Manifest version:** `2608.20.17`
- **Release cohort:** `mcp@2608.20.17`
- **Buyer range:** `^2608.20.17`
- **Version scheme:** `yymm.dd.count` (year/month, day 1–31, positive daily count; npm segments unpadded). Committed manifests are floors, not authoritative release stamps; do not hand-reconcile split floors.
- **Range semantics:** A caret uses the package version for resolution, permits later versions in the same numeric `yymm` major and excludes the next month; it does not assert API stability or cohort uniformity.
- **Support/evidence identity:** cohort BOM `sha256:bb78ff3b1e8e8bfa1186630583ab7088fa02814f120f9188cc674dfba0212d3f` plus the per-component table in [the package reference](bwd://docs/package-selection-reference). Quote package name/version for resolution instead. Sources is outside BOM membership.
- **Entry stability:** `.` — **stable**<br>`./protocolVersion` — **stable**<br>`./packageVersion` — **stable**
- **API/support policy:** unenumerated paths and explicitly internal entries are unsupported; stable APIs receive at least 180 calendar days of deprecation notice in artifact README/reference/CHANGELOG (and TypeScript `@deprecated` where applicable). Calendar-major changes do not authorize breaks. [Buyer API/support policy](bwd://docs/package-selection-reference) states migration limits, security exceptions and licence/contract coverage.
- **Support boundary:** exact measured host/client/version/platform configurations only; unmeasured is manual/UNVERIFIED, not certification or blanket denial. Compatibility and engine floors are not measurement. Contact https://www.beehexa.com/ or your written agreement’s support channel; no SLA or support entitlement is created by the artifact licence.

## API stability, deprecation and support policy

The Exports column enumerates every declared package export entry with its reviewed stability class, also shipped as `workflowDesignerApiStability` in each artifact manifest. A class covers the documented API and types at that entry, not every incidental implementation symbol or deep file. Anything not enumerated is internal and unsupported. Entries explicitly classified `internal` exist for product composition only and are unsupported for external integrations even when Node can resolve them.

- **stable**: documented contracts are maintained; incompatible changes require the notice and migration policy below.
- **experimental**: opt-in, no compatibility or minimum deprecation-notice guarantee; changes are identified in the artifact changelog.
- **deprecated**: still usable under the prior stable contract until its published removal date; migrate using the stated replacement.
- **internal**: no external compatibility or support commitment. Import only the public entries you need, not artifact deep paths.

### Deprecation and breaking changes

For a stable API, give at least **180 calendar days** from the first shipped notice before removal or an incompatible documented-contract change. The consumer signal is a dated artifact-local README/API-reference notice and CHANGELOG entry identifying the package, entry or symbol, affected cohort `bomHash`, replacement, migration steps and earliest removal date; deprecated TypeScript APIs also carry `@deprecated` in shipped declarations. No runtime telemetry or warning delivery is promised. Read these artifacts before upgrading. No APIs are declared deprecated by this policy alone.

A planned breaking-change release may remove deprecated APIs or change documented signatures, behavior or protocol/schema contracts only after that notice, explicit migration guidance and declared compatibility negotiation/version changes where applicable. It may not silently redefine an unchanged protocol/schema, remove before the announced date, overwrite a prior artifact, withdraw previously granted licence rights, weaken security boundaries, or label unmeasured configurations supported. Urgent security fixes may disable unsafe behavior immediately with a security/changelog notice and mitigation; this exception is not permission for unrelated API removal.

The package scheme remains `yymm.dd.count`, not conventional semantic API versioning. Its numeric major is a calendar month: a month rollover is neither a promise nor authorization for an API break, and same-month caret eligibility does not guarantee compatibility. Breaking intent must be explicit in the notice regardless of the numeric segment. Pin a lockfile, review migration notes and qualify upgrades. Package versions select dependencies; support and evidence identify the cohort `bomHash` plus per-component/protocol table. A changed built cohort must have its newly generated BOM; a package version cannot substitute for it, and an old evidence row is not a new cohort measurement.

### Buyer support boundary

Ask Beehexa for documented public-API integration guidance, reproducible defects on measured configurations, diagnostic interpretation, migration/deprecation guidance, licence authorization and third-party notice/source-delivery questions. Start through **https://www.beehexa.com/** (official commercial/contact channel), or the support channel expressly named in your written commercial agreement. Include cohort `bomHash`, component/package versions, host/client version, platform and redacted reproduction/diagnostics; never send credentials or private workflow payloads unnecessarily.

Paid response times, SLA, maintenance term, warranties, custom work and remedies exist only if your written commercial agreement grants them. The artifact-local commercial LICENSE covers prospective Beehexa-owned Designer material and reserves use/redistribution rights to that authorization; it does not itself grant support entitlements. Previously granted MIT rights and the separate MIT HexaSync products remain intact. Third-party components retain their own licences/notices/source obligations and do not supply Beehexa support or warranty. The commercial agreement and applicable licence govern their respective material and commitments; this policy creates no extra contractual rights.

Out of scope absent an express contract: unsupported internal/deep imports, experimental compatibility guarantees, workflow/business-engine execution, consumer business writeback, customer code/infrastructure administration, arbitrary third-party clients or undocumented custom integrations, universal platform/browser certification and registry/Marketplace availability. Unmeasured configurations may receive manual guidance and requests for reproducible evidence; absence of a measurement is neither certification nor a blanket refusal of help.

### Compatible is not measured-supported

Only exact measured host/client/version/platform configurations are supported to the extent their recorded evidence proves. See [Host capabilities and limitations](bwd://docs/vscode-intellisense-mcp) for measured host observations and the exact client/version/platform rows and evidence IDs. Do not combine unrelated host and client rows into a newly certified configuration. Manifest engine floors and successful protocol negotiation describe eligibility/compatibility, not measured support. Measurements retain their dated provenance; locally installed candidate smoke proves the paths exercised, not a fresh third-party client qualification.

For a known supported MCP profile, an unmeasured version/platform returns **manual / UNVERIFIED** with safe generated configuration, informational `DESIGNER_MCP_CLIENT_VERSION_UNTESTED` and `DESIGNER_MCP_CLIENT_MANUAL_CONFIGURATION_REQUIRED`, and no evidence ID. Automatic installation refuses manual results without writing. The existing manual profiles likewise offer unverified guidance. Unknown or explicitly unsupported profiles and unsafe/non-package launch descriptors remain refused by their existing guards. Protocol, credential, workspace, size and atomic-install protections are unchanged. Windows/macOS or an unlisted version are not blanket-denied merely for missing evidence.
<!-- package-reference-version:end -->
- **Peer dependencies:** none
- **Host prerequisite:** Node `>=20.9`

The `workspace:*` values above are source-manifest facts; Yarn may rewrite workspace protocols when packing.

## Install and minimum launch

Receive the locally packed MCP archive. Its executable and public entries bundle the Graphkit-owned runtime; the packed manifest declares any remaining third-party runtime dependency. No extension, playground, toolkit or HexaSync checkout is required. Node `>=20.9` is required. This is an ES-module stdio server, not a canvas renderer. No registry publication is claimed.

From the built Graphkit checkout, pack it with
`corepack yarn workspace @beehexa/workflow-designer-mcp pack --out /absolute/path/workflow-designer-mcp.tgz`.
Normal pack hooks bundle and normalize the consumer manifest. Do not use
`npm pack --ignore-scripts` as a substitute for that consumer archive.

```sh
npm install --ignore-scripts ./workflow-designer-mcp.tgz
./node_modules/.bin/workflow-designer-mcp
```

### Local archive execution with npm 10

On npm `10.9.8`, `npx -y /absolute/path/mcp.tgz` treats the existing absolute file as
an executable and exits `126` (`Permission denied`); adding `--` does not change
that behavior. Do not make an archive executable or mistake this failure for an
MCP protocol failure.

Select the local package explicitly and name its executable:

```sh
npx --yes --package=/absolute/path/workflow-designer-mcp.tgz workflow-designer-mcp
```

The package-owned `local-package` launch descriptor admits exactly this command
shape with a canonical absolute `.tgz` path, no extra executable arguments and
no arbitrary environment overrides. Archive paths containing spaces remain one
argument; no shell command is assembled.

Historical Story 8.6 observations retained in the planning records used five
unbundled family archives and saw a Claude authentication failure. They are not
current installation prerequisites: the Graphkit MCP archive bundles its
first-party code. On 2026-10-13, Claude 2.1.296 made an actual
`mcp__graphkit__bwd_version_status` call through the explicit-package local npx
route outside the checkout; the tool result was `ok: true`. Authentication
status was not rerun. This is a local functional observation, not certification
of every client, platform, registration mode or future package version.

The same local-archive route also completed a real `bwd_version_status` call in
Codex 0.160.0. Claude and Codex each called the independently installed executable
from a temporary npm prefix as well. A fresh npm cache exercised standalone MCP
initialization, discovery, profile/schema tools and an actual Node JSONata action.
These observations do not imply automatic client permission: Claude's native
project listing remained approval-pending, and the successful calls used explicit
per-session consent/configuration. No authentication status was rechecked.

Model-provider authentication belongs to the agent, not the MCP server. The
server itself runs locally without a model-provider login.


Attach the executable to an MCP client stdio connection: stdout is protocol traffic, not a web application. Browser applications choose a renderer instead.

For a standalone local archive, preview a package-owned configuration:

```sh
./node_modules/.bin/beehexa-workflow-designer-mcp-config generate \
  --client codex --client-version 0.160.0 --scope workspace \
  --launch-mode local-package --package /absolute/path/workflow-designer-mcp.tgz
```

`generate` prints configuration but does not write it. The package CLI reports its
own client compatibility classification; a narrower historical support record
does not block the independent AI toolkit installer. Use that toolkit for
explicit skills-only/MCP-only client setup, or register the descriptor through
your client's normal MCP configuration.

## Registration Doctor

The external registration Doctor measures thirteen checks through one stdio child. Its baseline accepts only the in-session Doctor's explicitly unmeasurable configuration, trace, and shutdown facts; any measured failure still fails. The self-report must contain all thirteen canonical check IDs in order, with no missing, duplicate, unexpected, or otherwise unknown measurement.

After the generated registration has been installed and saved on disk:

```bash
./node_modules/.bin/beehexa-workflow-designer-mcp-config doctor \
  --client claude-code --client-version 2.1.289 \
  --config "$HOME/.claude.json" --workspace "$PWD"
```

Doctor inspects a saved registration; it does not install a preview. Launch modes
include `extension-owned`, `published-npx`, `global-bin` and `local-package`.
The extension mode retains its required `ELECTRON_RUN_AS_NODE=1`; standalone
local-package execution does not need an editor runtime or that variable.

## Executables in a built artifact

| Bin | Purpose |
| --- | --- |
| `workflow-designer-mcp` | stdio server |
| `beehexa-workflow-designer-mcp` | the same server under its long-form name |
| `beehexa-workflow-designer-mcp-config` | registration and Doctor CLI |

This Workflow Designer package is not interchangeable with the separately published `@beehexa/hexasync-workflow-*` or `@beehexa/hexasync-template-*` product families.

## Package selection contract

- **Exports:** `.`, `./protocolVersion`, `./packageVersion`
- **Direct Workflow Designer dependencies:** `@beehexa/workflow-designer-core@workspace:*`, `@beehexa/workflow-designer-docs@workspace:*`, `@beehexa/workflow-designer-profile@workspace:*`
- **Graph position / direct edges:** MCP host branch; directly depends on Core, Docs, and Profile
- **Role:** Consumer entrypoint
- **Domain neutrality:** Qualified neutral: no required product-specific package dependency or business-domain contract; host-supplied workflow semantics stay outside Designer.

The dependency summary is Model → Profile → Core → adapters → Playground/Docs/MCP/IntelliSense → extension; this is a branching layer guide, not a claim that every package depends on every previous package. The direct edges above are authoritative. Source-manifest `workspace:*` ranges identify sibling packages; normal packing rewrites them to supplied versions. Read the installed manifest for the actual resolution ranges.

[Canonical Guidelines](#canonical-workflow-designer-guidelines) · [Package selection](#package-selection-contract)

## Canonical Workflow Designer Guidelines

Choose exactly one starting renderer: `@beehexa/workflow-designer-vue` for Vue, `@beehexa/workflow-designer-react` for React, or `@beehexa/workflow-designer-vanilla` for plain DOM. Core is the renderer-neutral/headless start; MCP and VS Code are host-specific starts. Model, Profile, Sources, Docs, IntelliSense and Playground are low-level extension points, not additional framework entrypoints. Public internal subpaths do not make a whole package internal.

[Installation](#install-and-minimum-launch) and [package facts](#package-facts) in this README are usable without a checkout. Preserve the supplied lockfile, qualify upgrades, keep workflow source separate from profile/design configuration and import only supported entries. The optional installed MCP resource `bwd://docs/package-selection-reference` and installed Docs bundle provide the fuller canonical reference; neither is required to read this README.

These are a different, separately published product: `@beehexa/hexasync-workflow-profile-flow`, `@beehexa/hexasync-workflow-vue`, `@beehexa/hexasync-workflow-react`, `@beehexa/hexasync-workflow-vanilla`, `@beehexa/hexasync-workflow-playground`, and the `@beehexa/hexasync-template-*` family. Do not substitute them for Workflow Designer packages.

