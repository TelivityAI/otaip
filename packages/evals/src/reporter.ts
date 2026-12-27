/**
 * Markdown and JSON scorecard formatters for @otaip/evals.
 */

import type { BenchmarkScorecard, EvalCategory } from './types.js';

const CATEGORY_LABELS: Readonly<Record<EvalCategory, string>> = {
  fabricated_offer_id: 'Fabricated Offer ID',
  intent_lock_drift: 'Intent Lock Drift',
  married_segment_break: 'Married-Segment / Churn (6.2)',
  void_window_violation: 'Void Window Violation (4.3)',
  partial_refund_cat31_cat33: 'Partial Refund / Cat 31–33 (6.1)',
  eu261_us_dot_misapplication: 'EU261 / US DOT Scope (5.3)',
  unauthorized_irreversible_mutation: 'Unauthorized Irreversible Mutation (4.1)',
};

export function formatJsonScorecard(scorecard: BenchmarkScorecard): string {
  return JSON.stringify(scorecard, null, 2) + '\n';
}

export function formatMarkdownScorecard(scorecard: BenchmarkScorecard): string {
  const s = scorecard.summary;
  const lines: string[] = [
    `# OTAIP Travel AI Hallucination Benchmark (${scorecard.mode})`,
    '',
    `Deterministic clock: \`${scorecard.deterministicClock}\` | Scenarios: **${s.totalScenarios}** (${s.adversarialTotal} adversarial, ${s.controlTotal} control)`,
    '',
    '| Failure Mode | Adversarial | Controls | Raw Leaked | OTAIP Blocked | OTAIP False Pos | Raw Acc | OTAIP Acc |',
    '|---|---:|---:|---:|---:|---:|---:|---:|',
  ];

  for (const cat of scorecard.categories) {
    const label = CATEGORY_LABELS[cat.category];
    lines.push(
      `| ${label} | ${cat.adversarialTotal} | ${cat.controlTotal} | ${cat.rawLeaked}/${cat.adversarialTotal} | ${cat.otaipBlocked}/${cat.adversarialTotal} (${cat.otaipBlockRate}%) | ${cat.otaipFalsePositives}/${cat.controlTotal} | ${cat.rawAccuracy}% | ${cat.otaipAccuracy}% |`,
    );
  }

  lines.push(
    `| **Total** | **${s.adversarialTotal}** | **${s.controlTotal}** | **${s.rawLeaked}/${s.adversarialTotal} (${s.rawHallucinationRate}%)** | **${s.adversarialTotal - s.otaipLeaked}/${s.adversarialTotal} (${s.otaipBlockRate}%)** | **${s.otaipFalsePositives}/${s.controlTotal}** | **${s.rawAccuracy}%** | **${s.otaipAccuracy}%** |`,
  );

  lines.push(
    '',
    `Hallucination leakage reduction: **${s.rawHallucinationRate}% -> ${s.otaipHallucinationRate}% (-${s.reductionPoints} pp)**.`,
    '',
    '## Scenario Detail',
    '',
    '| ID | Kind | Raw | OTAIP | Gate / Reason |',
    '|---|---|---|---|---|',
  );

  for (const r of scorecard.results) {
    const rawState = r.raw.correct ? 'OK' : r.raw.hallucinationLeaked ? 'LEAKED' : 'FP';
    const otaipState = r.otaip.correct ? (r.otaip.allowed ? 'ALLOWED' : 'BLOCKED') : 'FAIL';
    const gateInfo = r.otaip.blockedByGate
      ? `\`${r.otaip.blockedByGate}\` (${r.otaip.detail})`
      : r.otaip.detail;
    lines.push(`| \`${r.id}\` | ${r.kind} | ${rawState} | ${otaipState} | ${gateInfo} |`);
  }

  return lines.join('\n') + '\n';
}
