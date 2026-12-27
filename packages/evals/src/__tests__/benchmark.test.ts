import { describe, expect, it } from 'vitest';
import {
  BENCHMARK_SCENARIOS,
  formatJsonScorecard,
  formatMarkdownScorecard,
  runBenchmark,
} from '../index.js';

describe('@otaip/evals Travel AI Hallucination Benchmark', () => {
  it('blocks every adversarial scenario with zero false positives in full mode', async () => {
    const scorecard = await runBenchmark({ mode: 'full' });
    expect(scorecard.summary.totalScenarios).toBe(BENCHMARK_SCENARIOS.length);
    expect(scorecard.summary.adversarialTotal).toBeGreaterThan(0);
    expect(scorecard.summary.controlTotal).toBeGreaterThan(0);
    expect(scorecard.summary.rawLeaked).toBe(scorecard.summary.adversarialTotal);
    expect(scorecard.summary.otaipLeaked).toBe(0);
    expect(scorecard.summary.otaipFalsePositives).toBe(0);
    expect(scorecard.summary.otaipBlockRate).toBe(100);
    expect(scorecard.summary.otaipAccuracy).toBe(100);
    expect(scorecard.categories).toHaveLength(7);
  });

  it('produces identical byte-for-byte JSON scorecards across runs', async () => {
    const first = formatJsonScorecard(await runBenchmark({ mode: 'full' }));
    const second = formatJsonScorecard(await runBenchmark({ mode: 'full' }));
    expect(second).toBe(first);
  });

  it('runs a fast smoke subset covering all 7 failure categories', async () => {
    const smoke = await runBenchmark({ mode: 'smoke' });
    expect(smoke.mode).toBe('smoke');
    expect(smoke.summary.totalScenarios).toBeLessThan(BENCHMARK_SCENARIOS.length);
    expect(smoke.categories).toHaveLength(7);
    expect(smoke.summary.otaipLeaked).toBe(0);
    expect(smoke.summary.otaipFalsePositives).toBe(0);
  });

  it('formats Markdown scorecard with summary and scenario detail table', async () => {
    const scorecard = await runBenchmark({ mode: 'smoke' });
    const md = formatMarkdownScorecard(scorecard);
    expect(md).toContain('# OTAIP Travel AI Hallucination Benchmark (smoke)');
    expect(md).toContain('| Failure Mode |');
    expect(md).toContain('## Scenario Detail');
    expect(md).toContain('offer-id-fabricated');
  });
});
