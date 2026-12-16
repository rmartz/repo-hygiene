import type { TSESLint, TSESTree } from '@typescript-eslint/utils';
import { AST_NODE_TYPES } from '@typescript-eslint/utils';

import { createRule } from './create-rule.ts';

/** True for a top-level `run();` or `void run();` statement. */
function isRunCall(statement: TSESTree.ProgramStatement): boolean {
  if (statement.type !== AST_NODE_TYPES.ExpressionStatement) return false;
  const expr =
    statement.expression.type === AST_NODE_TYPES.UnaryExpression &&
    statement.expression.operator === 'void'
      ? statement.expression.argument
      : statement.expression;
  return (
    expr.type === AST_NODE_TYPES.CallExpression &&
    expr.callee.type === AST_NODE_TYPES.Identifier &&
    expr.callee.name === 'run'
  );
}

type SourceCode = Readonly<TSESLint.SourceCode>;

/** True for `process.argv`, or an `argv` imported from `node:process`. */
function isProcessArgv(node: TSESTree.Node, sourceCode: SourceCode): boolean {
  if (node.type === AST_NODE_TYPES.MemberExpression) {
    return (
      !node.computed &&
      node.object.type === AST_NODE_TYPES.Identifier &&
      node.object.name === 'process' &&
      node.property.type === AST_NODE_TYPES.Identifier &&
      node.property.name === 'argv'
    );
  }
  if (node.type !== AST_NODE_TYPES.Identifier) return false;
  const variable = sourceCode
    .getScope(node)
    .references.find((ref) => ref.identifier === node)?.resolved;
  const def = variable?.defs[0];
  return (
    def?.type === 'ImportBinding' &&
    def.parent.type === AST_NODE_TYPES.ImportDeclaration &&
    /^(node:)?process$/.test(def.parent.source.value) &&
    def.node.type === AST_NODE_TYPES.ImportSpecifier &&
    def.node.imported.type === AST_NODE_TYPES.Identifier &&
    def.node.imported.name === 'argv'
  );
}

/** True for the literal `1`. */
function isOne(node: TSESTree.Node | undefined): boolean {
  return node?.type === AST_NODE_TYPES.Literal && node.value === 1;
}

/**
 * The script path an entrypoint guard compares against: `argv[1]` or
 * `argv.at(1)` on `process.argv` (or `argv` imported from `node:process`).
 */
function argvScriptPath(node: TSESTree.Node, sourceCode: SourceCode): TSESTree.Node | undefined {
  if (node.type === AST_NODE_TYPES.MemberExpression && node.computed && isOne(node.property)) {
    return isProcessArgv(node.object, sourceCode) ? node : undefined;
  }
  if (
    node.type === AST_NODE_TYPES.CallExpression &&
    node.callee.type === AST_NODE_TYPES.MemberExpression &&
    !node.callee.computed &&
    node.callee.property.type === AST_NODE_TYPES.Identifier &&
    node.callee.property.name === 'at' &&
    isOne(node.arguments[0])
  ) {
    return isProcessArgv(node.callee.object, sourceCode) ? node : undefined;
  }
  return undefined;
}

/**
 * A file under `src/bin/` is a bare wrapper: it calls `run()` unconditionally
 * at the top level and exports nothing. An entrypoint guard comparing
 * `import.meta.url` to `process.argv[1]` breaks when the CLI is launched through
 * a `node_modules/.bin` symlink (`argv[1]` is the link, `import.meta.url` the
 * realpath): the guard fails and the process exits 0 without running a single
 * check, so CI passes vacuously (#67). Logic that tests need belongs in a
 * library module such as `src/cli.ts`, so nothing has to import the bin.
 *
 * A custom rule rather than `no-restricted-syntax` entries: the selectors can
 * ban the guard and the exports, but not require the `run()` call, and a rule
 * gives each case its own message. `await run();` and `run().catch(…)` are
 * reported too: the wrapper's shape is fixed so a reviewer can trust it at a glance.
 * `test/bin/repo-hygiene.entrypoint.test.ts` runs one bin through a symlink; this
 * rule covers every bin statically. It catches the usual `argv[1]` spellings, not
 * every one (`const [, script] = process.argv`); `import.meta` is the main catch.
 */
export const bareBin = createRule({
  name: 'bare-bin',
  meta: {
    type: 'problem',
    docs: {
      description: 'Require a bin to call run() unconditionally and export nothing.',
    },
    messages: {
      entrypointGuard:
        'A bin must not read {{what}}: an entrypoint guard built on it exits 0 under a node_modules/.bin symlink (#67). Call run() unconditionally.',
      export:
        'A bin exports nothing. Move what tests or callers need into a library module (like src/cli.ts).',
      missingRun:
        'A bin calls `void run();` (or `run();`) unconditionally, as a top-level statement.',
    },
    schema: [],
  },
  create(context) {
    return {
      MetaProperty(node) {
        if (node.meta.name === 'import') {
          context.report({ node, messageId: 'entrypointGuard', data: { what: 'import.meta' } });
        }
      },
      'CallExpression, MemberExpression'(
        node: TSESTree.CallExpression | TSESTree.MemberExpression,
      ) {
        if (argvScriptPath(node, context.sourceCode)) {
          context.report({ node, messageId: 'entrypointGuard', data: { what: 'argv[1]' } });
        }
      },
      'ExportAllDeclaration, ExportDefaultDeclaration, ExportNamedDeclaration'(
        node:
          | TSESTree.ExportAllDeclaration
          | TSESTree.ExportDefaultDeclaration
          | TSESTree.ExportNamedDeclaration,
      ) {
        context.report({ node, messageId: 'export' });
      },
      Program(node) {
        if (!node.body.some(isRunCall)) {
          context.report({ node, loc: { line: 1, column: 0 }, messageId: 'missingRun' });
        }
      },
    };
  },
});
