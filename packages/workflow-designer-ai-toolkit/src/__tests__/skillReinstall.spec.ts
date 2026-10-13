import { mkdtemp, mkdir, readFile, rm, stat, utimes, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { applyInstallPlan, nodeInstallPorts } from '../features/install/apply.js';
import { planInstall, type InstallOptions } from '../features/install/plan.js';

test('unchanged skills with upper- and lower-case filenames retain bytes and mtimes', async () => {
  const root = await mkdtemp(join(tmpdir(), 'graphkit-skill-reinstall-'));
  try {
    const source = join(root, 'source');
    const project = join(root, 'consumer');
    const files = ['SKILL.md', 'references/INDEX.md', 'references/profile.md'];
    await mkdir(join(source, 'workflow-designer', 'references'), { recursive: true });
    await mkdir(project);
    for (const file of files) await writeFile(join(source, 'workflow-designer', file), `Canonical ${file}\n`);
    const ports = nodeInstallPorts();
    const isolatedPorts = { ...ports, host: { ...ports.host, home: root, cwd: project } };
    const options: InstallOptions = {
      command: 'install', clients: ['claude'], scope: 'project', skills: true, mcp: false,
      useCli: false, skillsSource: source, skillNames: ['workflow-designer'],
    };
    await applyInstallPlan(await planInstall(options, isolatedPorts));
    const target = join(project, '.claude', 'skills', 'workflow-designer');
    const preservedTime = new Date('2000-01-01T00:00:00.000Z');
    for (const file of files) await utimes(join(target, file), preservedTime, preservedTime);
    const snapshot = async () => Promise.all(files.map(async file => ({
      file, text: await readFile(join(target, file), 'utf8'), mtime: (await stat(join(target, file))).mtimeMs,
    })));
    const before = await snapshot();
    await applyInstallPlan(await planInstall(options, isolatedPorts));
    expect(await snapshot()).toEqual(before);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
