/**
 * Pipeline contract for InvoluntaryRebook (Agent 5.3).
 *
 * Action type: `query` — evaluates IRROP triggers, ranks protection
 * candidates, and flags EU261 / US DOT entitlements without silently
 * executing rebooking. Confidence floor 0.7.
 */

import { z } from 'zod';
import {
  resolveAirlineStrict,
  type AgentContract,
  type SemanticIssue,
  type SemanticValidationResult,
  type ValidationContext,
} from '@otaip/core';

export const involuntaryRebookInputSchema = z.object({
  original_pnr: z.object({
    record_locator: z.string().min(1),
    passenger_name: z.string().min(1),
    affected_segment: z.object({
      carrier: z.string().min(2).max(3),
      flight_number: z.string().min(1),
      origin: z.string().length(3),
      destination: z.string().length(3),
      departure_date: z.string().min(1),
      departure_time: z.string().min(1),
      booking_class: z.string().min(1),
      fare_basis: z.string().min(1),
      operating_carrier: z.string().optional(),
    }),
    issuing_carrier: z.string().min(2).max(3),
    departure_country: z.string().length(2),
    arrival_country: z.string().length(2),
    is_checked_in: z.boolean(),
    is_eu_carrier: z.boolean(),
    endorsement: z.string().optional(),
  }),
  schedule_change: z.object({
    change_type: z.enum([
      'TIME_CHANGE',
      'ROUTING_CHANGE',
      'EQUIPMENT_DOWNGRADE',
      'FLIGHT_CANCELLATION',
      'MISCONNECT',
    ]),
    original_departure_time: z.string().optional(),
    new_departure_time: z.string().optional(),
    time_change_minutes: z.number().optional(),
    original_routing: z.array(z.string()).optional(),
    new_routing: z.array(z.string()).optional(),
    original_equipment: z.string().optional(),
    new_equipment: z.string().optional(),
    original_is_widebody: z.boolean().optional(),
    new_is_widebody: z.boolean().optional(),
    carrier_reason: z.string().optional(),
    misconnect_shortfall_minutes: z.number().optional(),
  }),
  available_flights: z.array(z.record(z.string(), z.unknown())).optional(),
  thresholds: z
    .object({
      time_change_minutes: z.number().optional(),
      measurement_point: z.enum(['DEPARTURE', 'ARRIVAL']).optional(),
      misconnect_minutes: z.number().optional(),
      same_carrier_window_hours: z.number().optional(),
    })
    .optional(),
  is_passenger_no_show: z.boolean().optional(),
  is_oversale_denied_boarding: z.boolean().optional(),
  eu261_inputs: z.record(z.string(), z.unknown()).optional(),
});

export const involuntaryRebookOutputSchema = z.object({
  result: z.object({
    is_involuntary: z.boolean(),
    trigger: z.string(),
    is_no_show: z.boolean(),
    protection_options: z.array(z.record(z.string(), z.unknown())),
    protection_path: z.string(),
    art8_passenger_choice_required: z.boolean(),
    art8_choices: z.array(z.string()),
    measurement_point: z.enum(['DEPARTURE', 'ARRIVAL']).optional(),
    regulatory_flags: z.array(z.record(z.string(), z.unknown())),
    original_routing_credit: z.boolean(),
    summary: z.string(),
  }),
});

async function validate(
  input: z.output<typeof involuntaryRebookInputSchema>,
  ctx: ValidationContext,
): Promise<SemanticValidationResult> {
  const issues: SemanticIssue[] = [
    ...(await resolveAirlineStrict(input.original_pnr.issuing_carrier, ctx.reference, [
      'original_pnr',
      'issuing_carrier',
    ])),
  ];
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) return { ok: false, issues };
  return { ok: true, warnings: issues };
}

export const involuntaryRebookContract: AgentContract<
  typeof involuntaryRebookInputSchema,
  typeof involuntaryRebookOutputSchema
> = {
  agentId: '5.3',
  description: 'Evaluate involuntary schedule changes, protection candidates, and EU261/US DOT entitlements.',
  inputSchema: involuntaryRebookInputSchema,
  outputSchema: involuntaryRebookOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['result'],
  validate,
};
