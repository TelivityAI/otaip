/**
 * Pipeline contract for CommissionManagement (Agent 7.3).
 *
 * Action type: `mutation_reversible` — registers commission agreements,
 * validates claimed rates, and computes incentives. Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const commissionManagementInputSchema = z.object({
  operation: z.enum([
    'registerAgreement',
    'getRate',
    'validateCommission',
    'calculateIncentive',
    'listAgreements',
  ]),
  agreement: z.record(z.string(), z.unknown()).optional(),
  airline: z.string().optional(),
  fareBasis: z.string().optional(),
  agentId: z.string().optional(),
  ticketDate: z.string().optional(),
  ticketNumber: z.string().optional(),
  claimedCommission: z.string().optional(),
  fareAmount: z.string().optional(),
  period: z.object({ from: z.string(), to: z.string() }).optional(),
  tickets: z
    .array(z.object({ fareAmount: z.string(), ticketDate: z.string() }))
    .optional(),
  filter: z.record(z.string(), z.unknown()).optional(),
});

export const commissionManagementOutputSchema = z.object({
  agreement: z.record(z.string(), z.unknown()).optional(),
  agreements: z.array(z.record(z.string(), z.unknown())).optional(),
  rate: z.record(z.string(), z.unknown()).optional(),
  validation: z.record(z.string(), z.unknown()).optional(),
  incentive: z.record(z.string(), z.unknown()).optional(),
  message: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const commissionManagementContract: AgentContract<
  typeof commissionManagementInputSchema,
  typeof commissionManagementOutputSchema
> = {
  agentId: '7.3',
  description: 'Manage airline commission agreements, rate validation, and backend incentives.',
  inputSchema: commissionManagementInputSchema,
  outputSchema: commissionManagementOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: [],
  validate,
};
