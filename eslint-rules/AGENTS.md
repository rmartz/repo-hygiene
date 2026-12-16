# Local ESLint rules

This directory is the `local` ESLint plugin: rules written for this repository,
registered in `index.ts` and enabled in [`eslint.config.mjs`](../eslint.config.mjs)
as `local/<rule-name>`. A rule here is how a recurring review finding stops
recurring (see "Preventing recurrence" in the [root AGENTS.md](../AGENTS.md)).
Prefer a core or typescript-eslint rule, or a `no-restricted-syntax` /
`no-restricted-imports` entry in the config, when one can express the check.

Nothing here is built or published: the plugin lints this repo only. A change to
what the shipped repo-hygiene checks enforce for consumers is a different kind of
change; see [docs/authoring-a-check.md](../docs/authoring-a-check.md).

## Writing a rule

- One rule per file, `<rule-name>.ts`, exporting a camelCase constant built with
  `createRule` (`create-rule.ts`), with its spec beside it as
  `<rule-name>.test.ts`. Register it in `index.ts` (alphabetical) and enable it
  in `eslint.config.mjs`, scoped with `files`.
- Name the rule for what it forbids or requires (`no-…`, `require-…`, or the
  convention it keeps, like `bare-bin`). Its doc comment says **why** the pattern
  is a problem; its message says what to do instead.
- Report only what is wrong. A rule that needs frequent disable comments is not
  reliable: narrow it, or fall back to a test or a check.
- Add an auto-fix (`fixable: 'code'`) when the correction is mechanical and safe;
  report without one when a fix could lose a comment or change behavior.
- Files here are TypeScript that Node runs directly (type stripping), so imports
  use the `.ts` extension and only erasable syntax is allowed: no `enum`, no
  `namespace`, no parameter properties. `pnpm run typecheck` checks them against
  `tsconfig.json` here.

## Testing a rule

- Use `ruleTester` from `rule-tester.ts`. It parses cases as TypeScript modules
  without type information; a rule that needs types adds a fixtures tsconfig.
- Cover the pattern's common shapes as `invalid` cases, including the exact code
  the finding was about, and the near misses it must leave alone as `valid` cases.
- `pnpm test` runs the specs with the rest of the suite
  (`pnpm exec vitest run eslint-rules` for these alone).

## Enabling a rule

- Land it as an error with every existing violation fixed in the same PR, so
  `pnpm run lint` stays clean. If the backlog is too large for that PR, file an
  issue carrying the ready rule and the violation count instead.
- Scope exceptions in config (`files` / `ignores`), with a comment saying why.
  A single justified exception may use
  `// eslint-disable-next-line <rule> -- <reason>`.
- Then cut the prose the rule replaces to a pointer at the rule.
