/**
 * Pipeline contract for CorporatePolicyValidationAgent (Agent 2.5).
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

const cabinRankSchema = z.enum(['Y', 'W', 'C', 'F']);

export const corporatePolicyValidationInputSchema = z.object({
  offer: z.object({
    offerId: z.string().min(1),
    cabin: cabinRankSchema,
    fareAmount: z.string().min(1),
    currency: z.string().length(3),
    carrier: z.string().min(2).max(3),
    fareBasis: z.string().min(1),
    advanceBookingDays: z.number().int().nonnegative(),
    segments: z.array(
      z.object({
        origin: z.string().length(3),
        destination: z.string().length(3),
        durationMinutes: z.number().positive(),
      }),
    ),
  }),
  policy: z.object({
    corporateId: z.string().min(1),
    cabinRules: z.object({
      domestic: cabinRankSchema,
      international: cabinRankSchema,
      longHaulThresholdMinutes: z.number().positive(),
      longHaul: cabinRankSchema,
    }),
    fareRules: z.object({
      maxFareAmount: z.string().optional(),
      preferredCarriers: z.array(z.string()).optional(),
      blockedCarriers: z.array(z.string()).optional(),
    }),
    bookingRules: z.object({
      minAdvanceDays: z.number().int().nonnegative().optional(),
      minAdvanceDaysHard: z.number().int().nonnegative().optional(),
    }),
    bypassCodes: z.array(z.string()).optional(),
  }),
  bypassCode: z.string().optional(),
});

export const corporatePolicyValidationOutputSchema = z.object({
  result: z.enum(['APPROVED', 'SOFT_VIOLATION', 'HARD_VIOLATION']),
  violations: z.array(
    z.object({
      rule: z.enum(['CABIN_CLASS', 'FARE_CEILING', 'BLOCKED_CARRIER', 'ADVANCE_BOOKING']),
      severity: z.enum(['SOFT', 'HARD']),
      detail: z.string(),
      policyValue: z.string(),
      actualValue: z.string(),
    }),
  ),
  bypassApplied: z.boolean(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof corporatePolicyValidationOutputSchema>,
): Promise<SemanticValidationResult> {
  if (output.result === 'HARD_VIOLATION' && !output.violations.some((v) => v.severity === 'HARD')) {
    return {
      ok: false,
      issues: [
        {
          code: 'MISSING_HARD_VIOLATION_DETAIL',
          path: ['violations'],
          message: 'HARD_VIOLATION result must include at least one HARD violation entry.',
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const corporatePolicyValidationContract: AgentContract<
  typeof corporatePolicyValidationInputSchema,
  typeof corporatePolicyValidationOutputSchema
> = {
  agentId: '2.5',
  description: 'Validate travel offers against corporate cabin, fare ceiling, carrier, and advance-booking policies.',
  inputSchema: corporatePolicyValidationInputSchema,
  outputSchema: corporatePolicyValidationOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['result'],
  validate,
  validateOutput,
};
