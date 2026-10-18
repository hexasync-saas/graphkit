# Beehexa Workflow Designer

Design workflow appearance in a visual Playground: themes, node shapes, rules, connections and layout. Use this extension without cloning a repository, running a build or installing npm packages.

**Start here:** [Install](#1-install-the-extension) → [Open Playground](#2-open-the-playground) → [Configure](#3-create-your-first-configuration) → [Save](#4-save-and-reopen-your-work) → [Optional tools](#5-install-optional-tools).

## 1. Install the extension

1. In VS Code, open **Extensions** (`Ctrl+Shift+X`, or `Cmd+Shift+X` on macOS).
2. Search for `@id:beehexa-corp.workflow-designer-vscode`.
3. Install **Beehexa Workflow Designer** by **Beehexa Corp** from [VS Code Marketplace](https://marketplace.visualstudio.com/items?itemName=beehexa-corp.workflow-designer-vscode).
4. Run **Developer: Reload Window** from the Command Palette.
5. Use **File → Open Folder…** to open your project. Trust the folder only if you trust its contents.

Use VS Code 1.90 or newer within the 1.x release line. For Remote SSH, containers or a remote browser editor, install into the workspace's remote extension host when VS Code offers that target. Playground needs a desktop or remote Node-capable host; a browser-only virtual workspace cannot launch it.

### What do I need to install?

| What you want | What to install or run |
| --- | --- |
| Visual Playground | Just this extension. Playground and its runtime are already included. |
| Edit profile YAML with completion and validation | Install **YAML** by **Red Hat** (`redhat.vscode-yaml`, version 1.22.0 or newer), then run **Install IntelliSense Pack**. |
| Give an AI assistant Designer skills or MCP tools | Install your preferred AI client separately, then run **Install AI Toolkit** as described below. |
| Read usage and configuration reference | Run **Open Guidelines**; the documentation is bundled. |

You do **not** need HexaSync Templates, Node/npm/Yarn installed separately for these extension commands, renderer packages, or a separately installed Playground/MCP server. The extension does not install or authenticate an AI client for you.

## 2. Open the Playground

1. Open the Command Palette: `Ctrl+Shift+P` (macOS: `Cmd+Shift+P`).
2. Run **Beehexa Workflow Designer: Start Playground**. It starts the bundled local server and opens the workspace preview in your browser.
3. If the browser did not open, or you closed the tab, run **Beehexa Workflow Designer: Open Playground**.
4. In the preview page, click **Open Workflow Authoring**.

The authoring page contains the studios and live canvas. You do not run a terminal command or install a second application to reach it.

To inspect an existing profile folder in the workspace preview, run **Beehexa Workflow Designer: Open Profile Folder** and select its workspace folder. This is separate from the authoring tab's two-file import described below.

For remote editors, use **Open Playground** so VS Code supplies its forwarded address. Do not copy the server's remote `127.0.0.1` address into your local browser, share the authenticated link, or make the port public. Run **Beehexa Workflow Designer: Stop Playground** when finished.

## 3. Create your first configuration

1. Open **Theme Studio**.
2. Enter a new theme ID and click **Create theme**.
3. Edit `node.background value`. The new theme becomes active and the live canvas reflects the change.
4. Use **Undo** and **Redo** to review or restore edits.
5. Continue with the other studios:

| Studio | What you configure |
| --- | --- |
| Theme Studio | Colors and shared presentation styles. |
| Shape Studio | Node shapes and sizing. |
| Node Rule Studio | Rules that select a node's presentation. |
| Connectivity Studio | Visual connection rules. |
| Workflow Composer | The workflow used in the authoring session. |
| Diagnostics | Problems reported while authoring. |

Designer is an authoring and presentation tool, **not a workflow execution engine**. It does not execute business actions or automatically write changes into your application's backend.

## 4. Save and reopen your work

**Authoring changes stay in the browser tab. Closing or reloading it discards changes you have not exported. Storage is not implemented; do not assume autosave.**

### Save

1. Open **Import/Export** in the authoring page.
2. Click **Download designer.yaml** to save the profile (themes, shapes and rules).
3. Click **Download workflow-design.json** to save the design (positions, sizes, waypoints and viewport).
4. Keep both files together in your project or chosen storage.

### Reopen

1. Open the authoring page and its **Import/Export** panel.
2. Select **both** `designer.yaml` and `workflow-design.json` together in the paired upload control.
3. Review the preview, then click **Activate configuration**. Cancel leaves the current configuration unchanged; activation is undoable.

The pair must match the workflow in the current application/session. It does **not** export the current workflow source, custom framework components or host callbacks. Changes to workflow structure in Composer are not saved by these two downloads. Your consuming application owns that workflow and any business integration.

The VS Code **Import Profile / Export Profile** commands use a separate profile/sample bundle format; they are not substitutes for the authoring page's two-file configuration exchange.

## 5. Install optional tools

### YAML IntelliSense

1. Install **YAML** by **Red Hat** (`redhat.vscode-yaml`) from Extensions, version 1.22.0 or newer.
2. Open your project folder.
3. Run **Beehexa Workflow Designer: Install IntelliSense Pack** from the Command Palette.
4. In a multi-root workspace, select the target folder when prompted.
5. Open the profile/sample YAML in the editor. The pack adds workspace schema associations; the Red Hat extension provides completion and validation.

This is optional for Playground. Installing the pack without a compatible YAML extension does not enable active YAML IntelliSense.

### AI skills and MCP tools

1. Install and sign in to the AI client you intend to use.
2. In your trusted project, run **Beehexa Workflow Designer: Install AI Toolkit**.
3. Select your client: `claude`, `codex`, `cursor`, `antigravity`, `pi`, `openclaw`, `vscode`, or `all`. Choose your actual client rather than `all` unless you need every configuration.
4. Choose scope: **project** for this project, or **user** for your account on the extension-host machine. Project scope requires a filesystem workspace; in a multi-root window the installer uses the first workspace folder.
5. Choose **Skills and MCP**, **Skills only**, or **MCP only**.
6. Read the paths and proposed changes in the **Workflow Designer AI Toolkit** Output channel. This first run is a preview; it writes nothing.
7. Click **Install** in the confirmation dialog only after reviewing the preview.
8. Reload the selected AI client so it reads its new configuration.

Skills provide Designer-specific instructions to your assistant. MCP provides Designer tools and bundled reference resources. These components are optional and independent of the visual Playground; the toolkit installer does **not** install Playground. It preserves unrelated client settings and backs up existing configuration. If preview fails, nothing is installed; inspect the named Output channel instead of assuming success.

External AI clients launch the bundled MCP entry with `node` on their own `PATH` (Node 20.9 or newer). That runtime must be available where the client runs; the extension-host runtime does not install Node for a separate client. In a remote workspace, the generated bundled-server path belongs to the remote machine: run the client there or configure its separately installed local MCP server instead. Skills-only installation does not require an MCP runtime.

For the extension's native VS Code MCP integration, avoid configuring a second copy of the same server. **Install MCP Knowledge Base** is the separate client-configuration route; **Run MCP Doctor** diagnoses that route. Client/version combinations without measured automatic support may require manual configuration; a successful configuration write alone does not prove an AI client connected.

### Read the bundled guide

Run **Beehexa Workflow Designer: Open Guidelines** for the canonical configuration reference. MCP-aware clients can discover the bundled documentation through `bwd://index`; this is an MCP resource URI, not a browser URL.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| Start Playground is missing or unavailable | Reload after installation; use a trusted desktop/remote filesystem workspace with a Node-capable extension host. Browser-only virtual workspaces cannot start processes. |
| Playground tab is closed, stale or has an invalid session | Run **Open Playground** for a fresh authenticated URL. If the server was stopped, run **Start Playground** first. |
| Workspace preview says no profile folder is open | Use **Open Profile Folder** for an existing profile workspace, or use **Open Workflow Authoring** to enter the separate authoring application. |
| Changes disappeared after closing the tab | Authoring has no autosave. Reimport the last exported two-file pair. Unsaved edits cannot be recovered from these exports. |
| YAML has no completion | Check the Red Hat YAML extension version, run **Install IntelliSense Pack**, and verify the selected workspace folder. |
| AI tools are missing | Check the **Workflow Designer AI Toolkit** Output channel, the selected client/scope/components and its reload state. For the separate MCP client route, run **Run MCP Doctor**. |
| Two Workflow Designer entries are installed | The supported extension ID is **`beehexa-corp.workflow-designer-vscode`**. The legacy local ID **`beehexa-corp.beehexa-workflow-designer-vscode`** is a different extension; remove only that legacy entry if present, then reload. |

Use **Beehexa Workflow Designer: Show Status** when reporting a problem. Include VS Code version, extension version, host type, the command you ran and its diagnostic message. Do not share authentication links, credentials or private workflow data.

## Technical and maintainer reference

The sections below describe package versions, API/support policy and source-development installation. They are not prerequisites for the consumer steps above. The npm workspace remains private; the VS Code extension is distributed through Marketplace and GitHub release assets.

## Package facts

<!-- package-reference-version:start -->
- **Manifest version:** `2608.20.17`
- **Release cohort:** `extension@2608.20.17`
- **Buyer range:** `^2608.20.17` (local proof tarball only; consumers install the private extension as a VSIX)
- **Version scheme:** `yymm.dd.count` (year/month, day 1–31, positive daily count; npm segments unpadded). Committed manifests are floors, not authoritative release stamps; do not hand-reconcile split floors.
- **Range semantics:** A caret uses the package version for resolution, permits later versions in the same numeric `yymm` major and excludes the next month; it does not assert API stability or cohort uniformity.
- **Support/evidence identity:** cohort BOM `sha256:bb78ff3b1e8e8bfa1186630583ab7088fa02814f120f9188cc674dfba0212d3f` plus the per-component table in [the package reference](bwd://docs/package-selection-reference). Quote package name/version for resolution instead. Sources is outside BOM membership.
- **Entry stability:** `.` — **stable**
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
- **Host prerequisites:** VS Code `^1.90.0`; `redhat.vscode-yaml >=1.22.0` is required only for active profile YAML IntelliSense, not extension activation or unrelated commands

The `workspace:*` values above are source-manifest facts; Yarn may rewrite workspace protocols when packing. This package is private and is not an npm library.

## Install and minimum launch

Install [Beehexa Workflow Designer](https://marketplace.visualstudio.com/items?itemName=beehexa-corp.workflow-designer-vscode) from VS Code Extensions, or use:

```sh
code --install-extension beehexa-corp.workflow-designer-vscode
```

Reload the window after installation. Alternatively, install the `.vsix` attached to the GitHub release using **Extensions → … → Install from VSIX…**.

### One-command local development install

Team members with the source workspace and its dependencies installed can build,
package and install the Designer into their selected host with one command from
the workspace root (these commands are not required to install a supplied VSIX):

```sh
yarn workspace @beehexa/workflow-designer-vscode install:vscode-server
yarn workspace @beehexa/workflow-designer-vscode install:vscode
```

The server command selects the newest-mtime downloaded VS Code `serve-web` build
under the current user's home, falling back to `code-server` on `PATH`. The desktop
command uses `code` on `PATH`. Before building/packaging, each prints the target,
CLI, resolution method, host version and extensions directory, and rejects hosts
outside the complete `^1.90.0` engine range. It then uses the existing production
build/staging route, installs the VSIX and rereads that host's `extensions.json`;
a CLI exit status of zero alone is not success.

Use `HEXASYNC_VSCODE_CLI` to select the running host's native executable if the
newest downloaded build is not the running one, or `PATH` selects a different
host. In a remote terminal, `code` may itself be a remote-only launcher: select
the desktop executable explicitly for a desktop install. Use
`HEXASYNC_VSCODE_EXTENSIONS_DIR` to override the concrete extensions directory;
otherwise the installer uses the host product's native default (including native
environment defaults), not whichever extension directory happens to exist.
`HEXASYNC_VSIX_OUT` optionally selects the local output artifact path; its parent
directory must already exist.

`DESIGNER_INSTALL_CLI_MISSING` names an absent/unusable CLI.
`DESIGNER_INSTALL_HOST_ENGINE` names the incompatible host version and required
range/floor before any packaging. If a newer Designer version is installed, the
installer warns first. `DESIGNER_INSTALL_DOWNGRADE_DECLINED` means the registry
still selects a higher version even though the CLI exited zero: keep the newer
version, or intentionally uninstall **only the Designer** with the printed native
CLI/directory command before reinstalling. `DESIGNER_INSTALL_WRONG_EXTENSIONS_DIR`
means the target version is absent without a higher version; check both overrides
against the running host. Neither failure prints a successful reload instruction.
Other extensions and user configuration are not removed.

After verified installation, desktop users run **Developer: Reload Window**;
server users **reload the browser tab** (or Reload Window). For a same-version
replacement, hard-reload the tab if an icon or manifest remains cached. Reload
and activation are separate from the CLI inventory verification.

Open a trusted workspace, then run **Beehexa Workflow Designer: Start Playground** followed by **Open Playground** from the Command Palette. The browser application mounts the designer; VS Code supplies workspace filesystem and process capabilities. Restricted/virtual workspaces have the declared read-only limitations. Stop with **Stop Playground**. Profile/sample commands retain their sample bundle format; finished configuration uses two separately versioned files in the design UI.

No npm peers are required by extension users; framework dependencies are bundled by the extension. Active YAML IntelliSense requires `redhat.vscode-yaml >=1.22.0`. VS Code `^1.90.0` is required. Library consumers choose one renderer instead.

This README and the accompanying CHANGELOG are shipped in the locally built VSIX
and are readable in the installed extension’s **Details** and **Changelog** tabs.
This extension is distinct from HexaSync Templates.

## Package selection contract

- **Exports:** `.`
- **Direct Workflow Designer dependencies:** `@beehexa/workflow-designer-core@workspace:*`, `@beehexa/workflow-designer-docs@workspace:*`, `@beehexa/workflow-designer-intellisense@workspace:*`, `@beehexa/workflow-designer-mcp@workspace:*`, `@beehexa/workflow-designer-model@workspace:*`, `@beehexa/workflow-designer-playground@workspace:*`, `@beehexa/workflow-designer-profile@workspace:*`, `@beehexa/workflow-designer-react@workspace:*`, `@beehexa/workflow-designer-vanilla@workspace:*`, `@beehexa/workflow-designer-vue@workspace:*`
- **Graph position / direct edges:** Private extension host; directly depends on the ten packages shown
- **Role:** Consumer entrypoint
- **Domain neutrality:** Not claimed for this dedicated host product.

The dependency summary is Model → Profile → Core → adapters → Playground/Docs/MCP/IntelliSense → extension; this is a branching layer guide, not a claim that every package depends on every previous package. The direct edges above are authoritative. Source-manifest `workspace:*` ranges identify sibling packages; normal packing rewrites them to supplied versions. Read the installed manifest for the actual resolution ranges.

[Canonical Guidelines](#canonical-workflow-designer-guidelines) · [Package selection](#package-selection-contract)

## Canonical Workflow Designer Guidelines

Choose exactly one starting renderer: `@beehexa/workflow-designer-vue` for Vue, `@beehexa/workflow-designer-react` for React, or `@beehexa/workflow-designer-vanilla` for plain DOM. Core is the renderer-neutral/headless start; MCP and VS Code are host-specific starts. Model, Profile, Sources, Docs, IntelliSense and Playground are low-level extension points, not additional framework entrypoints. Public internal subpaths do not make a whole package internal.

[Installation](#install-and-minimum-launch) and [package facts](#package-facts) in this README are usable without a checkout. Preserve the supplied lockfile, qualify upgrades, keep workflow source separate from profile/design configuration and import only supported entries. The optional installed MCP resource `bwd://docs/package-selection-reference` and installed Docs bundle provide the fuller canonical reference; neither is required to read this README.

These are a different, separately published product: `@beehexa/hexasync-workflow-profile-flow`, `@beehexa/hexasync-workflow-vue`, `@beehexa/hexasync-workflow-react`, `@beehexa/hexasync-workflow-vanilla`, `@beehexa/hexasync-workflow-playground`, and the `@beehexa/hexasync-template-*` family. Do not substitute them for Workflow Designer packages.

## Command Palette reference

Open the Command Palette and search **Beehexa Workflow Designer**. These are the
commands contributed by this extension; their names are not npm entrypoints.

| Command | What it does |
|---|---|
| Start Playground | Start the bundled local playground bridge for this workspace. |
| Open Playground | Open the running playground using the host’s forwarded address. |
| Stop Playground | Stop the workspace playground and its child process. |
| Validate Profile | Validate the current profile and report diagnostics. |
| Import Profile | Import the supported profile/sample bundle, not a workflow execution. |
| Export Profile | Export the supported profile/sample bundle. |
| Reload Profile | Reload the current profile from its owning workspace folder. |
| Open Profile Folder | Select/open a profile folder through the host filesystem capability. |
| Install IntelliSense Pack | Set up profile/sample YAML schema associations; requires the YAML extension for active completion. |
| Install MCP Knowledge Base | Generate/install configuration for a measured supported client, or explain manual/unverified setup. |
| Run MCP Doctor | Diagnose the selected MCP client configuration without promising client support beyond recorded evidence. |
| Open Guidelines | Read canonical Guidelines from the bundled documentation surface. |
| Show Status | Inspect capabilities and the bundled release cohort’s compatibility status. |

### Reading the bundled Guidelines

Run **Beehexa Workflow Designer: Open Guidelines** for the extension-host reading
surface. MCP clients can initialize the bundled server, discover its resources and
read the canonical `bwd://index` resource; the documentation index leads to
package selection, profiles, host capabilities and authoring references. MCP resource
URIs are protocol identifiers, not HTTP addresses to paste into a web browser.

### Workspace and runtime requirements

Use a trusted local or remote filesystem workspace for the playground and MCP
processes. Restricted Mode and virtual filesystems retain their declared read-only
profile behavior; they do not gain writable/process capabilities by installing a
VSIX. YAML completion requires `redhat.vscode-yaml >=1.22.0`; install that separately
if you need completion. An engine-compatible host is not automatically a measured
supported host/client/platform configuration.

If a command reports incompatible cohort components, inspect **Show Status** and
install a coherent supplied artifact instead of editing bundled version metadata.
For MCP failures use **Run MCP Doctor** and the local Guidelines. Keep the diagnostic,
host/client versions and cohort BOM when requesting help; redact private paths,
credentials and workflow data. For workspace write restrictions, change workspace
trust or select a writable filesystem only when appropriate for your environment.

## Licence and included third-party material

The installed `LICENSE.txt` preserves the commercial terms and prior grants;
installation is not itself a licence authorization. `THIRD-PARTY-NOTICES` and any
included corresponding-source materials preserve third-party rights independently.
The embedded MCP runtime also carries its own licence/notices. Do not remove these
materials when redistributing an artifact under an applicable authorization.

