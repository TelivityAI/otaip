/**
 * Pipeline contract for TransferSearchAgent (Agent 20.9).
 *
 * Action type: `query` — searches ground transfer options between airports,
 * hotels, and geo-locations. Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const transferSearchInputSchema = z.object({
  originType: z.enum(['A', 'H', 'G', 'IATA', 'ATLAS', 'GPS', 'PORT', 'STATION']),
  originCode: z.string().min(1),
  destinationType: z.enum(['A', 'H', 'G', 'IATA', 'ATLAS', 'GPS', 'PORT', 'STATION']),
  destinationCode: z.string().min(1),
  outboundDate: z.string().min(1),
  outboundTime: z.string().optional(),
  adults: z.number().int().positive().optional(),
  children: z.number().int().nonnegative().optional(),
});

export const transferSearchOutputSchema = z.object({
  offers: z.array(
    z.object({
      transferCode: z.string(),
      transferType: z.string(),
      vehicleType: z.string(),
      price: z.string(),
      currency: z.string(),
      supplierId: z.string().optional(),
    }),
  ),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const transferSearchContract: AgentContract<
  typeof transferSearchInputSchema,
  typeof transferSearchOutputSchema
> = {
  agentId: '20.9',
  description: 'Search airport, hotel, and point-to-point ground transfer offers.',
  inputSchema: transferSearchInputSchema,
  outputSchema: transferSearchOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['offers'],
  validate,
};
