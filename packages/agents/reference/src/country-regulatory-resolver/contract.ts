/**
 * Pipeline contract for CountryRegulatoryResolverAgent (Agent 0.7).
 *
 * Reference data source — confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const countryRegulatoryInputSchema = z.object({
  operation: z.enum(['getAPISRequirements', 'getVisaRequirement', 'getRestrictionLevel']),
  countryCode: z.string().length(2).optional(),
  nationalityCode: z.string().length(2).optional(),
  destinationCode: z.string().length(2).optional(),
});

export const countryRegulatoryOutputSchema = z.object({
  apis: z
    .object({
      countryCode: z.string().length(2),
      requiresAPIS: z.boolean(),
      requiredFields: z.array(z.string()),
      advanceSubmissionHours: z.number().nonnegative(),
      notes: z.string(),
    })
    .optional(),
  visa: z
    .object({
      nationality: z.string().length(2),
      destination: z.string().length(2),
      requirement: z.enum([
        'visa_free',
        'visa_on_arrival',
        'eta_required',
        'visa_required',
        'not_permitted',
      ]),
      maxStayDays: z.number().int().positive().optional(),
      notes: z.string(),
    })
    .optional(),
  restriction: z
    .object({
      countryCode: z.string().length(2),
      level: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]),
      lastUpdated: z.string(),
      summary: z.string(),
    })
    .optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof countryRegulatoryOutputSchema>,
): Promise<SemanticValidationResult> {
  if (output.apis && output.apis.requiresAPIS && output.apis.requiredFields.length === 0) {
    return {
      ok: false,
      issues: [
        {
          code: 'MISSING_APIS_FIELDS',
          path: ['apis', 'requiredFields'],
          message: 'requiresAPIS=true must list at least one required APIS field.',
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const countryRegulatoryResolverContract: AgentContract<
  typeof countryRegulatoryInputSchema,
  typeof countryRegulatoryOutputSchema
> = {
  agentId: '0.7',
  description: 'Resolve country APIS data requirements, visa policies, and travel restriction levels.',
  inputSchema: countryRegulatoryInputSchema,
  outputSchema: countryRegulatoryOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.9,
  outputContract: [],
  validate,
  validateOutput,
};
