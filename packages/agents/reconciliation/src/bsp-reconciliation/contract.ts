/**
 * Pipeline contract for BSPReconciliation (Agent 7.1).
 *
 * Action type: `query` — matches agency records against BSP HOT files and
 * reports discrepancies without mutating settlement records. Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const bspReconciliationInputSchema = z.object({
  agency_records: z.array(z.record(z.string(), z.unknown())),
  hot_records: z.array(z.record(z.string(), z.unknown())),
  billing_period: z.string().min(1),
  remittance_deadline: z.string().optional(),
  min_threshold: z.string().optional(),
  threshold_currency: z.string().length(3).optional(),
  current_datetime: z.string().optional(),
});

export const bspReconciliationOutputSchema = z.object({
  discrepancies: z.array(z.record(z.string(), z.unknown())),
  summary: z.record(z.string(), z.unknown()),
  passed: z.boolean(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const bspReconciliationContract: AgentContract<
  typeof bspReconciliationInputSchema,
  typeof bspReconciliationOutputSchema
> = {
  agentId: '7.1',
  description: 'Reconcile agency sales records against multi-currency BSP HOT files (DISH Rev 23).',
  inputSchema: bspReconciliationInputSchema,
  outputSchema: bspReconciliationOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['passed', 'summary'],
  validate,
};
