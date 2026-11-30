# AGENTS.md

## Project Overview

`zentao-api` — JS/TS SDK for ZenTao (禅道) API v2. Targets Node 18+ and browsers (bundler / CDN).

## Commands

Package manager: **Bun only** (`bun install`). Do not use npm, pnpm, or yarn in this repo.

```sh
bun test                  # Unit tests (Bun runner)
bun run test:real         # Integration tests (needs env config, see README)
bun run test:coverage     # Tests with coverage
bun run typecheck         # Type-check src
bun run typecheck:tests   # Type-check tests
bun run build             # Clean → tsc → browser bundle
bun run check             # Full CI: test + typecheck + registry + build + architecture + smoke
bun run registry:check    # Verify generated registry is current
bun run docs:generate     # Regenerate docs/reference (typedoc) + docs/zentao-api
bun run docs:dev          # Generate + serve VitePress site locally
bun run docs:build        # Generate + build static site to docs/.vitepress/dist
```

Single file: `bun test tests/client.test.ts`

## Architecture

Use [the SDK architecture map](specs/architecture.md) to find each rule, its owner and its contract tests. [The governance record](specs/architecture-progress.md) tracks decisions and open compatibility questions. After building, `bun run architecture:check --dot` prints the module-level ESM dependency graph.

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
