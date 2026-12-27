/**
 * Mystifly (MyFareBox) session management with in-memory token caching.
 */

import { fetchWithRetry } from '@otaip/core';
import { getBaseUrl, type MystiflyConfig } from './config.js';

interface CachedSession {
  sessionId: string;
  expiresAt: number;
}

const SESSION_TTL_MS = 15 * 60_000;
const REFRESH_MARGIN_MS = 60_000;

export class MystiflyAuth {
  private readonly baseUrl: string;
  private readonly config: MystiflyConfig;
  private cached: CachedSession | null = null;

  constructor(config: MystiflyConfig) {
    this.config = config;
    this.baseUrl = getBaseUrl(config.environment);
  }

  async getSessionId(): Promise<string> {
    if (this.cached && Date.now() < this.cached.expiresAt - REFRESH_MARGIN_MS) {
      return this.cached.sessionId;
    }
    return this.createSession();
  }

  invalidate(): void {
    this.cached = null;
  }

  private async createSession(): Promise<string> {
    const response = await fetchWithRetry(`${this.baseUrl}/v1/Auth/SessionCreate`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        AccountNumber: this.config.accountNumber,
        UserName: this.config.userName,
        Password: this.config.password,
      }),
    });

    if (!response.ok) {
      throw new Error(`Mystifly auth failed: ${response.status} ${response.statusText}`);
    }

    const data = (await response.json()) as {
      Success?: boolean;
      Data?: { SessionId?: string; ExpiresIn?: number };
      Message?: string;
    };

    const sessionId = data.Data?.SessionId;
    if (!sessionId) {
      throw new Error(`Mystifly auth failed: ${data.Message ?? 'missing SessionId'}`);
    }

    const ttlMs = data.Data?.ExpiresIn ? data.Data.ExpiresIn * 1_000 : SESSION_TTL_MS;
    this.cached = {
      sessionId,
      expiresAt: Date.now() + ttlMs,
    };

    return sessionId;
  }
}
