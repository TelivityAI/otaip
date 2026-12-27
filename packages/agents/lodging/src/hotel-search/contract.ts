/**
 * Pipeline contract for HotelSearchAgent (Agent 20.1).
 *
 * Action type: `query` — multi-source hotel availability search. Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const hotelSearchInputSchema = z.object({
  destination: z.string().min(1),
  checkIn: z.string().min(1),
  checkOut: z.string().min(1),
  rooms: z.number().int().positive(),
  adults: z.number().int().positive(),
  children: z.number().int().nonnegative().optional(),
  starRating: z.number().optional(),
  maxRatePerNight: z.string().optional(),
  currency: z.string().length(3).optional(),
  rateType: z.string().optional(),
  chainPreference: z.string().optional(),
  timeoutMs: z.number().int().positive().optional(),
  adapterIds: z.array(z.string()).optional(),
});

export const hotelSearchOutputSchema = z.object({
  properties: z.array(z.record(z.string(), z.unknown())),
  totalResults: z.number().int().nonnegative(),
  adapterResults: z.array(z.record(z.string(), z.unknown())),
  partialResults: z.boolean(),
  searchId: z.string(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const hotelSearchContract: AgentContract<
  typeof hotelSearchInputSchema,
  typeof hotelSearchOutputSchema
> = {
  agentId: '20.1',
  description: 'Search hotel availability across connected GDS, direct API, and channel manager sources.',
  inputSchema: hotelSearchInputSchema,
  outputSchema: hotelSearchOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['totalResults', 'partialResults', 'searchId'],
  validate,
};
