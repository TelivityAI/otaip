/**
 * BookingReference bridge — PNR ↔ Order mapping.
 *
 * The travel industry is mid-transition. Some carriers use PNRs (GDS),
 * some use Orders (ONE Order / NDC). OTAIP agents accept
 * BookingReference and let the adapter/router decide the underlying
 * model.
 *
 * Queue management stays PNR-only. Orders use event-driven status
 * changes (OrderEvent), not queues.
 *
 * Usage:
 *   const ref = createPnrReference('ABC123', 'AMADEUS');
 *   const ref = createOrderReference('ORD-001', 'BA');
 *   if (isPnrReference(ref)) { ... }
 *   if (isOrderReference(ref)) { ... }
 */

import type { Order, OrderPassenger } from './types.js';

// ─────────────────────────────────────────────────────────────────────────────
// BookingReference — the union type
// ─────────────────────────────────────────────────────────────────────────────

export interface PnrReference {
  readonly type: 'pnr';
  /** 5-8 character alphanumeric record locator. */
  readonly recordLocator: string;
  /** GDS system that owns the PNR. */
  readonly gds?: string;
  /** Airline code (for airline-hosted PNRs). */
  readonly airline?: string;
}

export interface OrderReference {
  readonly type: 'order';
  /** Unique order ID from the carrier/supplier. */
  readonly orderId: string;
  /** Order owner airline code. */
  readonly owner: string;
}

export type BookingReference = PnrReference | OrderReference;

// ─────────────────────────────────────────────────────────────────────────────
// Constructors
// ─────────────────────────────────────────────────────────────────────────────

export function createPnrReference(
  recordLocator: string,
  gds?: string,
  airline?: string,
): PnrReference {
  return { type: 'pnr', recordLocator, gds, airline };
}

export function createOrderReference(
  orderId: string,
  owner: string,
): OrderReference {
  return { type: 'order', orderId, owner };
}

// ─────────────────────────────────────────────────────────────────────────────
// Type guards
// ─────────────────────────────────────────────────────────────────────────────

export function isPnrReference(ref: BookingReference): ref is PnrReference {
  return ref.type === 'pnr';
}

export function isOrderReference(ref: BookingReference): ref is OrderReference {
  return ref.type === 'order';
}

// ─────────────────────────────────────────────────────────────────────────────
// Mapping utilities
// ─────────────────────────────────────────────────────────────────────────────

/**
 * Extract a human-readable booking identifier from either reference type.
 * For PNR: the record locator. For Order: the order ID.
 */
export function getBookingIdentifier(ref: BookingReference): string {
  return isPnrReference(ref) ? ref.recordLocator : ref.orderId;
}

/**
 * Extract the responsible party (GDS or airline) from either reference type.
 */
export function getBookingOwner(ref: BookingReference): string | undefined {
  return isPnrReference(ref) ? (ref.airline ?? ref.gds) : ref.owner;
}

/**
 * Convert a PNR-style passenger record to the Order passenger model.
 *
 * This is the bridge function that adapters use when converting
 * GDS PNR data to the Order model. The inverse (Order → PNR) is
 * handled by the PnrBuilder agent.
 */
export function pnrPassengerToOrderPassenger(
  pnr: {
    lastName: string;
    firstName: string;
    title?: string;
    passengerType: 'ADT' | 'CHD' | 'INF';
    dateOfBirth?: string;
    gender?: 'M' | 'F';
    email?: string;
    phone?: string;
    passportNumber?: string;
    passportExpiry?: string;
    passportCountry?: string;
    nationality?: string;
  },
  passengerId: string,
): OrderPassenger {
  return {
    passengerId,
    passengerType: pnr.passengerType,
    givenName: pnr.firstName,
    surname: pnr.lastName,
    title: pnr.title,
    dateOfBirth: pnr.dateOfBirth,
    gender: pnr.gender === 'M' ? 'Male' : pnr.gender === 'F' ? 'Female' : undefined,
    email: pnr.email,
    phone: pnr.phone,
    travelDocument:
      pnr.passportNumber && pnr.passportCountry && pnr.nationality && pnr.passportExpiry
        ? {
            documentType: 'passport',
            documentNumber: pnr.passportNumber,
            issuingCountry: pnr.passportCountry,
            expiryDate: pnr.passportExpiry,
            nationality: pnr.nationality,
          }
        : undefined,
  };
}

/**
 * Create a BookingReference from an Order object.
 */
export function orderToReference(order: Order): OrderReference {
  return createOrderReference(order.orderId, order.owner);
}

/**
 * Determine whether a booking reference points to a system that
 * supports Order operations. Used by GdsNdcRouter to decide whether
 * to use OrderCreate or PNR-based booking.
 */
export function supportsOrderModel(ref: BookingReference): boolean {
  return ref.type === 'order';
}

// ─────────────────────────────────────────────────────────────────────────────
// PNR ↔ Order reconciliation helper
// ─────────────────────────────────────────────────────────────────────────────

export interface PnrPassengerSnapshot {
  readonly firstName: string;
  readonly lastName: string;
  readonly passengerType: 'ADT' | 'CHD' | 'INF';
}

export interface PnrSegmentSnapshot {
  readonly origin: string;
  readonly destination: string;
  readonly marketingCarrier: string;
  readonly flightNumber: string;
  readonly departureDateTime: string;
  readonly operatingCarrier?: string;
}

export interface PnrReconciliationSnapshot {
  readonly recordLocator: string;
  readonly gds?: string;
  readonly airline?: string;
  readonly passengers: readonly PnrPassengerSnapshot[];
  readonly segments?: readonly PnrSegmentSnapshot[];
  readonly ticketNumbers?: readonly string[];
}

export type ReconciliationDiscrepancyKind =
  | 'owner_mismatch'
  | 'passenger_count_mismatch'
  | 'passenger_name_mismatch'
  | 'passenger_type_mismatch'
  | 'segment_count_mismatch'
  | 'segment_mismatch'
  | 'ticket_missing_in_order'
  | 'ticket_missing_in_pnr';

export interface ReconciliationDiscrepancy {
  readonly kind: ReconciliationDiscrepancyKind;
  readonly field: string;
  readonly pnrValue?: string;
  readonly orderValue?: string;
  readonly message: string;
}

export interface PnrOrderReconciliationResult {
  readonly recordLocator: string;
  readonly orderId: string;
  readonly matched: boolean;
  readonly discrepancies: readonly ReconciliationDiscrepancy[];
}

function normToken(value: string): string {
  return value.trim().toUpperCase();
}

function normFlightKey(
  carrier: string,
  flightNumber: string,
  origin: string,
  destination: string,
  departureDateTime: string,
): string {
  const num = flightNumber.trim().replace(/^0+/, '') || '0';
  const depDate = departureDateTime.trim().slice(0, 10);
  return `${normToken(carrier)}${num}:${normToken(origin)}-${normToken(destination)}:${depDate}`;
}

/**
 * Compare a PNR snapshot against an AIDM Order and report structural discrepancies.
 *
 * Uses strict normalized equality for names, carriers, routes, departure dates,
 * and ticket numbers without guessing carrier-specific equivalence rules.
 */
export function reconcilePnrWithOrder(
  pnr: PnrReconciliationSnapshot,
  order: Order,
): PnrOrderReconciliationResult {
  const discrepancies: ReconciliationDiscrepancy[] = [];

  if (pnr.airline && normToken(pnr.airline) !== normToken(order.owner)) {
    discrepancies.push({
      kind: 'owner_mismatch',
      field: 'owner',
      pnrValue: pnr.airline,
      orderValue: order.owner,
      message: `PNR airline '${pnr.airline}' does not match Order owner '${order.owner}'`,
    });
  }

  // TODO: DOMAIN_QUESTION: [NDC] Confirm fuzzy passenger name matching rules (middle names, titles, diacritics, truncation, and infant-in-lap association) for PNR-to-Order reconciliation.
  if (pnr.passengers.length !== order.passengers.length) {
    discrepancies.push({
      kind: 'passenger_count_mismatch',
      field: 'passengers',
      pnrValue: String(pnr.passengers.length),
      orderValue: String(order.passengers.length),
      message: `PNR has ${pnr.passengers.length} passenger(s), Order has ${order.passengers.length}`,
    });
  } else {
    const pnrPax = [...pnr.passengers].sort((a, b) =>
      `${normToken(a.lastName)}/${normToken(a.firstName)}`.localeCompare(
        `${normToken(b.lastName)}/${normToken(b.firstName)}`,
      ),
    );
    const orderPax = [...order.passengers].sort((a, b) =>
      `${normToken(a.surname)}/${normToken(a.givenName)}`.localeCompare(
        `${normToken(b.surname)}/${normToken(b.givenName)}`,
      ),
    );
    for (let i = 0; i < pnrPax.length; i++) {
      const pp = pnrPax[i]!;
      const op = orderPax[i]!;
      const pnrName = `${normToken(pp.lastName)}/${normToken(pp.firstName)}`;
      const orderName = `${normToken(op.surname)}/${normToken(op.givenName)}`;
      if (pnrName !== orderName) {
        discrepancies.push({
          kind: 'passenger_name_mismatch',
          field: `passengers[${i}]`,
          pnrValue: pnrName,
          orderValue: orderName,
          message: `Passenger name mismatch: PNR '${pnrName}' vs Order '${orderName}'`,
        });
      } else if (pp.passengerType !== op.passengerType) {
        discrepancies.push({
          kind: 'passenger_type_mismatch',
          field: `passengers[${i}].passengerType`,
          pnrValue: pp.passengerType,
          orderValue: op.passengerType,
          message: `Passenger type mismatch for '${pnrName}': PNR '${pp.passengerType}' vs Order '${op.passengerType}'`,
        });
      }
    }
  }

  // TODO: DOMAIN_QUESTION: [NDC] Confirm whether codeshare operating-carrier segments should reconcile as equivalent to marketing-carrier flight numbers across GDS and ONE Order.
  if (pnr.segments !== undefined) {
    const orderFlights = order.orderItems.flatMap((item) =>
      item.services.filter((s) => s.type === 'flight' && s.flight !== undefined).map((s) => s.flight!),
    );
    if (pnr.segments.length !== orderFlights.length) {
      discrepancies.push({
        kind: 'segment_count_mismatch',
        field: 'segments',
        pnrValue: String(pnr.segments.length),
        orderValue: String(orderFlights.length),
        message: `PNR has ${pnr.segments.length} flight segment(s), Order has ${orderFlights.length}`,
      });
    } else {
      const pnrKeys = pnr.segments
        .map((s) =>
          normFlightKey(s.marketingCarrier, s.flightNumber, s.origin, s.destination, s.departureDateTime),
        )
        .sort();
      const orderKeys = orderFlights
        .map((f) =>
          normFlightKey(f.marketingCarrier, f.flightNumber, f.origin, f.destination, f.departureDateTime),
        )
        .sort();
      for (let i = 0; i < pnrKeys.length; i++) {
        if (pnrKeys[i] !== orderKeys[i]) {
          discrepancies.push({
            kind: 'segment_mismatch',
            field: `segments[${i}]`,
            pnrValue: pnrKeys[i],
            orderValue: orderKeys[i],
            message: `Flight segment mismatch: PNR '${pnrKeys[i]}' vs Order '${orderKeys[i]}'`,
          });
        }
      }
    }
  }

  if (pnr.ticketNumbers !== undefined) {
    const normTicket = (t: string): string => t.replace(/[\s-]/g, '').trim();
    const pnrTickets = new Set(pnr.ticketNumbers.map(normTicket).filter(Boolean));
    const orderTickets = new Set(order.ticketDocuments.map((d) => normTicket(d.ticketNumber)).filter(Boolean));

    for (const ticket of [...pnrTickets].sort()) {
      if (!orderTickets.has(ticket)) {
        discrepancies.push({
          kind: 'ticket_missing_in_order',
          field: 'ticketDocuments',
          pnrValue: ticket,
          message: `Ticket '${ticket}' present in PNR is missing from Order`,
        });
      }
    }
    for (const ticket of [...orderTickets].sort()) {
      if (!pnrTickets.has(ticket)) {
        discrepancies.push({
          kind: 'ticket_missing_in_pnr',
          field: 'ticketDocuments',
          orderValue: ticket,
          message: `Ticket '${ticket}' present in Order is missing from PNR`,
        });
      }
    }
  }

  return {
    recordLocator: pnr.recordLocator,
    orderId: order.orderId,
    matched: discrepancies.length === 0,
    discrepancies,
  };
}
