/**
 * Pipeline contract for ExchangeReissue (Agent 5.2).
 *
 * Action type: `mutation_irreversible` — reissues ticket documents with
 * residual value, per-tax carryforward decisions, and exchange audit trail.
 * Confidence floor 0.95.
 */

import { z } from 'zod';
import {
  resolveAirlineStrict,
  type AgentContract,
  type SemanticIssue,
  type SemanticValidationResult,
  type ValidationContext,
} from '@otaip/core';

const taxItemSchema = z.object({
  code: z.string().min(1),
  amount: z.string().min(1),
  currency: z.string().length(3),
});

export const exchangeReissueInputSchema = z.object({
  original_ticket_number: z.string().min(10),
  conjunction_originals: z.array(z.string()).optional(),
  original_issue_date: z.string().min(1),
  issuing_carrier: z.string().min(2).max(3),
  passenger_name: z.string().min(1),
  record_locator: z.string().min(1),
  original_base_fare: z.string().min(1),
  original_taxes: z.array(taxItemSchema),
  change_fee: z.string().min(1),
  residual_value: z.string().min(1),
  residual_method: z.enum(['FULLY_UNUSED', 'PUBLISHED_FARE', 'CARRIER_SPECIFIC']),
  waiver_code: z.string().optional(),
  new_segments: z
    .array(
      z.object({
        carrier: z.string().min(2).max(3),
        flight_number: z.string().min(1),
        origin: z.string().length(3),
        destination: z.string().length(3),
        departure_date: z.string().min(1),
        departure_time: z.string().optional(),
        booking_class: z.string().min(1),
        fare_basis: z.string().min(1),
        baggage_allowance: z.string().optional(),
      }),
    )
    .min(1),
  new_fare: z.string().min(1),
  new_fare_currency: z.string().length(3),
  new_taxes: z.array(taxItemSchema),
  fare_calculation: z.string().min(1),
  form_of_payment: z.object({
    type: z.enum(['CASH', 'CREDIT_CARD', 'INVOICE', 'MISCELLANEOUS']),
    card_code: z.string().optional(),
    card_last_four: z.string().optional(),
    amount: z.string().min(1),
    currency: z.string().length(3),
  }),
  gds: z.enum(['AMADEUS', 'SABRE', 'TRAVELPORT']).optional(),
  issue_date: z.string().optional(),
  tax_carryforward_context: z.object({
    geography_match: z.enum(['SAME_AIRPORT', 'SAME_CITY', 'DIFFERENT']),
    within_validity_window: z.boolean(),
    flown_status: z.enum(['UNFLOWN', 'PARTIALLY_FLOWN', 'FULLY_FLOWN']),
    point_of_sale_unchanged: z.boolean(),
  }),
  tax_carryforward_rules: z.array(z.record(z.string(), z.unknown())),
  ticket_number_prefix: z.string().length(3).optional(),
});

export const exchangeReissueOutputSchema = z.object({
  reissue: z.record(z.string(), z.unknown()).optional(),
  additional_collection: z.string().optional(),
  credit_amount: z.string().optional(),
  tax_decisions: z.array(z.record(z.string(), z.unknown())).optional(),
  kind: z.string().optional(),
  reason: z.string().optional(),
});

async function validate(
  input: z.output<typeof exchangeReissueInputSchema>,
  ctx: ValidationContext,
): Promise<SemanticValidationResult> {
  const issues: SemanticIssue[] = [
    ...(await resolveAirlineStrict(input.issuing_carrier, ctx.reference, ['issuing_carrier'])),
  ];
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) return { ok: false, issues };
  return { ok: true, warnings: issues };
}

export const exchangeReissueContract: AgentContract<
  typeof exchangeReissueInputSchema,
  typeof exchangeReissueOutputSchema
> = {
  agentId: '5.2',
  description: 'Execute ticket exchange/reissue with residual application and per-tax carryforward rules.',
  inputSchema: exchangeReissueInputSchema,
  outputSchema: exchangeReissueOutputSchema,
  actionType: 'mutation_irreversible',
  confidenceThreshold: 0.95,
  outputContract: ['additional_collection', 'credit_amount', 'tax_decisions'],
  validate,
};
