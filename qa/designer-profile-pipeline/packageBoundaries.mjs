import { posix } from 'node:path';

const contained = value => typeof value === 'string' && value.length > 0
  && !value.includes('\\') && !posix.isAbsolute(value)
  && !value.split('/').includes('..') && !value.includes('\0');

const javascript = /\.[cm]?js$/u;
const declaration = /\.d\.[cm]?ts$/u;
// npm and Yarn ship these whatever `files` says, so they are not evidence of a widened allowlist.
const alwaysShipped = /^(package\.json|(readme|license|licence)(\.[^/]*)?)$/iu;

/**
 * Every manifest field that advertises a shipped file, in declaration order:
 * `exports` (conditions joined with `.`, so `exports["."].types` is `exports...types`), `main`, `types`,
 * `typings`, relative `browser` targets and `bin`.
 */
export function advertisedEntries(manifest) {
  const entries = [];
  const exports = (value, field) => {
    if (value === null) return;
    if (typeof value === 'string') entries.push({ field, value, packageRelative: value.startsWith('./') });
    else if (Array.isArray(value)) for (const [index, nested] of value.entries()) exports(nested, `${field}[${index}]`);
    else if (value && typeof value === 'object') for (const [condition, nested] of Object.entries(value)) exports(nested, `${field}.${condition}`);
    else entries.push({ field, unsupported: true });
  };
  if (manifest.exports !== undefined) exports(manifest.exports, 'exports');
  for (const field of ['main', 'types', 'typings']) if (manifest[field] !== undefined) entries.push({ field, value: manifest[field] });
  if (typeof manifest.browser === 'string') entries.push({ field: 'browser', value: manifest.browser });
  else if (manifest.browser && typeof manifest.browser === 'object') {
    for (const [key, value] of Object.entries(manifest.browser)) {
      if (typeof value === 'string' && value.startsWith('.')) entries.push({ field: `browser.${key}`, value });
    }
  }
  if (typeof manifest.bin === 'string') entries.push({ field: 'bin', value: manifest.bin });
  else if (manifest.bin && typeof manifest.bin === 'object') {
    for (const [name, value] of Object.entries(manifest.bin)) entries.push({ field: `bin.${name}`, value });
  }
  return entries;
}

const globSource = pattern => {
  let source = '';
  for (let index = 0; index < pattern.length; index += 1) {
    const character = pattern[index];
    if (character === '*' && pattern[index + 1] === '*') {
      index += 1;
      if (pattern[index + 1] === '/') { index += 1; source += '(?:.*/)?'; } else source += '.*';
    } else if (character === '*') source += '[^/]*';
    else if (character === '?') source += '[^/]';
    else source += character.replace(/[\\^$.|+()[\]{}]/u, '\\$&');
  }
  return source;
};

/** npm `files` semantics: a pattern names a file, or a directory whose whole subtree ships; `!` re-excludes. */
function filesAllowlist(files) {
  const rules = files.map(entry => {
    const negated = entry.startsWith('!');
    const pattern = (negated ? entry.slice(1) : entry).replace(/^\.\//u, '').replace(/\/+$/u, '');
    return { negated, expression: new RegExp(`^${globSource(pattern)}(?:/.*)?$`, 'u') };
  });
  return path => rules.reduce((included, rule) => rule.expression.test(path) ? !rule.negated : included, false);
}

/** Validate the manifest against regular members of the actual packed archive, never the workspace. */
export function qualifyPackedManifest(manifest, files, { prefix = 'package/', licenseSha256, licenseFile = 'LICENSE', requireCode = false } = {}) {
  const failures = [];
  const members = new Map();
  for (const file of files) {
    if (!contained(file.name) || !file.name.startsWith(prefix)) {
      failures.push(`Archive member escapes its package boundary: ${file.name}`);
    }
    if (members.has(file.name)) failures.push(`Duplicate archive member: ${file.name}`);
    members.set(file.name, file);
  }
  if (typeof manifest.name !== 'string' || manifest.name.length === 0) failures.push('Packaged manifest has no package identity');
  if (!members.has(`${prefix}package.json`)) failures.push('Actual archive is missing its package manifest');
  const shippedCode = [];
  const target = (value, field) => {
    if (!contained(value)) {
      failures.push(`${manifest.name}: ${field} escapes the packaged boundary: ${String(value)}`);
      return;
    }
    const name = `${prefix}${posix.normalize(value)}`;
    if (!members.has(name)) failures.push(`${manifest.name}: ${field} target is not shipped: ${name}`);
    return name;
  };
  for (const entry of advertisedEntries(manifest)) {
    if (entry.unsupported) { failures.push(`${manifest.name}: unsupported ${entry.field} target`); continue; }
    if (entry.packageRelative === false) failures.push(`${manifest.name}: ${entry.field} target is not package-relative: ${entry.value}`);
    const name = target(entry.value, entry.field);
    if (name !== undefined) shippedCode.push({ field: entry.field, name });
  }
  const license = /^SEE LICENSE IN (.+)$/u.exec(manifest.license ?? '');
  if (license) target(license[1], 'license');
  if (licenseSha256 !== undefined || manifest.name?.startsWith('@beehexa/workflow-designer-')) {
    if (manifest.license !== `SEE LICENSE IN ${licenseFile}`) failures.push(`${manifest.name}: Designer license must be artifact-local`);
    const shipped = members.get(`${prefix}${licenseFile}`);
    if (!licenseSha256 || shipped?.sha256 !== licenseSha256) failures.push(`${manifest.name}: shipped commercial license does not match its authoritative text`);
  }
  if (requireCode) {
    for (const { field, name } of shippedCode) {
      if (members.get(name)?.size === 0) failures.push(`${manifest.name}: ${field} target ${name} is empty (zero bytes)`);
    }
    if (!shippedCode.some(({ name }) => javascript.test(name))) failures.push(`${manifest.name}: advertises no JavaScript entry, so it cannot ship code`);
    if (!shippedCode.some(({ name }) => declaration.test(name))) failures.push(`${manifest.name}: advertises no declaration entry, so it cannot ship types`);
    if (!Array.isArray(manifest.files) || manifest.files.length === 0) {
      failures.push(`${manifest.name}: declares no files allowlist`);
    } else {
      const allowed = filesAllowlist(manifest.files);
      for (const name of members.keys()) {
        const path = name.slice(prefix.length);
        if (!alwaysShipped.test(path) && !allowed(path)) failures.push(`${manifest.name}: archive member ${name} is outside the files allowlist`);
      }
      for (const { field, name } of shippedCode) {
        if (!allowed(name.slice(prefix.length))) failures.push(`${manifest.name}: ${field} target ${name} is not covered by the files allowlist`);
      }
    }
  }
  return { failures, pass: failures.length === 0 };
}
