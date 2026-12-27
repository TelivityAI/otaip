/**
 * Pipeline contract for OrderManagement (Agent 3.6).
 *
 * Action type: `mutation_reversible` — manages order creation, modification,
 * cancellation, and retrieval. Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

const orderStatusSchema = z.enum(['PENDING', 'CONFIRMED', 'MODIFIED', 'CANCELLED', 'FULFILLED']);
const orderOpSchema = z.enum([
  'createOrder',
  'modifyOrder',
  'cancelOrder',
  'getOrder',
  'listOrders',
]);

const orderItemSchema = z.object({
  description: z.string().min(1),
  amount: z.string().min(1),
  currency: z.string().length(3),
  quantity: z.number().int().positive(),
});

const orderSchema = z.object({
  orderId: z.string(),
  status: orderStatusSchema,
  passengerName: z.string(),
  passengerEmail: z.string(),
  recordLocator: z.string().optional(),
  items: z.array(orderItemSchema),
  totalAmount: z.string(),
  currency: z.string(),
  source: z.string(),
  history: z.array(
    z.object({
      timestamp: z.string(),
      fromStatus: orderStatusSchema.nullable(),
      toStatus: orderStatusSchema,
      reason: z.string(),
    }),
  ),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const orderManagementInputSchema = z.object({
  operation: orderOpSchema,
  createOrder: z
    .object({
      passengerName: z.string().min(1),
      passengerEmail: z.string().min(1),
      recordLocator: z.string().optional(),
      items: z.array(orderItemSchema).min(1),
      currency: z.string().length(3),
      source: z.string().min(1),
    })
    .optional(),
  modifyOrder: z
    .object({
      orderId: z.string().min(1),
      items: z.array(orderItemSchema).optional(),
      passengerName: z.string().optional(),
      passengerEmail: z.string().optional(),
      reason: z.string().min(1),
    })
    .optional(),
  cancelOrder: z
    .object({
      orderId: z.string().min(1),
      reason: z.string().min(1),
    })
    .optional(),
  getOrder: z.object({ orderId: z.string().min(1) }).optional(),
  listOrders: z
    .object({
      filter: z
        .object({
          status: orderStatusSchema.optional(),
          passengerEmail: z.string().optional(),
          source: z.string().optional(),
        })
        .optional(),
    })
    .optional(),
});

export const orderManagementOutputSchema = z.object({
  order: orderSchema.optional(),
  orders: z.array(orderSchema).optional(),
  operation: orderOpSchema,
  success: z.boolean(),
  errorCode: z
    .enum([
      'ORDER_NOT_FOUND',
      'ORDER_ALREADY_FULFILLED',
      'ORDER_ALREADY_CANCELLED',
      'INVALID_STATUS_TRANSITION',
    ])
    .optional(),
  errorMessage: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const orderManagementContract: AgentContract<
  typeof orderManagementInputSchema,
  typeof orderManagementOutputSchema
> = {
  agentId: '3.6',
  description: 'Manage travel order lifecycle operations (create, modify, cancel, get, list).',
  inputSchema: orderManagementInputSchema,
  outputSchema: orderManagementOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: ['operation', 'success'],
  validate,
};
