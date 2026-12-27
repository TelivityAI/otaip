/**
 * Pipeline contract for LoyaltyMileage (Agent 6.6).
 *
 * Action type: `query` — read-only mileage accrual, redemption eligibility,
 * tier benefits, and status-match evaluation. Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

const loyaltyStatusSchema = z.enum(['MEMBER', 'SILVER', 'GOLD', 'PLATINUM', 'LIFETIME_GOLD']);

export const loyaltyMileageInputSchema = z.object({
  operation: z.enum([
    'calculateAccrual',
    'checkRedemptionEligibility',
    'getStatusBenefits',
    'matchStatus',
  ]),
  operatingCarrier: z.string().optional(),
  creditingCarrier: z.string().optional(),
  bookingClass: z.string().optional(),
  distanceMiles: z.number().optional(),
  loyaltyStatus: loyaltyStatusSchema.optional(),
  distanceKm: z.number().optional(),
  redemptionCabin: z.enum(['Y', 'C', 'F']).optional(),
  isPartnerRedemption: z.boolean().optional(),
  currentBalance: z.number().optional(),
  airline: z.string().optional(),
  status: loyaltyStatusSchema.optional(),
  sourceAirline: z.string().optional(),
  sourceStatus: loyaltyStatusSchema.optional(),
  targetAirline: z.string().optional(),
});

export const loyaltyMileageOutputSchema = z.object({
  accrual: z.record(z.string(), z.unknown()).optional(),
  redemption: z.record(z.string(), z.unknown()).optional(),
  statusBenefits: z.record(z.string(), z.unknown()).optional(),
  statusMatch: z.record(z.string(), z.unknown()).optional(),
  errorMessage: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const loyaltyMileageContract: AgentContract<
  typeof loyaltyMileageInputSchema,
  typeof loyaltyMileageOutputSchema
> = {
  agentId: '6.6',
  description: 'Calculate mileage accrual, redemption eligibility, tier benefits, and status matching.',
  inputSchema: loyaltyMileageInputSchema,
  outputSchema: loyaltyMileageOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: [],
  validate,
};
