/**
 * Pipeline contract for ActivitySearchAgent (Agent 20.8).
 *
 * Action type: `query` — searches destination activities and experiences.
 * Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const activitySearchInputSchema = z.object({
  destination: z.string().min(1),
  dateFrom: z.string().min(1),
  dateTo: z.string().min(1),
  adults: z.number().int().positive().optional(),
  childrenAges: z.array(z.number().int().nonnegative()).optional(),
  category: z.string().optional(),
});

export const activitySearchOutputSchema = z.object({
  offers: z.array(
    z.object({
      activityCode: z.string(),
      name: z.string(),
      fromPrice: z.string(),
      currency: z.string(),
      supplierId: z.string().optional(),
    }),
  ),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const activitySearchContract: AgentContract<
  typeof activitySearchInputSchema,
  typeof activitySearchOutputSchema
> = {
  agentId: '20.8',
  description: 'Search destination activities and experiences by date and guest count.',
  inputSchema: activitySearchInputSchema,
  outputSchema: activitySearchOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['offers'],
  validate,
};
