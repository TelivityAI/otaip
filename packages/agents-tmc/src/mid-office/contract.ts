/**
 * Pipeline contract for MidOffice (Agent 8.3).
 *
 * Action type: `query` — runs PNR quality checks and TTL deadline monitoring.
 * Confidence floor 0.7.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const midOfficeInputSchema = z.object({
  trigger_type: z.enum([
    'scheduled_sweep',
    'pnr_created',
    'ticket_deadline_approaching',
    'queue_pending',
    'manual_review_request',
  ]),
  pnrs: z.array(z.record(z.string(), z.unknown())),
  active_pnrs: z.array(z.record(z.string(), z.unknown())).optional(),
  current_datetime: z.string().optional(),
});

export const midOfficeOutputSchema = z.object({
  results: z.array(z.record(z.string(), z.unknown())),
  total_pnrs: z.number().int().nonnegative(),
  action_required_count: z.number().int().nonnegative(),
  urgent_count: z.number().int().nonnegative(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const midOfficeContract: AgentContract<
  typeof midOfficeInputSchema,
  typeof midOfficeOutputSchema
> = {
  agentId: '8.3',
  description: 'Perform mid-office PNR quality checks, TTL monitoring, and ADM risk sweeps.',
  inputSchema: midOfficeInputSchema,
  outputSchema: midOfficeOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['total_pnrs', 'action_required_count', 'urgent_count'],
  validate,
};
