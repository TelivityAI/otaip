/**
 * Pipeline contract for ADMACMProcessing (Agent 6.3).
 *
 * Action type: `mutation_irreversible` — records, disputes, accepts, or
 * applies Agency Debit/Credit Memos. Confidence floor 0.95.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const admAcmProcessingInputSchema = z.object({
  operation: z.enum([
    'receiveADM',
    'receiveACM',
    'assessADM',
    'disputeADM',
    'acceptADM',
    'escalateADM',
    'applyACM',
    'getADM',
    'getPendingWithDeadlines',
  ]),
  ticketNumber: z.string().optional(),
  airline: z.string().optional(),
  amount: z.string().optional(),
  currency: z.string().optional(),
  reason: z.string().optional(),
  reasonCode: z.string().optional(),
  admId: z.string().optional(),
  acmId: z.string().optional(),
  disputeGround: z
    .enum([
      'FARE_ALREADY_CORRECT',
      'WITHIN_WAIVER_WINDOW',
      'DUPLICATE_ADM',
      'AMOUNT_INCORRECT',
      'OUTSIDE_AIRLINE_POLICY',
      'TICKET_REISSUED',
    ])
    .optional(),
  evidence: z.string().optional(),
  currentDate: z.string().optional(),
});

export const admAcmProcessingOutputSchema = z.object({
  adm: z.record(z.string(), z.unknown()).optional(),
  acm: z.record(z.string(), z.unknown()).optional(),
  assessment: z.record(z.string(), z.unknown()).optional(),
  disputeResult: z.record(z.string(), z.unknown()).optional(),
  pendingDeadlines: z.array(z.record(z.string(), z.unknown())).optional(),
  errorCode: z.string().optional(),
  errorMessage: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const admAcmProcessingContract: AgentContract<
  typeof admAcmProcessingInputSchema,
  typeof admAcmProcessingOutputSchema
> = {
  agentId: '6.3',
  description: 'Receive, assess, dispute, accept, and apply Agency Debit and Credit Memos.',
  inputSchema: admAcmProcessingInputSchema,
  outputSchema: admAcmProcessingOutputSchema,
  actionType: 'mutation_irreversible',
  confidenceThreshold: 0.95,
  outputContract: [],
  validate,
};
