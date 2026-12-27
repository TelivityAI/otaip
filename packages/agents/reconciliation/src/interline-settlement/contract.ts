/**
 * Pipeline contract for InterlineSettlementAgent (Agent 7.4 — stub).
 *
 * Action type: `query` — placeholder contract pending domain input on
 * interline prorate methodology and IATA SIS billing rules.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const interlineSettlementInputSchema = z.record(z.string(), z.unknown());
export const interlineSettlementOutputSchema = z.record(z.string(), z.unknown());

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const interlineSettlementContract: AgentContract<
  typeof interlineSettlementInputSchema,
  typeof interlineSettlementOutputSchema
> = {
  agentId: '7.4',
  description: 'Interline prorate settlement and SIS billing (stub pending domain input).',
  inputSchema: interlineSettlementInputSchema,
  outputSchema: interlineSettlementOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: [],
  validate,
};
