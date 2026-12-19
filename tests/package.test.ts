import { describe, expect, test } from 'bun:test';
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

describe('package exports', () => {
  test('does not expose the removed Node directory loader entrypoint', () => {
    const packageJson = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      exports: Record<string, unknown>;
    };

    expect(Object.hasOwn(packageJson.exports, './node')).toBe(false);
  });

  test('defines a complete local and publish verification gate', () => {
    const packageJson = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      scripts: Record<string, string>;
    };

    expect(packageJson.scripts).toEqual(expect.objectContaining({
      lint: 'bun lint --no-script --ignore-pattern src/modules/generated.ts src scripts tests',
      'lint:changed': 'bun run scripts/lint-changed.ts',
      'registry:audit': 'bun run .agents/skills/update-openapi-registry/scripts/audit-generated-registry.ts',
      'registry:check': 'bun run scripts/update-registry.ts --check',
      'smoke:browser': 'bun run scripts/smoke-browser-bundler.ts',
      'smoke:node': 'node scripts/smoke-node.mjs',
      'smoke:package': 'bun run scripts/smoke-package.ts',
      test: 'bun test --parallel=4',
      'test:coverage': 'bun test --coverage --parallel=4',
      typecheck: 'bun check --no-script -p tsconfig.json',
      'typecheck:tests': 'bun check --no-script -p tsconfig.test.json',
    }));
    expect(packageJson.scripts.check.split(' && ')).toEqual([
      'bun run test:coverage',
      'bun run typecheck',
      'bun run typecheck:tests',
      'bun run --parallel lint:changed registry:check registry:audit',
      'bun run build',
      'bun run --parallel architecture:check smoke:node smoke:browser smoke:package',
    ]);
    expect(packageJson.scripts.prepublishOnly).toBe('bun run check');
  });

  test('keeps Turndown out of package dependencies', () => {
    const packageJson = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>;
      devDependencies?: Record<string, string>;
    };

    expect(packageJson.dependencies ?? {}).not.toHaveProperty('turndown');
    expect(packageJson.devDependencies ?? {}).not.toHaveProperty('@types/turndown');
  });

  test('builds individual ESM modules and declarations, and leaves no partial output on type errors', () => {
    const root = mkdtempSync(join(tmpdir(), 'zentao-api-build-'));
    try {
      mkdirSync(join(root, 'src/nested'), { recursive: true });
      mkdirSync(join(root, 'scripts'));
      for (const file of ['package.json', 'scripts/build-browser.ts', 'src/version.ts']) {
        copyFileSync(file, join(root, file));
      }
      writeFileSync(join(root, 'src/browser-global.ts'), "export * from './version.js';\n");
      const source = join(root, 'src/nested/value.ts');
      const build = () => Bun.spawnSync([process.execPath, 'run', 'build'], { cwd: root });
      writeFileSync(source, 'export const value: number = 42;\n');
      const success = build();
      expect(success.exitCode, success.stderr.toString()).toBe(0);
      expect(readFileSync(join(root, 'dist/browser-global.js'), 'utf8')).toContain('./version.js');
      expect(existsSync(join(root, 'dist/nested/value.js'))).toBe(true);
      expect(readFileSync(join(root, 'dist/nested/value.d.ts'), 'utf8')).toContain('value: number');
      expect(existsSync(join(root, 'dist/browser/zentao-api.global.js'))).toBe(true);

      writeFileSync(source, 'export const value: number = "invalid";\n');
      const failure = build();
      expect(failure.exitCode).not.toBe(0);
      expect(failure.stderr.toString()).toContain('TS2322');
      expect(existsSync(join(root, 'dist'))).toBe(false);
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });

  test('package smoke test verifies the configured browser export target', () => {
    const packageJson = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      exports: Record<string, unknown>;
    };
    const smokePackageScript = readFileSync(join(process.cwd(), 'scripts/smoke-package.ts'), 'utf8');

    expect(packageJson.exports['./browser']).toEqual(expect.objectContaining({
      import: './dist/browser.js',
      types: './dist/browser.d.ts',
    }));
    expect(packageJson.exports['./browser/global']).toBe('./dist/browser/zentao-api.global.js');
    expect(smokePackageScript).toContain('resolveExportTargets');
  });
});
