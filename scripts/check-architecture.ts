// Read the compiled ESM modules so that type-only imports have already been erased.
import { isBuiltin } from 'node:module';
import { posix } from 'node:path';

if (!await Bun.file('dist/index.js').exists()) throw new Error('Build the SDK before checking its architecture.');

const parser = new Bun.Transpiler({ loader: 'js' });
const graph = new Map<string, string[]>();
for (const entry of new Bun.Glob('**/*.js').scanSync({ cwd: 'dist' })) {
  const file = entry.replaceAll('\\', '/');
  if (file === 'browser/zentao-api.global.js') continue; // The separately bundled global entry is covered by smoke:browser.
  const imports = parser.scanImports(await Bun.file(`dist/${file}`).text());
  const dependencies: string[] = [];
  for (const { path } of imports) {
    if (path.startsWith('node:') || isBuiltin(path)) throw new Error(`Browser-reachable Node import: ${file} -> ${path}`);
    if (!path.startsWith('.')) continue;
    dependencies.push(posix.join(posix.dirname(file), path));
  }
  graph.set(file, dependencies);
}

if (process.argv.includes('--dot')) {
  console.log('digraph sdk {');
  for (const [file, imports] of Array.from(graph).sort(([a], [b]) => a.localeCompare(b))) {
    console.log(`  "${file}";`);
    for (const dependency of imports) console.log(`  "${file}" -> "${dependency}";`);
  }
  console.log('}');
}

const visited = new Set<string>();
const active = new Set<string>();
function visit(file: string, fromClient = false): void {
  if (fromClient && /^(request|modules)\//.test(file)) {
    throw new Error(`HTTP client imports a higher layer: ${[...active, file].join(' -> ')}`);
  }
  if (active.has(file)) {
    throw new Error(`Runtime import cycle: ${[...active, file].join(' -> ')}`);
  }
  if (visited.has(file)) return;

  const imports = graph.get(file);
  if (!imports) throw new Error(`Unknown local dependency: ${[...active, file].join(' -> ')}`);
  active.add(file);
  for (const dependency of imports) visit(dependency, fromClient);
  active.delete(file);
  visited.add(file);
}

// Check the client closure first so a previously visited helper cannot hide an indirect import.
for (const file of graph.keys()) {
  if (file.startsWith('client/')) visit(file, true);
}
for (const file of graph.keys()) visit(file);
