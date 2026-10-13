#!/usr/bin/env node
import process from 'node:process';
import { createWorkflowDesignerMcpServer } from './server.js';
import { WorkflowDesignerStdioTransport } from './stdioTransport.js';
import { workflowDesignerMcpContract } from './index.js';

const server = createWorkflowDesignerMcpServer();
const transport = new WorkflowDesignerStdioTransport(
  process.stdin,
  process.stdout,
  workflowDesignerMcpContract.limits.closeTransportAboveBytes,
);
server.onerror = error => {
  process.stderr.write(`beehexa-workflow-designer-mcp: ${error.message}\n`);
};

try {
  await server.connect(transport);
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stderr.write(`beehexa-workflow-designer-mcp: ${message}\n`);
  process.exitCode = 1;
}
