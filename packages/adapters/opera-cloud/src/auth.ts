/**
 * Oracle OPERA Cloud OHIP OAuth 2.0 token manager + request header builder.
 *
 * Per `security/v1/publishedoauth.json` (`26.2.0.0`):
 *   POST /oauth/v1/tokens
 *   Authorization: Basic base64(clientId:clientSecret)
 *   Content-Type: application/x-www-form-urlencoded
 *   Body: grant_type=client_credentials[&scope=...]
 */

import { randomUUID } from 'node:crypto';
import type { OperaCloudConfig } from './config.js';
import type { OperaTokenResponse } from './types.js';

interface CachedToken {
  readonly accessToken: string;
  readonly expiresAtMs: number;
}

export class OperaCloudAuthClient {
  private cached: CachedToken | null = null;
  private readonly config: OperaCloudConfig;

  constructor(config: OperaCloudConfig) {
    this.config = config;
  }

  async getAccessToken(signal?: AbortSignal, forceRefresh = false): Promise<string> {
    if (!forceRefresh && this.cached && Date.now() < this.cached.expiresAtMs - 30_000) {
      return this.cached.accessToken;
    }
    const basic = Buffer.from(`${this.config.clientId}:${this.config.clientSecret}`, 'utf8').toString(
      'base64',
    );
    const body = new URLSearchParams({ grant_type: 'client_credentials' });
    if (this.config.scope) {
      body.set('scope', this.config.scope);
    }
    const headers: Record<string, string> = {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
      Accept: 'application/json',
      'x-app-key': this.config.appKey,
    };
    if (this.config.enterpriseId) {
      headers['enterpriseId'] = this.config.enterpriseId;
    }

    const res = await fetch(`${this.config.baseUrl}/oauth/v1/tokens`, {
      method: 'POST',
      headers,
      body: body.toString(),
      ...(signal ? { signal } : {}),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: Oracle OPERA Cloud OAuth token request failed`);
    }
    const data = (await res.json()) as OperaTokenResponse;
    if (!data.access_token) {
      throw new Error('Oracle OPERA Cloud OAuth token response missing access_token');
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
    options: { includeTracingKey?: boolean; includeContentType?: boolean } = {},
  ): Record<string, string> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${accessToken}`,
      'x-app-key': this.config.appKey,
      'x-channelCode': this.config.channelCode,
      Accept: 'application/json',
    };
    if (this.config.enterpriseId) {
      headers['enterpriseId'] = this.config.enterpriseId;
    }
    if (this.config.chainCode) {
      headers['x-chainCode'] = this.config.chainCode;
    }
    if (options.includeTracingKey) {
      headers['x-hdp-tracing-key'] = randomUUID();
    }
    if (options.includeContentType) {
      headers['Content-Type'] = 'application/json';
    }
    return headers;
  }
}
