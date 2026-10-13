import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import * as vscode from 'vscode';
import * as browserEntry from '../extension.browser.js';
import * as nodeEntry from '../extension.node.js';
import * as mcpBridgeNode from '../mcpBridge.node.js';
import {
  WORKFLOW_DESIGNER_MCP_PROVIDER_ID,
} from '../mcpCommandContracts.js';

type Row = Readonly<Record<string, unknown>>;

const repositoryRoot = resolve(fileURLToPath(new URL('../../../../', import.meta.url)));
const packageRoot = resolve(repositoryRoot, 'packages/workflow-designer-vscode');
const manifestPath = resolve(packageRoot, 'package.json');
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as Row;

const stub = vscode as unknown as Readonly<{
  __reset(): void;
  __setMcpApi(supported: boolean): void;
  __setMcpThrows(message: string | undefined): void;
  __setWorkspaceFolders(folders: (string | { name: string; path?: string; uri?: string })[] | undefined): void;
  __mcpProviders: readonly Readonly<{
    id: string;
    provider: { provideMcpServerDefinitions: () => Promise<readonly Row[]> };
  }>[];
  Uri: Readonly<{ file(path: string): unknown }>;
}>;

const extensionContext = () => ({
  subscriptions: [] as { dispose(): void }[],
  extensionUri: stub.Uri.file(packageRoot),
  extension: { id: 'beehexa-corp.workflow-designer-vscode', packageJSON: manifest },
});

beforeEach(() => {
  stub.__reset();
  stub.__setMcpApi(true);
  stub.__setMcpThrows(undefined);
  stub.__setWorkspaceFolders(undefined);
});
afterEach(async () => {
  await nodeEntry.deactivate();
  vi.restoreAllMocks();
  stub.__setMcpApi(true);
  stub.__setMcpThrows(undefined);
});


describe('Story 6.21 VS Code extension reference (ATDD)', () => {

  test('[P0] registers the Node provider eagerly, resolves definitions lazily, and omits it on unsupported hosts', async () => {
    const bridgeFactory = vi.spyOn(mcpBridgeNode, 'createWorkflowDesignerMcpBridge');
    const nodeContext = extensionContext();
    stub.__setWorkspaceFolders([{ name: 'virtual', uri: 'vscode-vfs://github/beehexa/workflows' }]);
    await nodeEntry.activate(nodeContext as never);
    expect(stub.__mcpProviders.map(provider => provider.id)).toEqual([WORKFLOW_DESIGNER_MCP_PROVIDER_ID]);
    const provider = stub.__mcpProviders[0]!.provider;
    const provideSpy = vi.spyOn(provider, 'provideMcpServerDefinitions');
    expect(provideSpy).not.toHaveBeenCalled();
    expect(bridgeFactory).not.toHaveBeenCalled();

    expect(await provider.provideMcpServerDefinitions()).toEqual([]);
    expect(provideSpy).toHaveBeenCalledTimes(1);
    expect(bridgeFactory).not.toHaveBeenCalled();
    expect(stub.__mcpProviders).toHaveLength(1);

    stub.__setWorkspaceFolders([{ name: 'eligible', path: '/ws/eligible' }]);
    const eligibleDefinitions = await provider.provideMcpServerDefinitions();
    expect(provideSpy).toHaveBeenCalledTimes(2);
    expect(bridgeFactory).toHaveBeenCalledTimes(1);
    expect(eligibleDefinitions).toHaveLength(1);
    await nodeEntry.deactivate();

    stub.__reset();
    stub.__setMcpApi(false);
    await nodeEntry.activate(extensionContext() as never);
    expect(stub.__mcpProviders).toHaveLength(0);
    await nodeEntry.deactivate();

    stub.__reset();
    stub.__setMcpApi(true);
    stub.__setMcpThrows('registration refused');
    await nodeEntry.activate(extensionContext() as never);
    expect(stub.__mcpProviders).toHaveLength(0);
    await nodeEntry.deactivate();

    stub.__reset();
    stub.__setMcpApi(true);
    await browserEntry.activate(extensionContext() as never);
    expect(stub.__mcpProviders).toHaveLength(0);

  });

});
