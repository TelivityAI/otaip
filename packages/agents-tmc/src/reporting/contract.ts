/**
 * Pipeline contract for TMC Reporting (Agent 8.4).
 *
 * Action type: `query` — aggregates TMC transaction logs into analytics reports.
 * Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const reportingInputSchema = z.object({
  report_type: z.enum([
    'booking_volume',
    'revenue_summary',
    'top_routes',
    'agent_productivity',
    'policy_compliance',
    'spend_by_traveler',
    'spend_by_department',
    'spend_by_supplier',
    'unused_tickets',
  ]),
  date_from: z.string().min(1),
  date_to: z.string().min(1),
  filters: z.record(z.string(), z.unknown()).optional(),
  group_by: z.array(z.string()).optional(),
  transactions: z.array(z.record(z.string(), z.unknown())),
});

export const reportingOutputSchema = z.object({
  report_type: z.string(),
  period: z.object({ from: z.string(), to: z.string() }),
  generated_at: z.string(),
  summary: z.record(z.string(), z.union([z.string(), z.number()])),
  rows: z.array(z.record(z.string(), z.union([z.string(), z.number(), z.boolean()]))),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const reportingContract: AgentContract<
  typeof reportingInputSchema,
  typeof reportingOutputSchema
> = {
  agentId: '8.4',
  description: 'Aggregate corporate travel transactions into spend, compliance, and volume analytics.',
  inputSchema: reportingInputSchema,
  outputSchema: reportingOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['report_type', 'summary'],
  validate,
};
