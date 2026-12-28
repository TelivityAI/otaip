/**
 * Hostaway OAuth 2.0 `client_credentials` token manager + request header builder.
 *
 * Per https://api.hostaway.com/documentation:
 *   POST https://api.hostaway.com/v1/accessTokens
 *   Content-Type: application/x-www-form-urlencoded
 *   Body: grant_type=client_credentials&client_id=...&client_secret=...&scope=general
 */

import type { HostawayConfig } from './config.js';
import type { HostawayTokenResponse } from './types.js';

interface CachedToken {
  readonly accessToken: string;
  readonly expiresAtMs: number;
}

export class HostawayAuthClient {
  private cached: CachedToken | null = null;
  private readonly config: HostawayConfig;
  private readonly baseUrl: string;

  constructor(config: HostawayConfig, baseUrl: string) {
    this.config = config;
    this.baseUrl = baseUrl;
  }

  async getAccessToken(signal?: AbortSignal, forceRefresh = false): Promise<string> {
    if (this.config.accessToken) {
      return this.config.accessToken;
    }
    if (!forceRefresh && this.cached && Date.now() < this.cached.expiresAtMs - 30_000) {
      return this.cached.accessToken;
    }

    const body = new URLSearchParams({
      grant_type: 'client_credentials',
      client_id: this.config.clientId ?? '',
      client_secret: this.config.clientSecret ?? '',
      scope: this.config.scope ?? 'general',
    });

    const res = await fetch(`${this.baseUrl}/accessTokens`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: Hostaway OAuth token request failed`);
    }

    const data = (await res.json()) as HostawayTokenResponse;
    if (!data.access_token) {
      throw new Error('Hostaway OAuth token response missing access_token');
    }

    const ttlSeconds = data.expires_in && data.expires_in > 0 ? data.expires_in : 3600;
    this.cached = {
      accessToken: data.access_token,
      expiresAtMs: Date.now() + ttlSeconds * 1000,
    };
    return data.access_token;
  }

  buildHeaders(accessToken: string, includeContentType = false): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      Accept: 'application/json',
    };
    if (includeContentType) {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  }
}
