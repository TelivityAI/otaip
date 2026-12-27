/**
 * Verteil NDC REST JSON DTOs (AirShopping / OfferPrice / OrderCreate /
 * OrderRetrieve / OrderChange / OrderCancel).
 */

export interface VerteilAmount {
  value: number | string;
  code: string;
}

export interface VerteilFlightSegment {
  segmentKey: string;
  departure: { airportCode: string; date: string; time: string };
  arrival: { airportCode: string; date: string; time: string };
  marketingCarrier: { airlineId: string; flightNumber: string };
  operatingCarrier?: { airlineId: string };
  equipment?: { aircraftCode?: string };
  classOfService?: string;
  cabin?: string;
  fareBasisCode?: string;
  duration?: string;
  stops?: number;
}

export interface VerteilAirShoppingResponse {
  offers?: Array<{
    offerId: string;
    owner: string;
    expiresAt?: string;
    totalPrice: VerteilAmount;
    refundable?: boolean;
    changeable?: boolean;
    baggageAllowance?: string;
    segments: VerteilFlightSegment[];
    fares?: Array<{
      passengerType: 'ADT' | 'CHD' | 'INF';
      base: VerteilAmount;
      taxes: VerteilAmount;
      total: VerteilAmount;
      count: number;
    }>;
  }>;
  errors?: Array<{ code?: string; message?: string }>;
}

export interface VerteilOfferPriceResponse {
  offerId: string;
  owner: string;
  totalPrice: VerteilAmount;
  priceChanged?: boolean;
  available?: boolean;
  refundable?: boolean;
  changeable?: boolean;
  fares?: Array<{
    passengerType: 'ADT' | 'CHD' | 'INF';
    base: VerteilAmount;
    taxes: VerteilAmount;
    total: VerteilAmount;
    count: number;
  }>;
  errors?: Array<{ code?: string; message?: string }>;
}

export interface VerteilOrderResponse {
  orderId: string;
  owner: string;
  status: 'pending' | 'confirmed' | 'ticketed' | 'partially_ticketed' | 'cancelled' | 'completed';
  orderItems: Array<{
    orderItemId: string;
    offerItemRef: string;
    status: 'pending' | 'confirmed' | 'ticketed' | 'cancelled' | 'flown' | 'refunded';
    price: VerteilAmount;
    services: Array<{
      serviceId: string;
      type: 'flight' | 'seat' | 'baggage' | 'meal' | 'lounge' | 'insurance' | 'ancillary';
      description?: string;
      flight?: {
        marketingCarrier: string;
        flightNumber: string;
        operatingCarrier?: string;
        origin: string;
        destination: string;
        departureDateTime: string;
        arrivalDateTime: string;
        durationMinutes: number;
        cabinClass?: 'economy' | 'premium_economy' | 'business' | 'first';
        bookingClass?: string;
        fareBasis?: string;
      };
    }>;
  }>;
  passengers: Array<{
    passengerId: string;
    passengerType: 'ADT' | 'CHD' | 'INF';
    givenName: string;
    surname: string;
    dateOfBirth?: string;
    gender?: 'Male' | 'Female' | 'Undisclosed';
    email?: string;
    phone?: string;
  }>;
  payments?: Array<{
    paymentId: string;
    method: 'credit_card' | 'cash' | 'invoice' | 'other';
    amount: VerteilAmount;
    status: 'pending' | 'completed' | 'failed' | 'refunded';
    processedAt?: string;
  }>;
  ticketDocuments?: Array<{
    ticketNumber: string;
    documentType: 'ET' | 'EMD_A' | 'EMD_S';
    passengerRef: string;
    couponNumbers: number[];
    issueDate: string;
  }>;
  createdAt?: string;
  updatedAt?: string;
  errors?: Array<{ code?: string; message?: string }>;
}
