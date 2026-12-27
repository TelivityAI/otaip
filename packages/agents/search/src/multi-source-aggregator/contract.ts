/**
 * Pipeline contract for MultiSourceAggregatorAgent (Agent 1.6).
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const multiSourceAggregatorInputSchema = z.object({
  results: z.array(
    z.object({
      adapterName: z.string().min(1),
      results: z.array(z.record(z.string(), z.unknown())),
      error: z.string().optional(),
      responseTimeMs: z.number().nonnegative(),
    }),
  ),
  deduplicationStrategy: z.enum(['keep_cheapest', 'keep_all', 'keep_first']),
  rankBy: z.enum(['price', 'duration', 'stops']),
  maxResults: z.number().int().positive().optional(),
});

export const multiSourceAggregatorOutputSchema = z.object({
  flights: z.array(z.record(z.string(), z.unknown())),
  totalRaw: z.number().int().nonnegative(),
  totalAfterDedup: z.number().int().nonnegative(),
  adapterSummary: z.array(
    z.object({
      adapter: z.string(),
      count: z.number().int().nonnegative(),
      error: z.string().optional(),
      responseTimeMs: z.number().nonnegative(),
    }),
  ),
  rankBy: z.enum(['price', 'duration', 'stops']),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof multiSourceAggregatorOutputSchema>,
): Promise<SemanticValidationResult> {
  if (output.totalAfterDedup > output.totalRaw) {
    return {
      ok: false,
      issues: [
        {
          code: 'DEDUP_COUNT_EXCEEDS_RAW',
          path: ['totalAfterDedup'],
          message: `totalAfterDedup (${output.totalAfterDedup}) cannot exceed totalRaw (${output.totalRaw}).`,
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const multiSourceAggregatorContract: AgentContract<
  typeof multiSourceAggregatorInputSchema,
  typeof multiSourceAggregatorOutputSchema
> = {
  agentId: '1.6',
  description: 'Aggregate, deduplicate, and rank flight search results across multiple adapters.',
  inputSchema: multiSourceAggregatorInputSchema,
  outputSchema: multiSourceAggregatorOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['totalAfterDedup'],
  validate,
  validateOutput,
};
