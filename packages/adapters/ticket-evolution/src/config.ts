/**
 * Ticket Evolution v9 adapter configuration.
 *
 * Verified official REST docs:
 *   https://victorylive.atlassian.net/wiki/spaces/API
 *   - Sandbox base URL:    https://api.sandbox.ticketevolution.com/v9
 *   - Production base URL: https://api.ticketevolution.com/v9
 *   - Auth: X-Token + HMAC-SHA256 Base64 X-Signature
 */

import { z } from 'zod';
import { AgentInputValidationError } from '@otaip/core';

export const TICKET_EVOLUTION_SANDBOX_BASE_URL = 'https://api.sandbox.ticketevolution.com/v9';
export const TICKET_EVOLUTION_PRODUCTION_BASE_URL = 'https://api.ticketevolution.com/v9';
export const TICKET_EVOLUTION_API_VERSION = 'v9';

export type TicketEvolutionEnvironment = 'sandbox' | 'production';

export interface TicketEvolutionConfig {
  readonly apiToken: string;
  readonly apiSecret: string;
  readonly environment: TicketEvolutionEnvironment;
  readonly officeId?: string;
  readonly baseUrl?: string;
  readonly timeoutMs?: number;
  readonly maxRetries?: number;
}

export const ticketEvolutionConfigSchema = z.object({
  apiToken: z.string().min(1),
  apiSecret: z.string().min(1),
  environment: z.enum(['sandbox', 'production']).default('sandbox'),
  officeId: z.string().min(1).optional(),
  baseUrl: z.string().url().optional(),
  timeoutMs: z.number().int().positive().default(30_000),
  maxRetries: z.number().int().min(0).max(5).default(2),
});

export function validateTicketEvolutionConfig(config: unknown): TicketEvolutionConfig {
  const parsed = ticketEvolutionConfigSchema.safeParse(config);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    const field = first?.path.join('.') || 'config';
    const reason = first?.message ?? 'Invalid Ticket Evolution configuration';
    throw new AgentInputValidationError('ticket-evolution', field, reason);
  }
  return parsed.data;
}

/**
 * Load Ticket Evolution configuration from environment variables.
 * Never includes credential values in thrown error messages.
 */
export function loadTicketEvolutionConfigFromEnv(
  env: NodeJS.ProcessEnv = process.env,
): TicketEvolutionConfig {
  const rawEnv = env['TICKET_EVOLUTION_ENV']?.trim();
  const rawOfficeId = env['TICKET_EVOLUTION_OFFICE_ID']?.trim();
  return validateTicketEvolutionConfig({
    apiToken: env['TICKET_EVOLUTION_API_TOKEN'] ?? '',
    apiSecret: env['TICKET_EVOLUTION_API_SECRET'] ?? '',
    environment: rawEnv && rawEnv.length > 0 ? rawEnv : 'sandbox',
    ...(rawOfficeId && rawOfficeId.length > 0 ? { officeId: rawOfficeId } : {}),
  });
}

function stripTrailingSlashes(url: string): string {
  let end = url.length;
  while (end > 0 && url[end - 1] === '/') end--;
  return url.slice(0, end);
}

export function getTicketEvolutionBaseUrl(config: TicketEvolutionConfig): string {
  if (config.baseUrl) return stripTrailingSlashes(config.baseUrl);
  return config.environment === 'production'
    ? TICKET_EVOLUTION_PRODUCTION_BASE_URL
    : TICKET_EVOLUTION_SANDBOX_BASE_URL;
}
