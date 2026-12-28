/**
 * Apaleo OAuth 2.0 `client_credentials` token manager + request header builder.
 *
 * Per OpenID Connect discovery at https://identity.apaleo.com/.well-known/openid-configuration:
 *   POST https://identity.apaleo.com/connect/token
 *   Authorization: Basic base64(clientId:clientSecret)
 *   Content-Type: application/x-www-form-urlencoded
 *   Body: grant_type=client_credentials[&scope=...]
 */

import { APALEO_TOKEN_URL, type ApaleoConfig } from './config.js';
import type { ApaleoTokenResponse } from './types.js';

interface CachedToken {
  readonly accessToken: string;
  readonly expiresAtMs: number;
}

export class ApaleoAuthClient {
  private cached: CachedToken | null = null;
  private readonly config: ApaleoConfig;

  constructor(config: ApaleoConfig) {
    this.config = config;
  }

  async getAccessToken(signal?: AbortSignal, forceRefresh = false): Promise<string> {
    if (this.config.accessToken) {
      return this.config.accessToken;
    }
    if (!forceRefresh && this.cached && Date.now() < this.cached.expiresAtMs - 30_000) {
      return this.cached.accessToken;
    }
    const basic = Buffer.from(
      `${this.config.clientId ?? ''}:${this.config.clientSecret ?? ''}`,
      'utf8',
    ).toString('base64');
    const body = new URLSearchParams({ grant_type: 'client_credentials' });
    if (this.config.scope) {
      body.set('scope', this.config.scope);
    }

    const tokenUrl = this.config.tokenUrl ?? APALEO_TOKEN_URL;
    const res = await fetch(tokenUrl, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${basic}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: Apaleo OAuth token request failed`);
    }

    const data = (await res.json()) as ApaleoTokenResponse;
    if (!data.access_token) {
      throw new Error('Apaleo OAuth token response missing access_token');
    }

    const ttlSeconds = data.expires_in && data.expires_in > 0 ? data.expires_in : 3600;
    this.cached = {
      accessToken: data.access_token,
      expiresAtMs: Date.now() + ttlSeconds * 1000,
    };
    return data.access_token;
  }

  buildHeaders(
    accessToken: string,
    options: { includeContentType?: boolean; idempotencyKey?: string } = {},
  ): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    };
    if (options.includeContentType) {
      headers['Content-Type'] = 'application/json';
    }
    if (options.idempotencyKey) {
      headers['Idempotency-Key'] = options.idempotencyKey;
    }
    return headers;
  }
}
