/**
 * PKFARE REST/JSON DTOs.
 */

export interface PkfareEnvelope<T> {
  errorCode: string;
  errorMsg?: string;
  data?: T;
}

export interface PkfareSegment {
  airline: string;
  operatingCarrier?: string;
  flightNum: string;
  departure: string;
  arrival: string;
  departureDate: string;
  arrivalDate: string;
  flightTime?: number;
  cabinClass?: string;
  bookingCode?: string;
  fareBasis?: string;
  equipment?: string;
  stopQuantity?: number;
}

export interface PkfareJourney {
  segments: PkfareSegment[];
}

export interface PkfareSolution {
  solutionId: string;
  platingCarrier: string;
  currency: string;
  adtFare?: number | string;
  adtTax?: number | string;
  chdFare?: number | string;
  chdTax?: number | string;
  infFare?: number | string;
  infTax?: number | string;
  totalPrice?: number | string;
  fareType?: 'PUBLIC' | 'PRIVATE' | 'NET';
  refundable?: boolean;
  changeable?: boolean;
  baggageAllowance?: string;
  journeys: PkfareJourney[];
}

export interface PkfareShoppingResponse {
  solutions?: PkfareSolution[];
}

export interface PkfarePricingResponse {
  solutionId: string;
  currency: string;
  totalPrice?: number | string;
  adtFare?: number | string;
  adtTax?: number | string;
  chdFare?: number | string;
  chdTax?: number | string;
  infFare?: number | string;
  infTax?: number | string;
  priceChanged?: boolean;
  available?: boolean;
  refundable?: boolean;
  changeable?: boolean;
}

export interface PkfareBookingResponse {
  orderNum: string;
  pnr?: string;
  airlinePnr?: string;
  status?: string;
  currency?: string;
  totalPrice?: number | string;
  ticketDeadline?: string;
  ticketNums?: string[];
  journeys?: PkfareJourney[];
  passengers?: Array<{
    psgType?: 'ADT' | 'CHD' | 'INF';
    sex?: 'M' | 'F';
    firstName?: string;
    lastName?: string;
    birthday?: string;
  }>;
}

export interface PkfareCancelResponse {
  orderNum: string;
  status?: string;
  message?: string;
}
