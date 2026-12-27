/**
 * Pipeline contract for DocumentVerification (Agent 4.5).
 *
 * Action type: `query` — validates passenger travel documents and APIS fields.
 * Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const documentVerificationInputSchema = z.object({
  passengers: z
    .array(
      z.object({
        ticket_name: z.string().min(1),
        passport_name: z.string().min(1),
        passport_number: z.string().min(1),
        nationality: z.string().length(2),
        date_of_birth: z.string().optional(),
        passport_expiry: z.string().min(1),
        gender: z.enum(['M', 'F']).optional(),
      }),
    )
    .min(1),
  segments: z
    .array(
      z.object({
        destination_country: z.string().length(2),
        travel_date: z.string().min(1),
      }),
    )
    .min(1),
  passport_validity_months: z.number().int().nonnegative().optional(),
  validation_date: z.string().optional(),
});

export const documentVerificationOutputSchema = z.object({
  results: z.array(
    z.object({
      passenger_name: z.string(),
      passed: z.boolean(),
      checks: z.array(
        z.object({
          name: z.string(),
          passed: z.boolean(),
          severity: z.enum(['blocking', 'advisory']),
          message: z.string(),
        }),
      ),
    }),
  ),
  all_passed: z.boolean(),
  blocking_failures: z.number().int().nonnegative(),
  advisory_warnings: z.number().int().nonnegative(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const documentVerificationContract: AgentContract<
  typeof documentVerificationInputSchema,
  typeof documentVerificationOutputSchema
> = {
  agentId: '4.5',
  description: 'Validate passenger APIS fields, passport validity, and travel document checks.',
  inputSchema: documentVerificationInputSchema,
  outputSchema: documentVerificationOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['all_passed', 'blocking_failures'],
  validate,
};
