# AGENTS.md

## Project Overview

`zentao-api` — JS/TS SDK for ZenTao (禅道) API v2. Targets Node 18+ and browsers (bundler / CDN).

## Commands

Package manager: **Bun only** (`bun install`). Do not use npm, pnpm, or yarn in this repo.

```sh
bun run test              # Unit tests (four files in parallel)
bun run test:real         # Integration tests (needs env config, see README)
bun run test:coverage     # Tests with coverage
bun run lint:changed      # Lint changes since LINT_BASE (default HEAD)
bun run lint              # Lint src, scripts and tests, excluding the generated registry
bun run typecheck         # Type-check src
bun run typecheck:tests   # Type-check tests
bun run build             # Clean → Bun ESM and declarations → browser bundle
bun run check             # Full CI: test + typecheck + incremental lint + registry + build + architecture + smoke
bun run registry:check    # Verify generated registry is current
bun run docs:generate     # Regenerate docs/reference (typedoc) + docs/zentao-api
bun run docs:dev          # Generate + serve VitePress site locally
bun run docs:build        # Generate + build static site to docs/.vitepress/dist
```

Single file: `bun test tests/client.test.ts`

## Architecture

The registry in `src/modules/` owns action definitions. The request layer in `src/request/` resolves and dispatches those actions through the HTTP client in `src/client/`. After building, `bun run architecture:check --dot` prints the module-level ESM dependency graph.

## Code Generation

`src/modules/generated.ts` is produced by `scripts/update-registry.ts` from `data/zentao-openapi.json` and `scripts/zentao-api-map.json`. After updating the OpenAPI spec run `bun run scripts/update-registry.ts`. CI `check` verifies it's current.

## Browser Build

`src/browser.ts` is the ESM entry. `scripts/build-browser.ts` builds the IIFE from the compiled `src/browser-global.ts` entry and exposes `globalThis.ZentaoAPI` and `window.ZentaoAPI`.

## Documentation Site

VitePress site under `docs/`, three sections:

- `docs/guide/` — hand-written guide pages, edit manually.
- `docs/reference/` — **auto-generated** by `typedoc` from `src/` TSDoc (`bun run docs:reference`). Do not edit by hand.
- `docs/zentao-api/` — **auto-generated** by `scripts/generate-zentao-api-docs.ts` from the module registry (`bun run docs:zentao-api`). Do not edit by hand.

Workflow: update source TSDoc / registry / guide, then run `bun run docs:generate` to refresh. Use `bun run docs:dev` for local preview and `bun run docs:build` to build the static site.

## Testing

Unit tests use `bun:test` with `Bun.serve()` mock HTTP servers. Real-env tests (`bun run test:real`) require a running ZenTao instance configured via `env.local` / `.env.local` (see README). Real tests are excluded from default `bun test`.

## Commit Convention

English, prefix format: `*|+|- <type>: <message>` (`*` change, `+` add, `-` remove). No emoji.
Whenever possible, reference the relevant PR or issue ID (e.g., `#123`) in the commit message.
