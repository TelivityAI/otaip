/**
 * Pipeline contract for ContentNormalizationAgent (Agent 20.3).
 *
 * Action type: `query` — normalizes room types, amenities, and photos to the
 * OTAIP lodging taxonomy. Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const contentNormalizationInputSchema = z.object({
  properties: z.array(z.record(z.string(), z.unknown())),
});

export const contentNormalizationOutputSchema = z.object({
  properties: z.array(z.record(z.string(), z.unknown())),
  stats: z.object({
    totalProperties: z.number().int().nonnegative(),
    totalRoomTypesMapped: z.number().int().nonnegative(),
    totalRoomTypesUnmapped: z.number().int().nonnegative(),
    totalAmenitiesMapped: z.number().int().nonnegative(),
    totalAmenitiesUnmapped: z.number().int().nonnegative(),
  }),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const contentNormalizationContract: AgentContract<
  typeof contentNormalizationInputSchema,
  typeof contentNormalizationOutputSchema
> = {
  agentId: '20.3',
  description: 'Normalize hotel room types, amenities, and photos into a canonical taxonomy.',
  inputSchema: contentNormalizationInputSchema,
  outputSchema: contentNormalizationOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['stats'],
  validate,
};
