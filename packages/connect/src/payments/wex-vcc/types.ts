/**
 * WEX EnCompass REST API v1 wire types derived from
 * `https://services.encompass-suite.com/api/swagger/docs/v1` (Swagger 2.0).
 *
 * Raw card fields (`virtual_card.number`, `virtual_card.security_code`) are
 * intentionally omitted so PAN/CVV never enters typed OTAIP payloads.
 */

export type WexPurchaseLogStatus =
  | 'open'
  | 'reconciled'
  | 'closed'
  | 'expired'
  | 'pending'
  | 'rejected'
  | 'error';

export interface WexPurchaseLogRequest {
  card_account_id?: string;
  pool_name?: string;
  payment_status?: WexPurchaseLogStatus;
  amount?: number;
  currency?: string;
  local_currency?: string;
  min_auth_amount?: number;
  credit_limit?: number;
  min_auth_date?: string;
  max_auth_date?: string;
  user_defined_fields?: string[];
  idempotency_key?: string;
}

export interface WexPurchaseLogResponse {
  id: string;
  card_account_id?: string;
  payment_status?: WexPurchaseLogStatus;
  amount?: number;
  currency?: string;
  local_currency?: string;
  detailed_response_message?: string;
  created_date?: string;
  modified_date?: string;
  idempotency_key?: string;
  pool_name?: string;
}

export interface WexAuthorizationRecord {
  id?: string;
  auth_date_time?: string;
  auth_amount?: number;
  response_code?: string;
  response_code_description?: string;
  approval_code?: string;
  status_code?: string;
  decline_reasons?: string[];
  merchant_name?: string;
  source_currency?: string;
  source_amount?: number;
}

export interface WexTransactionRecord {
  id?: string;
  transaction_date?: string;
  posting_date?: string;
  billing_amount?: number;
  billing_currency?: string;
  source_currency?: string;
  source_amount?: number;
  reference_number?: string;
  approval_code?: string;
  is_credit?: boolean;
}

export interface WexErrorMessage {
  detailed_response_message?: string;
}
