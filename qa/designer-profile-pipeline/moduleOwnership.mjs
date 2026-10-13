import { parse } from '@babel/parser';
import { createHash } from 'node:crypto';
import { readFile, realpath } from 'node:fs/promises';
import { builtinModules } from 'node:module';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';

const designerPrefix = '@beehexa/workflow-designer-';
const sdk = '@modelcontextprotocol/sdk';
const builtins = new Set(builtinModules.flatMap(name => [name, `node:${name}`]));
const singletonNames = {
  react: true, 'react-dom': true, vue: true,
  '@vue/reactivity': true, '@vue/runtime-core': true, '@vue/runtime-dom': true,
  '@xyflow/react': true, '@vue-flow/core': true, [sdk]: true,
  [`${designerPrefix}core`]: true, [`${designerPrefix}model`]: true, [`${designerPrefix}profile`]: true,
};
const slash = path => path.split(sep).join('/');
const missing = error => error?.code === 'ENOENT' || error?.code === 'ENOTDIR';
const packageName = specifier => {
  if (!specifier || specifier.startsWith('.') || isAbsolute(specifier) || /^[a-z]+:/iu.test(specifier)) return null;
  const parts = specifier.split('/');
  return parts[0].startsWith('@') ? (parts[1] ? `${parts[0]}/${parts[1]}` : null) : parts[0];
};
const framework = name => /^(?:react(?:-dom)?|vue|@vue\/[^/]+|@xyflow\/[^/]+|@vue-flow\/[^/]+|@angular\/[^/]+|svelte)(?:$|\/)/u.test(name ?? '');
const forbiddenFramework = (owner, dependency) => {
  if (!owner?.startsWith(designerPrefix) || !framework(dependency)) return false;
  const component = owner.slice(designerPrefix.length);
  if (['core', 'model', 'profile', 'vanilla'].includes(component)) return true;
  if (component === 'react') return !/^(?:react(?:-dom)?|@xyflow\/[^/]+)$/u.test(dependency);
  if (component === 'vue') return !/^(?:vue|@vue\/[^/]+|@vue-flow\/[^/]+)$/u.test(dependency);
  return false;
};

function exportTargets(value, wildcard = '') {
  if (typeof value === 'string') return [value.replaceAll('*', wildcard)];
  if (Array.isArray(value)) return value.flatMap(item => exportTargets(item, wildcard));
  if (!value || typeof value !== 'object') return [];
  return Object.entries(value).filter(([condition]) => condition !== 'types')
    .flatMap(([, item]) => exportTargets(item, wildcard));
}

function publicTargets(manifest, specifier) {
  const name = packageName(specifier);
  const subpath = name ? `.${specifier.slice(name.length)}` : '.';
  if (manifest.exports === undefined) {
    if (subpath !== '.') return [subpath];
    return [manifest.module, manifest.main ?? './index.js'].filter(value => typeof value === 'string')
      .map(value => value.startsWith('./') || isAbsolute(value) ? value : `./${value}`);
  }
  const exports = manifest.exports;
  if (typeof exports !== 'object' || exports === null || Array.isArray(exports)
    || !Object.keys(exports).some(key => key.startsWith('.'))) return subpath === '.' ? exportTargets(exports) : [];
  if (Object.hasOwn(exports, subpath)) return exportTargets(exports[subpath]);
  const patterns = Object.keys(exports).filter(key => key.includes('*')).sort((a, b) => b.length - a.length || a.localeCompare(b));
  for (const pattern of patterns) {
    const [prefix, suffix] = pattern.split('*');
    if (subpath.startsWith(prefix) && subpath.endsWith(suffix) && subpath.length >= prefix.length + suffix.length) {
      return exportTargets(exports[pattern], subpath.slice(prefix.length, subpath.length - suffix.length));
    }
  }
  return [];
}

/**
 * Inspect one consumer realm. Shared exclusions only describe an accounting slice: they
 * neither grant dependency ownership nor qualify the separately installed full closure.
 * Physical paths, manifests and esbuild import edges are the authority, not bundle size.
 */
export async function inspectModuleOwnership({
  metafile, workingDirectory, entry, entryPackages = [], external = [], mode = 'library',
  applicationPackages = [], sharedPackages = [],
}) {
  const root = await realpath(workingDirectory);
  const failures = new Set();
  const hashes = new Map();
  const owners = new Map();
  const manifests = new Map();
  const nodes = new Map();
  const graph = new Map();
  const applications = new Set(applicationPackages);
  const roots = new Set(entryPackages);
  const shared = new Set(sharedPackages);
  const displayPath = path => {
    const local = relative(root, path);
    return slash(local && !local.startsWith(`..${sep}`) && local !== '..' && !isAbsolute(local) ? local : path);
  };
  const fail = message => failures.add(message);
  const capture = async path => {
    const bytes = await readFile(path);
    hashes.set(displayPath(path), `sha256:${createHash('sha256').update(bytes).digest('hex')}`);
    return bytes;
  };
  const owningPackage = async path => {
    const directory = dirname(path);
    if (owners.has(directory)) return owners.get(directory);
    const visited = [];
    let current = directory;
    let owner = null;
    while (true) {
      if (owners.has(current)) { owner = owners.get(current); break; }
      visited.push(current);
      const manifestPath = join(current, 'package.json');
      try {
        let manifest = manifests.get(manifestPath);
        if (!manifest) {
          manifest = JSON.parse((await capture(manifestPath)).toString('utf8'));
          manifests.set(manifestPath, manifest);
        }
        // A nested {type: 'module'} controls execution but does not create a package owner.
        if (typeof manifest.name === 'string' && manifest.name.length > 0) {
          owner = { name: manifest.name, version: typeof manifest.version === 'string' ? manifest.version : null, root: current, manifest: manifestPath, data: manifest };
          break;
        }
      } catch (error) {
        if (!missing(error)) fail(`Cannot read owning manifest ${displayPath(manifestPath)}: ${error.message}`);
      }
      const parent = dirname(current);
      if (parent === current) break;
      current = parent;
    }
    for (const item of visited) owners.set(item, owner);
    return owner;
  };
  const identity = owner => owner ? { name: owner.name, version: owner.version, root: displayPath(owner.root), manifest: displayPath(owner.manifest) } : null;
  const declared = (owner, name, bundled) => owner && (Object.hasOwn(owner.data.dependencies ?? {}, name)
    || Object.hasOwn(owner.data.optionalDependencies ?? {}, name)
    || Object.hasOwn(owner.data.peerDependencies ?? {}, name)
    || (mode === 'application' && applications.has(owner.name) && bundled && Object.hasOwn(owner.data.devDependencies ?? {}, name)));
  const applicationSource = owner => mode === 'application' && applications.has(owner?.name);
  const publicFiles = async (owner, specifier) => {
    const files = [];
    for (const target of publicTargets(owner.data, specifier)) {
      if (!target.startsWith('./')) {
        fail(`${owner.name}: export ${specifier} has a non-package-relative runtime target ${target}`);
        continue;
      }
      const absolute = resolve(owner.root, target);
      if (relative(owner.root, absolute).split(sep).includes('..')) {
        fail(`${owner.name}: export ${specifier} escapes its package: ${target}`);
        continue;
      }
      try { files.push(await realpath(absolute)); }
      catch (error) { fail(`${owner.name}: runtime export ${specifier} is unavailable at ${displayPath(absolute)}: ${error.message}`); }
    }
    return [...new Set(files)];
  };
  const findExternal = async (importer, specifier, inputKey, kind) => {
    const name = packageName(specifier);
    if (!name) {
      if (mode === 'application' && applicationSource(importer.owner)
        && (specifier.startsWith('./') || specifier.startsWith('../'))) {
        // A retained source importer and its emitted runtime file have different
        // directories. Bind the edge through real output evidence; a source-side
        // shadow must never stand in for the file the deployed program loads.
        const paths = new Set();
        for (const [outputPath, output] of Object.entries(metafile.outputs)) {
          if (!Object.hasOwn(output.inputs ?? {}, inputKey)
            || !output.imports?.some(edge => edge.external && edge.path === specifier && edge.kind === kind)) continue;
          const emitted = resolve(root, outputPath);
          const outputOwner = await owningPackage(emitted);
          if (outputOwner?.root !== importer.owner?.root) {
            throw new Error(`Emitted importer ${displayPath(emitted)} has a foreign physical owner`);
          }
          const path = await realpath(resolve(dirname(emitted), specifier));
          const owner = await owningPackage(path);
          if (owner?.root !== outputOwner.root) {
            throw new Error(`Private runtime file ${displayPath(path)} escapes its emitted owning package`);
          }
          await capture(path);
          paths.add(path);
        }
        if (paths.size === 0) throw new Error(`No emitted runtime edge binds ${specifier} from ${importer.path}`);
        return { owner: importer.owner, paths: [...paths] };
      }
      const path = await realpath(isAbsolute(specifier) ? specifier : resolve(dirname(importer.realpath), specifier));
      await capture(path);
      return { owner: await owningPackage(path), paths: [path] };
    }
    let current = dirname(importer.realpath);
    while (true) {
      try {
        const directory = await realpath(join(current, 'node_modules', name));
        const owner = await owningPackage(join(directory, '__ownership_entry__'));
        if (!owner || owner.root !== directory) throw new Error(`Installed package ${name} has no named owning manifest`);
        const paths = await publicFiles(owner, specifier);
        if (paths.length === 0) fail(`${owner.name}: external public subpath ${specifier} is not exported`);
        return { owner, paths };
      } catch (error) {
        if (!missing(error)) throw error;
      }
      const parent = dirname(current);
      if (parent === current) throw new Error(`Cannot resolve external dependency ${specifier} from ${displayPath(importer.realpath)}`);
      current = parent;
    }
  };

  if (!['library', 'owned-slice', 'application'].includes(mode)) fail(`Unsupported module ownership mode ${mode}`);
  const inputEntries = Object.entries(metafile?.inputs ?? {});
  if (inputEntries.length === 0) fail('Consumer graph has no physical input evidence');
  if (Object.keys(metafile?.outputs ?? {}).length === 0) fail('Consumer graph has no emitted output evidence');
  const entryPoints = new Set(Object.values(metafile?.outputs ?? {}).map(output => output.entryPoint).filter(Boolean));
  const importedKeys = new Set(inputEntries.flatMap(([, input]) => (input.imports ?? []).filter(edge => !edge.external).map(edge => edge.path)));
  // Dynamic chunk entryPoint fields are not new consumer roots or declaration exemptions.
  const consumerKeys = [...entryPoints].filter(key => !importedKeys.has(key));
  let entryRealpath;
  try { entryRealpath = await realpath(resolve(root, entry)); }
  catch (error) { fail(`Persisted consumer entry is unavailable: ${String(entry)}: ${error.message}`); }
  const mappedEntry = consumerKeys.length === 1 ? consumerKeys[0] : entryPoints.size === 1 ? [...entryPoints][0] : null;
  for (const [key, input] of inputEntries) {
    try {
      // stdin's sourcefile is a label; bind it to the actual retained consumer bytes.
      const path = key === mappedEntry && entryRealpath ? entryRealpath : await realpath(resolve(root, key));
      const bytes = await capture(path);
      if (input.bytes !== bytes.length) fail(`Consumed input ${displayPath(path)} differs from its esbuild byte record (${input.bytes} versus ${bytes.length})`);
      let node = nodes.get(path);
      if (!node) {
        node = { path: displayPath(path), realpath: path, owner: await owningPackage(path), format: input.format ?? null, keys: [], imports: [], importers: [], ancestry: [] };
        nodes.set(path, node);
      }
      node.keys.push(key);
      graph.set(key, node);
      if (node.owner?.name.startsWith(designerPrefix) && !applicationSource(node.owner)) {
        const local = slash(relative(node.owner.root, path));
        if (local.split('/').includes('src') || /\.(?:[cm]?ts|tsx)$/u.test(local) && !local.endsWith('.d.ts')) {
          fail(`${node.owner.name}: library consumer resolves Designer source instead of built exports: ${node.path}`);
        }
      }
    } catch (error) { fail(`Cannot bind physical input ${key}: ${error.message}`); }
  }

  const rootNodes = [...new Set(consumerKeys.map(key => graph.get(key)).filter(Boolean))];
  if (rootNodes.length === 0) {
    const persisted = nodes.get(entryRealpath);
    if (persisted) rootNodes.push(persisted);
    else fail('Consumer entry has no esbuild graph ancestry');
  }
  // Emission membership is execution evidence, not a size budget. A wholly tree-shaken
  // input still needs declared ownership and provenance, but creates no singleton instance.
  const executed = new Set();
  const emittedExternals = new Set();
  for (const output of Object.values(metafile?.outputs ?? {})) {
    for (const [key, attribution] of Object.entries(output.inputs ?? {})) {
      const node = graph.get(key);
      if (node && attribution.bytesInOutput > 0) executed.add(node);
    }
    for (const imported of output.imports ?? []) if (imported.external) emittedExternals.add(imported.path);
  }
  const emittedOwners = new Set([...executed].map(node => node.owner?.root).filter(Boolean));
  const externalIdentities = [];
  const boundaries = [];
  for (const [key, input] of inputEntries) {
    const importer = graph.get(key);
    if (!importer) continue;
    for (const imported of input.imports ?? []) {
      const specifier = imported.original ?? imported.path;
      const edge = { specifier, kind: imported.kind, external: imported.external === true, path: imported.path, target: null, resolvedPaths: [], package: null };
      importer.imports.push(edge);
      if (builtins.has(specifier) || builtins.has(imported.path)) continue;
      // Esbuild's CommonJS helper is a generated intrinsic, not an installed runtime import.
      // Real ESM imports or require calls with this spelling remain ordinary dependency edges.
      if (importer.format === 'cjs' && edge.external && edge.kind === 'import-statement'
        && specifier === '<runtime>' && imported.original === undefined && !emittedExternals.has(specifier)) {
        edge.intrinsic = 'esbuild-commonjs-runtime';
        continue;
      }
      // VS Code's extension API is supplied by the advertised host, not an npm installation.
      // An external flag alone cannot mint this exception; the owning manifest must bind it.
      if (edge.external && specifier === 'vscode' && applicationSource(importer.owner)
        && typeof importer.owner.data.engines?.vscode === 'string') {
        edge.host = 'vscode';
        continue;
      }
      let target;
      let targetOwner;
      if (!edge.external) {
        target = graph.get(imported.path);
        if (!target) { fail(`${importer.owner?.name ?? '(unowned)'} (${importer.path}): missing physical import input ${imported.path}`); continue; }
        targetOwner = target.owner;
        edge.target = target;
        edge.resolvedPaths = [target.path];
        if (!target.importers.includes(importer)) target.importers.push(importer);
      } else {
        try {
          const resolved = await findExternal(importer, imported.path, key, imported.kind);
          targetOwner = resolved.owner;
          edge.resolvedPaths = resolved.paths.map(displayPath);
          if (targetOwner) externalIdentities.push({ owner: targetOwner, importer, edge });
        } catch (error) { fail(`${importer.owner?.name ?? '(unowned)'} (${importer.path}) -> ${specifier}: ${error.message}`); }
      }
      edge.package = identity(targetOwner);
      const requested = packageName(specifier);
      const dependency = targetOwner?.name ?? requested;
      const crossing = dependency && (targetOwner?.root !== importer.owner?.root || requested && requested !== importer.owner?.name);
      if (requested?.startsWith(designerPrefix) && targetOwner?.name !== requested) {
        fail(`${importer.owner?.name ?? '(consumer)'} (${importer.path}): ${specifier} resolves foreign physical owner ${targetOwner?.name ?? '(unowned)'}, not its declared Designer implementation (${edge.resolvedPaths.join(', ')})`);
      }
      if (!crossing) continue;
      const entryEdge = rootNodes.includes(importer) && roots.has(dependency);
      if (!entryEdge && !declared(importer.owner, dependency, !edge.external) && !(requested && declared(importer.owner, requested, !edge.external))) {
        fail(`${importer.owner?.name ?? '(unowned)'} (${importer.path}): undeclared direct runtime dependency ${specifier} (resolved owner ${dependency})${edge.external ? ' marked external' : ''}`);
      }
      if (forbiddenFramework(importer.owner?.name, dependency)) {
        fail(`${importer.owner.name} (${importer.path}): forbidden framework edge -> ${specifier} (${dependency})${edge.external ? ' marked external' : ''}`);
      }
      if (dependency === sdk && importer.owner?.name.startsWith(designerPrefix)) {
        if (importer.owner.name !== `${designerPrefix}mcp`) fail(`${importer.owner.name} (${importer.path}): Designer MCP is the sole production owner of ${sdk}`);
        if (edge.external) fail(`${importer.owner.name} (${importer.path}): owned SDK ${sdk} is incorrectly externalized`);
      }
      const peer = Object.hasOwn(importer.owner?.data.peerDependencies ?? {}, dependency)
        || requested && Object.hasOwn(importer.owner?.data.peerDependencies ?? {}, requested);
      if (mode !== 'application' && peer && !edge.external && emittedOwners.has(targetOwner?.root)) {
        fail(`${importer.owner.name} (${importer.path}): incorrectly embedded library peer ${dependency} at ${edge.resolvedPaths.join(', ')}`);
      }
      if (mode !== 'application' && edge.external && !peer && !(mode === 'owned-slice' && shared.has(dependency) && declared(importer.owner, dependency, false))) {
        fail(`${importer.owner?.name ?? '(unowned)'} (${importer.path}): owned runtime dependency ${dependency} is incorrectly externalized; shared exclusions are accounting-only`);
      }
      if (targetOwner?.name.startsWith(designerPrefix) && !applicationSource(targetOwner)) {
        const files = await publicFiles(targetOwner, specifier);
        if (files.length === 0 || target && !files.includes(target.realpath)) {
          fail(`${importer.owner?.name ?? '(consumer)'} (${importer.path}): ${specifier} resolves a private or alternate ${targetOwner.name} implementation, not its built public export (${edge.resolvedPaths.join(', ')})`);
        }
      }
      if (target && targetOwner) boundaries.push({ importer, target, specifier, kind: imported.kind });
    }
  }

  // One shortest route per importer keeps evidence bounded while preserving every direct
  // parent; enumerating all paths through a cyclic or diamond-shaped graph is exponential.
  const shortest = new Map(rootNodes.map(node => [node, [node.path]]));
  const queue = [...rootNodes];
  for (let index = 0; index < queue.length; index++) {
    const node = queue[index];
    for (const edge of node.imports) if (edge.target && !shortest.has(edge.target)) {
      shortest.set(edge.target, [...shortest.get(node), edge.target.path]);
      queue.push(edge.target);
    }
  }
  for (const node of nodes.values()) {
    node.ancestry = node.importers.map(parent => [...(shortest.get(parent) ?? [parent.path]), node.path]);
    if (rootNodes.includes(node)) node.ancestry.unshift([node.path]);
    if (!shortest.has(node)) fail(`Physical input ${node.path} has no consumer import ancestry`);
  }
  const ancestry = node => (shortest.get(node) ?? [node.path]).join(' -> ');

  // Neutral/adapter boundaries cannot launder a foreign framework through a helper package.
  const frameworkOrigins = new Map();
  for (const node of nodes.values()) if (node.owner?.name.startsWith(designerPrefix)
    && ['core', 'model', 'profile', 'vanilla', 'react', 'vue'].includes(node.owner.name.slice(designerPrefix.length))) {
    if (!frameworkOrigins.has(node.owner.root)) frameworkOrigins.set(node.owner.root, []);
    if (rootNodes.includes(node) || node.importers.some(parent => parent.owner?.root !== node.owner.root)) frameworkOrigins.get(node.owner.root).push(node);
  }
  for (const starts of frameworkOrigins.values()) {
    const visited = new Set(starts);
    const pending = starts.map(node => ({ node, path: shortest.get(node) ?? [node.path] }));
    const owner = starts[0]?.owner;
    for (let index = 0; index < pending.length; index++) {
      const { node, path } = pending[index];
      for (const edge of node.imports) {
        const dependency = edge.package?.name ?? packageName(edge.specifier);
        if (forbiddenFramework(owner?.name, dependency)) fail(`${owner.name}: forbidden framework ${dependency} in owned closure; ancestry ${[...path, ...(edge.resolvedPaths.length ? edge.resolvedPaths : [edge.specifier])].join(' -> ')}`);
        if (edge.target && !visited.has(edge.target)) {
          visited.add(edge.target);
          pending.push({ node: edge.target, path: [...path, edge.target.path] });
        }
      }
    }
  }

  const singletonRoots = new Map();
  const addSingleton = (owner, route) => {
    if (!owner || !Object.hasOwn(singletonNames, owner.name)) return;
    if (!singletonRoots.has(owner.name)) singletonRoots.set(owner.name, new Map());
    const installations = singletonRoots.get(owner.name);
    if (!installations.has(owner.root)) installations.set(owner.root, { owner, routes: new Set() });
    installations.get(owner.root).routes.add(route);
  };
  for (const node of executed) if (node.format && node.owner
    && (!singletonRoots.get(node.owner.name)?.has(node.owner.root)
      || rootNodes.includes(node) || node.importers.some(parent => parent.owner?.root !== node.owner.root))) addSingleton(node.owner, ancestry(node));
  for (const { owner, importer, edge } of externalIdentities) if (emittedExternals.has(edge.path)) addSingleton(owner, `${ancestry(importer)} -> external ${edge.specifier}`);
  for (const [name, installations] of singletonRoots) if (installations.size > 1) {
    fail(`Incompatible physical singleton installations for ${name} in one consumer realm: ${[...installations.values()].map(({ owner, routes }) => `${displayPath(owner.root)}@${owner.version ?? '(unversioned)'} [${[...routes].sort().join('; ')}]`).join(' versus ')}`);
  }

  // Compare import/require routes for the SAME public entry, not unrelated subpath modules.
  // A syntactically pure forwarding wrapper can share an implementation; merely having a
  // common helper, matching package versions or matching symbol names cannot prove this.
  const dualEntries = new Map();
  const packageEntries = new Map();
  for (const boundary of boundaries) {
    const owner = boundary.target.owner;
    if (!packageEntries.has(owner.root)) packageEntries.set(owner.root, []);
    packageEntries.get(owner.root).push(boundary);
    if (packageName(boundary.specifier) !== owner.name) continue;
    const key = `${owner.root}\0${boundary.specifier}`;
    if (!dualEntries.has(key)) dualEntries.set(key, { specifier: boundary.specifier, entries: [] });
    dualEntries.get(key).entries.push(boundary);
  }
  for (const entries of packageEntries.values()) {
    const owner = entries[0].target.owner;
    const specifiers = new Set(entries.filter(item => packageName(item.specifier) === owner.name).map(item => item.specifier));
    if (owner.data.exports && (typeof owner.data.exports === 'string' || Array.isArray(owner.data.exports)
      || Object.hasOwn(owner.data.exports, '.') || !Object.keys(owner.data.exports).some(key => key.startsWith('.')))
      || owner.data.main && owner.data.module) specifiers.add(owner.name);
    for (const specifier of specifiers) {
      const targets = [...new Set(publicTargets(owner.data, specifier))];
      if (targets.length < 2) continue;
      const files = [];
      for (const target of targets) {
        if (!target.startsWith('./')) continue;
        try { files.push(await realpath(resolve(owner.root, target))); }
        catch (error) {
          if (!missing(error)) fail(`${owner.name}: cannot inspect conditional runtime target ${target}: ${error.message}`);
        }
      }
      if (files.length < 2) continue;
      // An explicitly advertised alias for a conditional target cannot hide dual execution.
      const equivalent = entries.filter(item => files.includes(item.target.realpath));
      if (new Set(equivalent.map(item => item.target)).size > 1) {
        dualEntries.set(`${owner.root}\0${specifier}`, { specifier, entries: equivalent });
      }
    }
  }
  const implementations = new Map();
  const implementation = async (node, visiting = new Set()) => {
    if (implementations.has(node)) return implementations.get(node);
    if (visiting.has(node)) return new Set([node.realpath]);
    visiting.add(node);
    if (!node.format) return new Set([node.realpath]);
    let source;
    try {
      source = parse((await readFile(node.realpath)).toString('utf8'), {
        sourceType: node.format === 'esm' ? 'module' : 'script', plugins: [
          ...(/\.(?:[cm]?ts|tsx)$/u.test(node.realpath) ? ['typescript'] : []),
          ...(/\.(?:[jt]sx)$/u.test(node.realpath) ? ['jsx'] : []),
        ],
      });
    } catch (error) {
      fail(`Cannot verify implementation execution identity for ${node.path}: ${error.message}`);
      return new Set([node.realpath]);
    }
    const importedBindings = new Set();
    const forwarded = new Set();
    const forwardedEdge = specifier => node.imports.find(edge => !edge.external && edge.specifier === specifier)?.target;
    const reference = expression => expression?.type === 'Identifier' ? importedBindings.has(expression.name)
      : expression?.type === 'MemberExpression' && !expression.computed ? reference(expression.object) : false;
    const forwarding = expression => {
      if (reference(expression)) return true;
      if (node.format !== 'cjs' || importedBindings.has('require')) return false;
      if (expression?.type === 'MemberExpression' && !expression.computed) return forwarding(expression.object);
      if (expression?.type !== 'CallExpression' || expression.callee.type !== 'Identifier' || expression.callee.name !== 'require'
        || expression.arguments.length !== 1 || expression.arguments[0].type !== 'StringLiteral') return false;
      const target = forwardedEdge(expression.arguments[0].value);
      if (!target) return false;
      forwarded.add(target);
      return true;
    };
    const commonJsExport = expression => expression?.type === 'MemberExpression' && !expression.computed
      && (!importedBindings.has('module') && expression.object.type === 'Identifier' && expression.object.name === 'module' && expression.property.name === 'exports'
        || !importedBindings.has('exports') && expression.object.type === 'Identifier' && expression.object.name === 'exports'
        || commonJsExport(expression.object));
    let pure = true;
    for (const statement of source.program.body) {
      if (statement.type === 'ImportDeclaration' && statement.importKind !== 'type' && statement.specifiers.length > 0) {
        const target = forwardedEdge(statement.source.value);
        if (!target) { pure = false; break; }
        forwarded.add(target);
        for (const binding of statement.specifiers) importedBindings.add(binding.local.name);
      } else if (statement.type === 'ExportAllDeclaration' || statement.type === 'ExportNamedDeclaration' && statement.source) {
        const target = forwardedEdge(statement.source.value);
        if (!target) { pure = false; break; }
        forwarded.add(target);
      } else if (statement.type === 'ExportNamedDeclaration' && !statement.declaration) {
        if (statement.specifiers.some(binding => binding.type !== 'ExportSpecifier' || !importedBindings.has(binding.local.name))) { pure = false; break; }
      } else if (statement.type === 'ExportDefaultDeclaration' && reference(statement.declaration)) {
        // Exporting an imported object preserves the underlying object identity.
      } else if (node.format === 'cjs' && statement.type === 'ExpressionStatement'
        && statement.expression.type === 'AssignmentExpression' && statement.expression.operator === '='
        && commonJsExport(statement.expression.left) && forwarding(statement.expression.right)) {
        // CommonJS forwarding also preserves the shared implementation beneath wrappers.
      } else if (statement.type === 'EmptyStatement') {
        // Empty statements introduce no independently executed implementation.
      } else {
        const declaration = statement.type === 'ExportNamedDeclaration' ? statement.declaration : statement;
        if (declaration?.type !== 'VariableDeclaration' || node.format === 'esm' && declaration.kind !== 'const'
          || declaration.declarations.some(binding => binding.id.type !== 'Identifier' || !forwarding(binding.init))) { pure = false; break; }
        for (const binding of declaration.declarations) importedBindings.add(binding.id.name);
      }
    }
    const result = new Set();
    if (pure && forwarded.size > 0) {
      for (const target of forwarded) for (const path of await implementation(target, new Set(visiting))) result.add(path);
    } else result.add(node.realpath);
    implementations.set(node, result);
    return result;
  };
  for (const { specifier, entries } of dualEntries.values()) {
    const alternatives = [...new Map(entries.map(item => [item.target, item])).values()];
    for (let index = 0; index < alternatives.length; index++) for (let other = index + 1; other < alternatives.length; other++) {
      const first = alternatives[index], second = alternatives[other];
      const firstExecution = new Set([...(await implementation(first.target))].filter(path => executed.has(nodes.get(path))));
      const secondExecution = new Set([...(await implementation(second.target))].filter(path => executed.has(nodes.get(path))));
      if (firstExecution.size === 0 || secondExecution.size === 0) continue;
      if (firstExecution.size !== secondExecution.size || [...firstExecution].some(path => !secondExecution.has(path))) {
        fail(`Unsafe independent import/require execution for ${specifier}: ${first.target.path} versus ${second.target.path}; ancestry ${ancestry(first.importer)} -> ${first.target.path}; ${ancestry(second.importer)} -> ${second.target.path}`);
      }
    }
  }

  // Keep external configuration in the edge evidence, never treat it as an allowlist.
  const configuredExternal = [...external];
  const configured = specifier => configuredExternal.some(pattern => {
    if (pattern === specifier || packageName(pattern) === pattern && specifier.startsWith(`${pattern}/`)) return true;
    if (!pattern.includes('*')) return false;
    const [prefix, suffix] = pattern.split('*');
    return specifier.startsWith(prefix) && specifier.endsWith(suffix) && specifier.length >= prefix.length + suffix.length;
  });
  const inputs = [...nodes.values()].sort((a, b) => a.path.localeCompare(b.path)).map(node => ({
    path: node.path, realpath: node.realpath, package: identity(node.owner), format: node.format, emitted: executed.has(node),
    specifiers: [...new Set(node.keys)].sort(), importers: node.importers.map(parent => parent.path).sort(), ancestry: node.ancestry,
    imports: node.imports.map(({ target, ...edge }) => ({ ...edge, externalConfigured: edge.external && configured(edge.specifier) })),
  }));
  return { pass: failures.size === 0, failures: [...failures].sort(), inputs, inputHashes: [...hashes].sort(([a], [b]) => a.localeCompare(b)).map(([path, sha256]) => ({ path, sha256 })) };
}
