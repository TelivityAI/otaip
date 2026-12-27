/**
 * Pipeline contract for ConnectionBuilderAgent (Agent 1.3).
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const connectionBuilderInputSchema = z.object({
  arriving_segment: z.record(z.string(), z.unknown()),
  departing_segment: z.record(z.string(), z.unknown()),
  connection_airport: z.string().length(3),
  has_checked_bags: z.boolean().optional(),
  is_interline: z.boolean().optional(),
});

export const connectionBuilderOutputSchema = z.object({
  validation: z.object({
    valid: z.boolean(),
    available_minutes: z.number(),
    required_mct_minutes: z.number().nullable(),
    buffer_minutes: z.number().nullable(),
    applied_rule: z.string(),
    connection_type: z.enum(['domestic', 'international', 'mixed']),
  }),
  quality: z.object({
    score: z.number().min(0).max(1),
    factors: z.array(
      z.object({
        name: z.string(),
        score: z.number().min(0).max(1),
        description: z.string(),
      }),
    ),
  }),
  interline: z
    .object({
      interline_allowed: z.boolean(),
      same_alliance: z.boolean(),
      alliance: z.string().optional(),
    })
    .nullable(),
  warnings: z.array(z.string()),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof connectionBuilderOutputSchema>,
): Promise<SemanticValidationResult> {
  // Fail-closed: unresolved MCT (null) must never mark a connection valid.
  if (output.validation.required_mct_minutes === null && output.validation.valid) {
    return {
      ok: false,
      issues: [
        {
          code: 'MCT_FAIL_CLOSED_VIOLATION',
          path: ['validation', 'valid'],
          message: 'Connections with unresolved MCT (null) must not be marked valid.',
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const connectionBuilderContract: AgentContract<
  typeof connectionBuilderInputSchema,
  typeof connectionBuilderOutputSchema
> = {
  agentId: '1.3',
  description: 'Validate flight connections against MCT rules and interline agreements.',
  inputSchema: connectionBuilderInputSchema,
  outputSchema: connectionBuilderOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['validation'],
  validate,
  validateOutput,
};
