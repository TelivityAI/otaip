/**
 * Kyte OAuth2 token management with in-memory caching.
 */

import { fetchWithRetry } from '@otaip/core';
import { getBaseUrl, type KyteConfig } from './config.js';

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

const TOKEN_REFRESH_MARGIN_MS = 60_000;

export class KyteAuth {
  private readonly authUrl: string;
  private readonly credentials: string;
  private readonly apiKey?: string;
  private cached: CachedToken | null = null;

  constructor(config: KyteConfig) {
    this.authUrl = `${getBaseUrl(config.environment)}/oauth/token`;
    this.credentials = btoa(`${config.clientId}:${config.clientSecret}`);
    if (config.apiKey) this.apiKey = config.apiKey;
  }

  async getToken(): Promise<string> {
    if (this.cached && Date.now() < this.cached.expiresAt - TOKEN_REFRESH_MARGIN_MS) {
      return this.cached.accessToken;
    }
    return this.fetchToken();
  }

  invalidate(): void {
    this.cached = null;
  }

  private async fetchToken(): Promise<string> {
    const response = await fetchWithRetry(this.authUrl, {
      method: 'POST',
      headers: {
        Authorization: `Basic ${this.credentials}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        ...(this.apiKey ? { 'x-api-key': this.apiKey } : {}),
      },
      body: 'grant_type=client_credentials',
    });

    if (!response.ok) {
      throw new Error(`Kyte auth failed: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as {
      access_token: string;
      expires_in: number;
    };

    this.cached = {
      accessToken: data.access_token,
      expiresAt: Date.now() + data.expires_in * 1_000,
    };

    return data.access_token;
  }
}
