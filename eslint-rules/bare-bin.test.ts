import { bareBin } from './bare-bin.ts';
import { ruleTester } from './rule-tester.ts';

const RUN = 'async function run(): Promise<void> { process.exit(0); }\n';

ruleTester.run('bare-bin', bareBin, {
  valid: [
    `${RUN}void run();`,
    `${RUN}run();`,
    // Reading the arguments themselves is fine; only argv[1] feeds a guard.
    `const args = process.argv.slice(2);\n${RUN}void run();`,
    `const first = process.argv[2];\n${RUN}void run();`,
    // A local array named argv is not the process's.
    `const argv = process.argv.slice(2);\nconst second = argv[1];\n${RUN}void run();`,
  ],
  invalid: [
    {
      // The guard that shipped a vacuous CI (#67).
      code: `${RUN}if (import.meta.url === \`file://\${process.argv[1]}\`) void run();`,
      errors: [
        { messageId: 'missingRun' },
        { messageId: 'entrypointGuard', data: { what: 'import.meta' } },
        { messageId: 'entrypointGuard', data: { what: 'argv[1]' } },
      ],
    },
    {
      // Unconditional run() still can't sit beside a guard-shaped read.
      code: `const self = import.meta.url;\n${RUN}void run();`,
      errors: [{ messageId: 'entrypointGuard', data: { what: 'import.meta' } }],
    },
    {
      code: RUN,
      errors: [{ messageId: 'missingRun' }],
    },
    {
      code: `${RUN}function start() { void run(); }\nstart();`,
      errors: [{ messageId: 'missingRun' }],
    },
    {
      // An early exit on the script path is the same vacuous-pass trap.
      code: `${RUN}if (process.argv.at(1)?.includes('x')) process.exit(0);\nvoid run();`,
      errors: [{ messageId: 'entrypointGuard', data: { what: 'argv[1]' } }],
    },
    {
      code: `import { argv } from 'node:process';\n${RUN}if (argv[1]) void run();`,
      errors: [
        { messageId: 'missingRun' },
        { messageId: 'entrypointGuard', data: { what: 'argv[1]' } },
      ],
    },
    {
      // Only the canonical `void run();` / `run();` shapes count.
      code: `${RUN}await run();`,
      errors: [{ messageId: 'missingRun' }],
    },
    {
      code: `${RUN}run().catch(() => process.exit(2));`,
      errors: [{ messageId: 'missingRun' }],
    },
    {
      code: `export ${RUN}void run();`,
      errors: [{ messageId: 'export' }],
    },
    {
      code: `${RUN}export { run };\nvoid run();`,
      errors: [{ messageId: 'export' }],
    },
    {
      code: `export * from './cli.js';\n${RUN}void run();`,
      errors: [{ messageId: 'export' }],
    },
  ],
});
