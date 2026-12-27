/**
 * Pipeline contract for RefundProcessing (Agent 6.1).
 *
 * Action type: `mutation_irreversible` — computes and records refunds with
 * Cat 33 rules, commission recall, and BSP/ARC reporting fields.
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

const waiverEffectSchema = z.enum([
  'ELIMINATE_PENALTY',
  'REDUCE_PENALTY',
  'CHANGE_REFUND_FORM',
  'CHANGE_REBOOKING_CLASS',
  'IRROP_INVOLUNTARY',
]);

export const refundProcessingInputSchema = z.object({
  ticket_number: z.string().min(10),
  conjunction_tickets: z.array(z.string()).optional(),
  issuing_carrier: z.string().min(2).max(3),
  passenger_name: z.string().min(1),
  record_locator: z.string().min(1),
  base_fare: z.string().min(1),
  base_fare_currency: z.string().length(3),
  taxes: z.array(
    z.object({
      code: z.string().min(1),
      amount: z.string().min(1),
      currency: z.string().length(3),
    }),
  ),
  commission: z
    .object({
      amount: z.string().min(1),
      type: z.enum(['PERCENTAGE', 'FLAT']),
      rate: z.number().optional(),
    })
    .optional(),
  refund_type: z.enum(['FULL', 'PARTIAL', 'TAX_ONLY']),
  coupons_to_refund: z
    .array(
      z.object({
        coupon_number: z.number().int().min(1).max(4),
        status: z.string().min(1),
        refundable: z.boolean(),
      }),
    )
    .optional(),
  total_coupons: z.number().int().positive(),
  waiver_code: z.string().optional(),
  waiver_effect: waiverEffectSchema.optional(),
  waiver_penalty_reduction: z.unknown().optional(),
  waiver_refund_form: z.enum(['CASH', 'MCO', 'EMD', 'CREDIT']).optional(),
  permitted_booking_classes: z.array(z.string()).optional(),
  permitted_fare_basis_patterns: z.array(z.string()).optional(),
  fare_basis: z.string().min(1),
  is_refundable: z.boolean(),
  settlement_system: z.enum(['BSP', 'ARC']),
  current_date: z.string().optional(),
  is_involuntary: z.boolean().optional(),
  cat33_rules: z.unknown().optional(),
  partial_valuation: z.unknown().optional(),
});

export const refundProcessingOutputSchema = z.object({
  refund: z.record(z.string(), z.unknown()).optional(),
  net_refund_amount: z.string().optional(),
  commission_recalled: z.string().optional(),
  kind: z.string().optional(),
  reason: z.string().optional(),
});

async function validate(
  input: z.output<typeof refundProcessingInputSchema>,
  ctx: ValidationContext,
): Promise<SemanticValidationResult> {
  const issues: SemanticIssue[] = [
    ...(await resolveAirlineStrict(input.issuing_carrier, ctx.reference, ['issuing_carrier'])),
  ];
  if (input.waiver_code && !input.waiver_effect) {
    issues.push({
      code: 'WAIVER_EFFECT_REQUIRED',
      path: ['waiver_effect'],
      message: 'waiver_code requires explicit waiver_effect — bare waiver code does not imply zero penalty',
      severity: 'error',
    });
  }
  if (input.refund_type === 'PARTIAL' && !input.partial_valuation) {
    issues.push({
      code: 'PARTIAL_VALUATION_REQUIRED',
      path: ['partial_valuation'],
      message: 'PARTIAL refund requires explicit partial_valuation (PUBLISHED_FARE or CARRIER_SPECIFIC)',
      severity: 'error',
    });
  }
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) return { ok: false, issues };
  return { ok: true, warnings: issues };
}

export const refundProcessingContract: AgentContract<
  typeof refundProcessingInputSchema,
  typeof refundProcessingOutputSchema
> = {
  agentId: '6.1',
  description: 'Process ATPCO Category 33 ticket refunds with commission recall and BSP/ARC reporting.',
  inputSchema: refundProcessingInputSchema,
  outputSchema: refundProcessingOutputSchema,
  actionType: 'mutation_irreversible',
  confidenceThreshold: 0.95,
  outputContract: ['net_refund_amount', 'commission_recalled'],
  validate,
};
