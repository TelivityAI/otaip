/**
 * Pipeline contract for HotelBookingAgent (Agent 20.5).
 *
 * Action type: `mutation_irreversible` — executes hotel reservations and rate
 * confirmations with financial commitment. Confidence floor 0.95.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const hotelBookingInputSchema = z.object({
  operation: z.enum(['book', 'verify_rate', 'get_booking']),
  bookingRequest: z
    .object({
      canonicalPropertyId: z.string().min(1),
      rateId: z.string().min(1),
      source: z.string().min(1),
      checkIn: z.string().min(1),
      checkOut: z.string().min(1),
      rooms: z.number().int().positive(),
      guest: z.record(z.string(), z.unknown()),
      paymentModel: z.string().min(1),
      specialRequests: z.string().optional(),
    })
    .optional(),
  bookingId: z.string().optional(),
});

export const hotelBookingOutputSchema = z.object({
  success: z.boolean(),
  booking: z.record(z.string(), z.unknown()).optional(),
  error: z.string().optional(),
  rateChanged: z.boolean().optional(),
  newRate: z.record(z.string(), z.unknown()).optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const hotelBookingContract: AgentContract<
  typeof hotelBookingInputSchema,
  typeof hotelBookingOutputSchema
> = {
  agentId: '20.5',
  description: 'Verify hotel rates and execute hotel reservations with three-layer confirmation tracking.',
  inputSchema: hotelBookingInputSchema,
  outputSchema: hotelBookingOutputSchema,
  actionType: 'mutation_irreversible',
  confidenceThreshold: 0.95,
  outputContract: ['success'],
  validate,
};
