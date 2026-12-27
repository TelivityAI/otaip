/**
 * Pipeline contract for FareConstructionAgent (Agent 2.2).
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const fareConstructionInputSchema = z.object({
  journey_type: z.enum(['OW', 'RT', 'CT']),
  components: z
    .array(
      z.object({
        origin: z.string().length(3),
        destination: z.string().length(3),
        carrier: z.string().min(2).max(3),
        fare_basis: z.string().min(1),
        nuc_amount: z.string().min(1),
      }),
    )
    .min(1),
  selling_currency: z.string().length(3),
  point_of_sale: z.string().optional(),
  data_sources: z.record(z.string(), z.unknown()).optional(),
});

const fareConstructionSuccessSchema = z.object({
  total_nuc: z.string(),
  iroe: z.string(),
  roe: z.string(),
  local_amount_raw: z.string(),
  local_amount: z.string(),
  currency: z.string().length(3),
  rounding_unit: z.string(),
  rounding_method: z.enum(['HX', 'NX']),
  mileage_checks: z.array(z.record(z.string(), z.unknown())),
  total_tpm: z.number().nonnegative(),
  total_mpm: z.number().nonnegative(),
  total_mph: z.number().nonnegative(),
  mileage_exceeded: z.boolean(),
  mileage_surcharge: z.record(z.string(), z.unknown()),
  hip_check: z.record(z.string(), z.unknown()),
  bhc_check: z.record(z.string(), z.unknown()),
  ctm_check: z.record(z.string(), z.unknown()),
  audit_trail: z.array(z.record(z.string(), z.unknown())),
});

const domainInputRequiredSchema = z.object({
  status: z.literal('DOMAIN_INPUT_REQUIRED'),
  missing: z.array(z.string()).optional(),
  reason: z.string().optional(),
});

export const fareConstructionOutputSchema = z.union([
  fareConstructionSuccessSchema,
  domainInputRequiredSchema,
]);

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof fareConstructionOutputSchema>,
): Promise<SemanticValidationResult> {
  if ('status' in output && output.status === 'DOMAIN_INPUT_REQUIRED') {
    return { ok: true, warnings: [] };
  }
  if ('local_amount' in output) {
    const localAmount = Number(output.local_amount);
    if (!Number.isFinite(localAmount) || localAmount < 0) {
      return {
        ok: false,
        issues: [
          {
            code: 'INVALID_LOCAL_AMOUNT',
            path: ['local_amount'],
            message: `Constructed local_amount "${output.local_amount}" must be a non-negative finite number.`,
            severity: 'error',
          },
        ],
      };
    }
  }
  return { ok: true, warnings: [] };
}

export const fareConstructionContract: AgentContract<
  typeof fareConstructionInputSchema,
  typeof fareConstructionOutputSchema
> = {
  agentId: '2.2',
  description: 'Construct fares using licensed NUC/IROE, TPM/MPM, and Resolution 024d rounding rules.',
  inputSchema: fareConstructionInputSchema,
  outputSchema: fareConstructionOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: [],
  validate,
  validateOutput,
};
