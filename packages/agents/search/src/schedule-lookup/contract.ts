/**
 * Pipeline contract for ScheduleLookupAgent (Agent 1.2).
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const scheduleLookupInputSchema = z.object({
  origin: z.string().length(3),
  destination: z.string().length(3),
  carrier: z.string().min(2).max(3).optional(),
  flight_number: z.string().min(1).optional(),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'ISO date YYYY-MM-DD'),
  include_codeshares: z.boolean().optional(),
  include_connections: z.boolean().optional(),
});

export const scheduleLookupOutputSchema = z.object({
  flights: z.array(
    z.object({
      carrier: z.string(),
      flight_number: z.string(),
      operating_carrier: z.string().optional(),
      operating_flight_number: z.string().optional(),
      origin: z.string().length(3),
      destination: z.string().length(3),
      departure_time: z.string(),
      arrival_time: z.string(),
      duration_minutes: z.number().positive(),
      aircraft: z.string().optional(),
      schedule: z.object({
        operating_days_ssim: z.string().regex(/^[01]{7}$/),
        operating_days: z.array(z.enum(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'])),
        effective_from: z.string(),
        effective_to: z.string(),
      }),
      is_codeshare: z.boolean(),
    }),
  ),
  connections: z.array(z.unknown()).nullable(),
  operates_on_date: z.boolean(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof scheduleLookupOutputSchema>,
): Promise<SemanticValidationResult> {
  if (output.operates_on_date && output.flights.length === 0) {
    return {
      ok: false,
      issues: [
        {
          code: 'EMPTY_OPERATING_SCHEDULE',
          path: ['flights'],
          message: 'operates_on_date=true requires at least one matching scheduled flight.',
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const scheduleLookupContract: AgentContract<
  typeof scheduleLookupInputSchema,
  typeof scheduleLookupOutputSchema
> = {
  agentId: '1.2',
  description: 'Look up flight schedules with SSIM operating days, codeshares, and connections.',
  inputSchema: scheduleLookupInputSchema,
  outputSchema: scheduleLookupOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['operates_on_date'],
  validate,
  validateOutput,
};
