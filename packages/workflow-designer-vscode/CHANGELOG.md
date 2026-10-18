# Workflow Designer extension changelog

## 2610.18.1 — Consumer getting started

- Replaced the technical opening of Details with a consumer-first installation and Playground walkthrough.
- Documented first theme configuration, two-file export/import and the lack of authoring autosave.
- Added step-by-step YAML IntelliSense and AI skills/MCP installation, client/scope/component choices, preview approval and troubleshooting.
- Kept package/API policy and source-development installation below the consumer guide.

## Unreleased — Independent Graphkit product

- Moved the extension and its owned packages into Graphkit without requiring HexaSync Templates.
- Included the independently installable AI toolkit and its explicit Install AI Toolkit command.
- Added **Open Workflow Authoring** to the existing authenticated playground preview. The VSIX
  includes the real standalone authoring application, studios and Workflow Composer while preserving
  workspace profile preview/synchronization. Authoring assets remain protected by the bridge session.
- Kept existing editor/runtime floors and the Chrome 102 extension bundle target.
- Removed release/evidence/production qualification as mandatory local packaging operations.

## Version identity

The extension uses **`yymm.dd.count`**: year/month, day of month (1–31), and a
positive daily build count. Numeric segments are unpadded. The build/release
process stamps the artifact manifest; this prose deliberately does not pin a
version that could disagree with that stamp. Read the installed extension’s
version and **Show Status** for its cohort BOM and component table.

This is calendar versioning, not permission for API breaks on month rollover.
Package versions select dependencies; evidence/support identify the cohort
`bomHash` and per-component/protocol table. Stable documented APIs retain the
artifact README’s minimum 180-calendar-day deprecation-notice policy. No APIs
are deprecated by this entry.

## 2026-10-13 — Local VSIX consumer content

- The installed extension Details page now includes its own substantial README:
  product purpose, host/YAML/workspace requirements, local installation,
  contributed commands, Guidelines, package selection and support boundaries.
- This changelog ships alongside the README in the local VSIX. Both files are
  required by staging and actual unpacked archive qualification.
- Installed artifacts omit unusable TypeScript declarations and source maps.
  Runtime JavaScript, dynamic JSONata, MCP package metadata, both IntelliSense
  schemas, playground assets and licence/notices/source obligations remain required.
- Exact shipped-set qualification rejects both missing assets and unaccounted
  additions rather than silently accepting a changed installed closure.

## Existing local capabilities

The dedicated workspace extension coordinates the bundled playground, profile
folder/import/export commands, YAML IntelliSense setup, Guidelines, MCP client
registration/doctor and cohort status. One-command development installers target
the selected desktop or server host and verify its native extension inventory.
A supplied local VSIX remains installable with the host CLI without an npm
renderer installation. No registry, Marketplace publication, release or deployment
is claimed by this changelog.

Commercial first-party terms, prior grants and third-party rights remain as
recorded in the installed licence, notices and corresponding-source materials.
Compatibility floors are not measured-support certification; consult the bundled
host/client documentation and README before upgrading.
