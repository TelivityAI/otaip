/**
 * Pipeline contract for PnrValidation (Agent 3.3).
 *
 * Action type: `query` — runs pre-ticketing validation checks against PNR data.
 * Confidence floor 0.7.
 */

import { z } from 'zod';
import {
  resolveAirlineStrict,
  resolveAirportStrict,
  type AgentContract,
  type SemanticIssue,
  type SemanticValidationResult,
  type ValidationContext,
} from '@otaip/core';

export const pnrValidationInputSchema = z.object({
  record_locator: z.string().min(1),
  passengers: z
    .array(
      z.object({
        pax_number: z.number().int().positive(),
        last_name: z.string().min(1),
        first_name: z.string().min(1),
        passenger_type: z.enum(['ADT', 'CHD', 'INF']),
        date_of_birth: z.string().optional(),
        nationality: z.string().length(2).optional(),
        passport_number: z.string().optional(),
        passport_expiry: z.string().optional(),
        gender: z.enum(['M', 'F']).optional(),
        infant_linked_to: z.number().int().positive().optional(),
      }),
    )
    .min(1),
  segments: z
    .array(
      z.object({
        segment_number: z.number().int().positive(),
        carrier: z.string().min(2).max(3),
        flight_number: z.string().min(1),
        origin: z.string().length(3),
        destination: z.string().length(3),
        departure_date: z.string().min(1),
        departure_time: z.string().optional(),
        booking_class: z.string().min(1),
        status: z.enum(['HK', 'UN', 'HL', 'TK', 'UC', 'NO', 'SS', 'GK', 'KK']),
        is_international: z.boolean(),
        married_group: z.string().optional(),
        fare_basis: z.string().optional(),
      }),
    )
    .min(1),
  contact: z
    .object({
      phone: z.string().optional(),
      email: z.string().optional(),
    })
    .optional(),
  ticketing: z
    .object({
      time_limit: z.string().min(1),
      arranged: z.boolean(),
    })
    .optional(),
  fare: z
    .object({
      total_fare: z.string().optional(),
      segment_indices: z.array(z.number().int().nonnegative()),
      advance_purchase_deadline: z.string().optional(),
    })
    .optional(),
  validation_date: z.string().optional(),
});

export const pnrValidationOutputSchema = z.object({
  record_locator: z.string(),
  checks: z.array(
    z.object({
      check_id: z.number().int(),
      name: z.string(),
      passed: z.boolean(),
      severity: z.enum(['error', 'warning']),
      message: z.string(),
    }),
  ),
  valid: z.boolean(),
  error_count: z.number().int().nonnegative(),
  warning_count: z.number().int().nonnegative(),
});

async function validate(
  input: z.output<typeof pnrValidationInputSchema>,
  ctx: ValidationContext,
): Promise<SemanticValidationResult> {
  const issues: SemanticIssue[] = [];
  for (let i = 0; i < input.segments.length; i++) {
    const seg = input.segments[i];
    if (!seg) continue;
    issues.push(
      ...(await resolveAirportStrict(seg.origin, ctx.reference, ['segments', i, 'origin'])),
      ...(await resolveAirportStrict(seg.destination, ctx.reference, ['segments', i, 'destination'])),
      ...(await resolveAirlineStrict(seg.carrier, ctx.reference, ['segments', i, 'carrier'])),
    );
  }
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) return { ok: false, issues };
  return { ok: true, warnings: issues };
}

export const pnrValidationContract: AgentContract<
  typeof pnrValidationInputSchema,
  typeof pnrValidationOutputSchema
> = {
  agentId: '3.3',
  description: 'Run pre-ticketing PNR validation checks to catch errors before issuance.',
  inputSchema: pnrValidationInputSchema,
  outputSchema: pnrValidationOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['valid', 'error_count'],
  validate,
};
