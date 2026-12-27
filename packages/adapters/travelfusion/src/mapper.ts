/**
 * Travelfusion Direct Connect XML ↔ ConnectAdapter pure mappers.
 *
 * All XML parsing uses `@otaip/aidm-xml`'s XXE-safe `parseXmlSafe`, and all
 * XML generation uses `serializeXml` (deterministic escaping, no DTD/entities).
 * All money amounts are formatted via decimal.js strings.
 */

import { parseXmlSafe, serializeXml, type XmlElement } from '@otaip/aidm-xml';
import type {
  BookingResult,
  BookingStatus,
  BookingStatusResult,
  CabinClass,
  CreateBookingInput,
  FareBreakdown,
  FlightOffer,
  FlightSegment,
  PassengerCount,
  PricedItinerary,
  SearchFlightsInput,
} from '@otaip/connect';
import Decimal from 'decimal.js';
import { findChild, findChildren, findChildText, xmlNode } from './xml-helpers.js';

const CABIN_NORMALIZE: Record<string, CabinClass> = {
  economy: 'economy',
  premium_economy: 'premium_economy',
  business: 'business',
  first: 'first',
  Economy: 'economy',
  PremiumEconomy: 'premium_economy',
  Business: 'business',
  First: 'first',
  Y: 'economy',
  W: 'premium_economy',
  C: 'business',
  F: 'first',
};

function toDecimalString(value: string | undefined): string {
  return new Decimal(value ?? 0).toFixed(2);
}

function mapBookingStatus(raw: string | undefined): BookingStatus {
  const normalized = (raw ?? '').toLowerCase();
  if (normalized.includes('ticket')) return 'ticketed';
  if (normalized.includes('cancel')) return 'cancelled';
  if (normalized.includes('fail') || normalized.includes('error')) return 'failed';
  if (normalized.includes('pending')) return 'payment_pending';
  if (normalized.includes('confirm') || normalized.includes('succeeded') || normalized.includes('booked')) {
    return 'confirmed';
  }
  if (normalized.includes('hold')) return 'held';
  return 'confirmed';
}

function buildCommandEnvelope(loginId: string, commandName: string, commandChildren: Array<XmlElement | undefined>): string {
  const root = xmlNode('CommandList', {
    children: [
      xmlNode(commandName, {
        attrs: { millis: '10000' },
        children: [xmlNode('LoginId', { text: loginId }), ...commandChildren],
      }),
    ],
  });
  return serializeXml(root, { includeDeclaration: true });
}

function parseSegment(segEl: XmlElement): FlightSegment {
  const originEl = findChild(segEl, 'Origin');
  const destEl = findChild(segEl, 'Destination');
  const operatorEl = findChild(segEl, 'Operator');
  const cabin = findChildText(segEl, 'CabinClass') ?? 'economy';
  const durationMinutes = findChildText(segEl, 'Duration');

  return {
    origin: findChildText(originEl, 'Code') ?? '',
    destination: findChildText(destEl, 'Code') ?? '',
    marketingCarrier: findChildText(operatorEl, 'Code') ?? '',
    flightNumber: findChildText(segEl, 'FlightNumber') ?? '',
    departure: findChildText(segEl, 'DepartDate') ?? '',
    arrival: findChildText(segEl, 'ArriveDate') ?? '',
    ...(durationMinutes ? { duration: `PT${durationMinutes}M` } : {}),
    cabinClass: CABIN_NORMALIZE[cabin] ?? 'economy',
    bookingClass: findChildText(segEl, 'BookingClass') ?? 'Y',
    ...(findChildText(segEl, 'FareBasis') ? { fareBasisCode: findChildText(segEl, 'FareBasis') } : {}),
    stops: 0,
  };
}

function parseCommandNode(xml: string, commandName: string): XmlElement {
  const doc = parseXmlSafe(xml);
  const command = findChild(doc, commandName);
  if (!command) {
    throw new Error(`Travelfusion XML response missing <${commandName}> element`);
  }
  const errorText = findChildText(command, 'GeneralInfo') ?? findChildText(command, 'ErrorText');
  const status = findChildText(command, 'Status');
  if (status && status.toLowerCase() === 'failed') {
    throw new Error(`Travelfusion ${commandName} failed: ${errorText ?? 'unknown error'}`);
  }
  return command;
}

export function buildStartRoutingXml(
  loginId: string,
  input: SearchFlightsInput,
  suppliers?: readonly string[],
): string {
  const travellerChildren: XmlElement[] = [];
  for (let i = 0; i < input.passengers.adults; i++) {
    travellerChildren.push(xmlNode('Traveller', { children: [xmlNode('Age', { text: '30' })] }));
  }
  for (let i = 0; i < (input.passengers.children ?? 0); i++) {
    const age = input.passengers.childAges?.[i] ?? 8;
    travellerChildren.push(xmlNode('Traveller', { children: [xmlNode('Age', { text: String(age) })] }));
  }
  for (let i = 0; i < (input.passengers.infants ?? 0); i++) {
    travellerChildren.push(xmlNode('Traveller', { children: [xmlNode('Age', { text: '1' })] }));
  }

  return buildCommandEnvelope(loginId, 'StartRouting', [
    xmlNode('Mode', { text: 'plane' }),
    xmlNode('Origin', {
      children: [xmlNode('Descriptor', { text: input.origin }), xmlNode('Type', { text: 'airportcode' })],
    }),
    xmlNode('Destination', {
      children: [xmlNode('Descriptor', { text: input.destination }), xmlNode('Type', { text: 'airportcode' })],
    }),
    xmlNode('OutwardDates', {
      children: [xmlNode('DateOfSearch', { text: input.departureDate })],
    }),
    ...(input.returnDate
      ? [
          xmlNode('ReturnDates', {
            children: [xmlNode('DateOfSearch', { text: input.returnDate })],
          }),
        ]
      : []),
    xmlNode('MaxChanges', { text: input.directOnly ? '0' : '2' }),
    xmlNode('TravellerList', { children: travellerChildren }),
    ...(suppliers?.length
      ? [
          xmlNode('SupplierList', {
            children: suppliers.map((s) => xmlNode('Supplier', { text: s })),
          }),
        ]
      : []),
    ...(input.currency ? [xmlNode('Currency', { text: input.currency })] : []),
  ]);
}

export function parseStartRoutingXml(
  xml: string,
  defaultCurrency: string,
  passengers: PassengerCount,
): FlightOffer[] {
  const cmd = parseCommandNode(xml, 'StartRouting');
  const routingId = findChildText(cmd, 'RoutingId') ?? 'tf-routing';
  const routerList = findChild(cmd, 'RouterList');
  const offers: FlightOffer[] = [];

  for (const router of findChildren(routerList, 'Router')) {
    const supplierCode = findChildText(router, 'Supplier') ?? 'TF';
    const groupList = findChild(router, 'GroupList');
    for (const group of findChildren(groupList, 'Group')) {
      const groupId = findChildText(group, 'Id') ?? '';
      const priceEl = findChild(group, 'Price');
      const currency = (findChildText(priceEl, 'Currency') ?? defaultCurrency).toUpperCase();
      const amount = toDecimalString(findChildText(priceEl, 'Amount'));
      const outwardList = findChild(group, 'OutwardList');
      const firstOutward = findChild(outwardList, 'Outward');
      const segmentList = findChild(firstOutward, 'SegmentList');
      const segments = findChildren(segmentList, 'Segment').map(parseSegment);
      const firstCabin = segments[0]?.cabinClass ?? 'economy';
      const validatingCarrier = segments[0]?.marketingCarrier ?? supplierCode;

      const fares: FareBreakdown[] = [
        {
          passengerType: 'adult',
          baseFare: { amount, currency },
          taxes: { amount: '0.00', currency },
          total: { amount, currency },
          count: passengers.adults,
        },
      ];

      offers.push({
        offerId: `${routingId}:${groupId || String(offers.length + 1)}`,
        supplier: 'travelfusion',
        validatingCarrier,
        segments: segments.length > 0 ? [segments] : [],
        fares,
        totalPrice: { amount, currency },
        fareType: 'published',
        cabinClass: CABIN_NORMALIZE[firstCabin] ?? 'economy',
        refundable: findChildText(priceEl, 'Refundable') === 'true',
        changeable: findChildText(priceEl, 'Changeable') === 'true',
      });
    }
  }

  return offers;
}

export function buildProcessDetailsXml(loginId: string, offerId: string): string {
  const [routingId, groupId] = offerId.split(':');
  return buildCommandEnvelope(loginId, 'ProcessDetails', [
    xmlNode('RoutingId', { text: routingId ?? offerId }),
    ...(groupId ? [xmlNode('OutwardId', { text: groupId })] : []),
  ]);
}

export function parseProcessDetailsXml(
  xml: string,
  offerId: string,
  defaultCurrency: string,
  passengers: PassengerCount,
): PricedItinerary {
  const cmd = parseCommandNode(xml, 'ProcessDetails');
  const priceEl = findChild(findChild(cmd, 'Group'), 'Price') ?? findChild(cmd, 'Price');
  const currency = (findChildText(priceEl, 'Currency') ?? defaultCurrency).toUpperCase();
  const amount = toDecimalString(findChildText(priceEl, 'Amount'));
  const taxAmount = toDecimalString(findChildText(priceEl, 'TaxAmount'));
  const baseAmount = new Decimal(amount).minus(new Decimal(taxAmount)).toFixed(2);

  return {
    offerId,
    supplier: 'travelfusion',
    totalPrice: { amount, currency },
    fares: [
      {
        passengerType: 'adult',
        baseFare: { amount: baseAmount, currency },
        taxes: { amount: taxAmount, currency },
        total: { amount, currency },
        count: passengers.adults,
      },
    ],
    fareRules: {
      refundable: findChildText(priceEl, 'Refundable') === 'true',
      changeable: findChildText(priceEl, 'Changeable') === 'true',
    },
    priceChanged: findChildText(cmd, 'PriceChanged') === 'true',
    available: findChildText(cmd, 'Available') !== 'false',
  };
}

export function buildStartBookingXml(loginId: string, input: CreateBookingInput): string {
  return buildCommandEnvelope(loginId, 'StartBooking', [
    xmlNode('TFBookingReference', { text: input.offerId }),
    xmlNode('ContactDetails', {
      children: [
        xmlNode('Email', { text: input.contact.email }),
        xmlNode('Phone', { text: input.contact.phone }),
      ],
    }),
    xmlNode('TravellerList', {
      children: input.passengers.map((p) =>
        xmlNode('Traveller', {
          children: [
            xmlNode('Title', { text: p.title ?? (p.gender === 'F' ? 'Ms' : 'Mr') }),
            xmlNode('FirstName', { text: p.firstName }),
            xmlNode('LastName', { text: p.lastName }),
            xmlNode('DateOfBirth', { text: p.dateOfBirth }),
          ],
        }),
      ),
    }),
  ]);
}

export function parseStartBookingXml(
  xml: string,
  input: CreateBookingInput,
  defaultCurrency: string,
): BookingResult {
  const cmd = parseCommandNode(xml, 'StartBooking');
  const bookingId = findChildText(cmd, 'TFBookingReference') ?? '';
  const priceEl = findChild(cmd, 'Price');
  const currency = (findChildText(priceEl, 'Currency') ?? defaultCurrency).toUpperCase();
  const amount = toDecimalString(findChildText(priceEl, 'Amount'));

  return {
    bookingId,
    supplier: 'travelfusion',
    status: mapBookingStatus(findChildText(cmd, 'Status')),
    pnr: findChildText(cmd, 'SupplierReference') ?? bookingId,
    segments: [],
    passengers: input.passengers,
    totalPrice: { amount, currency },
  };
}

export function buildCheckBookingXml(loginId: string, bookingId: string): string {
  return buildCommandEnvelope(loginId, 'CheckBooking', [
    xmlNode('TFBookingReference', { text: bookingId }),
  ]);
}

export function parseCheckBookingXml(
  xml: string,
  bookingId: string,
  defaultCurrency: string,
): BookingStatusResult {
  const cmd = parseCommandNode(xml, 'CheckBooking');
  const priceEl = findChild(cmd, 'Price');
  const currency = (findChildText(priceEl, 'Currency') ?? defaultCurrency).toUpperCase();
  const amount = toDecimalString(findChildText(priceEl, 'Amount'));
  const ticketRef = findChildText(cmd, 'TicketNumber');

  return {
    bookingId: findChildText(cmd, 'TFBookingReference') ?? bookingId,
    supplier: 'travelfusion',
    status: mapBookingStatus(findChildText(cmd, 'Status')),
    ...(findChildText(cmd, 'SupplierReference')
      ? { pnr: findChildText(cmd, 'SupplierReference') }
      : {}),
    ...(ticketRef ? { ticketNumbers: [ticketRef] } : {}),
    segments: [],
    passengers: [],
    totalPrice: { amount, currency },
  };
}

export function buildCancelBookingXml(loginId: string, bookingId: string): string {
  return buildCommandEnvelope(loginId, 'CancelBooking', [
    xmlNode('TFBookingReference', { text: bookingId }),
  ]);
}

export function parseCancelBookingXml(
  xml: string,
  bookingId: string,
): { success: boolean; message: string } {
  const cmd = parseCommandNode(xml, 'CancelBooking');
  const status = (findChildText(cmd, 'Status') ?? '').toLowerCase();
  const success = status.includes('cancel') || status.includes('succeeded');
  return {
    success,
    message:
      findChildText(cmd, 'Message') ??
      (success
        ? `Travelfusion booking ${bookingId} cancelled`
        : `Travelfusion booking ${bookingId} returned status ${status || 'unknown'}`),
  };
}
