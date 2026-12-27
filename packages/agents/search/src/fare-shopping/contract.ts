/**
 * Pipeline contract for FareShoppingAgent (Agent 1.4).
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const fareShoppingInputSchema = z.object({
  origin: z.string().length(3),
  destination: z.string().length(3),
  departure_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'ISO date YYYY-MM-DD'),
  passengers: z.array(z.record(z.string(), z.unknown())).min(1),
  cabin_class: z.enum(['economy', 'premium_economy', 'business', 'first']).optional(),
  currency: z.string().length(3).optional(),
  decode_fare_basis: z.boolean().optional(),
  group_by_fare_family: z.boolean().optional(),
  sources: z.array(z.string()).optional(),
});

export const fareShoppingOutputSchema = z.object({
  fares: z.array(z.unknown()),
  fare_families: z.array(z.unknown()).nullable(),
  total_fares: z.number().int().nonnegative(),
  sources_queried: z.array(z.string()),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof fareShoppingOutputSchema>,
): Promise<SemanticValidationResult> {
  if (output.total_fares !== output.fares.length) {
    return {
      ok: false,
      issues: [
        {
          code: 'FARE_COUNT_MISMATCH',
          path: ['total_fares'],
          message: `total_fares (${output.total_fares}) does not match fares.length (${output.fares.length}).`,
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const fareShoppingContract: AgentContract<
  typeof fareShoppingInputSchema,
  typeof fareShoppingOutputSchema
> = {
  agentId: '1.4',
  description: 'Compare multi-source fares with fare basis decoding and fare family grouping.',
  inputSchema: fareShoppingInputSchema,
  outputSchema: fareShoppingOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['total_fares'],
  validate,
  validateOutput,
};
