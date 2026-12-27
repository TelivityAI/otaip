/**
 * Pipeline contract for ApiAbstraction (Agent 3.5).
 *
 * Action type: `mutation_reversible` — executes provider HTTP requests with
 * circuit breaker, timeout, and error normalization. Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const apiAbstractionInputSchema = z.object({
  request: z.object({
    provider_id: z.string().min(1),
    method: z.enum(['GET', 'POST', 'PUT', 'DELETE', 'PATCH']),
    path: z.string().min(1),
    headers: z.record(z.string(), z.string()).optional(),
    body: z.unknown().optional(),
  }),
  max_retries: z.number().int().nonnegative().optional(),
  timeout_ms: z.number().int().positive().optional(),
  force: z.boolean().optional(),
});

export const apiAbstractionOutputSchema = z.object({
  response: z
    .object({
      status: z.number().int(),
      headers: z.record(z.string(), z.string()),
      body: z.unknown(),
      provider_id: z.string(),
      duration_ms: z.number(),
      retries: z.number().int(),
    })
    .nullable(),
  error: z
    .object({
      category: z.enum([
        'NETWORK_ERROR',
        'TIMEOUT',
        'RATE_LIMITED',
        'CIRCUIT_OPEN',
        'AUTH_FAILURE',
        'VALIDATION_ERROR',
        'NOT_FOUND',
        'CONFLICT',
        'SERVER_ERROR',
        'EDIFACT_ERROR',
        'SOAP_FAULT',
        'NDC_ERROR',
        'UNKNOWN',
      ]),
      original_code: z.string(),
      message: z.string(),
      provider_id: z.string(),
      retryable: z.boolean(),
      details: z.unknown().optional(),
    })
    .nullable(),
  circuit_breaker: z.object({
    state: z.enum(['closed', 'open', 'half-open']),
    failure_count: z.number().int(),
    threshold: z.number().int(),
    last_failure_at: z.string().nullable(),
    reset_at: z.string().nullable(),
  }),
  rate_limit: z.object({
    provider_id: z.string(),
    request_count: z.number().int(),
    max_requests: z.number().int(),
    window_start: z.string(),
    exceeded: z.boolean(),
  }),
  success: z.boolean(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const apiAbstractionContract: AgentContract<
  typeof apiAbstractionInputSchema,
  typeof apiAbstractionOutputSchema
> = {
  agentId: '3.5',
  description: 'Execute normalized provider API calls with circuit breaker and rate limiting.',
  inputSchema: apiAbstractionInputSchema,
  outputSchema: apiAbstractionOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: ['success'],
  validate,
};
