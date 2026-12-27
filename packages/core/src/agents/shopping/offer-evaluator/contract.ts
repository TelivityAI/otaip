/**
 * Pipeline contract for OfferEvaluator (Agent 1.9).
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '../../../pipeline-validator/types.js';

export const offerEvaluatorInputSchema = z.object({
  offers: z.array(z.record(z.string(), z.unknown())).min(1),
  constraints: z.record(z.string(), z.unknown()),
  traveler_profile: z
    .enum([
      'BUSINESS_TIME_CRITICAL',
      'BUSINESS_PRICE_CONSTRAINED',
      'LEISURE',
      'CORPORATE_POLICY',
      'CUSTOM',
    ])
    .optional(),
  scoring_weights: z
    .object({
      time_buffer: z.number().min(0).max(1),
      price: z.number().min(0).max(1),
      connection_quality: z.number().min(0).max(1),
      journey_duration: z.number().min(0).max(1),
    })
    .optional(),
  chain_confidence: z.record(z.string(), z.unknown()).optional(),
  evaluation_time: z.string().optional(),
});

const offerEvaluatorSuccessSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    selected: z.object({
      offer_id: z.string().min(1),
      composite_score: z.number().min(0).max(1),
      rank: z.number().int().positive(),
      effective_confidence: z.number().min(0).max(1),
      auto_executable: z.boolean(),
      price: z.object({
        total: z.number().nonnegative(),
        currency: z.string().length(3),
      }),
      structured_explanation: z.record(z.string(), z.unknown()),
    }),
    rejected: z.array(z.record(z.string(), z.unknown())),
    evaluation_summary: z.object({
      total_offers: z.number().int().nonnegative(),
      eligible: z.number().int().nonnegative(),
      selected_offer_id: z.string().min(1),
    }),
    chain_confidence_out: z.record(z.string(), z.unknown()),
  }),
});

const offerEvaluatorFailureSchema = z.object({
  ok: z.literal(false),
  error: z.object({
    error: z.enum([
      'NO_OFFERS_PROVIDED',
      'NO_CONSTRAINTS_PROVIDED',
      'NO_ELIGIBLE_OFFERS',
      'INVALID_SCORING_WEIGHTS',
      'INVALID_CONSTRAINTS',
      'CURRENCY_NORMALIZATION_FAILED',
    ]),
    details: z.string().optional(),
  }),
});

export const offerEvaluatorOutputSchema = z.union([
  offerEvaluatorSuccessSchema,
  offerEvaluatorFailureSchema,
]);

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof offerEvaluatorOutputSchema>,
): Promise<SemanticValidationResult> {
  if (output.ok && output.data.selected.offer_id !== output.data.evaluation_summary.selected_offer_id) {
    return {
      ok: false,
      issues: [
        {
          code: 'SELECTED_OFFER_MISMATCH',
          path: ['data', 'evaluation_summary', 'selected_offer_id'],
          message: 'selected.offer_id must match evaluation_summary.selected_offer_id.',
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const offerEvaluatorContract: AgentContract<
  typeof offerEvaluatorInputSchema,
  typeof offerEvaluatorOutputSchema
> = {
  agentId: '1.9',
  description: 'Deterministically score and rank offers against traveler constraints with structured explanations.',
  inputSchema: offerEvaluatorInputSchema,
  outputSchema: offerEvaluatorOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: ['ok'],
  validate,
  validateOutput,
};
