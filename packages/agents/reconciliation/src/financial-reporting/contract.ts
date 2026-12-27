/**
 * Pipeline contract for FinancialReporting (Agent 7.5).
 *
 * Action type: `query` — aggregates travel financial records into summary reports.
 * Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const financialReportingInputSchema = z.object({
  request: z.object({
    type: z.enum([
      'REVENUE_BY_ROUTE',
      'REVENUE_BY_AGENT',
      'REVENUE_BY_CORPORATE_CLIENT',
      'MARGIN_ANALYSIS',
      'COST_TRACKING',
      'COMMISSION_SUMMARY',
      'SPEND_BY_SUPPLIER',
      'UNUSED_TICKETS_VALUE',
      'SETTLEMENT_SUMMARY',
    ]),
    period: z.object({ from: z.string(), to: z.string() }),
    filters: z.record(z.string(), z.unknown()).optional(),
    groupBy: z.array(z.string()).optional(),
    records: z.array(z.record(z.string(), z.unknown())),
    currency: z.string().length(3).optional(),
  }),
});

export const financialReportingOutputSchema = z.object({
  report: z.record(z.string(), z.unknown()),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const financialReportingContract: AgentContract<
  typeof financialReportingInputSchema,
  typeof financialReportingOutputSchema
> = {
  agentId: '7.5',
  description: 'Generate financial margin, revenue, commission, and settlement summary reports.',
  inputSchema: financialReportingInputSchema,
  outputSchema: financialReportingOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['report'],
  validate,
};
