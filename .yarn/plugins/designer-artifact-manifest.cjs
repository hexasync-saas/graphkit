module.exports = {
  name: 'designer-artifact-manifest',
  factory: () => ({
    hooks: {
      beforeWorkspacePacking(_workspace, manifest) {
        if (!manifest.name?.startsWith('@beehexa/workflow-designer-')) return;
        // These are checkout-only lifecycle/tool inputs, not installed package entry contracts.
        // Delete them from the actual normal archive; do not exempt their locators in the gate.
        delete manifest.scripts;
        delete manifest.devDependencies;
        // Executable MCP artifacts bundle all workspace and protocol-library inputs.
        // Only JSONata remains a dynamically resolved worker dependency.
        if (manifest.name === '@beehexa/workflow-designer-mcp' || manifest.name === '@beehexa/workflow-designer-playground') {
          manifest.dependencies = { jsonata: '2.2.2' };
        }
        if (manifest.hexasync) delete manifest.hexasync.webSafeModules;
      },
    },
  }),
};
