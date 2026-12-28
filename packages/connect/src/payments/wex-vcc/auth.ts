/**
 * Okta OAuth 2.0 `client_credentials` token manager for WEX EnCompass REST API v1.
 */

import { ConnectError } from '../../base-adapter.js';
import { fetchWithTimeout, isRetryableHttpStatus, readJsonOrText } from '../shared.js';
import { getWexTokenUrl, type WexVccConfig } from './config.js';

interface OktaTokenResponse {
  access_token?: string;
  token_type?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

const EXPIRY_SAFETY_BUFFER_MS = 60_000;

export class WexTokenManager {
  private cachedToken?: string;
  private expiresAtMs = 0;

  constructor(
    private readonly config: WexVccConfig,
    private readonly supplierId = 'wex-vcc',
  ) {}

  async getBearerToken(): Promise<string> {
    if (this.config.bearerToken) {
      return this.config.bearerToken;
    }

    const now = Date.now();
    if (this.cachedToken && now < this.expiresAtMs - EXPIRY_SAFETY_BUFFER_MS) {
      return this.cachedToken;
    }

    const tokenUrl = getWexTokenUrl(this.config);
    const basic = Buffer.from(
      `${this.config.clientId ?? ''}:${this.config.clientSecret ?? ''}`,
      'utf8',
    ).toString('base64');

    const body = new URLSearchParams();
    body.set('grant_type', 'client_credentials');
    if (this.config.scope) {
      body.set('scope', this.config.scope);
    }

    const response = await fetchWithTimeout(
      this.supplierId,
      'oauth_token',
      tokenUrl,
      {
        method: 'POST',
        headers: {
          Authorization: `Basic ${basic}`,
          'Content-Type': 'application/x-www-form-urlencoded',
          Accept: 'application/json',
        },
        body: body.toString(),
      },
      this.config.timeoutMs,
    );

    const data = (await readJsonOrText(response)) as OktaTokenResponse | undefined;
    if (!response.ok || !data?.access_token) {
      const detail = data?.error_description ?? data?.error ?? `HTTP ${response.status}`;
      throw new ConnectError(
        `WEX Okta token exchange failed: ${detail}`,
        this.supplierId,
        'oauth_token',
        isRetryableHttpStatus(response.status),
      );
    }

    const expiresInSeconds = data.expires_in ?? 3600;
    this.cachedToken = data.access_token;
    this.expiresAtMs = now + expiresInSeconds * 1000;
    return this.cachedToken;
  }

  clearCache(): void {
    this.cachedToken = undefined;
    this.expiresAtMs = 0;
  }
}
