/**
 * Pipeline contract for PropertyDedupAgent (Agent 20.2).
 *
 * Action type: `query` — deduplicates raw multi-source hotel results into
 * canonical properties. Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const propertyDedupInputSchema = z.object({
  properties: z.array(z.record(z.string(), z.unknown())),
  thresholds: z
    .object({
      autoMerge: z.number().min(0).max(1),
      review: z.number().min(0).max(1),
    })
    .optional(),
});

export const propertyDedupOutputSchema = z.object({
  canonical: z.array(z.record(z.string(), z.unknown())),
  mergeLog: z.array(z.record(z.string(), z.unknown())),
  stats: z.object({
    inputCount: z.number().int().nonnegative(),
    outputCount: z.number().int().nonnegative(),
    autoMerged: z.number().int().nonnegative(),
    reviewFlagged: z.number().int().nonnegative(),
    separated: z.number().int().nonnegative(),
  }),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const propertyDedupContract: AgentContract<
  typeof propertyDedupInputSchema,
  typeof propertyDedupOutputSchema
> = {
  agentId: '20.2',
  description: 'Deduplicate multi-source hotel listings into canonical property records.',
  inputSchema: propertyDedupInputSchema,
  outputSchema: propertyDedupOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['stats'],
  validate,
};
