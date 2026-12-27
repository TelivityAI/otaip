/**
 * Pipeline contract for ClassOfServiceMapperAgent (Agent 0.4).
 *
 * Reference data source — confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const classOfServiceMapperInputSchema = z.object({
  booking_class: z.string().regex(/^[A-Z]$/i, 'Single-letter booking class A-Z'),
  carrier: z.string().regex(/^[A-Z0-9]{2}$/i, '2-character IATA carrier code'),
  include_loyalty: z.boolean().optional(),
});

export const classOfServiceMapperOutputSchema = z.object({
  mapping: z
    .object({
      booking_class: z.string(),
      carrier: z.string(),
      cabin_class: z.enum(['first', 'business', 'premium_economy', 'economy']),
      cabin_brand_name: z.string().nullable(),
      fare_family: z.string().nullable(),
      upgrade_eligible: z.boolean(),
      upgrade_type: z
        .enum(['instrument', 'mileage', 'complimentary', 'gpu', 'not_eligible'])
        .nullable(),
      same_day_change: z.boolean(),
      seat_selection: z.enum(['included', 'paid', 'none', 'at_check_in']),
      changes_allowed: z.boolean(),
      refundable: z.boolean(),
      priority: z.enum(['standard', 'preferred', 'premium']),
      loyalty_earning: z.unknown().nullable(),
    })
    .nullable(),
  match_confidence: z.number().min(0).max(1),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof classOfServiceMapperOutputSchema>,
): Promise<SemanticValidationResult> {
  if (output.mapping !== null && output.match_confidence <= 0) {
    return {
      ok: false,
      issues: [
        {
          code: 'INVALID_CONFIDENCE',
          path: ['match_confidence'],
          message: 'Resolved booking class mapping must report positive match_confidence.',
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const classOfServiceMapperContract: AgentContract<
  typeof classOfServiceMapperInputSchema,
  typeof classOfServiceMapperOutputSchema
> = {
  agentId: '0.4',
  description: 'Map single-letter booking class codes to carrier cabin class, fare family, and rules.',
  inputSchema: classOfServiceMapperInputSchema,
  outputSchema: classOfServiceMapperOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.9,
  outputContract: ['match_confidence'],
  validate,
  validateOutput,
};
