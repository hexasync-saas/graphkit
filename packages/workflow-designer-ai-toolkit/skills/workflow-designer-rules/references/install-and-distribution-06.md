<!-- Canonical source: bwd://docs/install-and-distribution; section 6 -->
## Run packed artifacts outside the checkout

Install locally packed package archives in an application directory, with the required sibling archives supplied in the same installation. There are no workspace links or sibling checkouts in the consumer contract.

For the MCP server, specify the archive as a package and name its executable:

```sh
npx --yes --package=/absolute/path/to/workflow-designer-mcp.tgz workflow-designer-mcp
```

When locally packed sibling dependencies are not available from a registry, add one `--package=/absolute/path/to/sibling.tgz` argument for each required archive before the executable. Do not use bare `npx /absolute/archive.tgz`: npm can treat the archive path as an executable.

The same local-package route launches `workflow-designer-playground` from its playground archive and `workflow-designer-ai-toolkit` from its toolkit archive. Toolkit skills-only setup does not require the MCP server or playground. MCP-only setup does not install skills or playground. Client configuration is an explicit operation that preserves unrelated settings; it is not a side effect of extension activation.

