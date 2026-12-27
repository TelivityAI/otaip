/**
 * Pipeline contract for CorporateAccount (Agent 8.2).
 *
 * Action type: `mutation_reversible` — manages corporate accounts, travel
 * policy definitions, and booking policy validation. Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const corporateAccountInputSchema = z.object({
  operation: z.enum([
    'get_account',
    'create_account',
    'update_account',
    'validate_booking',
    'get_policy',
    'list_accounts',
    'get_preferred_suppliers',
  ]),
  account_id: z.string().optional(),
  account_data: z.record(z.string(), z.unknown()).optional(),
  booking: z
    .object({
      segments: z.array(z.record(z.string(), z.unknown())),
      fare_amount_usd: z.string().min(1),
      airline: z.string().min(2).max(3),
    })
    .optional(),
  current_date: z.string().optional(),
});

export const corporateAccountOutputSchema = z.object({
  account: z.record(z.string(), z.unknown()).optional(),
  accounts: z.array(z.record(z.string(), z.unknown())).optional(),
  validation: z.record(z.string(), z.unknown()).optional(),
  policy: z.record(z.string(), z.unknown()).optional(),
  preferred_suppliers: z.array(z.string()).optional(),
  message: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const corporateAccountContract: AgentContract<
  typeof corporateAccountInputSchema,
  typeof corporateAccountOutputSchema
> = {
  agentId: '8.2',
  description: 'Manage corporate travel accounts, policies, negotiated fares, and booking compliance.',
  inputSchema: corporateAccountInputSchema,
  outputSchema: corporateAccountOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: [],
  validate,
};
