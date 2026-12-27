/**
 * Pipeline contract for OrchestratorAgent (Agent 9.1).
 *
 * Action type: `mutation_reversible` — coordinates multi-agent workflows.
 * Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const orchestratorInputSchema = z.object({
  workflow: z.string().min(1),
  input: z.record(z.string(), z.unknown()),
  options: z
    .object({
      stop_on_error: z.boolean().optional(),
      timeout_ms: z.number().int().positive().optional(),
    })
    .optional(),
});

export const orchestratorOutputSchema = z.object({
  workflow: z.string().min(1),
  status: z.enum(['completed', 'failed', 'partial']),
  steps: z.array(
    z.object({
      agent_id: z.string().min(1),
      status: z.enum(['completed', 'failed', 'skipped']),
      duration_ms: z.number().nonnegative(),
      output: z.record(z.string(), z.unknown()).optional(),
      error: z.string().optional(),
    }),
  ),
  total_duration_ms: z.number().nonnegative(),
  final_output: z.record(z.string(), z.unknown()).optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof orchestratorOutputSchema>,
): Promise<SemanticValidationResult> {
  if (output.status === 'completed' && output.steps.some((s) => s.status === 'failed')) {
    return {
      ok: false,
      issues: [
        {
          code: 'COMPLETED_WITH_FAILED_STEP',
          path: ['status'],
          message: 'Workflow status cannot be completed when a step failed.',
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const orchestratorContract: AgentContract<
  typeof orchestratorInputSchema,
  typeof orchestratorOutputSchema
> = {
  agentId: '9.1',
  description: 'Coordinate sequential and parallel multi-agent travel workflows.',
  inputSchema: orchestratorInputSchema,
  outputSchema: orchestratorOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: ['status'],
  validate,
  validateOutput,
};
