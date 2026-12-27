/**
 * Pipeline contract for KnowledgeAgent (Agent 9.2).
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

const knowledgeTopicSchema = z.enum([
  'distribution',
  'ticketing',
  'settlement',
  'operations',
  'tmc',
  'fares',
  'regulations',
  'reference',
  'lodging',
]);

export const knowledgeInputSchema = z.object({
  operation: z.enum(['query', 'index_document', 'list_topics', 'get_document']),
  query: z.string().optional(),
  topic: knowledgeTopicSchema.optional(),
  max_results: z.number().int().positive().optional(),
  document_id: z.string().optional(),
  title: z.string().optional(),
  content: z.string().optional(),
  tags: z.array(z.string()).optional(),
});

export const knowledgeOutputSchema = z.object({
  results: z.array(z.record(z.string(), z.unknown())).optional(),
  document: z.record(z.string(), z.unknown()).optional(),
  topics: z.array(knowledgeTopicSchema).optional(),
  query_time_ms: z.number().nonnegative().optional(),
  message: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const knowledgeContract: AgentContract<
  typeof knowledgeInputSchema,
  typeof knowledgeOutputSchema
> = {
  agentId: '9.2',
  description: 'Retrieve and index travel domain knowledge documents with hybrid search.',
  inputSchema: knowledgeInputSchema,
  outputSchema: knowledgeOutputSchema,
  actionType: 'query',
  confidenceThreshold: 0.7,
  outputContract: [],
  validate,
};
