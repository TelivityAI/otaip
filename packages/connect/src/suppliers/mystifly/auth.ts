/**
 * Mystifly OnePoint REST API v1 session-based Bearer token manager.
 *
 * Calls `POST /api/CreateSession` with `{ AccountNumber, UserName, Password }`
 * and caches the returned `SessionId` as an `Authorization: Bearer <token>`
 * header value until expiry or explicit invalidation.
 */

import { ConnectError } from '../../base-adapter.js';
import { getMystiflyBaseUrl, type MystiflyConfig } from './config.js';
import type {
  MystiflyCreateSessionRQ,
  MystiflyEnvelope,
  MystiflySessionCreateRS,
} from './types.js';

export class MystiflyAuth {
  private readonly baseUrl: string;
  private sessionToken: string | null = null;
  private expiresAt = 0;

  constructor(private readonly config: MystiflyConfig) {
    this.baseUrl = getMystiflyBaseUrl(config);
  }

  async getSessionToken(): Promise<string> {
    if (this.sessionToken && Date.now() < this.expiresAt) {
      return this.sessionToken;
    }

    const body: MystiflyCreateSessionRQ = {
      AccountNumber: this.config.accountNumber,
      UserName: this.config.userName,
      Password: this.config.password,
    };

    const response = await fetch(`${this.baseUrl}/api/CreateSession`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      throw new ConnectError(
        `Mystifly CreateSession failed: ${response.status} ${response.statusText}`,
        'mystifly',
        'createSession',
        response.status >= 500,
      );
    }

    const raw = (await response.json()) as MystiflyEnvelope<MystiflySessionCreateRS> &
      MystiflySessionCreateRS;
    const payload = raw.Data ?? raw;
    const sessionId = payload.SessionId;

    if (!sessionId || raw.Success === false || payload.SessionStatus === false) {
      const errorMsg =
        raw.Message ??
        payload.Errors?.map((e) => e.Message ?? e.Code).join('; ') ??
        'missing SessionId';
      throw new ConnectError(
        `Mystifly CreateSession rejected: ${errorMsg}`,
        'mystifly',
        'createSession',
        false,
      );
    }

    this.sessionToken = sessionId;
    this.expiresAt = Date.now() + this.config.sessionTtlMs;
    return sessionId;
  }

  invalidate(): void {
    this.sessionToken = null;
    this.expiresAt = 0;
  }
}
