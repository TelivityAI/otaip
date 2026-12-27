/**
 * Pipeline contract for RevenueAccounting (Agent 7.6).
 *
 * Action type: `mutation_irreversible` — records coupon lifts, recognizes
 * earned revenue, and posts void/refund ledger adjustments. Confidence floor 0.95.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const revenueAccountingInputSchema = z.object({
  operation: z.enum([
    'recordLift',
    'recognizeRevenue',
    'getUpliftReport',
    'getDeferredRevenue',
    'recordVoid',
    'recordRefund',
  ]),
  coupon: z.record(z.string(), z.unknown()).optional(),
  flightRef: z.string().optional(),
  period: z.object({ from: z.string(), to: z.string() }).optional(),
  ticketNumber: z.string().optional(),
  refundAmount: z.string().optional(),
  currentDate: z.string().optional(),
});

export const revenueAccountingOutputSchema = z.object({
  lift: z.record(z.string(), z.unknown()).optional(),
  recognition: z.record(z.string(), z.unknown()).optional(),
  uplift: z.record(z.string(), z.unknown()).optional(),
  deferred: z.record(z.string(), z.unknown()).optional(),
  message: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const revenueAccountingContract: AgentContract<
  typeof revenueAccountingInputSchema,
  typeof revenueAccountingOutputSchema
> = {
  agentId: '7.6',
  description: 'Record coupon lifts, recognize airline revenue, and report deferred revenue.',
  inputSchema: revenueAccountingInputSchema,
  outputSchema: revenueAccountingOutputSchema,
  actionType: 'mutation_irreversible',
  confidenceThreshold: 0.95,
  outputContract: [],
  validate,
};
