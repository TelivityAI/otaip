/**
 * Pipeline contract for PaymentProcessing (Agent 3.7).
 *
 * Action type: `mutation_irreversible` — records payment instructions and
 * financial settlement records. Enforces PCI-safe token-only input checks.
 * Confidence floor 0.95.
 */

import { z } from 'zod';
import {
  isLuhnValid,
  type AgentContract,
  type SemanticIssue,
  type SemanticValidationResult,
} from '@otaip/core';

const fopTypeSchema = z.enum(['CC_TOKEN', 'BSP_CASH', 'AIRLINE_CREDIT', 'VOUCHER', 'UATP']);
const cardBrandSchema = z.enum(['VI', 'CA', 'AX', 'DC', 'TP', 'UP']);
const paymentOpSchema = z.enum([
  'validateFOP',
  'buildPaymentInstruction',
  'recordPayment',
  'getPaymentRecord',
  'buildGDSFOPString',
]);
const paymentStatusSchema = z.enum(['AUTHORISED', 'DECLINED', 'ERROR', 'SETTLED', 'REFUNDED']);
const paymentErrorCodeSchema = z.enum([
  'INVALID_FOP_TYPE',
  'RAW_CARD_DETECTED',
  'EXPIRED_CARD',
  'MISSING_REQUIRED_FIELD',
  'TRANSACTION_NOT_FOUND',
]);

const fopSchema = z.object({
  type: fopTypeSchema,
  cardToken: z.string().optional(),
  cardBrand: cardBrandSchema.optional(),
  expiryMonth: z.number().int().min(1).max(12).optional(),
  expiryYear: z.number().int().min(2000).max(2100).optional(),
  cardholderName: z.string().optional(),
  voucherCode: z.string().optional(),
  creditReference: z.string().optional(),
  uatpNumber: z.string().optional(),
});

export const paymentProcessingInputSchema = z.object({
  operation: paymentOpSchema,
  validateFOP: z
    .object({
      fop: fopSchema,
      referenceDate: z.string().optional(),
    })
    .optional(),
  buildPaymentInstruction: z
    .object({
      fop: fopSchema,
      amount: z.string().min(1),
      currency: z.string().length(3),
      referenceDate: z.string().optional(),
    })
    .optional(),
  recordPayment: z
    .object({
      instructionId: z.string().min(1),
      status: paymentStatusSchema,
      amount: z.string().min(1),
      currency: z.string().length(3),
      gatewayReference: z.string().optional(),
      notes: z.string().optional(),
    })
    .optional(),
  getPaymentRecord: z.object({ transactionId: z.string().min(1) }).optional(),
  buildGDSFOPString: z
    .object({
      fop: fopSchema,
      referenceDate: z.string().optional(),
    })
    .optional(),
});

export const paymentProcessingOutputSchema = z.object({
  operation: paymentOpSchema,
  success: z.boolean(),
  validation: z
    .object({
      valid: z.boolean(),
      errorCode: paymentErrorCodeSchema.optional(),
      errorMessage: z.string().optional(),
    })
    .optional(),
  instruction: z
    .object({
      instructionId: z.string(),
      type: fopTypeSchema,
      amount: z.string(),
      currency: z.string(),
      gdsString: z.string(),
      pciSafe: z.literal(true),
      createdAt: z.string(),
    })
    .optional(),
  record: z
    .object({
      transactionId: z.string(),
      instructionId: z.string(),
      status: paymentStatusSchema,
      amount: z.string(),
      currency: z.string(),
      recordedAt: z.string(),
      gatewayReference: z.string().optional(),
      notes: z.string().optional(),
    })
    .optional(),
  gdsString: z.string().optional(),
  errorCode: paymentErrorCodeSchema.optional(),
  errorMessage: z.string().optional(),
});

async function validate(
  input: z.output<typeof paymentProcessingInputSchema>,
): Promise<SemanticValidationResult> {
  const issues: SemanticIssue[] = [];
  const token =
    input.validateFOP?.fop.cardToken ??
    input.buildPaymentInstruction?.fop.cardToken ??
    input.buildGDSFOPString?.fop.cardToken;
  if (token && isLuhnValid(token)) {
    issues.push({
      code: 'RAW_CARD_DETECTED',
      path: ['fop', 'cardToken'],
      message: 'Raw PAN-like digits detected in cardToken — pass a PCI-safe PSP token',
      severity: 'error',
    });
  }
  if (issues.length > 0) return { ok: false, issues };
  return { ok: true, warnings: [] };
}

export const paymentProcessingContract: AgentContract<
  typeof paymentProcessingInputSchema,
  typeof paymentProcessingOutputSchema
> = {
  agentId: '3.7',
  description: 'Build and record PCI-safe tokenized payment instructions and GDS FOP strings.',
  inputSchema: paymentProcessingInputSchema,
  outputSchema: paymentProcessingOutputSchema,
  actionType: 'mutation_irreversible',
  confidenceThreshold: 0.95,
  outputContract: ['operation', 'success'],
  validate,
};
