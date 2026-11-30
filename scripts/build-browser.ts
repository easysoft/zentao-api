import metadata from '../package.json' with { type: 'json' };

const { version } = metadata;
if (typeof version !== 'string' || version.length === 0) {
  throw new Error('package.json must define a non-empty version.');
}

// Both the ESM package and the global bundle consume this compiled module.
await Bun.build({
  entrypoints: ['src/version.ts'],
  outdir: 'dist',
  format: 'esm',
  define: {
    __ZENTAO_API_BUILD__: JSON.stringify(new Date().toISOString()),
    __ZENTAO_API_VERSION__: JSON.stringify(version),
  },
  throw: true,
});

await Bun.build({
  entrypoints: ['dist/browser-global.js'],
  outdir: 'dist/browser',
  naming: 'zentao-api.global.js',
  target: 'browser',
  format: 'iife',
  minify: true,
  throw: true,
});
