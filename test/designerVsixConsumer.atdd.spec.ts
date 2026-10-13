import { mkdtemp, mkdir, readFile, readdir, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { prepareVsixConsumer } from '../qa/designer-profile-pipeline/artifacts.mjs';

const roots: string[] = [];
afterEach(async () => {
  await Promise.all(roots.splice(0).map(root => rm(root, { recursive: true, force: true })));
});

interface Member {
  name: string;
  body: string;
  mode?: number;
  localName?: string;
}

// Actual ZIP headers retain raw names and Unix file types, including symlinks.
function archive(members: readonly Member[]): Buffer {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const member of members) {
    const name = Buffer.from(member.name);
    const localName = Buffer.from(member.localName ?? member.name);
    const body = Buffer.from(member.body);
    let crc = 0xffffffff;
    for (const byte of body) {
      crc ^= byte;
      for (let bit = 0; bit < 8; bit += 1) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
    crc = (crc ^ 0xffffffff) >>> 0;
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50);
    local.writeUInt16LE(20, 4);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(body.length, 22);
    local.writeUInt16LE(localName.length, 26);
    locals.push(local, localName, body);
    const header = Buffer.alloc(46);
    header.writeUInt32LE(0x02014b50);
    header.writeUInt16LE(0x0314, 4);
    header.writeUInt16LE(20, 6);
    header.writeUInt32LE(crc, 16);
    header.writeUInt32LE(body.length, 20);
    header.writeUInt32LE(body.length, 24);
    header.writeUInt16LE(name.length, 28);
    header.writeUInt32LE(((member.mode ?? 0x81a4) * 0x10000) >>> 0, 38);
    header.writeUInt32LE(offset, 42);
    central.push(header, name);
    offset += local.length + localName.length + body.length;
  }
  const directory = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50);
  end.writeUInt16LE(members.length, 8);
  end.writeUInt16LE(members.length, 10);
  end.writeUInt32LE(directory.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, directory, end]);
}

async function realm(members: readonly Member[]) {
  const root = await mkdtemp(join(tmpdir(), 'designer-vsix-consumer-'));
  roots.push(root);
  const workDirectory = join(root, 'isolated');
  await mkdir(workDirectory);
  const archivePath = join(workDirectory, 'consumer.vsix');
  await writeFile(archivePath, archive(members));
  const sentinel = join(root, 'outside.txt');
  await writeFile(sentinel, 'unchanged');
  return { root, workDirectory, archivePath, sentinel };
}

function consumer(): Member[] {
  const files: Record<string, string> = {
    'package.json': JSON.stringify({ main: './dist/extension.node.js', browser: './dist/extension.browser.js',
      license: 'SEE LICENSE IN LICENSE.txt', files: ['dist', 'README.md'],
      contributes: { commands: [{ command: 'not.a.file/path', title: 'Not a filesystem declaration' }] } }),
    'dist/extension.node.js': 'module.exports = {};',
    'dist/extension.browser.js': 'export {};',
    'dist/nodePorts.node.js': 'export {};',
    'readme.md': '# Installed extension\n',
    'LICENSE.txt': 'Consumer licence',
    'THIRD-PARTY-NOTICES': 'Bundled notices',
    'dist/mcp/package.json': JSON.stringify({ type: 'module', main: './dist/index.js',
      bin: { 'beehexa-workflow-designer-mcp': './dist/stdio.js' }, license: 'SEE LICENSE IN LICENSE' }),
    'dist/mcp/dist/index.js': 'export {};',
    'dist/mcp/dist/stdio.js': 'export {};',
    'dist/mcp/LICENSE': 'Consumer licence',
    'dist/mcp/THIRD-PARTY-NOTICES': 'Bundled notices',
    'dist/node_modules/jsonata/package.json': JSON.stringify({ name: 'jsonata', main: 'jsonata.js',
      files: ['jsonata.js', 'jsonata.min.js'], license: 'MIT' }),
    'dist/node_modules/jsonata/jsonata.js': 'module.exports = () => {};',
    'dist/node_modules/jsonata/LICENSE': 'MIT licence',
  };
  return [
    { name: 'extension.vsixmanifest', body: '<PackageManifest><Assets><Asset Type="Microsoft.VisualStudio.Services.Content.Details" Path="extension/readme.md" /></Assets></PackageManifest>' },
    ...Object.entries(files).map(([name, body]) => ({ name: `extension/${name}`, body })),
  ];
}

describe('isolated VSIX preparation', () => {
  it.each([
    '/outside.txt', '../outside.txt', 'extension/../../outside.txt',
    'extension\\..\\outside.txt', 'C:/outside.txt',
  ])('refuses unsafe ZIP member %s before extraction writes', async name => {
    const input = await realm([...consumer(), { name, body: 'overwrite' }]);
    await expect(prepareVsixConsumer(input)).rejects.toThrow('Unsafe VSIX member path');
    expect(await readdir(input.workDirectory)).toEqual(['consumer.vsix']);
    expect(await readFile(input.sentinel, 'utf8')).toBe('unchanged');
  });

  it('refuses Unix symlink metadata even when its filename is inside the extension', async () => {
    const input = await realm([...consumer(), { name: 'extension/link', body: '../../outside.txt', mode: 0xa1ff }]);
    await expect(prepareVsixConsumer(input)).rejects.toThrow('symlink or special file');
    expect(await readdir(input.workDirectory)).toEqual(['consumer.vsix']);
    expect(await readFile(input.sentinel, 'utf8')).toBe('unchanged');
  });

  it('checks local ZIP names rather than trusting the central directory alone', async () => {
    const input = await realm([...consumer(), { name: 'extension/safe.txt', localName: '../outside.txt', body: 'overwrite' }]);
    await expect(prepareVsixConsumer(input)).rejects.toThrow('Unsafe VSIX member path');
    expect(await readdir(input.workDirectory)).toEqual(['consumer.vsix']);
    expect(await readFile(input.sentinel, 'utf8')).toBe('unchanged');
  });

  it('refuses a caller work directory redirected by a filesystem symlink', async () => {
    const input = await realm(consumer());
    const outside = join(input.root, 'outside');
    await mkdir(outside);
    const redirected = join(input.workDirectory, 'redirected');
    await symlink(outside, redirected);
    await expect(prepareVsixConsumer({ archivePath: input.archivePath, workDirectory: join(redirected, 'new/nested') })).rejects.toThrow('symlink');
    expect(await readdir(outside)).toEqual([]);
  });

  it.each(['dist/mcp/dist/stdio.js', 'dist/node_modules/jsonata/jsonata.js', 'readme.md', 'LICENSE.txt'])
  ('rejects the installed artifact when required %s is absent', async missing => {
    const input = await realm(consumer().filter(member => member.name !== `extension/${missing}`));
    await expect(prepareVsixConsumer(input)).rejects.toThrow(missing);
    expect(await readFile(input.sentinel, 'utf8')).toBe('unchanged');
  });
});
