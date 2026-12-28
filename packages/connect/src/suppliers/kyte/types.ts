/**
 * Kyte API v3 (`v3.1.28`) wire-schema types.
 *
 * Derived directly from the embedded OpenAPI 3.0.3 spec in:
 *   https://docs.gokyte.com/v3/index.html
 *
 * Important: Kyte represents ALL monetary amounts as integers in the
 * currency's smallest denomination (minor units) paired with
 * `Currency { code, decimals }`.
 */

export interface KyteError {
  code: string;
  message: string;
  source?: string;
  contextId?: string;
}

export interface KyteWarning {
  code?: string;
  message?: string;
  source?: string;
}

export interface KyteCurrency {
  code: string;
  decimals: number;
}

export interface KyteAirline {
  code: string;
  name: string;
  alliance?: string;
}

export interface KyteAircraft {
  code: string;
  name?: string;
}

export interface KyteAirport {
  code: string;
  name: string;
}

export interface KyteTimeAndPlace {
  airport: KyteAirport;
  terminal?: string;
  date: string;
  time: string;
  changeOfDay?: number;
}

export interface KyteCostElement {
  code: string;
  type: 'base' | 'tax' | 'surcharge' | 'misc' | 'discount' | 'serviceFee';
  amount: number;
  description?: string;
}

export interface KyteCost {
  id: string;
  category?: 'fare' | 'ancillary' | 'serviceFee' | 'tax' | 'surcharge' | 'fee';
  type: string;
  price: number;
  breakdown?: KyteCostElement[];
  passengerId?: string;
  segments?: string[];
  name?: string;
}

export interface KyteBaseResponse {
  errors?: KyteError[];
  warnings?: KyteWarning[];
  possibleActions?: Record<string, Record<string, string>>;
  actionList?: Record<string, unknown>;
}

// ============================================================
// SHOP — POST /api/v3/flights/shop
// ============================================================

export interface KyteJourneyDate {
  main: string;
  time?: string;
  type?: 'departure';
  flexibilityRange?: number;
}

export interface KyteJourney {
  id?: string;
  date: KyteJourneyDate;
  departureAirport: string;
  arrivalAirport: string;
  action?: 'add' | 'remove' | 'update';
}

export interface KyteSearchPassenger {
  age?: number;
  seatRequested?: boolean;
}

export type KyteCabinType = 'economy' | 'premiumEconomy' | 'business' | 'first';

export interface KyteShopFlightsRequest {
  journeys: KyteJourney[];
  exactMatch?: boolean;
  nonStopFlight?: boolean;
  cabinType?: KyteCabinType;
  flexibility?: 'lowest' | 'low' | 'flexible';
  fareType?: 'public' | 'negociated' | 'corporate';
  passengers: KyteSearchPassenger[];
  miniFareRule?: boolean;
  splitOffer?: boolean;
  originCurrency?: boolean;
}

export interface KyteFlightSegment {
  id: string;
  marketingCarrier: KyteAirline;
  operatingCarrier?: KyteAirline;
  flightNumber: string;
  duration: number;
  aircraft?: KyteAircraft;
  departure: KyteTimeAndPlace;
  arrival: KyteTimeAndPlace;
  status: 'ok' | 'delayed' | 'cancelled';
}

export interface KyteFlightSolution {
  id: string;
  segments: KyteFlightSegment[];
  totalDuration: number;
  journeyLegId: string;
}

export interface KyteJourneyLeg {
  id: string;
  departureAirport: string;
  arrivalAirport: string;
  flightSolutions: string[];
}

export interface KytePricedPassenger {
  id: string;
  type: 'adult' | 'teen' | 'child' | 'infant';
  price: number;
  priceBreakdown: KyteCostElement[];
}

export interface KyteFare {
  id: string;
  name: string;
  segments: string[];
  passengers: string[];
  description?: string[];
  fareClass: string;
  fareBasisCode?: string;
  cabinType: KyteCabinType;
  fareType?: string[];
}

export interface KyteOffer {
  id: string;
  flightSolutions: string[];
  singleJourneyLeg?: boolean;
  owner: string;
  expiration: string;
  priceGuaranteeExpiration?: string;
  totalPrice: number;
  currency: KyteCurrency;
  passengers: KytePricedPassenger[];
  fares: Record<string, KyteFare>;
}

export interface KyteShopFlightResponse extends KyteBaseResponse {
  legs: Record<string, KyteJourneyLeg>;
  flightSolutions: Record<string, KyteFlightSolution>;
  offers: Record<string, KyteOffer>;
}

// ============================================================
// OFFER DETAILS — POST /api/v3/flights/shop/offer-details
// ============================================================

export interface KyteOfferDetailsRequest {
  offerIds: string[];
  passengers?: Array<{ id: string; firstName?: string; lastName?: string }>;
}

export interface KyteOfferDetails {
  id: string;
  disclosures: unknown[];
  baggageAllowance: unknown[];
  servicingFees: unknown[];
  fares?: Record<string, KyteFare>;
  amount?: number;
  currency?: KyteCurrency;
  expiration?: string;
}

export interface KyteOfferDetailsResponse extends KyteBaseResponse {
  details?: Record<string, KyteOfferDetails>;
}

// ============================================================
// BOOK — POST /api/v3/flights/book
// ============================================================

export interface KytePhoneNumber {
  countryCode: string;
  number: string;
  type?: 'Home' | 'Mobile' | 'Emergency' | 'Office';
}

export interface KyteContactInformation {
  email?: string;
  phone: KytePhoneNumber[];
}

export interface KyteCompletePassenger {
  id: string;
  firstName: string;
  middleName?: string;
  lastName: string;
  dateOfBirth?: string;
  gender: 'male' | 'female' | 'other' | 'undisclosed' | 'unspecified';
  title: 'mr' | 'mrs' | 'ms' | 'miss' | 'master';
  contactInformation?: KyteContactInformation;
  type?: 'adult' | 'teen' | 'child' | 'infant';
}

export interface KyteBookFlightRequest {
  offerIds?: string[];
  passengers: KyteCompletePassenger[];
  languageCode?: string;
}

export type KyteBookingStatus = 'valid' | 'expired' | 'cancelled';
export type KyteTicketStatus =
  | 'cancelled'
  | 'notTicketed'
  | 'partiallyTicketed'
  | 'ticketed'
  | 'ticketedNoItinerary'
  | 'ticketed-disrupted'
  | 'heldBooking';

export interface KyteBookFlightResponse extends KyteBaseResponse {
  id: string;
  status: KyteBookingStatus;
  ticketStatus: KyteTicketStatus;
  totalCost: number;
  currentBalance: number;
  currency: KyteCurrency;
  acceptedPaymentMethods: string[];
  ticketTimeLimit?: string;
  itineraryRef?: string;
}

// ============================================================
// RETRIEVE / COMMIT — POST /api/v3/flights/book/{retrieve|commit}/{bookingId}
// ============================================================

export type KyteRequestedInfo =
  | 'PNR'
  | 'passengerDetails'
  | 'itinerary'
  | 'ancillaries'
  | 'ticketInfo'
  | 'paymentInfo'
  | 'pricingBreakdown'
  | 'fees'
  | 'pricingBySegment'
  | 'fareInfo';

export interface KyteRetrieveBookingRequest {
  requestedInfo: KyteRequestedInfo[];
  forceRefresh?: boolean;
}

export interface KyteBookingReference {
  owner: string;
  reference: string;
}

export interface KyteTicket {
  type: 'eTicket' | 'EMD';
  number: string;
  passengerId: string;
}

export interface KyteItinerary {
  legs: Record<string, KyteJourneyLeg>;
  flightSolutions: Record<string, KyteFlightSolution>;
}

export interface KyteCompleteBooking {
  id: string;
  status: KyteBookingStatus;
  ticketStatus: KyteTicketStatus;
  totalCost: number;
  currentBalance: number;
  currency: KyteCurrency;
  acceptedPaymentMethods: string[];
  ticketingCarrier: KyteAirline;
  ticketTimeLimit?: string;
  itineraryRef?: string;
  bookingRef?: KyteBookingReference[];
  itinerary?: KyteItinerary;
  passengers?: Array<{
    id?: string;
    firstName?: string;
    lastName?: string;
    dateOfBirth?: string;
    gender?: string;
    title?: string;
    type?: 'adult' | 'teen' | 'child' | 'infant';
  }>;
  ticketDetails?: KyteTicket[];
  pricingBreakdown?: KyteCost[];
  fares?: Record<string, KyteFare>;
}

export interface KyteRetrieveBookingResponse extends KyteBaseResponse {
  booking?: KyteCompleteBooking;
}

export interface KyteCommitBookingResponse extends KyteBaseResponse {
  booking?: KyteCompleteBooking;
}

// ============================================================
// CANCEL / RESHOP — POST /api/v3/booking/*
// ============================================================

export interface KyteEstimateCancelRequest {
  retainItinerary?: boolean;
  refundTo?: 'originalFoP' | 'voucher' | 'retainTicket' | 'points';
}

export interface KyteEstimateCancelResponse extends KyteBaseResponse {
  status: 'ok' | 'failed';
  estimationId?: string;
  amount?: number;
  feeApplied?: number;
  currency?: KyteCurrency;
}

export interface KyteConfirmChangeResponse extends KyteBaseResponse {
  status: 'ok' | 'failed';
  bookings?: KyteCompleteBooking[];
  vouchers?: unknown[];
}

export interface KyteReshopFlightsRequest {
  journeys?: KyteJourney[];
  cabinType?: KyteCabinType;
}

export interface KyteReshopFlightResponse extends KyteShopFlightResponse {}
