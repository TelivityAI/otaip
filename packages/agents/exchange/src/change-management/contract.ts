/**
 * Pipeline contract for ChangeManagement (Agent 5.1).
 *
 * Action type: `query` — assesses voluntary/involuntary Cat 31 change
 * eligibility, fee, residual, and separate US DOT 24h assessment without
 * mutating tickets. Confidence floor 0.7.
 */

import { z } from 'zod';
import {
  resolveAirlineStrict,
  type AgentContract,
  type SemanticIssue,
  type SemanticValidationResult,
  type ValidationContext,
} from '@otaip/core';

const waiverEffectSchema = z.enum([
  'ELIMINATE_PENALTY',
  'REDUCE_PENALTY',
  'CHANGE_REFUND_FORM',
  'CHANGE_REBOOKING_CLASS',
  'IRROP_INVOLUNTARY',
]);

export const changeManagementInputSchema = z.object({
  original_ticket: z.object({
    ticket_number: z.string().min(10),
    conjunction_tickets: z.array(z.string()).optional(),
    issuing_carrier: z.string().min(2).max(3),
    passenger_name: z.string().min(1),
    record_locator: z.string().min(1),
    issue_date: z.string().min(1),
    base_fare: z.string().min(1),
    base_fare_currency: z.string().length(3),
    total_tax: z.string().min(1),
    total_amount: z.string().min(1),
    fare_basis: z.string().min(1),
    is_refundable: z.boolean(),
    booking_date: z.string().optional(),
    original_departure_date: z.string().optional(),
  }),
  requested_itinerary: z.object({
    segments: z
      .array(
        z.object({
          carrier: z.string().min(2).max(3),
          flight_number: z.string().min(1),
          origin: z.string().length(3),
          destination: z.string().length(3),
          departure_date: z.string().min(1),
          booking_class: z.string().min(1),
          fare_basis: z.string().min(1),
        }),
      )
      .min(1),
    new_fare: z.string().min(1),
    new_fare_currency: z.string().length(3),
    new_tax: z.string().min(1),
  }),
  waiver_code: z.string().optional(),
  waiver_effect: waiverEffectSchema.optional(),
  waiver_penalty_reduction: z.unknown().optional(),
  waiver_refund_form: z.enum(['CASH', 'MCO', 'EMD', 'CREDIT']).optional(),
  permitted_booking_classes: z.array(z.string()).optional(),
  permitted_fare_basis_patterns: z.array(z.string()).optional(),
  current_datetime: z.string().optional(),
  is_involuntary: z.boolean().optional(),
  cat31_rules: z.unknown().optional(),
  us_dot_24h: z.unknown().optional(),
  ticket_usage: z.enum(['FULLY_UNUSED', 'PARTIALLY_USED']).optional(),
  residual_valuation: z.unknown().optional(),
});

export const changeManagementOutputSchema = z.object({
  assessment: z.record(z.string(), z.unknown()).optional(),
  us_dot_24h: z.record(z.string(), z.unknown()).optional(),
  kind: z.string().optional(),
  reason: z.string().optional(),
});

async function validate(
  input: z.output<typeof changeManagementInputSchema>,
  ctx: ValidationContext,
): Promise<SemanticValidationResult> {
  const issues: SemanticIssue[] = [
    ...(await resolveAirlineStrict(input.original_ticket.issuing_carrier, ctx.reference, [
      'original_ticket',
      'issuing_carrier',
    ])),
  ];
  if (input.waiver_code && !input.waiver_effect) {
    issues.push({
      code: 'WAIVER_EFFECT_REQUIRED',
      path: ['waiver_effect'],
      message: 'waiver_code requires explicit waiver_effect — bare waiver code does not imply free change',
      severity: 'error',
    });
  }
  if (input.ticket_usage === 'PARTIALLY_USED' && !input.residual_valuation) {
    issues.push({
      code: 'RESIDUAL_VALUATION_REQUIRED',
      path: ['residual_valuation'],
      message: 'PARTIALLY_USED ticket requires explicit residual_valuation (PUBLISHED_FARE or CARRIER_SPECIFIC)',
      severity: 'error',
    });
  }
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) return { ok: false, issues };
  return { ok: true, warnings: issues };
}

export const changeManagementContract: AgentContract<
  typeof changeManagementInputSchema,
  typeof changeManagementOutputSchema
> = {
  agentId: '5.1',
  description: 'Assess ATPCO Category 31 voluntary change eligibility, fees, residual value, and US DOT 24h status.',
  inputSchema: changeManagementInputSchema,
  outputSchema: changeManagementOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['assessment', 'us_dot_24h'],
  validate,
};
