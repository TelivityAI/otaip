/**
 * Bidirectional IATA AIDM 24.1 / NDC 21.3 XML ↔ OTAIP JSON Offers & Orders mappers.
 *
 * Every parsed JSON object is validated against the authoritative Zod schemas
 * exported by `@otaip/core` (`offerSchema`, `orderSchema`, `orderChangeRequestSchema`,
 * `orderPassengerSchema`, `orderPaymentSchema`).
 */

import {
  offerSchema,
  orderChangeRequestSchema,
  orderPassengerSchema,
  orderPaymentSchema,
  orderSchema,
  type Money,
  type Offer,
  type OfferItem,
  type Order,
  type OrderChange,
  type OrderChangeRequest,
  type OrderItem,
  type OrderPassenger,
  type OrderPayment,
  type Service,
  type TicketDocument,
} from '@otaip/core';
import {
  type AidmEnvelopeMeta,
  type AidmMessageKind,
  type AidmOfferEnvelope,
  type AidmOrderCancelRq,
  type AidmOrderChangeRq,
  type AidmOrderCreateRq,
  type AidmOrderEnvelope,
  type AidmProfile,
  AidmXmlError,
} from './types.js';
import {
  child,
  children,
  childText,
  elem,
  parseXmlSafe,
  serializeXml,
  type XmlElement,
} from './xml-codec.js';

// TODO: DOMAIN_QUESTION: [NDC] Confirm exact target XML namespace URIs, Party/Sender OrgID codes, and AugmentationPoint extensions per carrier/trading partner for IATA AIDM 24.1 vs NDC 21.3 envelopes.
const AIDM_NAMESPACE = 'http://www.iata.org/IATA/2015/EASD/00/IATA_OffersAndOrdersMessage';

function profileVersion(profile?: AidmProfile): string {
  return profile === 'ndc-21.3' ? '21.3' : '24.1';
}

function versionToProfile(version?: string): AidmProfile {
  return version === '21.3' ? 'ndc-21.3' : 'aidm-24.1';
}

function parseOrThrow<T>(
  label: string,
  result: { success: true; data: T } | { success: false; error: { message: string } },
): T {
  if (!result.success) {
    throw new AidmXmlError('SCHEMA_INVALID', `${label} failed schema validation: ${result.error.message}`);
  }
  return result.data;
}

function requireChild(parent: XmlElement, localName: string): XmlElement {
  const found = child(parent, localName);
  if (!found) {
    throw new AidmXmlError(
      'MALFORMED_XML',
      `Missing required element <${localName}> inside <${parent.localName}>`,
    );
  }
  return found;
}

function requireText(parent: XmlElement, localName: string): string {
  const value = childText(parent, localName);
  if (value === undefined) {
    throw new AidmXmlError(
      'MALFORMED_XML',
      `Missing required text element <${localName}> inside <${parent.localName}>`,
    );
  }
  return value;
}

function buildEnvelopeAttrs(meta?: AidmEnvelopeMeta): Record<string, string | undefined> {
  return {
    xmlns: AIDM_NAMESPACE,
    Version: profileVersion(meta?.profile),
    CorrelationID: meta?.correlationId,
    Timestamp: meta?.timestamp,
  };
}

function extractMeta(root: XmlElement): AidmEnvelopeMeta {
  const party = child(root, 'Party');
  const sender = party ? child(party, 'Sender') : undefined;
  const travelAgency = sender ? child(sender, 'TravelAgency') : undefined;
  return {
    profile: versionToProfile(root.attributes['Version']),
    ...(root.attributes['CorrelationID'] ? { correlationId: root.attributes['CorrelationID'] } : {}),
    ...(root.attributes['Timestamp'] ? { timestamp: root.attributes['Timestamp'] } : {}),
    ...(sender && childText(sender, 'OrgID') ? { partySenderOrgId: childText(sender, 'OrgID') } : {}),
    ...(travelAgency && childText(travelAgency, 'AgencyID')
      ? { agencyId: childText(travelAgency, 'AgencyID') }
      : {}),
  };
}

function buildPartyElem(meta?: AidmEnvelopeMeta): XmlElement | undefined {
  if (!meta?.partySenderOrgId && !meta?.agencyId) return undefined;
  return elem('Party', {
    children: [
      elem('Sender', {
        children: [
          meta.partySenderOrgId ? elem('OrgID', { text: meta.partySenderOrgId }) : undefined,
          meta.agencyId
            ? elem('TravelAgency', {
                children: [elem('AgencyID', { text: meta.agencyId })],
              })
            : undefined,
        ],
      }),
    ],
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Money / Service / Passenger / Payment / Ticket helpers
// ─────────────────────────────────────────────────────────────────────────────

function moneyToElem(tag: string, money: Money): XmlElement {
  return elem(tag, { attrs: { CurCode: money.currencyCode }, text: money.amount });
}

function parseMoney(el: XmlElement): Money {
  return {
    amount: el.text.trim(),
    currencyCode: el.attributes['CurCode'] ?? 'USD',
  };
}

function serviceToElem(svc: Service): XmlElement {
  return elem('Service', {
    children: [
      elem('ServiceID', { text: svc.serviceId }),
      elem('ServiceType', { text: svc.type }),
      svc.description ? elem('DescText', { text: svc.description }) : undefined,
      svc.flight
        ? elem('FlightSegment', {
            children: [
              elem('MarketingCarrierCode', { text: svc.flight.marketingCarrier }),
              elem('MarketingCarrierFlightNumberText', { text: svc.flight.flightNumber }),
              svc.flight.operatingCarrier
                ? elem('OperatingCarrierCode', { text: svc.flight.operatingCarrier })
                : undefined,
              elem('OriginLocationCode', { text: svc.flight.origin }),
              elem('DestLocationCode', { text: svc.flight.destination }),
              elem('DepDateTime', { text: svc.flight.departureDateTime }),
              elem('ArrDateTime', { text: svc.flight.arrivalDateTime }),
              elem('DurationMinutes', { text: String(svc.flight.durationMinutes) }),
              svc.flight.cabinClass ? elem('CabinTypeName', { text: svc.flight.cabinClass }) : undefined,
              svc.flight.bookingClass ? elem('BookingClassCode', { text: svc.flight.bookingClass }) : undefined,
              svc.flight.fareBasis ? elem('FareBasisCode', { text: svc.flight.fareBasis }) : undefined,
            ],
          })
        : undefined,
    ],
  });
}

function parseService(el: XmlElement): Service {
  const flightEl = child(el, 'FlightSegment');
  const desc = childText(el, 'DescText');
  const type = requireText(el, 'ServiceType') as Service['type'];
  return {
    serviceId: requireText(el, 'ServiceID'),
    type,
    ...(desc ? { description: desc } : {}),
    ...(flightEl
      ? {
          flight: {
            marketingCarrier: requireText(flightEl, 'MarketingCarrierCode'),
            flightNumber: requireText(flightEl, 'MarketingCarrierFlightNumberText'),
            ...(childText(flightEl, 'OperatingCarrierCode')
              ? { operatingCarrier: childText(flightEl, 'OperatingCarrierCode') }
              : {}),
            origin: requireText(flightEl, 'OriginLocationCode'),
            destination: requireText(flightEl, 'DestLocationCode'),
            departureDateTime: requireText(flightEl, 'DepDateTime'),
            arrivalDateTime: requireText(flightEl, 'ArrDateTime'),
            durationMinutes: Number.parseInt(requireText(flightEl, 'DurationMinutes'), 10),
            ...(childText(flightEl, 'CabinTypeName')
              ? {
                  cabinClass: childText(flightEl, 'CabinTypeName') as NonNullable<
                    Service['flight']
                  >['cabinClass'],
                }
              : {}),
            ...(childText(flightEl, 'BookingClassCode')
              ? { bookingClass: childText(flightEl, 'BookingClassCode') }
              : {}),
            ...(childText(flightEl, 'FareBasisCode')
              ? { fareBasis: childText(flightEl, 'FareBasisCode') }
              : {}),
          },
        }
      : {}),
  };
}

function passengerToElem(pax: OrderPassenger): XmlElement {
  return elem('Pax', {
    children: [
      elem('PaxID', { text: pax.passengerId }),
      elem('PTC', { text: pax.passengerType }),
      elem('Individual', {
        children: [
          pax.title ? elem('TitleName', { text: pax.title }) : undefined,
          elem('GivenName', { text: pax.givenName }),
          elem('Surname', { text: pax.surname }),
          pax.dateOfBirth ? elem('Birthdate', { text: pax.dateOfBirth }) : undefined,
          pax.gender ? elem('GenderCode', { text: pax.gender }) : undefined,
        ],
      }),
      pax.email || pax.phone
        ? elem('ContactInfo', {
            children: [
              pax.email ? elem('EmailAddressText', { text: pax.email }) : undefined,
              pax.phone ? elem('PhoneNumber', { text: pax.phone }) : undefined,
            ],
          })
        : undefined,
      pax.travelDocument
        ? elem('IdentityDoc', {
            children: [
              elem('IdentityDocTypeCode', { text: pax.travelDocument.documentType }),
              elem('IdentityDocID', { text: pax.travelDocument.documentNumber }),
              elem('IssuingCountryCode', { text: pax.travelDocument.issuingCountry }),
              elem('ExpiryDate', { text: pax.travelDocument.expiryDate }),
              elem('CitizenshipCountryCode', { text: pax.travelDocument.nationality }),
            ],
          })
        : undefined,
      pax.loyaltyProgram
        ? elem('LoyaltyProgramAccount', {
            children: [
              elem('ProgramCode', { text: pax.loyaltyProgram.programCode }),
              elem('AccountNumber', { text: pax.loyaltyProgram.memberNumber }),
              pax.loyaltyProgram.tierLevel
                ? elem('TierName', { text: pax.loyaltyProgram.tierLevel })
                : undefined,
            ],
          })
        : undefined,
    ],
  });
}

function parsePassenger(el: XmlElement): OrderPassenger {
  const ind = requireChild(el, 'Individual');
  const contact = child(el, 'ContactInfo');
  const doc = child(el, 'IdentityDoc');
  const loyalty = child(el, 'LoyaltyProgramAccount');

  const candidate = {
    passengerId: requireText(el, 'PaxID'),
    passengerType: requireText(el, 'PTC'),
    givenName: requireText(ind, 'GivenName'),
    surname: requireText(ind, 'Surname'),
    ...(childText(ind, 'TitleName') ? { title: childText(ind, 'TitleName') } : {}),
    ...(childText(ind, 'Birthdate') ? { dateOfBirth: childText(ind, 'Birthdate') } : {}),
    ...(childText(ind, 'GenderCode') ? { gender: childText(ind, 'GenderCode') } : {}),
    ...(contact && childText(contact, 'EmailAddressText')
      ? { email: childText(contact, 'EmailAddressText') }
      : {}),
    ...(contact && childText(contact, 'PhoneNumber')
      ? { phone: childText(contact, 'PhoneNumber') }
      : {}),
    ...(doc
      ? {
          travelDocument: {
            documentType: requireText(doc, 'IdentityDocTypeCode'),
            documentNumber: requireText(doc, 'IdentityDocID'),
            issuingCountry: requireText(doc, 'IssuingCountryCode'),
            expiryDate: requireText(doc, 'ExpiryDate'),
            nationality: requireText(doc, 'CitizenshipCountryCode'),
          },
        }
      : {}),
    ...(loyalty
      ? {
          loyaltyProgram: {
            programCode: requireText(loyalty, 'ProgramCode'),
            memberNumber: requireText(loyalty, 'AccountNumber'),
            ...(childText(loyalty, 'TierName') ? { tierLevel: childText(loyalty, 'TierName') } : {}),
          },
        }
      : {}),
  };

  return parseOrThrow('OrderPassenger', orderPassengerSchema.safeParse(candidate));
}

function paymentToElem(payment: OrderPayment): XmlElement {
  return elem('PaymentInfo', {
    children: [
      elem('PaymentInfoID', { text: payment.paymentId }),
      elem('TypeCode', { text: payment.method }),
      moneyToElem('Amount', payment.amount),
      elem('StatusCode', { text: payment.status }),
      payment.processedAt ? elem('PaymentTimeLimitDateTime', { text: payment.processedAt }) : undefined,
    ],
  });
}

function parsePayment(el: XmlElement): OrderPayment {
  const candidate = {
    paymentId: requireText(el, 'PaymentInfoID'),
    method: requireText(el, 'TypeCode'),
    amount: parseMoney(requireChild(el, 'Amount')),
    status: requireText(el, 'StatusCode'),
    ...(childText(el, 'PaymentTimeLimitDateTime')
      ? { processedAt: childText(el, 'PaymentTimeLimitDateTime') }
      : {}),
  };
  return parseOrThrow('OrderPayment', orderPaymentSchema.safeParse(candidate));
}

function ticketToElem(ticket: TicketDocument): XmlElement {
  return elem('TicketDocInfo', {
    children: [
      elem('TicketNumber', { text: ticket.ticketNumber }),
      elem('TicketDocTypeCode', { text: ticket.documentType }),
      elem('PaxRefID', { text: ticket.passengerRef }),
      elem('CouponNumbers', { text: ticket.couponNumbers.join(',') }),
      elem('DateOfIssue', { text: ticket.issueDate }),
    ],
  });
}

function parseTicket(el: XmlElement): TicketDocument {
  const couponsRaw = requireText(el, 'CouponNumbers');
  return {
    ticketNumber: requireText(el, 'TicketNumber'),
    documentType: requireText(el, 'TicketDocTypeCode') as TicketDocument['documentType'],
    passengerRef: requireText(el, 'PaxRefID'),
    couponNumbers: couponsRaw.split(',').map((s) => Number.parseInt(s.trim(), 10)),
    issueDate: requireText(el, 'DateOfIssue'),
  };
}

function offerItemToElem(item: OfferItem): XmlElement {
  return elem('OfferItem', {
    children: [
      elem('OfferItemID', { text: item.offerItemId }),
      moneyToElem('TotalAmount', item.price),
      ...(item.passengerRefs?.length
        ? [elem('PaxRefIDs', { text: item.passengerRefs.join(',') })]
        : []),
      item.fareDetail
        ? elem('FareDetail', {
            children: [
              elem('FareBasisCode', { text: item.fareDetail.fareBasis }),
              item.fareDetail.fareType ? elem('FareType', { text: item.fareDetail.fareType }) : undefined,
              item.fareDetail.refundable !== undefined
                ? elem('RefundableInd', { text: String(item.fareDetail.refundable) })
                : undefined,
              item.fareDetail.changeable !== undefined
                ? elem('ChangeableInd', { text: String(item.fareDetail.changeable) })
                : undefined,
              item.fareDetail.baggageAllowance
                ? elem('BaggageAllowance', { text: item.fareDetail.baggageAllowance })
                : undefined,
            ],
          })
        : undefined,
      ...item.services.map(serviceToElem),
    ],
  });
}

function parseOfferItem(el: XmlElement): OfferItem {
  const paxRefsText = childText(el, 'PaxRefIDs');
  const fareEl = child(el, 'FareDetail');
  return {
    offerItemId: requireText(el, 'OfferItemID'),
    price: parseMoney(requireChild(el, 'TotalAmount')),
    services: children(el, 'Service').map(parseService),
    ...(paxRefsText ? { passengerRefs: paxRefsText.split(',').map((s) => s.trim()) } : {}),
    ...(fareEl
      ? {
          fareDetail: {
            fareBasis: requireText(fareEl, 'FareBasisCode'),
            ...(childText(fareEl, 'FareType')
              ? { fareType: childText(fareEl, 'FareType') as NonNullable<OfferItem['fareDetail']>['fareType'] }
              : {}),
            ...(childText(fareEl, 'RefundableInd') !== undefined
              ? { refundable: childText(fareEl, 'RefundableInd') === 'true' }
              : {}),
            ...(childText(fareEl, 'ChangeableInd') !== undefined
              ? { changeable: childText(fareEl, 'ChangeableInd') === 'true' }
              : {}),
            ...(childText(fareEl, 'BaggageAllowance')
              ? { baggageAllowance: childText(fareEl, 'BaggageAllowance') }
              : {}),
          },
        }
      : {}),
  };
}

function offerToElem(offer: Offer): XmlElement {
  return elem('Offer', {
    children: [
      elem('OfferID', { text: offer.offerId }),
      elem('OwnerCode', { text: offer.owner }),
      moneyToElem('TotalPrice', offer.totalPrice),
      elem('OfferExpirationDateTime', { text: offer.expiresAt }),
      offer.paymentTimelimit
        ? elem('PaymentTimeLimitDateTime', { text: offer.paymentTimelimit })
        : undefined,
      offer.source ? elem('Source', { text: offer.source }) : undefined,
      ...offer.offerItems.map(offerItemToElem),
    ],
  });
}

function parseOfferElem(el: XmlElement): Offer {
  const candidate = {
    offerId: requireText(el, 'OfferID'),
    owner: requireText(el, 'OwnerCode'),
    totalPrice: parseMoney(requireChild(el, 'TotalPrice')),
    expiresAt: requireText(el, 'OfferExpirationDateTime'),
    ...(childText(el, 'PaymentTimeLimitDateTime')
      ? { paymentTimelimit: childText(el, 'PaymentTimeLimitDateTime') }
      : {}),
    ...(childText(el, 'Source') ? { source: childText(el, 'Source') } : {}),
    offerItems: children(el, 'OfferItem').map(parseOfferItem),
  };
  return parseOrThrow('Offer', offerSchema.safeParse(candidate));
}

function orderItemToElem(item: OrderItem): XmlElement {
  return elem('OrderItem', {
    children: [
      elem('OrderItemID', { text: item.orderItemId }),
      elem('OfferItemRefID', { text: item.offerItemRef }),
      elem('StatusCode', { text: item.status }),
      moneyToElem('Price', item.price),
      ...item.services.map(serviceToElem),
    ],
  });
}

function parseOrderItem(el: XmlElement): OrderItem {
  return {
    orderItemId: requireText(el, 'OrderItemID'),
    offerItemRef: requireText(el, 'OfferItemRefID'),
    status: requireText(el, 'StatusCode') as OrderItem['status'],
    price: parseMoney(requireChild(el, 'Price')),
    services: children(el, 'Service').map(parseService),
  };
}

function orderToElem(order: Order): XmlElement {
  return elem('Order', {
    children: [
      elem('OrderID', { text: order.orderId }),
      elem('OwnerCode', { text: order.owner }),
      elem('StatusCode', { text: order.status }),
      elem('CreationDateTime', { text: order.createdAt }),
      elem('LastModifiedDateTime', { text: order.updatedAt }),
      order.source ? elem('Source', { text: order.source }) : undefined,
      ...order.orderItems.map(orderItemToElem),
    ],
  });
}

function parseOrderFromResponse(responseEl: XmlElement): Order {
  const orderEl = requireChild(responseEl, 'Order');
  const dataLists = child(responseEl, 'DataLists');
  const paxList = dataLists ? child(dataLists, 'PaxList') : undefined;
  const passengers = paxList ? children(paxList, 'Pax').map(parsePassenger) : [];
  const payments = children(responseEl, 'PaymentInfo').map(parsePayment);
  const ticketDocuments = children(responseEl, 'TicketDocInfo').map(parseTicket);

  const candidate = {
    orderId: requireText(orderEl, 'OrderID'),
    owner: requireText(orderEl, 'OwnerCode'),
    status: requireText(orderEl, 'StatusCode'),
    createdAt: requireText(orderEl, 'CreationDateTime'),
    updatedAt: requireText(orderEl, 'LastModifiedDateTime'),
    ...(childText(orderEl, 'Source') ? { source: childText(orderEl, 'Source') } : {}),
    orderItems: children(orderEl, 'OrderItem').map(parseOrderItem),
    passengers,
    payments,
    ticketDocuments,
  };
  return parseOrThrow('Order', orderSchema.safeParse(candidate));
}

function serializeOrderEnvelope(
  rootName: 'OrderCreateRS' | 'OrderViewRS',
  order: Order,
  meta?: AidmEnvelopeMeta,
): string {
  const validOrder = parseOrThrow('Order', orderSchema.safeParse(order));
  const root = elem(rootName, {
    attrs: buildEnvelopeAttrs(meta),
    children: [
      buildPartyElem(meta),
      elem('Response', {
        children: [
          orderToElem(validOrder),
          elem('DataLists', {
            children: [
              elem('PaxList', {
                children: validOrder.passengers.map(passengerToElem),
              }),
            ],
          }),
          ...validOrder.payments.map(paymentToElem),
          ...validOrder.ticketDocuments.map(ticketToElem),
        ],
      }),
    ],
  });
  return serializeXml(root);
}

// ─────────────────────────────────────────────────────────────────────────────
// Public API
// ─────────────────────────────────────────────────────────────────────────────

/** Inspect an AIDM/NDC XML payload's root message kind using safe parsing. */
export function detectAidmMessageKind(xml: string): AidmMessageKind {
  const root = parseXmlSafe(xml);
  const validKinds: readonly AidmMessageKind[] = [
    'Offer',
    'OrderCreateRQ',
    'OrderCreateRS',
    'OrderViewRS',
    'OrderChangeRQ',
    'OrderCancelRQ',
  ];
  if ((validKinds as readonly string[]).includes(root.localName)) {
    return root.localName as AidmMessageKind;
  }
  throw new AidmXmlError(
    'MALFORMED_XML',
    `Unsupported AIDM/NDC message root element '<${root.localName}>'`,
  );
}

export function serializeOfferXml(offer: Offer, meta?: AidmEnvelopeMeta): string {
  const validOffer = parseOrThrow('Offer', offerSchema.safeParse(offer));
  const root = elem('Offer', {
    attrs: buildEnvelopeAttrs(meta),
    children: [
      buildPartyElem(meta),
      ...offerToElem(validOffer).children,
    ],
  });
  return serializeXml(root);
}

export function parseOfferXml(xml: string): AidmOfferEnvelope {
  const root = parseXmlSafe(xml);
  if (root.localName !== 'Offer') {
    throw new AidmXmlError('MALFORMED_XML', `Expected <Offer>, received <${root.localName}>`);
  }
  return { offer: parseOfferElem(root), meta: extractMeta(root) };
}

export function serializeOrderCreateRQ(input: AidmOrderCreateRq): string {
  const validOffer = parseOrThrow('Offer', offerSchema.safeParse(input.offer));
  const validPassengers = input.passengers.map((p) =>
    parseOrThrow('OrderPassenger', orderPassengerSchema.safeParse(p)),
  );
  const validPayment = input.payment
    ? parseOrThrow('OrderPayment', orderPaymentSchema.safeParse(input.payment))
    : undefined;

  const root = elem('OrderCreateRQ', {
    attrs: buildEnvelopeAttrs(input.meta),
    children: [
      buildPartyElem(input.meta),
      elem('Request', {
        children: [
          elem('CreateOrder', {
            children: [elem('SelectedOffer', { children: [offerToElem(validOffer)] })],
          }),
          elem('DataLists', {
            children: [elem('PaxList', { children: validPassengers.map(passengerToElem) })],
          }),
          validPayment ? paymentToElem(validPayment) : undefined,
        ],
      }),
    ],
  });
  return serializeXml(root);
}

export function parseOrderCreateRQ(xml: string): AidmOrderCreateRq {
  const root = parseXmlSafe(xml);
  if (root.localName !== 'OrderCreateRQ') {
    throw new AidmXmlError(
      'MALFORMED_XML',
      `Expected <OrderCreateRQ>, received <${root.localName}>`,
    );
  }
  const requestEl = requireChild(root, 'Request');
  const createOrderEl = requireChild(requestEl, 'CreateOrder');
  const selectedOfferEl = requireChild(createOrderEl, 'SelectedOffer');
  const offer = parseOfferElem(requireChild(selectedOfferEl, 'Offer'));
  const dataLists = requireChild(requestEl, 'DataLists');
  const paxList = requireChild(dataLists, 'PaxList');
  const passengers = children(paxList, 'Pax').map(parsePassenger);
  const paymentEl = child(requestEl, 'PaymentInfo');

  return {
    offer,
    passengers,
    ...(paymentEl ? { payment: parsePayment(paymentEl) } : {}),
    meta: extractMeta(root),
  };
}

export function serializeOrderCreateRS(order: Order, meta?: AidmEnvelopeMeta): string {
  return serializeOrderEnvelope('OrderCreateRS', order, meta);
}

export function parseOrderCreateRS(xml: string): AidmOrderEnvelope {
  const root = parseXmlSafe(xml);
  if (root.localName !== 'OrderCreateRS') {
    throw new AidmXmlError(
      'MALFORMED_XML',
      `Expected <OrderCreateRS>, received <${root.localName}>`,
    );
  }
  return {
    order: parseOrderFromResponse(requireChild(root, 'Response')),
    meta: extractMeta(root),
  };
}

export function serializeOrderViewRS(order: Order, meta?: AidmEnvelopeMeta): string {
  return serializeOrderEnvelope('OrderViewRS', order, meta);
}

export function parseOrderViewRS(xml: string): AidmOrderEnvelope {
  const root = parseXmlSafe(xml);
  if (root.localName !== 'OrderViewRS') {
    throw new AidmXmlError(
      'MALFORMED_XML',
      `Expected <OrderViewRS>, received <${root.localName}>`,
    );
  }
  return {
    order: parseOrderFromResponse(requireChild(root, 'Response')),
    meta: extractMeta(root),
  };
}

export function serializeOrderChangeRQ(input: AidmOrderChangeRq): string {
  const validChange = parseOrThrow(
    'OrderChangeRequest',
    orderChangeRequestSchema.safeParse(input.change),
  );
  const root = elem('OrderChangeRQ', {
    attrs: buildEnvelopeAttrs(input.meta),
    children: [
      buildPartyElem(input.meta),
      elem('Request', {
        children: [
          elem('Order', {
            children: [
              elem('OrderID', { text: validChange.orderId }),
              elem('OwnerCode', { text: input.owner }),
            ],
          }),
          elem('ChangeOrderChoice', {
            children: validChange.changes.map((c) =>
              elem('ChangeItem', {
                children: [
                  elem('ChangeTypeCode', { text: c.type }),
                  c.orderItemId ? elem('OrderItemID', { text: c.orderItemId }) : undefined,
                  c.reason ? elem('ReasonText', { text: c.reason }) : undefined,
                  ...(c.newServices ?? []).map(serviceToElem),
                ],
              }),
            ),
          }),
        ],
      }),
    ],
  });
  return serializeXml(root);
}

export function parseOrderChangeRQ(xml: string): AidmOrderChangeRq {
  const root = parseXmlSafe(xml);
  if (root.localName !== 'OrderChangeRQ') {
    throw new AidmXmlError(
      'MALFORMED_XML',
      `Expected <OrderChangeRQ>, received <${root.localName}>`,
    );
  }
  const requestEl = requireChild(root, 'Request');
  const orderEl = requireChild(requestEl, 'Order');
  const choiceEl = requireChild(requestEl, 'ChangeOrderChoice');
  const changes: OrderChange[] = children(choiceEl, 'ChangeItem').map((itemEl) => {
    const type = requireText(itemEl, 'ChangeTypeCode') as OrderChange['type'];
    const orderItemId = childText(itemEl, 'OrderItemID');
    const reason = childText(itemEl, 'ReasonText');
    const newServices = children(itemEl, 'Service').map(parseService);
    return {
      type,
      ...(orderItemId ? { orderItemId } : {}),
      ...(reason ? { reason } : {}),
      ...(newServices.length > 0 ? { newServices } : {}),
    };
  });

  const change: OrderChangeRequest = parseOrThrow(
    'OrderChangeRequest',
    orderChangeRequestSchema.safeParse({
      orderId: requireText(orderEl, 'OrderID'),
      changes,
    }),
  );

  return {
    owner: requireText(orderEl, 'OwnerCode'),
    change,
    meta: extractMeta(root),
  };
}

export function serializeOrderCancelRQ(input: AidmOrderCancelRq): string {
  const root = elem('OrderCancelRQ', {
    attrs: buildEnvelopeAttrs(input.meta),
    children: [
      buildPartyElem(input.meta),
      elem('Request', {
        children: [
          elem('Order', {
            children: [
              elem('OrderID', { text: input.orderId }),
              elem('OwnerCode', { text: input.owner }),
            ],
          }),
          input.reason ? elem('ReasonText', { text: input.reason }) : undefined,
        ],
      }),
    ],
  });
  return serializeXml(root);
}

export function parseOrderCancelRQ(xml: string): AidmOrderCancelRq {
  const root = parseXmlSafe(xml);
  if (root.localName !== 'OrderCancelRQ') {
    throw new AidmXmlError(
      'MALFORMED_XML',
      `Expected <OrderCancelRQ>, received <${root.localName}>`,
    );
  }
  const requestEl = requireChild(root, 'Request');
  const orderEl = requireChild(requestEl, 'Order');
  const reason = childText(requestEl, 'ReasonText');
  return {
    orderId: requireText(orderEl, 'OrderID'),
    owner: requireText(orderEl, 'OwnerCode'),
    ...(reason ? { reason } : {}),
    meta: extractMeta(root),
  };
}
