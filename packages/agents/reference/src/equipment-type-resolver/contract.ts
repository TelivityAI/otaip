/**
 * Pipeline contract for EquipmentTypeResolverAgent (Agent 0.5).
 *
 * Reference data source — confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const equipmentTypeInputSchema = z.object({
  operation: z.enum(['resolve', 'getSeatingConfig', 'isWidebody', 'getSimilarTypes']),
  code: z.string().min(2).max(6),
  cabin: z.enum(['F', 'C', 'W', 'Y']).optional(),
});

export const equipmentTypeOutputSchema = z.object({
  equipment: z
    .object({
      iataCode: z.string(),
      icaoCode: z.string(),
      manufacturer: z.string(),
      family: z.string(),
      bodyType: z.enum(['narrow', 'wide', 'regional_jet', 'turboprop']),
      typicalSeats: z.object({
        F: z.number().optional(),
        C: z.number().optional(),
        W: z.number().optional(),
        Y: z.number(),
        total: z.number(),
      }),
      rangeKm: z.number().nonnegative(),
      maxPaxCapacity: z.number().nonnegative(),
    })
    .optional(),
  seatCount: z.number().int().nonnegative().optional(),
  isWidebody: z.boolean().optional(),
  similarTypes: z.array(z.string()).optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

async function validateOutput(
  output: z.output<typeof equipmentTypeOutputSchema>,
): Promise<SemanticValidationResult> {
  if (output.equipment && output.equipment.typicalSeats.total > output.equipment.maxPaxCapacity) {
    return {
      ok: false,
      issues: [
        {
          code: 'SEAT_CAPACITY_EXCEEDED',
          path: ['equipment', 'typicalSeats', 'total'],
          message: 'typicalSeats.total exceeds maxPaxCapacity.',
          severity: 'error',
        },
      ],
    };
  }
  return { ok: true, warnings: [] };
}

export const equipmentTypeResolverContract: AgentContract<
  typeof equipmentTypeInputSchema,
  typeof equipmentTypeOutputSchema
> = {
  agentId: '0.5',
  description: 'Resolve IATA aircraft equipment codes, seating configurations, and body types.',
  inputSchema: equipmentTypeInputSchema,
  outputSchema: equipmentTypeOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.9,
  outputContract: [],
  validate,
  validateOutput,
};
