// @ts-check
import tseslint from '@typescript-eslint/eslint-plugin';
import tsparser from '@typescript-eslint/parser';
import importPlugin from 'eslint-plugin-import';

// The local plugin is TypeScript that Node loads by stripping types (Node >= 22.18).
// Fail with the reason instead of an opaque syntax error on an older Node.
if (!process.features.typescript) {
  throw new Error(
    `Linting repo-hygiene needs Node >= 22.18 (type stripping) to load eslint-rules/; this is ${process.version}.`,
  );
}
const { localPlugin } = await import('./eslint-rules/index.ts');

/**
 * Flat ESLint config for the standalone repo-hygiene package. The repo's code
 * conventions are enforced here rather than written down as prose, so they hold
 * at every model tier instead of relying on a reviewer's eye. `local/*` rules
 * are this repo's own (eslint-rules/); see "Preventing recurrence" in AGENTS.md.
 */

const tsParserOptions = { sourceType: 'module', ecmaVersion: 2023 };

/**
 * Code-style conventions enforced statically. Every rule is core ESLint or an
 * already-installed plugin — no type-aware rules, so a file does not need to live
 * in a tsconfig to be linted.
 */
const STYLE_RULES = {
  // "Strict TypeScript throughout — no `any`, no `@ts-ignore`." `ban-ts-comment`
  // still permits `@ts-expect-error` with a description (the sanctioned hatch).
  '@typescript-eslint/no-explicit-any': 'error',
  '@typescript-eslint/ban-ts-comment': 'error',
  // Type-only imports: `import type`, side-effect-free (companion pair).
  '@typescript-eslint/consistent-type-imports': 'error',
  '@typescript-eslint/no-import-type-side-effects': 'error',
  '@typescript-eslint/no-inferrable-types': 'error',
};

// "Prefer async/await over .then() chains", "No IIFEs", "Named exports only —
// no default exports", and unions over `enum`. Core `no-restricted-syntax`
// selectors, so there is no plugin-compat risk. Config files are globally
// ignored, so tsup / eslint / vitest configs keep their required default export.
const RESTRICTED_SYNTAX = [
  {
    selector: "CallExpression[callee.property.name='then']",
    message: 'Prefer async/await over .then() chains (AGENTS.md).',
  },
  {
    selector: 'CallExpression[callee.type=/FunctionExpression|ArrowFunctionExpression/]',
    message:
      'No IIFEs — extract a named helper or compute the value with a plain expression (AGENTS.md).',
  },
  {
    selector: 'ExportDefaultDeclaration',
    message: 'Named exports only — no default exports (AGENTS.md).',
  },
  {
    selector: 'TSEnumDeclaration',
    message:
      'Use a string union or an `as const` array, not an enum. An internal-only set never serialized raw may disable this with a reason (AGENTS.md).',
  },
];

// Checks read through the resolved FileSet and shell out only through
// boundedRun (docs/authoring-a-check.md).
const CHILD_PROCESS = {
  name: 'node:child_process',
  message: 'Shell out through boundedRun (src/lib/bounded-subprocess.js), never child_process.',
};
const FS_READ_MESSAGE = 'A check reads files through ctx.files.read(path), the resolved FileSet.';
// An allowlist, so a read API nobody thought to list can't slip through: a
// check may only create and clean up temp files.
const FS_READS = [
  ...['node:fs', 'fs'].map((name) => ({ name, message: FS_READ_MESSAGE })),
  ...['node:fs/promises', 'fs/promises'].map((name) => ({
    name,
    allowImportNames: ['mkdtemp', 'rm', 'writeFile'],
    message: FS_READ_MESSAGE,
  })),
];
// A dynamic `import()` would sidestep no-restricted-imports.
const SRC_RESTRICTED_SYNTAX = [
  ...RESTRICTED_SYNTAX,
  {
    selector: 'ImportExpression[source.value=/^(node:)?child_process$/]',
    message: CHILD_PROCESS.message,
  },
];
const FS_DYNAMIC_IMPORT = {
  selector: 'ImportExpression[source.value=/^(node:)?fs($|\\u002F)/]',
  message: FS_READ_MESSAGE,
};

// src/types.ts sits at the bottom of the import graph: it holds types only.
const TYPES_ONLY_MESSAGE = 'src/types.ts is type-only: put runtime code in another module.';
const TYPES_ONLY_SYNTAX = [
  ...[
    'ImportDeclaration[importKind="value"]',
    'VariableDeclaration[declare!=true]',
    'FunctionDeclaration',
    'ClassDeclaration',
    'ExpressionStatement',
  ].map((selector) => `Program > ${selector}, ExportNamedDeclaration > ${selector}`),
  'ExportAllDeclaration[exportKind="value"]',
  'ExportNamedDeclaration[source][exportKind="value"]',
].map((selector) => ({ selector, message: TYPES_ONLY_MESSAGE }));

// Tests additionally forbid Vitest's `test()` global — the repo uses describe/it.
const TEST_RESTRICTED_SYNTAX = [
  ...RESTRICTED_SYNTAX,
  {
    selector: "CallExpression[callee.name='test']",
    message: 'Use it() from Vitest, not test() (AGENTS.md).',
  },
];

export default [
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/.turbo/**', '**/*.config.*'],
  },
  {
    // Package source — full rules.
    files: ['src/**/*.ts'],
    languageOptions: { parser: tsparser, parserOptions: tsParserOptions },
    plugins: { '@typescript-eslint': tseslint, import: importPlugin },
    settings: {
      'import/resolver': {
        typescript: { alwaysTryTypes: true, project: ['tsconfig.json'] },
        node: true,
      },
    },
    rules: {
      // File size: the sole file-length cap (there is no separate CI ratchet).
      // Hard ceiling at 2x the 240 split point; counts every line.
      'max-lines': ['error', { max: 480, skipBlankLines: false, skipComments: false }],
      'import/no-cycle': ['error', { maxDepth: 1 }],
      ...STYLE_RULES,
      'no-restricted-syntax': ['error', ...SRC_RESTRICTED_SYNTAX],
      'no-restricted-imports': [
        'error',
        { paths: [CHILD_PROCESS, { ...CHILD_PROCESS, name: 'child_process' }] },
      ],
    },
  },
  {
    files: ['src/checks/**/*.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [CHILD_PROCESS, { ...CHILD_PROCESS, name: 'child_process' }, ...FS_READS] },
      ],
      'no-restricted-syntax': ['error', ...SRC_RESTRICTED_SYNTAX, FS_DYNAMIC_IMPORT],
    },
  },
  {
    // The baseline file is repo state the check owns and rewrites, not an
    // in-scope path, so it is read from disk rather than the FileSet.
    files: ['src/checks/file-caps-baseline.ts'],
    rules: {
      'no-restricted-imports': [
        'error',
        { paths: [CHILD_PROCESS, { ...CHILD_PROCESS, name: 'child_process' }] },
      ],
    },
  },
  {
    // The one sanctioned child_process import.
    files: ['src/lib/bounded-subprocess.ts'],
    rules: { 'no-restricted-imports': 'off' },
  },
  {
    files: ['src/types.ts'],
    rules: {
      'no-restricted-syntax': ['error', ...SRC_RESTRICTED_SYNTAX, ...TYPES_ONLY_SYNTAX],
    },
  },
  {
    files: ['src/bin/**/*.ts'],
    plugins: { local: localPlugin },
    rules: { 'local/bare-bin': 'error' },
  },
  {
    // The local plugin itself: same style, none of the src/ scopes.
    files: ['eslint-rules/**/*.ts'],
    languageOptions: { parser: tsparser, parserOptions: tsParserOptions },
    plugins: { '@typescript-eslint': tseslint },
    rules: {
      'max-lines': ['error', { max: 480 }],
      ...STYLE_RULES,
      'no-restricted-syntax': ['error', ...RESTRICTED_SYNTAX],
    },
  },
  {
    // Tests — longer ceiling.
    files: ['test/**/*.ts', '**/*.test.ts'],
    languageOptions: { parser: tsparser, parserOptions: tsParserOptions },
    plugins: { '@typescript-eslint': tseslint },
    rules: {
      'max-lines': ['error', { max: 720 }],
      ...STYLE_RULES,
      'no-restricted-syntax': ['error', ...TEST_RESTRICTED_SYNTAX],
    },
  },
];
