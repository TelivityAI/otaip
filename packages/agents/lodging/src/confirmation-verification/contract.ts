/**
 * Pipeline contract for ConfirmationVerificationAgent (Agent 20.7).
 *
 * Action type: `query` — cross-checks CRS and PMS confirmation records for
 * discrepancies prior to guest arrival. Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const confirmationVerificationInputSchema = z.object({
  operation: z.enum(['verify', 'check_pms_sync', 'batch_verify']),
  bookingId: z.string().min(1),
  confirmation: z.record(z.string(), z.unknown()),
  crsData: z.record(z.string(), z.unknown()),
  pmsData: z.record(z.string(), z.unknown()).optional(),
  guest: z.record(z.string(), z.unknown()),
  hoursUntilCheckin: z.number().optional(),
  batchBookingIds: z.array(z.string()).optional(),
});

export const confirmationVerificationOutputSchema = z.object({
  verified: z.boolean(),
  discrepancies: z.array(z.record(z.string(), z.unknown())),
  escalationRequired: z.boolean(),
  escalationReasons: z.array(z.string()),
  verifiedAt: z.string(),
  message: z.string(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const confirmationVerificationContract: AgentContract<
  typeof confirmationVerificationInputSchema,
  typeof confirmationVerificationOutputSchema
> = {
  agentId: '20.7',
  description: 'Cross-check CRS and PMS hotel confirmations to detect mismatches before check-in.',
  inputSchema: confirmationVerificationInputSchema,
  outputSchema: confirmationVerificationOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['verified', 'escalationRequired'],
  validate,
};
