#!/usr/bin/env node
// Thin CLI over the check framework. All logic lives in the library; the bin
// only invokes it and maps the result onto the process exit code. See
// ../cli.ts for the usage summary and argument handling.
//
// No entrypoint guard and no exports: `local/bare-bin` (eslint-rules/) enforces
// both and explains why (#67).
import { main } from '../cli.js';
import { EXIT_INCONCLUSIVE, EXIT_USAGE, InconclusiveError } from '../outcome.js';

async function run(): Promise<void> {
  try {
    process.exit(await main());
  } catch (err: unknown) {
    console.error(err instanceof Error ? err.message : String(err));
    // An external transient error is inconclusive; anything else (unknown check,
    // malformed config, an unexpected failure) is usage-level.
    process.exit(err instanceof InconclusiveError ? EXIT_INCONCLUSIVE : EXIT_USAGE);
  }
}

void run();
