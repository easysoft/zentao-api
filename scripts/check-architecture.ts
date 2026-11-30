// Read tsc's ESM output so that type-only imports have already been erased.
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
    const dependency = posix.join(posix.dirname(file), path);
    if (file.startsWith('client/') && /^(request|modules)\//.test(dependency)) {
      throw new Error(`HTTP client imports a higher layer: ${file} -> ${dependency}`);
    }
    dependencies.push(dependency);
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
function visit(file: string): void {
  if (active.has(file)) {
    throw new Error(`Runtime import cycle: ${[...active, file].join(' -> ')}`);
  }
  if (visited.has(file)) return;

  const imports = graph.get(file);
  if (!imports) throw new Error(`Unknown local dependency: ${[...active, file].join(' -> ')}`);
  active.add(file);
  for (const dependency of imports) visit(dependency);
  active.delete(file);
  visited.add(file);
}

for (const file of graph.keys()) visit(file);
