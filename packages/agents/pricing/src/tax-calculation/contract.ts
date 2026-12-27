/**
 * Pipeline contract for TaxCalculationAgent (Agent 2.3).
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const taxCalculationInputSchema = z.object({
  segments: z
    .array(
      z.object({
        origin: z.string().length(3),
        destination: z.string().length(3),
        origin_country: z.string().length(2),
        destination_country: z.string().length(2),
        carrier: z.string().min(2).max(3),
        cabin_class: z.enum(['economy', 'premium', 'business', 'first']),
        base_fare_nuc: z.string().min(1),
      }),
    )
    .min(1),
  passenger_type: z.enum(['adult', 'child', 'infant', 'crew', 'diplomatic']),
  is_transit: z.boolean(),
  is_involuntary: z.boolean(),
  total_base_fare_nuc: z.string().min(1),
  selling_currency: z.string().length(3),
});

export const taxCalculationOutputSchema = z.object({
  taxes: z.array(
    z.object({
      code: z.string().min(1),
      name: z.string(),
      country: z.string(),
      type: z.enum(['fixed', 'percentage', 'tiered']),
      original_amount: z.string(),
      original_currency: z.string().length(3),
      converted_amount: z.string(),
      segment_indices: z.array(z.number().int().nonnegative()),
      interlineable: z.boolean(),
      exempt: z.boolean(),
      exemption_reason: z.string().nullable(),
    }),
  ),
  total_tax: z.string(),
  currency: z.string().length(3),
  breakdown: z.object({
    by_country: z.record(z.string(), z.unknown()),
    interlineable_total: z.string(),
    non_interlineable_total: z.string(),
  }),
  exemptions_applied: z.array(z.string()),
  segments_processed: z.number().int().nonnegative(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof taxCalculationOutputSchema>,
): Promise<SemanticValidationResult> {
  const total = Number(output.total_tax);
  if (!Number.isFinite(total) || total < 0) {
    return {
      ok: false,
      issues: [
        {
          code: 'INVALID_TOTAL_TAX',
          path: ['total_tax'],
          message: `total_tax "${output.total_tax}" must be a non-negative finite number.`,
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const taxCalculationContract: AgentContract<
  typeof taxCalculationInputSchema,
  typeof taxCalculationOutputSchema
> = {
  agentId: '2.3',
  description: 'Compute per-segment airline taxes, exemptions, and selling-currency totals.',
  inputSchema: taxCalculationInputSchema,
  outputSchema: taxCalculationOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['total_tax', 'currency'],
  validate,
  validateOutput,
};
