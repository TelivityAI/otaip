/**
 * PKFARE Flight Buyer API wire-schema types.
 *
 * Derived directly from PKFARE's OpenAPI 3.0.1 YAML docs:
 *   - Shopping V10 (`POST /json/shoppingV10`)
 *   - PrecisePricing V12 (`POST /json/precisePricing_V12`)
 *   - PreciseBooking V8 (`POST /json/preciseBooking_V8`)
 *   - OrderDetail V14 (`POST /json/orderDetail/V14`)
 *   - Ticketing (`POST /json/ticketing`)
 *   - CancelOrder (`POST /json/cancel`)
 *   - WalletBalance (`POST /json/walletBalance`)
 *
 * Note: Under Signature V2 (`PK2-HMAC-SHA256`), the legacy `authentication`
 * body object is omitted and authentication is carried in `X-PK-*` headers.
 */

export interface PkfareResponse<T> {
  errorCode: string;
  errorMsg: string;
  data?: T;
}

// ============================================================
// SHOPPING V10 — POST /json/shoppingV10
// ============================================================

export interface PkfareSearchAirLeg {
  origin: string;
  destination: string;
  departureDate: string;
  cabinClass?: 'Economy' | 'PremiumEconomy' | 'Business' | 'First' | '';
  airline?: string;
}

export interface PkfareShoppingV10Request {
  search: {
    adults: number;
    children: number;
    infants: number;
    nonstop?: 0 | 1 | '';
    airline?: string;
    solutions?: number;
    searchAirLegs: PkfareSearchAirLeg[];
    returnBrandFarePrice?: 'Y' | 'N';
  };
}

export interface PkfareShoppingSegment {
  segmentId: string;
  airline: string;
  flightNum: string;
  equipment?: string;
  cabinClass?: string;
  bookingCode?: string;
  availabilityCount?: number;
  departure: string;
  arrival: string;
  departureTerminal?: string;
  arrivalTerminal?: string | null;
  flightTime?: number;
  codeShare?: 'Y' | 'N';
  opFltNo?: string | null;
  opFltAirline?: string | null;
  stopover?: string | null;
  fareBasis?: string;
  strDepartureDate?: string;
  strDepartureTime?: string;
  strArrivalDate?: string;
  strArrivalTime?: string;
}

export interface PkfareShoppingFlight {
  flightId: string;
  journeyTime?: number;
  transferCount?: number;
  /** Note: spelling matches PKFARE's published OpenAPI 3.0.1 schema. */
  segmengtIds?: string[];
  segmentIds?: string[];
}

export interface PkfareSolution {
  solutionKey?: string;
  solutionId: string;
  fareType?: 'PUBLIC' | 'PRIVATE' | string;
  currency?: string;
  adtFare?: number;
  adtTax?: number;
  chdFare?: number;
  chdTax?: number;
  infFare?: number;
  infTax?: number;
  qCharge?: number;
  journeys: {
    journey_0: string[];
    journey_1?: string[] | null;
    [key: string]: string[] | null | undefined;
  };
  platingCarrier?: string;
  brandFare?: string;
  category?: string[];
}

export interface PkfareShoppingV10Data {
  searchKey?: string;
  shoppingKey?: string;
  solutions?: PkfareSolution[];
  flights?: PkfareShoppingFlight[];
  segments?: PkfareShoppingSegment[];
}

// ============================================================
// PRECISE PRICING V12 — POST /json/precisePricing_V12
// ============================================================

export interface PkfarePricingSegment {
  airline: string;
  flightNum: string;
  departure: string;
  departureDate: string;
  departureTime: string;
  arrival: string;
  arrivalDate: string;
  arrivalTime: string;
  bookingCode: string;
}

export interface PkfarePrecisePricingV12Request {
  pricing: {
    solutionId: string;
    journeys: Record<string, PkfarePricingSegment[]>;
    adults: number;
    children: number;
    infants: number;
  };
}

export interface PkfarePrecisePricingV12Data {
  solution?: PkfareSolution;
}

// ============================================================
// PRECISE BOOKING V8 — POST /json/preciseBooking_V8
// ============================================================

export interface PkfarePassengerInput {
  passengerIndex: number;
  birthday: string;
  firstName: string;
  lastName: string;
  nationality: string;
  psgType: 'ADT' | 'CHD' | 'INF';
  sex: 'M' | 'F';
  cardType?: 'P' | 'ID' | string;
  cardNum?: string;
  cardExpiredDate?: string;
  ffpNumber?: string;
  ffpAirline?: string;
}

export interface PkfareContactInput {
  name: string;
  email: string;
  telCode: string;
  mobile: string;
}

export interface PkfarePreciseBookingV8Request {
  booking: {
    passengers: PkfarePassengerInput[];
    contact: PkfareContactInput;
    solution: {
      solutionId: string;
    };
  };
}

export interface PkfarePreciseBookingV8Data {
  orderNum: string;
  pnr?: string;
  solution?: PkfareSolution;
}

// ============================================================
// ORDER DETAIL V14 — POST /json/orderDetail/V14
// ============================================================

export interface PkfareOrderDetailV14Request {
  data: {
    orderNum: string;
    includeFields?: string;
    includeOrderTypes?: Array<'O' | 'V' | 'C' | 'R'>;
  };
}

export interface PkfareOrderPassenger {
  firstName?: string;
  lastName?: string;
  birthday?: string;
  psgType?: 'ADT' | 'CHD' | 'INF';
  sex?: 'M' | 'F';
  ticketNum?: string;
  tktNum?: string;
}

export interface PkfareOrderJourneySegment {
  airline?: string;
  flightNum?: string;
  departure?: string;
  arrival?: string;
  departureDate?: string;
  departureTime?: string;
  arrivalDate?: string;
  arrivalTime?: string;
  cabinClass?: string;
  bookingCode?: string;
  opFltAirline?: string;
  equipment?: string;
}

export interface PkfareOriginOrder {
  orderStatus?: string;
  orderNum?: string;
  refOrderNum?: string;
  orderType?: 'O' | 'V' | 'C' | 'R';
  pnr?: string;
  airlinePnr?: string;
  createdTime?: string;
  payAmount?: number;
  currency?: string;
  passengers?: PkfareOrderPassenger[];
  journeys?: Record<string, PkfareOrderJourneySegment[]>;
  solutions?: PkfareSolution[];
}

export interface PkfareOrderDetailV14Data {
  curOrderNum?: string;
  originOrder?: PkfareOriginOrder;
}

// ============================================================
// TICKETING — POST /json/ticketing
// ============================================================

export interface PkfareTicketingRequest {
  ticketing: {
    orderNum: string;
    PNR?: string;
    email?: string;
    name?: string;
    telNum?: string;
  };
}

export interface PkfareTicketingData {
  orderNum: string;
  orderAmount?: number;
  transactionExpense?: number;
  payAmount?: number;
}

// ============================================================
// CANCEL ORDER — POST /json/cancel
// ============================================================

export interface PkfareCancelRequest {
  cancel: {
    orderNum: string;
    virtualPnr?: string;
  };
}

// ============================================================
// WALLET BALANCE — POST /json/walletBalance
// ============================================================

export interface PkfareWalletBalanceData {
  mainWallet?: Array<{
    buyerCode?: string;
    currency?: string;
    accountStatus?: string;
    balance?: number;
  }>;
}
