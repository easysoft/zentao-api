import { $ } from 'bun';

// Use the branch point when histories diverge. Without a common commit, lint all files.
const base = await $`git merge-base -- ${process.env.LINT_BASE || 'HEAD'} HEAD`.quiet().nothrow();
const args = base.exitCode === 0 ? [`--changed=${base.text().trim()}`] : [];
const lint = await $`bun run lint ${args}`.nothrow();
process.exitCode = lint.exitCode;
