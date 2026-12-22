# AGENTS.md

## Project Overview

`zentao-api` — JS/TS SDK for ZenTao (禅道) API v2. Targets Node 18+ and browsers (bundler / CDN).

## Commands

Package manager: **Bun only** (`bun install`). Do not use npm, pnpm, or yarn in this repo.

```sh
bun run test              # Unit tests (four files in parallel)
bun run test:real         # Integration tests (needs env config, see CONTRIBUTING.md)
bun run test:coverage     # Tests with coverage
bun run lint:changed      # Lint changes since LINT_BASE (default HEAD)
bun run lint              # Lint src, scripts and tests, excluding the generated registry
bun run typecheck         # Type-check src
bun run typecheck:tests   # Type-check src, tests and scripts
bun run build             # Clean → Bun ESM and declarations → browser bundle
bun run registry:check    # Verify generated registry is current
bun run registry:audit    # Verify every OpenAPI operation is covered by an action
bun run check             # Full gate: coverage tests, both typechecks, lint:changed, registry check + audit, build, architecture, smoke
bun run docs:generate     # Regenerate docs/reference (typedoc) + docs/zentao-api
bun run docs:dev          # Generate + serve VitePress site locally
bun run docs:build        # Generate + build static site to docs/.vitepress/dist
```

Single file: `bun test tests/client.test.ts`

## Verification

- While iterating: run the affected test files, `bun run typecheck` and `bun run lint:changed`. Add `bun run typecheck:tests` when tests or scripts change.
- Registry, generator or map changes: also run `bun run registry:check` and `bun run registry:audit`.
- Before committing code, and for any change to exports, dependencies, module imports or build scripts: run `bun run check`.
- Changes to pages under `docs/`: run `bun run docs:build`, which also catches dead links.

CI runs `check`, plus the Node smoke test on Node 18, 20 and 22.

## Architecture

The registry in `src/modules/` owns action definitions. The request layer in `src/request/` resolves and dispatches those actions through the HTTP client in `src/client/`. After building, `bun run architecture:check --dot` prints the module-level ESM dependency graph.

`architecture:check` fails on any of these:

- A static runtime import of a Node built-in. Load built-ins with `importNodeModule()` from `src/misc/environment.ts`; type-only imports are fine.
- A runtime import cycle.
- `src/client/` importing `src/request/` or `src/modules/`, directly or through another module.

Relative imports in `src/` must end in `.js` (NodeNext resolution). Tests and scripts use Bundler resolution and do not need the suffix.

## Code Generation

Never edit `src/modules/generated.ts` by hand. `scripts/update-registry.ts` produces it from `data/zentao-openapi.json` and `scripts/zentao-api-map.json`. To change a built-in action, use the first option that can express it:

1. The OpenAPI data, or the generator for a general rule.
2. `scripts/zentao-api-map.json` for names and static action properties.
3. `src/modules/override.ts` for runtime behavior or actions missing from the OpenAPI spec.

After changing the spec, map or generator, run `bun run scripts/update-registry.ts`.

## Browser Build

`src/browser.ts` is the ESM entry. `scripts/build-browser.ts` builds the IIFE from the compiled `src/browser-global.ts` entry and exposes `globalThis.ZentaoAPI` and `window.ZentaoAPI`.

## Documentation

- `README.md` — entry page. Keep it short and put details in the guide.
- `CONTRIBUTING.md` — development setup and real-environment tests.
- `docs/guide/` — hand-written guide pages, edit manually.
- `docs/reference/` — **auto-generated** by `typedoc` from `src/` TSDoc. Do not edit by hand.
- `docs/zentao-api/` — **auto-generated** by `scripts/generate-zentao-api-docs.ts` from the module registry. Do not edit by hand.

The generated pages are tracked in Git. When a change affects the registry or public TSDoc, run `bun run docs:generate` and include the result in the same commit.

## Testing

Unit tests use `bun:test` with `Bun.serve()` mock HTTP servers. Real-env tests write to a running ZenTao instance configured via `.env.local` / `env.local`, so run them only when the user asks. They are excluded from default `bun test`.

## Project Skills

Read the matching skill in `.agents/skills/` before starting:

- `update-openapi-registry` — OpenAPI spec updates, action mapping and registry regeneration.
- `release` — version bump, changelog, tag and npm publish.
- `code-review` — reviewing changes in this repo.

## Commit Convention

English, prefix format: `*|+|- <type>: <message>` (`*` change, `+` add, `-` remove). No emoji. Release commits use `* release v<version>`.

Whenever possible, reference the relevant PR or issue ID in the commit message. Use `#123` only for this repo and the full form for others, e.g. `easysoft/zentao-cli#32`.
