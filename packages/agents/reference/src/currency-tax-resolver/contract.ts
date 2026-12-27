/**
 * Pipeline contract for CurrencyTaxResolverAgent (Agent 0.6).
 *
 * Reference data source — confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const currencyTaxResolverInputSchema = z.object({
  code: z.string().min(2).max(16),
  code_type: z.enum(['currency', 'tax', 'auto']).optional(),
  country: z.string().length(2).optional(),
});

export const currencyTaxResolverOutputSchema = z.object({
  currency: z
    .object({
      code: z.string().length(3),
      numeric_code: z.string(),
      name: z.string(),
      symbol: z.string().nullable(),
      minor_units: z.number().int().min(0).max(4),
      countries: z.array(z.string()),
      is_active: z.boolean(),
    })
    .nullable(),
  tax: z
    .object({
      code: z.string(),
      name: z.string(),
      description: z.string(),
      category: z.enum([
        'carrier_surcharge',
        'government_tax',
        'airport_fee',
        'security_fee',
        'immigration',
        'customs',
        'other',
      ]),
      country_code: z.string().nullable(),
      country_name: z.string().nullable(),
      applies_to: z.enum(['departure', 'arrival', 'transit', 'ticketing', 'both']).nullable(),
      is_percentage: z.boolean(),
      note: z.string().nullable(),
    })
    .nullable(),
  match_confidence: z.number().min(0).max(1),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof currencyTaxResolverOutputSchema>,
): Promise<SemanticValidationResult> {
  if ((output.currency !== null || output.tax !== null) && output.match_confidence <= 0) {
    return {
      ok: false,
      issues: [
        {
          code: 'INVALID_CONFIDENCE',
          path: ['match_confidence'],
          message: 'Resolved currency or tax record must report positive match_confidence.',
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const currencyTaxResolverContract: AgentContract<
  typeof currencyTaxResolverInputSchema,
  typeof currencyTaxResolverOutputSchema
> = {
  agentId: '0.6',
  description: 'Resolve ISO 4217 currency codes and IATA airline tax and surcharge codes.',
  inputSchema: currencyTaxResolverInputSchema,
  outputSchema: currencyTaxResolverOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.9,
  outputContract: ['match_confidence'],
  validate,
  validateOutput,
};
