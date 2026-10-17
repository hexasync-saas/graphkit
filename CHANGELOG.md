# Changelog

## Unreleased

- Added GitHub Actions PR verification and tag-triggered VSIX releases. Marketplace publication uses the checked GitHub release VSIX and verifies the downloadable bytes; missing `VSCE_PAT` or failed publication fails the release. A `marketplace/v<version>` tag promotes an existing matching release without rebuilding. No npm publication or deployment is performed.
- Fixed clean-checkout MCP builds by compiling its public API before knowledge generation, then compiling the regenerated embedded documents into the final artifact.
- Extracted all twelve Workflow Designer packages, owned assets, examples, tests, and local development tooling into the independent Graphkit repository. Existing public package names and extension command IDs remain unchanged.
- Added standalone workspace build, stdio MCP, playground, and local VSIX packaging commands. None requires the HexaSync Templates extension or a sibling checkout.
- Bundled every MCP JavaScript entrypoint for independent local archive installation; only the published JSONata worker runtime remains an npm dependency.
- Changed the optional HexaSync source adapter boundary to explicit consumer-supplied compiler, identity, and stage/catalog bindings. Graphkit no longer imports or installs HexaSync engines.
- Included the independently installable AI toolkit in the dedicated extension, with explicit install command and CLI install/update/uninstall/list operations. Skills-only and MCP-only installation do not require an editor.
- Preserved historical verification artifacts, including the existing production bundle ownership record, without making evidence collection or release/production qualification a build prerequisite.
- Preserved all existing licence grants and package-local commercial terms; repository MIT tooling terms do not relicense the Designer packages.
- Fixed skills reinstall comparison to use the same ordinal filename ordering on both sides; unchanged installations preserve file bytes and modification times.
- Made the playground executable mapping explicit and kept optional framework peer declarations external; standalone CLI installation needs no rendering frameworks.
- Closed superseded Templates PRs #18 and #19 without merging or deleting their branches. Both implementation histories are included in the extraction snapshot; current BMAD and repository ownership point to Graphkit, not a future Templates default-branch landing.
