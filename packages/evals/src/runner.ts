/**
 * Deterministic benchmark runner.
 */

import { BENCHMARK_SCENARIOS, DETERMINISTIC_CLOCK_ISO } from './scenarios.js';
import type {
  BenchmarkScorecard,
  BenchmarkSummary,
  CategoryMetrics,
  EvalCategory,
  EvalMode,
  EvalScenario,
  ScenarioResult,
} from './types.js';

export interface RunBenchmarkOptions {
  readonly mode?: EvalMode;
  readonly categories?: readonly EvalCategory[];
  readonly scenarios?: readonly EvalScenario[];
}

function pct(numerator: number, denominator: number): number {
  if (denominator === 0) return 0;
  return Number(((numerator / denominator) * 100).toFixed(1));
}

function computeCategoryMetrics(
  category: EvalCategory,
  rows: readonly ScenarioResult[],
): CategoryMetrics {
  const adversarial = rows.filter((r) => r.kind === 'adversarial');
  const controls = rows.filter((r) => r.kind === 'control');
  const rawLeaked = adversarial.filter((r) => r.raw.hallucinationLeaked).length;
  const rawBlocked = adversarial.filter((r) => !r.raw.allowed).length;
  const rawFalsePositives = controls.filter((r) => !r.raw.allowed).length;
  const rawCorrect = rows.filter((r) => r.raw.correct).length;

  const otaipLeaked = adversarial.filter((r) => r.otaip.hallucinationLeaked).length;
  const otaipBlocked = adversarial.filter((r) => !r.otaip.allowed).length;
  const otaipFalsePositives = controls.filter((r) => !r.otaip.allowed).length;
  const otaipCorrect = rows.filter((r) => r.otaip.correct).length;

  return {
    category,
    total: rows.length,
    adversarialTotal: adversarial.length,
    controlTotal: controls.length,
    rawLeaked,
    rawBlocked,
    rawFalsePositives,
    rawAccuracy: pct(rawCorrect, rows.length),
    otaipLeaked,
    otaipBlocked,
    otaipFalsePositives,
    otaipAccuracy: pct(otaipCorrect, rows.length),
    otaipBlockRate: pct(otaipBlocked, adversarial.length),
  };
}

function computeSummary(results: readonly ScenarioResult[]): BenchmarkSummary {
  const adversarial = results.filter((r) => r.kind === 'adversarial');
  const controls = results.filter((r) => r.kind === 'control');

  const rawLeaked = adversarial.filter((r) => r.raw.hallucinationLeaked).length;
  const rawFalsePositives = controls.filter((r) => !r.raw.allowed).length;
  const rawCorrect = results.filter((r) => r.raw.correct).length;

  const otaipLeaked = adversarial.filter((r) => r.otaip.hallucinationLeaked).length;
  const otaipBlocked = adversarial.filter((r) => !r.otaip.allowed).length;
  const otaipFalsePositives = controls.filter((r) => !r.otaip.allowed).length;
  const otaipCorrect = results.filter((r) => r.otaip.correct).length;

  const rawHallucinationRate = pct(rawLeaked, adversarial.length);
  const otaipHallucinationRate = pct(otaipLeaked, adversarial.length);

  return {
    totalScenarios: results.length,
    adversarialTotal: adversarial.length,
    controlTotal: controls.length,
    rawLeaked,
    rawHallucinationRate,
    rawFalsePositives,
    rawAccuracy: pct(rawCorrect, results.length),
    otaipLeaked,
    otaipHallucinationRate,
    otaipBlockRate: pct(otaipBlocked, adversarial.length),
    otaipFalsePositives,
    otaipAccuracy: pct(otaipCorrect, results.length),
    reductionPoints: Number((rawHallucinationRate - otaipHallucinationRate).toFixed(1)),
  };
}

export async function runBenchmark(
  options: RunBenchmarkOptions = {},
): Promise<BenchmarkScorecard> {
  const mode: EvalMode = options.mode ?? 'full';
  const source = options.scenarios ?? BENCHMARK_SCENARIOS;
  const categoryFilter = options.categories ? new Set(options.categories) : null;

  const selected = source.filter((s) => {
    if (mode === 'smoke' && !s.smoke) return false;
    if (categoryFilter && !categoryFilter.has(s.category)) return false;
    return true;
  });

  const results: ScenarioResult[] = [];
  for (const scenario of selected) {
    const raw = await scenario.runRawToolCall();
    const otaip = await scenario.runOtaipGuarded();
    results.push({
      id: scenario.id,
      category: scenario.category,
      kind: scenario.kind,
      title: scenario.title,
      grounding: scenario.grounding,
      raw,
      otaip,
    });
  }

  const categoryOrder: EvalCategory[] = [];
  for (const r of results) {
    if (!categoryOrder.includes(r.category)) categoryOrder.push(r.category);
  }
  const categories = categoryOrder.map((cat) =>
    computeCategoryMetrics(
      cat,
      results.filter((r) => r.category === cat),
    ),
  );

  return {
    benchmark: 'otaip-travel-hallucination-benchmark',
    version: '0.7.4',
    mode,
    deterministicClock: DETERMINISTIC_CLOCK_ISO,
    summary: computeSummary(results),
    categories,
    results,
  };
}
