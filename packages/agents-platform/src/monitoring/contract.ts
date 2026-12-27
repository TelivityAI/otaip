/**
 * Pipeline contract for MonitoringAgent (Agent 9.3).
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const monitoringInputSchema = z.object({
  operation: z.enum([
    'record_metric',
    'get_health',
    'list_alerts',
    'acknowledge_alert',
    'get_sla_report',
  ]),
  agent_id: z.string().optional(),
  metric_type: z.enum(['latency_ms', 'error', 'success', 'timeout']).optional(),
  value: z.number().optional(),
  timestamp: z.string().optional(),
  alert_id: z.string().optional(),
  date_from: z.string().optional(),
  date_to: z.string().optional(),
  agent_ids: z.array(z.string()).optional(),
  current_datetime: z.string().optional(),
});

export const monitoringOutputSchema = z.object({
  health: z.array(z.record(z.string(), z.unknown())).optional(),
  alerts: z.array(z.record(z.string(), z.unknown())).optional(),
  sla_report: z.array(z.record(z.string(), z.unknown())).optional(),
  message: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const monitoringContract: AgentContract<
  typeof monitoringInputSchema,
  typeof monitoringOutputSchema
> = {
  agentId: '9.3',
  description: 'Track agent health, latency percentiles, alerts, and SLA compliance metrics.',
  inputSchema: monitoringInputSchema,
  outputSchema: monitoringOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: [],
  validate,
};
