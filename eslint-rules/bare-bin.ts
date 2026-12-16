import type { TSESTree } from '@typescript-eslint/utils';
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

/** True for `process.argv[1]`, the script path an entrypoint guard compares against. */
function isArgvScriptPath(node: TSESTree.MemberExpression): boolean {
  const { object, property } = node;
  return (
    node.computed &&
    property.type === AST_NODE_TYPES.Literal &&
    property.value === 1 &&
    object.type === AST_NODE_TYPES.MemberExpression &&
    !object.computed &&
    object.object.type === AST_NODE_TYPES.Identifier &&
    object.object.name === 'process' &&
    object.property.type === AST_NODE_TYPES.Identifier &&
    object.property.name === 'argv'
  );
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
      missingRun: 'A bin calls `void run();` unconditionally, as a top-level statement.',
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
      MemberExpression(node) {
        if (isArgvScriptPath(node)) {
          context.report({ node, messageId: 'entrypointGuard', data: { what: 'process.argv[1]' } });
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
