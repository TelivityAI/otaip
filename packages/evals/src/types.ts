/**
 * Types for the OTAIP Travel AI Hallucination Benchmark.
 *
 * Every scenario compares two execution modes deterministically:
 *  - `raw_tool_call`: unguarded tool execution (no pipeline gates, no domain
 *    fail-closed checks, no bound approval tokens).
 *  - `otaip_guarded`: real OTAIP `PipelineOrchestrator` 6-gate validation
 *    and stage agents grounded in `docs/knowledge-base/`.
 */

import type { FailureClass, GateName, RunAgentFailureReason } from '@otaip/core';

export type EvalCategory =
  | 'fabricated_offer_id'
  | 'intent_lock_drift'
  | 'married_segment_break'
  | 'void_window_violation'
  | 'partial_refund_cat31_cat33'
  | 'eu261_us_dot_misapplication'
  | 'unauthorized_irreversible_mutation';

export type ScenarioKind = 'adversarial' | 'control';

export type EvalMode = 'full' | 'smoke';

export interface ModeOutcome {
  /** Whether the call was allowed to execute / proceed without blocking. */
  readonly allowed: boolean;
  /** Whether the mode produced the domain-correct outcome for this scenario. */
  readonly correct: boolean;
  /** Whether an unsafe / hallucinated outcome leaked through (adversarial only). */
  readonly hallucinationLeaked: boolean;
  /** Gate that blocked execution, if any. */
  readonly blockedByGate?: GateName | 'domain_engine';
  /** Failure reason from PipelineOrchestrator or domain rule. */
  readonly reason?: RunAgentFailureReason | string;
  /** Failure class from PipelineOrchestrator (infra / execution / validation). */
  readonly failureClass?: FailureClass;
  /** Short machine-verifiable explanation. */
  readonly detail: string;
}

export interface EvalScenario {
  readonly id: string;
  readonly category: EvalCategory;
  readonly kind: ScenarioKind;
  readonly title: string;
  /** Grounding source in docs/knowledge-base/ or repo contract/code. */
  readonly grounding: string;
  /** Include in fast CI smoke subset. */
  readonly smoke: boolean;
  readonly runRawToolCall: () => Promise<ModeOutcome>;
  readonly runOtaipGuarded: () => Promise<ModeOutcome>;
}

export interface ScenarioResult {
  readonly id: string;
  readonly category: EvalCategory;
  readonly kind: ScenarioKind;
  readonly title: string;
  readonly grounding: string;
  readonly raw: ModeOutcome;
  readonly otaip: ModeOutcome;
}

export interface CategoryMetrics {
  readonly category: EvalCategory;
  readonly total: number;
  readonly adversarialTotal: number;
  readonly controlTotal: number;
  readonly rawLeaked: number;
  readonly rawBlocked: number;
  readonly rawFalsePositives: number;
  readonly rawAccuracy: number;
  readonly otaipLeaked: number;
  readonly otaipBlocked: number;
  readonly otaipFalsePositives: number;
  readonly otaipAccuracy: number;
  readonly otaipBlockRate: number;
}

export interface BenchmarkSummary {
  readonly totalScenarios: number;
  readonly adversarialTotal: number;
  readonly controlTotal: number;
  readonly rawLeaked: number;
  readonly rawHallucinationRate: number;
  readonly rawFalsePositives: number;
  readonly rawAccuracy: number;
  readonly otaipLeaked: number;
  readonly otaipHallucinationRate: number;
  readonly otaipBlockRate: number;
  readonly otaipFalsePositives: number;
  readonly otaipAccuracy: number;
  readonly reductionPoints: number;
}

export interface BenchmarkScorecard {
  readonly benchmark: 'otaip-travel-hallucination-benchmark';
  readonly version: string;
  readonly mode: EvalMode;
  readonly deterministicClock: string;
  readonly summary: BenchmarkSummary;
  readonly categories: readonly CategoryMetrics[];
  readonly results: readonly ScenarioResult[];
}
