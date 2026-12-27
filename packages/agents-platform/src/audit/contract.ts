/**
 * Pipeline contract for AuditAgent (Agent 9.4).
 *
 * Action type: `mutation_reversible` — logs audit events and flags compliance
 * issues. Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const auditInputSchema = z.object({
  operation: z.enum([
    'log_event',
    'query_audit_log',
    'flag_compliance_issue',
    'get_compliance_report',
    'redact_pii',
  ]),
  event_type: z
    .enum([
      'agent_decision',
      'data_access',
      'booking_created',
      'ticket_issued',
      'refund_processed',
      'data_exported',
    ])
    .optional(),
  agent_id: z.string().optional(),
  user_id: z.string().optional(),
  session_id: z.string().optional(),
  payload: z.record(z.string(), z.unknown()).optional(),
  pii_present: z.boolean().optional(),
  date_from: z.string().optional(),
  date_to: z.string().optional(),
  limit: z.number().int().positive().optional(),
  issue_type: z
    .enum(['gdpr_data_retention', 'pci_data_exposure', 'iata_audit_gap', 'unauthorized_access'])
    .optional(),
  description: z.string().optional(),
  severity: z.enum(['low', 'medium', 'high', 'critical']).optional(),
  affected_records: z.array(z.string()).optional(),
  event_id: z.string().optional(),
});

export const auditOutputSchema = z.object({
  entry: z.record(z.string(), z.unknown()).optional(),
  entries: z.array(z.record(z.string(), z.unknown())).optional(),
  issue: z.record(z.string(), z.unknown()).optional(),
  report: z.record(z.string(), z.unknown()).optional(),
  message: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof auditOutputSchema>,
): Promise<SemanticValidationResult> {
  if (
    output.entry &&
    typeof output.entry['payload_hash'] === 'string' &&
    !output.entry['payload_hash']
  ) {
    return {
      ok: false,
      issues: [
        {
          code: 'EMPTY_AUDIT_HASH',
          path: ['entry', 'payload_hash'],
          message: 'Audit log entries must include a non-empty payload_hash.',
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const auditContract: AgentContract<
  typeof auditInputSchema,
  typeof auditOutputSchema
> = {
  agentId: '9.4',
  description: 'Record tamper-evident audit logs, flag compliance issues, and redact PII.',
  inputSchema: auditInputSchema,
  outputSchema: auditOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: [],
  validate,
  validateOutput,
};
