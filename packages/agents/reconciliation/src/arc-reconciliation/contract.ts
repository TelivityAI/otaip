/**
 * Pipeline contract for ARCReconciliation (Agent 7.2).
 *
 * Action type: `query` — reconciles agency records against ARC IAR weekly
 * billing and flags discrepancies. Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const arcReconciliationInputSchema = z.object({
  agency_records: z.array(z.record(z.string(), z.unknown())),
  iar_records: z.array(z.record(z.string(), z.unknown())),
  settlement_week: z.string().min(1),
  contracts: z.array(z.record(z.string(), z.unknown())).optional(),
  min_threshold: z.string().optional(),
  threshold_currency: z.string().length(3).optional(),
  adm_dispute_window_days: z.number().int().positive().optional(),
  current_datetime: z.string().optional(),
});

export const arcReconciliationOutputSchema = z.object({
  discrepancies: z.array(z.record(z.string(), z.unknown())),
  summary: z.record(z.string(), z.unknown()),
  passed: z.boolean(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const arcReconciliationContract: AgentContract<
  typeof arcReconciliationInputSchema,
  typeof arcReconciliationOutputSchema
> = {
  agentId: '7.2',
  description: 'Reconcile agency sales records against ARC IAR weekly settlement reports.',
  inputSchema: arcReconciliationInputSchema,
  outputSchema: arcReconciliationOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['passed', 'summary'],
  validate,
};
