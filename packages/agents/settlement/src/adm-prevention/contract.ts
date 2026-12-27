/**
 * Pipeline contract for ADMPrevention (Agent 6.2).
 *
 * Action type: `query` — read-only pre-ticketing audit checking for ADM risks.
 * Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const admPreventionInputSchema = z.object({
  booking: z.object({
    record_locator: z.string().min(1),
    passenger_name: z.string().min(1),
    segments: z
      .array(
        z.object({
          carrier: z.string().min(2).max(3),
          flight_number: z.string().min(1),
          origin: z.string().length(3),
          destination: z.string().length(3),
          departure_date: z.string().min(1),
          status: z.string().min(1),
          booking_class: z.string().min(1),
          married_group: z.string().optional(),
        }),
      )
      .min(1),
    base_fare: z.string().min(1),
    base_fare_currency: z.string().length(3),
  }),
  fare_basis: z.string().min(1),
  booked_class: z.string().min(1),
  commission_rate: z.number().optional(),
  carrier_contracted_rate: z.number().optional(),
  endorsement: z.string().optional(),
  tour_code: z.string().optional(),
  is_net_remit: z.boolean().optional(),
  net_contracted_amount: z.string().optional(),
  ttl_deadline: z.string().optional(),
  ttl_timezone: z.string().optional(),
  ttl_source: z.enum(['BOOKING', 'FARE_QUOTE', 'CARRIER_RULE', 'UNKNOWN']).optional(),
  duplicate_check_pnrs: z.array(z.record(z.string(), z.unknown())).optional(),
  current_datetime: z.string().optional(),
  segment_history: z.array(z.record(z.string(), z.unknown())).optional(),
  gds: z.string().optional(),
  churn_cycle_threshold: z.number().int().positive().optional(),
  churn_window_hours: z.number().positive().optional(),
});

export const admPreventionOutputSchema = z.object({
  result: z.object({
    checks: z.array(
      z.object({
        check_id: z.string(),
        name: z.string(),
        severity: z.enum(['blocking', 'warning']),
        passed: z.boolean(),
        reason: z.string(),
      }),
    ),
    overall_pass: z.boolean(),
    blocking_count: z.number().int().nonnegative(),
    warning_count: z.number().int().nonnegative(),
  }),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const admPreventionContract: AgentContract<
  typeof admPreventionInputSchema,
  typeof admPreventionOutputSchema
> = {
  agentId: '6.2',
  description: 'Audit bookings for passive segments, churning, married-segment breaks, TTL, and ADM risks.',
  inputSchema: admPreventionInputSchema,
  outputSchema: admPreventionOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['result'],
  validate,
};
