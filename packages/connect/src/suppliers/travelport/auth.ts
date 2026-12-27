/**
 * Travelport+ OAuth2 token management with in-memory caching.
 *
 * Uses the Travelport JSON API OAuth2 password grant against the environment
 * token endpoint. Refreshes tokens ahead of expiry and clears cache on 401.
 */

import { fetchWithRetry } from '@otaip/core';
import { getAuthUrl, type TravelportConfig } from './config.js';

interface CachedToken {
  accessToken: string;
  expiresAt: number;
}

const TOKEN_REFRESH_MARGIN_MS = 60_000;

export class TravelportAuth {
  private readonly authUrl: string;
  private readonly config: TravelportConfig;
  private cached: CachedToken | null = null;

  constructor(config: TravelportConfig) {
    this.config = config;
    this.authUrl = getAuthUrl(config.environment);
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
    const body = new URLSearchParams({
      grant_type: 'password',
      client_id: this.config.clientId,
      client_secret: this.config.clientSecret,
      username: this.config.username,
      password: this.config.password,
      scope: 'openid',
    });

    const response = await fetchWithRetry(this.authUrl, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        Accept: 'application/json',
      },
      body: body.toString(),
    });

    if (!response.ok) {
      throw new Error(`Travelport auth failed: ${response.status} ${response.statusText}`);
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
