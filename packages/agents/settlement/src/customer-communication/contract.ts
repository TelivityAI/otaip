/**
 * Pipeline contract for CustomerCommunication (Agent 6.4).
 *
 * Action type: `mutation_reversible` — renders multi-channel customer
 * notification payloads. Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

const notificationTypeSchema = z.enum([
  'FLIGHT_CANCELLED',
  'FLIGHT_DELAYED',
  'GATE_CHANGE',
  'REBOOKING_CONFIRMED',
  'REFUND_PROCESSED',
  'SCHEDULE_CHANGE',
  'WAITLIST_CLEARED',
  'ADM_RECEIVED',
]);
const channelSchema = z.enum(['EMAIL_HTML', 'EMAIL_TEXT', 'SMS', 'WHATSAPP']);

export const customerCommunicationInputSchema = z.object({
  operation: z.enum(['generateNotification', 'generateBatch', 'getTemplate']),
  notificationType: notificationTypeSchema.optional(),
  channel: channelSchema.optional(),
  variables: z.record(z.string(), z.string().optional()).optional(),
  batchRequests: z
    .array(
      z.object({
        notificationType: notificationTypeSchema,
        channel: channelSchema,
        variables: z.record(z.string(), z.string().optional()),
      }),
    )
    .optional(),
});

export const customerCommunicationOutputSchema = z.object({
  notification: z.record(z.string(), z.unknown()).optional(),
  notifications: z.array(z.record(z.string(), z.unknown())).optional(),
  template: z.record(z.string(), z.unknown()).optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const customerCommunicationContract: AgentContract<
  typeof customerCommunicationInputSchema,
  typeof customerCommunicationOutputSchema
> = {
  agentId: '6.4',
  description: 'Generate multi-channel customer notifications for disruptions, refunds, and schedule changes.',
  inputSchema: customerCommunicationInputSchema,
  outputSchema: customerCommunicationOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: [],
  validate,
};
