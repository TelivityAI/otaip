/**
 * Pipeline contract for FeedbackComplaint (Agent 6.5).
 *
 * Action type: `mutation_reversible` — manages complaint cases, calculates
 * regulatory compensation, and generates DOT records. Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

const complaintTypeSchema = z.enum([
  'DELAY',
  'CANCELLATION',
  'DOWNGRADE',
  'DENIED_BOARDING',
  'BAGGAGE',
  'SERVICE_QUALITY',
  'REFUND_DISPUTE',
  'ACCESSIBILITY',
  'OTHER',
]);
const complaintStatusSchema = z.enum([
  'SUBMITTED',
  'UNDER_REVIEW',
  'COMPENSATION_OFFERED',
  'RESOLVED',
  'ESCALATED',
  'CLOSED',
]);

export const feedbackComplaintInputSchema = z.object({
  operation: z.enum([
    'submitComplaint',
    'updateStatus',
    'getCase',
    'listCases',
    'calculateCompensation',
    'generateDOTRecord',
  ]),
  complaintType: complaintTypeSchema.optional(),
  passengerName: z.string().optional(),
  bookingReference: z.string().optional(),
  airline: z.string().optional(),
  flightNumber: z.string().optional(),
  flightDate: z.string().optional(),
  description: z.string().optional(),
  caseId: z.string().optional(),
  newStatus: complaintStatusSchema.optional(),
  regulation: z.enum(['EU261', 'US_DOT', 'NONE']).optional(),
  distanceKm: z.number().optional(),
  delayMinutes: z.number().optional(),
  delayHours: z.number().optional(),
  alternativeOffered: z.boolean().optional(),
  alternativeArrivalDelayHours: z.number().optional(),
  farePaid: z.string().optional(),
  fareAmount: z.string().optional(),
  currency: z.string().optional(),
  cabinClass: z.enum(['ECONOMY', 'PREMIUM_ECONOMY', 'BUSINESS', 'FIRST']).optional(),
  isDomestic: z.boolean().optional(),
  filterStatus: complaintStatusSchema.optional(),
  filterType: complaintTypeSchema.optional(),
  currentDate: z.string().optional(),
});

export const feedbackComplaintOutputSchema = z.object({
  complaintCase: z.record(z.string(), z.unknown()).optional(),
  cases: z.array(z.record(z.string(), z.unknown())).optional(),
  compensation: z.record(z.string(), z.unknown()).optional(),
  dotRecord: z.record(z.string(), z.unknown()).optional(),
  errorMessage: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const feedbackComplaintContract: AgentContract<
  typeof feedbackComplaintInputSchema,
  typeof feedbackComplaintOutputSchema
> = {
  agentId: '6.5',
  description: 'Manage passenger complaints, EU261/US DOT compensation claims, and DOT records.',
  inputSchema: feedbackComplaintInputSchema,
  outputSchema: feedbackComplaintOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: [],
  validate,
};
