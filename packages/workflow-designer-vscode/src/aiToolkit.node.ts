import { spawn } from 'node:child_process';
import { join } from 'node:path';
import * as vscode from 'vscode';

/** User-invoked only: preview all external writes before explicit approval. */
export async function installWorkflowDesignerAiToolkit(context: vscode.ExtensionContext): Promise<void> {
  if (!vscode.workspace.isTrusted) {
    await vscode.window.showWarningMessage('Trust this workspace before installing Workflow Designer AI tooling.');
    return;
  }
  const client = await vscode.window.showQuickPick(
    ['claude', 'codex', 'cursor', 'antigravity', 'pi', 'openclaw', 'vscode', 'all'],
    { title: 'Workflow Designer AI Toolkit: choose client', placeHolder: 'No external configuration is changed until you approve the preview.' },
  );
  if (!client) return;
  const scope = await vscode.window.showQuickPick(['user', 'project'], { title: 'Choose installation scope' });
  if (!scope) return;
  const mode = await vscode.window.showQuickPick(['Skills and MCP', 'Skills only', 'MCP only'], { title: 'Choose components (playground is never installed)' });
  if (!mode) return;
  const folder = vscode.workspace.workspaceFolders?.[0]?.uri;
  if (scope === 'project' && (!folder || folder.scheme !== 'file')) {
    await vscode.window.showWarningMessage('Project scope requires a filesystem workspace folder.');
    return;
  }
  const cwd = folder?.scheme === 'file' ? folder.fsPath : undefined;
  const args = ['install', '--client', client, '--scope', scope, '--no-cli',
    `--mcp-command=${join(context.extensionPath, 'dist/mcp/dist/stdio.js')}`, '--vscode-extension'];
  if (mode === 'Skills only') args.push('--skills-only');
  if (mode === 'MCP only') args.push('--mcp-only');
  const output = vscode.window.createOutputChannel('Workflow Designer AI Toolkit');
  context.subscriptions.push(output);
  output.show(true);
  const run = (extra: string[]) => new Promise<number>((resolve, reject) => {
    const child = spawn(process.execPath, [join(context.extensionPath, 'dist/ai-toolkit/dist/cli.js'), ...args, ...extra],
      { cwd, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true });
    child.stdout.on('data', data => output.append(data.toString()));
    child.stderr.on('data', data => output.append(data.toString()));
    child.once('error', reject);
    child.once('close', code => resolve(code ?? 1));
  });
  try {
    output.appendLine('Preview — no files will be changed:');
    if (await run(['--dry-run']) !== 0) {
      await vscode.window.showErrorMessage('Toolkit preview failed. See Workflow Designer AI Toolkit output; nothing was installed.');
      return;
    }
    const approval = await vscode.window.showWarningMessage(
      `Install Workflow Designer ${mode.toLowerCase()} for ${client} at ${scope} scope? Review the file paths in the output first. Existing configuration is backed up; unrelated settings are preserved.`,
      { modal: true }, 'Install',
    );
    if (approval !== 'Install') return;
    output.appendLine('\nApplying the approved installation:');
    if (await run([]) !== 0) await vscode.window.showErrorMessage('Toolkit installation reported a failure. See the output for per-client results.');
    else await vscode.window.showInformationMessage('Workflow Designer AI Toolkit installed. Reload the selected AI clients.');
  } catch (error) {
    output.appendLine(error instanceof Error ? error.message : String(error));
    await vscode.window.showErrorMessage('Could not run the bundled toolkit installer. See Workflow Designer AI Toolkit output.');
  }
}
