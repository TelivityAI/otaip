/**
 * Pipeline contract for PluginManagerAgent (Agent 9.5).
 *
 * Action type: `mutation_reversible` — registers and toggles agent plugins.
 * Confidence floor 0.9.
 */

import { z } from 'zod';
import type { AgentContract, SemanticValidationResult } from '@otaip/core';

export const pluginManagerInputSchema = z.object({
  operation: z.enum([
    'register_plugin',
    'unregister_plugin',
    'list_plugins',
    'get_plugin',
    'discover_capabilities',
    'enable_plugin',
    'disable_plugin',
  ]),
  plugin_id: z.string().optional(),
  plugin_data: z.record(z.string(), z.unknown()).optional(),
  capability: z.string().optional(),
});

export const pluginManagerOutputSchema = z.object({
  plugin: z.record(z.string(), z.unknown()).optional(),
  plugins: z.array(z.record(z.string(), z.unknown())).optional(),
  capabilities: z.array(z.record(z.string(), z.unknown())).optional(),
  message: z.string().optional(),
});

async function validate(): Promise<SemanticValidationResult> {
  return { ok: true, warnings: [] };
}

export const pluginManagerContract: AgentContract<
  typeof pluginManagerInputSchema,
  typeof pluginManagerOutputSchema
> = {
  agentId: '9.5',
  description: 'Register, toggle, and discover third-party agent plugin capabilities.',
  inputSchema: pluginManagerInputSchema,
  outputSchema: pluginManagerOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: [],
  validate,
};
