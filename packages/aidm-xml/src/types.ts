/**
 * @otaip/aidm-xml — types and error class for IATA AIDM 24.1 / NDC 21.3
 * XML ↔ JSON Offers & Orders mapping.
 */

import type {
  Offer,
  Order,
  OrderChangeRequest,
  OrderPassenger,
  OrderPayment,
} from '@otaip/core';

export type AidmProfile = 'aidm-24.1' | 'ndc-21.3';

export type AidmMessageKind =
  | 'Offer'
  | 'OrderCreateRQ'
  | 'OrderCreateRS'
  | 'OrderViewRS'
  | 'OrderChangeRQ'
  | 'OrderCancelRQ';

export interface AidmEnvelopeMeta {
  readonly profile?: AidmProfile;
  readonly correlationId?: string;
  readonly timestamp?: string;
  readonly partySenderOrgId?: string;
  readonly agencyId?: string;
}

export interface AidmOrderCreateRq {
  readonly offer: Offer;
  readonly passengers: readonly OrderPassenger[];
  readonly payment?: OrderPayment;
  readonly meta?: AidmEnvelopeMeta;
}

export interface AidmOrderChangeRq {
  readonly owner: string;
  readonly change: OrderChangeRequest;
  readonly meta?: AidmEnvelopeMeta;
}

export interface AidmOrderCancelRq {
  readonly orderId: string;
  readonly owner: string;
  readonly reason?: string;
  readonly meta?: AidmEnvelopeMeta;
}

export interface AidmOrderEnvelope {
  readonly order: Order;
  readonly meta?: AidmEnvelopeMeta;
}

export interface AidmOfferEnvelope {
  readonly offer: Offer;
  readonly meta?: AidmEnvelopeMeta;
}

export type AidmXmlErrorCode =
  | 'XXE_FORBIDDEN'
  | 'ENTITY_EXPANSION'
  | 'MALFORMED_XML'
  | 'LIMIT_EXCEEDED'
  | 'SCHEMA_INVALID';

export class AidmXmlError extends Error {
  readonly code: AidmXmlErrorCode;

  constructor(code: AidmXmlErrorCode, message: string, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = 'AidmXmlError';
    this.code = code;
  }
}
