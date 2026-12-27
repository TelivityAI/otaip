/**
 * Pipeline contract for RateComparisonAgent (Agent 20.4).
 *
 * Action type: `query` — compares total stay cost (including mandatory fees)
 * across hotel sources and flags parity spreads. Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const rateComparisonInputSchema = z.object({
  properties: z.array(z.record(z.string(), z.unknown())),
  currency: z.string().length(3).optional(),
  nights: z.number().int().positive().optional(),
});

export const rateComparisonOutputSchema = z.object({
  comparisons: z.array(z.record(z.string(), z.unknown())),
  totalProperties: z.number().int().nonnegative(),
  parityViolations: z.number().int().nonnegative(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const rateComparisonContract: AgentContract<
  typeof rateComparisonInputSchema,
  typeof rateComparisonOutputSchema
> = {
  agentId: '20.4',
  description: 'Compare total hotel rates including mandatory fees and detect rate parity spreads.',
  inputSchema: rateComparisonInputSchema,
  outputSchema: rateComparisonOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['totalProperties', 'parityViolations'],
  validate,
};
