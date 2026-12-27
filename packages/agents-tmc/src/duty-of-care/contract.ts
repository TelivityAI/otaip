/**
 * Pipeline contract for DutyOfCare (Agent 8.5).
 *
 * Action type: `mutation_reversible` — locates travelers, assesses destination
 * risk, and updates traveler accountability status. Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const dutyOfCareInputSchema = z.object({
  operation: z.enum([
    'locate_travelers',
    'get_traveler_itinerary',
    'assess_destination_risk',
    'mark_accounted_for',
  ]),
  airport_code: z.string().optional(),
  country_code: z.string().optional(),
  date: z.string().optional(),
  window_hours: z.number().optional(),
  corporate_id: z.string().optional(),
  traveler_id: z.string().optional(),
  destination_country: z.string().optional(),
  incident_id: z.string().optional(),
  current_datetime: z.string().optional(),
});

export const dutyOfCareOutputSchema = z.object({
  travelers: z.array(z.record(z.string(), z.unknown())).optional(),
  itinerary: z.record(z.string(), z.unknown()).optional(),
  risk: z.record(z.string(), z.unknown()).optional(),
  accounted_for: z.boolean().optional(),
  message: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const dutyOfCareContract: AgentContract<
  typeof dutyOfCareInputSchema,
  typeof dutyOfCareOutputSchema
> = {
  agentId: '8.5',
  description: 'Locate travelers in transit, assess destination risk, and track incident accountability.',
  inputSchema: dutyOfCareInputSchema,
  outputSchema: dutyOfCareOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: [],
  validate,
};
