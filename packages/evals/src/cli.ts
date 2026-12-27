#!/usr/bin/env node
/**
 * CLI entrypoint for @otaip/evals.
 *
 * Usage:
 *   tsx src/cli.ts --mode full|smoke --format markdown|json|both [--out-dir <dir>]
 */

import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { formatJsonScorecard, formatMarkdownScorecard } from './reporter.js';
import { runBenchmark } from './runner.js';
import type { EvalMode } from './types.js';

function readArg(flag: string): string | undefined {
  const idx = process.argv.indexOf(flag);
  if (idx === -1) return undefined;
  return process.argv[idx + 1];
}

async function main(): Promise<void> {
  const rawMode = readArg('--mode') ?? 'full';
  const mode: EvalMode = rawMode === 'smoke' ? 'smoke' : 'full';
  const format = readArg('--format') ?? 'markdown';
  const outDir = readArg('--out-dir');

  const scorecard = await runBenchmark({ mode });
  const md = formatMarkdownScorecard(scorecard);
  const json = formatJsonScorecard(scorecard);

  if (outDir) {
    mkdirSync(outDir, { recursive: true });
    if (format === 'markdown' || format === 'both') {
      writeFileSync(join(outDir, `scorecard-${mode}.md`), md);
    }
    if (format === 'json' || format === 'both') {
      writeFileSync(join(outDir, `scorecard-${mode}.json`), json);
    }
  }

  if (format === 'json') {
    process.stdout.write(json);
  } else if (format === 'both') {
    process.stdout.write(md);
    if (!outDir) {
      process.stdout.write('\n---\n\n' + json);
    }
  } else {
    process.stdout.write(md);
  }

  if (scorecard.summary.otaipLeaked > 0 || scorecard.summary.otaipFalsePositives > 0) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('otaip-evals failed:', err);
  process.exit(1);
});
