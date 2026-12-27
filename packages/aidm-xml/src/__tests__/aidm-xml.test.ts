import { describe, expect, it } from 'vitest';
import type { Offer, Order, OrderPassenger, OrderPayment } from '@otaip/core';
import {
  AidmXmlError,
  detectAidmMessageKind,
  parseOfferXml,
  parseOrderCancelRQ,
  parseOrderChangeRQ,
  parseOrderCreateRQ,
  parseOrderCreateRS,
  parseOrderViewRS,
  parseXmlSafe,
  serializeOfferXml,
  serializeOrderCancelRQ,
  serializeOrderChangeRQ,
  serializeOrderCreateRQ,
  serializeOrderCreateRS,
  serializeOrderViewRS,
} from '../index.js';

const SAMPLE_OFFER: Offer = {
  offerId: 'OFF-AIDM-1',
  owner: 'BA',
  totalPrice: { amount: '540.25', currencyCode: 'USD' },
  expiresAt: '2026-09-10T23:59:59Z',
  paymentTimelimit: '2026-09-11T12:00:00Z',
  source: 'ndc',
  offerItems: [
    {
      offerItemId: 'OI-1',
      price: { amount: '540.25', currencyCode: 'USD' },
      passengerRefs: ['PAX-1'],
      fareDetail: {
        fareBasis: 'QLXUS',
        fareType: 'published',
        refundable: false,
        changeable: true,
        baggageAllowance: '1PC',
      },
      services: [
        {
          serviceId: 'SVC-1',
          type: 'flight',
          flight: {
            marketingCarrier: 'BA',
            flightNumber: '178',
            operatingCarrier: 'BA',
            origin: 'JFK',
            destination: 'LHR',
            departureDateTime: '2026-09-15T20:00:00Z',
            arrivalDateTime: '2026-09-16T08:00:00Z',
            durationMinutes: 420,
            cabinClass: 'economy',
            bookingClass: 'Q',
            fareBasis: 'QLXUS',
          },
        },
      ],
    },
  ],
};

const SAMPLE_PAX: OrderPassenger = {
  passengerId: 'PAX-1',
  passengerType: 'ADT',
  title: 'Ms',
  givenName: 'Jordan',
  surname: 'Taylor',
  dateOfBirth: '1989-04-12',
  gender: 'Female',
  email: 'jordan@example.com',
  phone: '+15550199',
  loyaltyProgram: { programCode: 'BA', memberNumber: '99887766', tierLevel: 'Silver' },
};

const SAMPLE_PAYMENT: OrderPayment = {
  paymentId: 'PAY-1',
  method: 'invoice',
  amount: { amount: '540.25', currencyCode: 'USD' },
  status: 'completed',
  processedAt: '2026-09-01T12:00:00Z',
};

const SAMPLE_ORDER: Order = {
  orderId: 'ORD-AIDM-100',
  owner: 'BA',
  status: 'ticketed',
  source: 'ndc',
  createdAt: '2026-09-01T11:55:00Z',
  updatedAt: '2026-09-01T12:00:00Z',
  orderItems: [
    {
      orderItemId: 'ITEM-1',
      offerItemRef: 'OI-1',
      status: 'ticketed',
      price: { amount: '540.25', currencyCode: 'USD' },
      services: SAMPLE_OFFER.offerItems[0]!.services,
    },
  ],
  passengers: [SAMPLE_PAX],
  payments: [SAMPLE_PAYMENT],
  ticketDocuments: [
    {
      ticketNumber: '125-1234567890',
      documentType: 'ET',
      passengerRef: 'PAX-1',
      couponNumbers: [1, 2],
      issueDate: '2026-09-01',
    },
  ],
};

describe('@otaip/aidm-xml round-trip mappers', () => {
  it('round-trips Offer XML under aidm-24.1 and ndc-21.3 profiles', () => {
    for (const profile of ['aidm-24.1', 'ndc-21.3'] as const) {
      const xml = serializeOfferXml(SAMPLE_OFFER, { profile, correlationId: 'corr-1' });
      expect(detectAidmMessageKind(xml)).toBe('Offer');
      const parsed = parseOfferXml(xml);
      expect(parsed.offer).toEqual(SAMPLE_OFFER);
      expect(parsed.meta?.profile).toBe(profile);
      expect(parsed.meta?.correlationId).toBe('corr-1');
    }
  });

  it('round-trips OrderCreateRQ with Offer, Passenger, Payment, and Party meta', () => {
    const xml = serializeOrderCreateRQ({
      offer: SAMPLE_OFFER,
      passengers: [SAMPLE_PAX],
      payment: SAMPLE_PAYMENT,
      meta: {
        profile: 'aidm-24.1',
        partySenderOrgId: 'AGENCY-01',
        agencyId: '12345678',
      },
    });
    expect(detectAidmMessageKind(xml)).toBe('OrderCreateRQ');
    const parsed = parseOrderCreateRQ(xml);
    expect(parsed.offer).toEqual(SAMPLE_OFFER);
    expect(parsed.passengers).toEqual([SAMPLE_PAX]);
    expect(parsed.payment).toEqual(SAMPLE_PAYMENT);
    expect(parsed.meta?.partySenderOrgId).toBe('AGENCY-01');
    expect(parsed.meta?.agencyId).toBe('12345678');
  });

  it('round-trips OrderCreateRS and OrderViewRS identically', () => {
    const createRs = serializeOrderCreateRS(SAMPLE_ORDER, { profile: 'ndc-21.3' });
    expect(detectAidmMessageKind(createRs)).toBe('OrderCreateRS');
    expect(parseOrderCreateRS(createRs).order).toEqual(SAMPLE_ORDER);

    const viewRs = serializeOrderViewRS(SAMPLE_ORDER, { profile: 'aidm-24.1' });
    expect(detectAidmMessageKind(viewRs)).toBe('OrderViewRS');
    expect(parseOrderViewRS(viewRs).order).toEqual(SAMPLE_ORDER);
  });

  it('round-trips OrderChangeRQ and OrderCancelRQ', () => {
    const changeXml = serializeOrderChangeRQ({
      owner: 'BA',
      change: {
        orderId: 'ORD-AIDM-100',
        changes: [
          {
            type: 'add',
            reason: 'Add checked bag',
            newServices: [{ serviceId: 'SVC-BAG', type: 'baggage', description: '23kg bag' }],
          },
        ],
      },
    });
    expect(detectAidmMessageKind(changeXml)).toBe('OrderChangeRQ');
    const parsedChange = parseOrderChangeRQ(changeXml);
    expect(parsedChange.owner).toBe('BA');
    expect(parsedChange.change.orderId).toBe('ORD-AIDM-100');
    expect(parsedChange.change.changes[0]?.newServices?.[0]?.serviceId).toBe('SVC-BAG');

    const cancelXml = serializeOrderCancelRQ({
      orderId: 'ORD-AIDM-100',
      owner: 'BA',
      reason: 'Passenger requested & confirmed',
    });
    expect(detectAidmMessageKind(cancelXml)).toBe('OrderCancelRQ');
    const parsedCancel = parseOrderCancelRQ(cancelXml);
    expect(parsedCancel.reason).toBe('Passenger requested & confirmed');
  });
});

describe('parseXmlSafe security guards', () => {
  it('rejects DOCTYPE and external entity XXE payloads', () => {
    const xxe = `<?xml version="1.0"?>
<!DOCTYPE foo [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>
<OrderCancelRQ><Request>&xxe;</Request></OrderCancelRQ>`;
    expect(() => parseXmlSafe(xxe)).toThrow(AidmXmlError);
    try {
      parseXmlSafe(xxe);
    } catch (err) {
      expect((err as AidmXmlError).code).toBe('XXE_FORBIDDEN');
    }
  });

  it('rejects custom/billion-laughs entity references without DOCTYPE', () => {
    const customEntity = '<OrderCancelRQ><ReasonText>&lol9;</ReasonText></OrderCancelRQ>';
    expect(() => parseXmlSafe(customEntity)).toThrow(AidmXmlError);
    try {
      parseXmlSafe(customEntity);
    } catch (err) {
      expect((err as AidmXmlError).code).toBe('ENTITY_EXPANSION');
    }
  });

  it('rejects excessive nesting depth and oversized payloads', () => {
    const deep = '<a>'.repeat(70) + '</a>'.repeat(70);
    expect(() => parseXmlSafe(deep, { maxDepth: 64 })).toThrow(AidmXmlError);
    expect(() => parseXmlSafe('<a/>', { maxBytes: 2 })).toThrow(AidmXmlError);
  });

  it('rejects processing instructions other than the leading XML declaration', () => {
    const pi = '<root><?xml-stylesheet type="text/xsl" href="evil.xsl"?></root>';
    expect(() => parseXmlSafe(pi)).toThrow(AidmXmlError);
  });

  it('decodes repeated unclosed ampersands in linear time without backtracking', () => {
    const pathological = '&' + '&!'.repeat(20_000) + ' ;';
    const xml = `<root>${pathological}</root>`;
    const start = Date.now();
    const el = parseXmlSafe(xml);
    expect(el.text).toBe(pathological);
    expect(Date.now() - start).toBeLessThan(1_000);
  });

  it('rejects long custom entity references', () => {
    const longEntity = `<root>&${'a'.repeat(32)};</root>`;
    expect(() => parseXmlSafe(longEntity)).toThrow(AidmXmlError);
  });
});
