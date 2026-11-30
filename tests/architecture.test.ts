import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

test('checks application ESM edges, including bare Node builtins and re-exports', () => {
  const root = mkdtempSync(join(tmpdir(), 'zentao-architecture-'));
  const dist = join(root, 'dist');
  const script = resolve('scripts/check-architecture.ts');
  try {
    mkdirSync(join(dist, 'client'), { recursive: true });
    mkdirSync(join(dist, 'request'));
    mkdirSync(join(dist, 'misc'));
    writeFileSync(join(dist, 'misc/helper.js'), "export * from '../request/example.js';");
    writeFileSync(join(dist, 'index.js'), "export * from './client/client.js';");
    writeFileSync(join(dist, 'request/example.js'), 'export const value = 1;');
    for (const [source, diagnostic] of [
      ['export const value = 1;', ''],
      ["export * from '../index.js';", 'Runtime import cycle'],
      ["export * from '../request/example.js';", 'HTTP client imports a higher layer'],
      ["export * from '../misc/helper.js';", 'client/client.js -> misc/helper.js -> request/example.js'],
      ["export * from 'fs/promises';", 'Browser-reachable Node import'],
      ["import('node:fs');", 'Browser-reachable Node import'],
      ["export * from './absent.js';", 'Unknown local dependency'],
    ]) {
      writeFileSync(join(dist, 'client/client.js'), source);
      const run = Bun.spawnSync([process.execPath, script], { cwd: root });
      expect(run.exitCode).toBe(diagnostic ? 1 : 0);
      if (diagnostic) expect(run.stderr.toString()).toContain(diagnostic);
    }
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
