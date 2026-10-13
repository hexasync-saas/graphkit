<!-- Canonical source: bwd://docs/playground; section 4 -->
## Standalone authoring application

After the Graphkit package build, run `corepack yarn playground` from Graphkit. Outside the checkout, install the locally packed playground and its required dependencies, then run `workflow-designer-playground`. Open the loopback address printed by the command; no extension, MCP server, AI toolkit or HexaSync repository is required.

The standalone workspace exposes workflow composition, themes/tokens/style regions, shapes, classification and connectivity rule editors, shared history and import/export through the authoring application. Stop the server with Ctrl-C when finished.

The own extension includes the same authoring application. Run **Start Playground**, then select **Open Workflow Authoring** in the existing folder-preview view. Its `application.html`, JavaScript and CSS are local VSIX assets protected by the bridge session; no second extension or runtime package download is needed. This authoring entry does not remove the folder preview's explicit reload, stale-write and conflict handling.

