/**
 * Pipeline contract for TravelerProfile (Agent 8.1).
 *
 * Action type: `mutation_reversible` — manages traveler preferences, documents,
 * loyalty numbers, and SSR injection payloads. Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const travelerProfileInputSchema = z.object({
  operation: z.enum(['get', 'create', 'update', 'apply_to_pnr', 'search']),
  traveler_id: z.string().optional(),
  profile_data: z.record(z.string(), z.unknown()).optional(),
  pnr_segments: z.array(z.record(z.string(), z.unknown())).optional(),
  search_query: z.string().optional(),
  current_date: z.string().optional(),
});

export const travelerProfileOutputSchema = z.object({
  profile: z.record(z.string(), z.unknown()).optional(),
  profiles: z.array(z.record(z.string(), z.unknown())).optional(),
  ssr_injections: z.array(z.record(z.string(), z.unknown())).optional(),
  passport_expiry_warning: z.boolean().optional(),
  message: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const travelerProfileContract: AgentContract<
  typeof travelerProfileInputSchema,
  typeof travelerProfileOutputSchema
> = {
  agentId: '8.1',
  description: 'Manage traveler profiles, documents, preferences, loyalty programs, and SSR injection.',
  inputSchema: travelerProfileInputSchema,
  outputSchema: travelerProfileOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: [],
  validate,
};
