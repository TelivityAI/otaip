/**
 * Pipeline contract for HotelModificationAgent (Agent 20.6).
 *
 * Action type: `mutation_irreversible` — classifies modifications vs
 * cancel/rebook and executes cancellations/no-show processing. Confidence floor 0.95.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const hotelModificationInputSchema = z.object({
  operation: z.enum(['modify', 'cancel', 'check_penalty', 'process_no_show']),
  bookingId: z.string().min(1),
  modifications: z.record(z.string(), z.unknown()).optional(),
  dateChange: z
    .object({
      newCheckIn: z.string().min(1),
      newCheckOut: z.string().min(1),
    })
    .optional(),
  bookedAt: z.string().optional(),
  cancellationPolicy: z.record(z.string(), z.unknown()).optional(),
  checkInDate: z.string().optional(),
  nightlyRate: z.record(z.string(), z.unknown()).optional(),
});

export const hotelModificationOutputSchema = z.object({
  success: z.boolean(),
  classification: z.enum(['free_modification', 'cancel_rebook_required', 'not_modifiable']),
  isFreeMod: z.boolean(),
  penalty: z.record(z.string(), z.unknown()).optional(),
  rebookRequired: z.boolean(),
  newBookingId: z.string().optional(),
  message: z.string(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const hotelModificationContract: AgentContract<
  typeof hotelModificationInputSchema,
  typeof hotelModificationOutputSchema
> = {
  agentId: '20.6',
  description: 'Classify hotel modifications versus cancel/rebook and evaluate cancellation penalties.',
  inputSchema: hotelModificationInputSchema,
  outputSchema: hotelModificationOutputSchema,
  actionType: 'mutation_irreversible',
  confidenceThreshold: 0.95,
  outputContract: ['success', 'classification', 'rebookRequired'],
  validate,
};
