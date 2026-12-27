/**
 * Pipeline contract for QueueManagement (Agent 3.4).
 *
 * Action type: `mutation_reversible` — classifies and routes GDS queue items
 * and generates queue-read commands. Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

const gdsSchema = z.enum(['AMADEUS', 'SABRE', 'TRAVELPORT']);

export const queueManagementInputSchema = z.object({
  entries: z.array(
    z.object({
      item_id: z.string().min(1),
      record_locator: z.string().min(1),
      gds: gdsSchema,
      queue_number: z.number().int().nonnegative(),
      queue_category: z.number().int().nonnegative().optional(),
      entry_type: z.enum([
        'TTL_DEADLINE',
        'SCHEDULE_CHANGE',
        'WAITLIST_CLEAR',
        'INVOLUNTARY_REBOOK',
        'GENERAL',
        'TICKET_REMINDER',
      ]),
      placed_at: z.string().min(1),
      deadline: z.string().optional(),
      remark: z.string().optional(),
      passenger_count: z.number().int().positive().optional(),
      segment_count: z.number().int().positive().optional(),
    }),
  ),
  current_time: z.string().optional(),
  gds: gdsSchema.optional(),
  queue_number: z.number().int().nonnegative().optional(),
  travelport_host: z.enum(['APOLLO', 'GALILEO', 'WORLDSPAN']).optional(),
});

export const queueManagementOutputSchema = z.object({
  results: z.array(
    z.object({
      item_id: z.string(),
      record_locator: z.string(),
      priority: z.enum(['urgent', 'high', 'normal', 'low']),
      status: z.enum(['pending', 'processing', 'processed', 'failed', 'skipped']),
      action: z.enum([
        'ROUTE_TO_TICKETING',
        'ROUTE_TO_REISSUE',
        'ROUTE_TO_SCHEDULE_CHANGE',
        'ROUTE_TO_WAITLIST',
        'ROUTE_TO_MANUAL_REVIEW',
        'AUTO_PROCESS',
      ]),
      reason: z.string(),
      target_agent: z.string().optional(),
    }),
  ),
  commands: z
    .array(
      z.object({
        gds: gdsSchema,
        command: z.string(),
        description: z.string(),
      }),
    )
    .optional(),
  summary: z.object({
    total: z.number().int().nonnegative(),
    urgent: z.number().int().nonnegative(),
    high: z.number().int().nonnegative(),
    normal: z.number().int().nonnegative(),
    low: z.number().int().nonnegative(),
  }),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const queueManagementContract: AgentContract<
  typeof queueManagementInputSchema,
  typeof queueManagementOutputSchema
> = {
  agentId: '3.4',
  description: 'Prioritize, route, and generate GDS queue commands for pending PNRs.',
  inputSchema: queueManagementInputSchema,
  outputSchema: queueManagementOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: ['summary'],
  validate,
};
