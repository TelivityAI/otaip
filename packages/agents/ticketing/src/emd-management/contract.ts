/**
 * Pipeline contract for EmdManagement (Agent 4.2).
 *
 * Action type: `mutation_irreversible` — EMD issuance commits ancillary
 * revenue and BSP/ARC reporting. Confidence floor 0.95.
 */

import { z } from 'zod';
import {
  resolveAirlineStrict,
  type AgentContract,
  type SemanticIssue,
  type SemanticValidationResult,
  type ValidationContext,
} from '@otaip/core';

const rficSchema = z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
const couponStatusSchema = z.enum(['O', 'A', 'E', 'F', 'L', 'P', 'R', 'S', 'V', 'Z']);

export const emdManagementInputSchema = z.object({
  emd_type: z.enum(['EMD-A', 'EMD-S']),
  record_locator: z.string().min(1),
  issuing_carrier: z.string().min(2).max(3),
  passenger_name: z.string().min(1),
  services: z
    .array(
      z.object({
        rfic: rficSchema,
        rfisc: z.string().optional(),
        description: z.string().min(1),
        amount: z.string().min(1),
        currency: z.string().length(3),
        associated_ticket_number: z.string().optional(),
        associated_coupon_number: z.number().int().min(1).max(4).optional(),
      }),
    )
    .min(1),
  issue_date: z.string().optional(),
  emd_number_prefix: z.string().length(3).optional(),
  related_ticket_number: z.string().optional(),
});

export const emdManagementOutputSchema = z.object({
  emd: z.object({
    emd_number: z.string(),
    emd_type: z.enum(['EMD-A', 'EMD-S']),
    record_locator: z.string(),
    issuing_carrier: z.string(),
    issue_date: z.string(),
    passenger_name: z.string(),
    coupons: z.array(
      z.object({
        coupon_number: z.number().int(),
        rfic: rficSchema,
        rfisc: z.string().optional(),
        description: z.string(),
        amount: z.string(),
        currency: z.string(),
        status: couponStatusSchema,
        associated_ticket_number: z.string().optional(),
        associated_coupon_number: z.number().int().optional(),
      }),
    ),
    total_amount: z.string(),
    currency: z.string(),
    related_ticket_number: z.string().optional(),
  }),
  coupon_count: z.number().int().nonnegative(),
});

async function validate(
  input: z.output<typeof emdManagementInputSchema>,
  ctx: ValidationContext,
): Promise<SemanticValidationResult> {
  const issues: SemanticIssue[] = [];
  issues.push(
    ...(await resolveAirlineStrict(input.issuing_carrier, ctx.reference, ['issuing_carrier'])),
  );
  if (input.emd_type === 'EMD-A' && !input.related_ticket_number) {
    const missingLink = input.services.some((s) => !s.associated_ticket_number);
    if (missingLink) {
      issues.push({
        code: 'EMD_A_TICKET_LINK_REQUIRED',
        path: ['related_ticket_number'],
        message: 'EMD-A issuance requires related_ticket_number or per-service associated_ticket_number',
        severity: 'error',
      });
    }
  }
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) return { ok: false, issues };
  return { ok: true, warnings: issues };
}

export const emdManagementContract: AgentContract<
  typeof emdManagementInputSchema,
  typeof emdManagementOutputSchema
> = {
  agentId: '4.2',
  description: 'Issue Electronic Miscellaneous Documents (EMD-A / EMD-S) for ancillary services.',
  inputSchema: emdManagementInputSchema,
  outputSchema: emdManagementOutputSchema,
  actionType: 'mutation_irreversible',
  confidenceThreshold: 0.95,
  outputContract: ['coupon_count'],
  validate,
};
