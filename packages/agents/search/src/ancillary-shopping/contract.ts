/**
 * Pipeline contract for AncillaryShoppingAgent (Agent 1.5).
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

const ancillaryCategorySchema = z.enum([
  'BAGGAGE',
  'SEAT',
  'MEAL',
  'LOUNGE',
  'WIFI',
  'PRIORITY',
  'OTHER',
]);

export const ancillaryShoppingInputSchema = z.object({
  segments: z
    .array(
      z.object({
        origin: z.string().length(3),
        destination: z.string().length(3),
        flightNumber: z.string().min(1),
        departureDate: z.string().min(1),
        carrier: z.string().min(2).max(3),
      }),
    )
    .min(1),
  passengers: z
    .array(
      z.object({
        type: z.enum(['ADT', 'CHD', 'INF']),
        passengerRef: z.string().min(1),
      }),
    )
    .min(1),
  pnrRef: z.string().optional(),
  requestedCategories: z.array(ancillaryCategorySchema).optional(),
});

export const ancillaryShoppingOutputSchema = z.object({
  ancillaries: z.array(
    z.object({
      ancillaryId: z.string().min(1),
      category: ancillaryCategorySchema,
      rfic: z.enum(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I']),
      rfisc: z.string().optional(),
      description: z.string(),
      segmentRefs: z.array(z.string()),
      passengerRefs: z.array(z.string()),
      price: z.object({
        amount: z.string(),
        currency: z.string().length(3),
        perPassenger: z.boolean(),
        perSegment: z.boolean(),
      }),
      conditions: z.string(),
      available: z.boolean(),
    }),
  ),
  notSupportedByAdapter: z.boolean(),
  currency: z.string().length(3),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof ancillaryShoppingOutputSchema>,
): Promise<SemanticValidationResult> {
  for (let i = 0; i < output.ancillaries.length; i += 1) {
    const offer = output.ancillaries[i];
    if (!offer) continue;
    const amount = Number(offer.price.amount);
    if (!Number.isFinite(amount) || amount < 0) {
      return {
        ok: false,
        issues: [
          {
            code: 'INVALID_ANCILLARY_PRICE',
            path: ['ancillaries', i, 'price', 'amount'],
            message: `Ancillary ${offer.ancillaryId} has non-finite or negative price "${offer.price.amount}".`,
            severity: 'error',
          },
        ],
      };
    }
  }
  return { ok: true, warnings: [] };
}

export const ancillaryShoppingContract: AgentContract<
  typeof ancillaryShoppingInputSchema,
  typeof ancillaryShoppingOutputSchema
> = {
  agentId: '1.5',
  description: 'Shop airline ancillary offers (baggage, seats, meals, lounge) with RFIC codes.',
  inputSchema: ancillaryShoppingInputSchema,
  outputSchema: ancillaryShoppingOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['currency'],
  validate,
  validateOutput,
};
