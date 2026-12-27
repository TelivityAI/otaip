/**
 * Pipeline contract for VoidAgent (Agent 4.3).
 *
 * Action type: `mutation_irreversible` — voiding a ticket or EMD alters
 * settlement document status permanently. Confidence floor 0.95.
 */

import { z } from 'zod';
import {
  resolveAirlineStrict,
  type AgentContract,
  type SemanticIssue,
  type SemanticValidationResult,
  type ValidationContext,
} from '@otaip/core';

const couponStatusSchema = z.enum(['O', 'A', 'E', 'F', 'L', 'P', 'R', 'S', 'V', 'Z']);

export const voidAgentInputSchema = z.object({
  document_number: z.string().min(10),
  issuing_carrier: z.string().min(2).max(3),
  coupons: z
    .array(
      z.object({
        coupon_number: z.number().int().min(1).max(4),
        status: couponStatusSchema,
      }),
    )
    .min(1),
  issue_datetime: z.string().min(1),
  current_datetime: z.string().optional(),
  settlement_system: z.enum(['BSP', 'ARC']).optional(),
  bsp_cutoff_time: z.string().optional(),
});

export const voidAgentOutputSchema = z.object({
  result: z.object({
    permitted: z.boolean(),
    document_number: z.string(),
    rejection_reason: z
      .enum([
        'COUPON_NOT_OPEN',
        'VOID_WINDOW_EXPIRED',
        'BSP_CUTOFF_PASSED',
        'ARC_CUTOFF_PASSED',
        'NO_VOID_ALLOWED',
        'UNKNOWN_CARRIER',
      ])
      .optional(),
    message: z.string(),
    void_window_hours: z.number().optional(),
    hours_remaining: z.number().optional(),
    updated_coupons: z
      .array(
        z.object({
          coupon_number: z.number().int(),
          status: couponStatusSchema,
        }),
      )
      .optional(),
  }),
});

async function validate(
  input: z.output<typeof voidAgentInputSchema>,
  ctx: ValidationContext,
): Promise<SemanticValidationResult> {
  const issues: SemanticIssue[] = [
    ...(await resolveAirlineStrict(input.issuing_carrier, ctx.reference, ['issuing_carrier'])),
  ];
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) return { ok: false, issues };
  return { ok: true, warnings: issues };
}

export const voidAgentContract: AgentContract<
  typeof voidAgentInputSchema,
  typeof voidAgentOutputSchema
> = {
  agentId: '4.3',
  description: 'Evaluate void-window eligibility and void ticket or EMD documents.',
  inputSchema: voidAgentInputSchema,
  outputSchema: voidAgentOutputSchema,
  actionType: 'mutation_irreversible',
  confidenceThreshold: 0.95,
  outputContract: ['result'],
  validate,
};
