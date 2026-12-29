/**
 * Beds24 API v2 `token` header manager.
 *
 * Per https://beds24.com/api/v2/apiV2.yaml:
 *   GET /authentication/token
 *   Header: refreshToken: <refreshToken>
 *   Response: { token: string, expiresIn: number }
 */

import type { Beds24Config } from './config.js';
import type { Beds24TokenResponse } from './types.js';

interface CachedToken {
  readonly token: string;
  readonly expiresAtMs: number;
}

export class Beds24AuthClient {
  private cached: CachedToken | null = null;
  private readonly config: Beds24Config;
  private readonly baseUrl: string;

  constructor(config: Beds24Config, baseUrl: string) {
    this.config = config;
    this.baseUrl = baseUrl;
  }

  async getToken(signal?: AbortSignal, forceRefresh = false): Promise<string> {
    if (this.config.token) {
      return this.config.token;
    }
    if (!forceRefresh && this.cached && Date.now() < this.cached.expiresAtMs - 30_000) {
      return this.cached.token;
    }
    const headers: Record<string, string> = {
      refreshToken: this.config.refreshToken ?? '',
      Accept: 'application/json',
    };
    if (this.config.organization) {
      headers['organization'] = this.config.organization;
    }

    const res = await fetch(`${this.baseUrl}/authentication/token`, {
      method: 'GET',
      headers,
      ...(signal ? { signal } : {}),
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: Beds24 token exchange failed`);
    }

    const data = (await res.json()) as Beds24TokenResponse;
    if (!data.token) {
      throw new Error('Beds24 token response missing token');
    }

    const ttlSeconds = data.expiresIn && data.expiresIn > 0 ? data.expiresIn : 3600;
    this.cached = {
      token: data.token,
      expiresAtMs: Date.now() + ttlSeconds * 1000,
    };
    return data.token;
  }

  buildHeaders(token: string, includeContentType = false): Record<string, string> {
    const headers: Record<string, string> = {
      token,
      Accept: 'application/json',
    };
    if (this.config.organization) {
      headers['organization'] = this.config.organization;
    }
    if (includeContentType) {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  }
}
