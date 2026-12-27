/**
 * TPConnects (Iris) NDC REST/JSON DTOs.
 */

export interface TpconnectsAmount {
  value: number | string;
  currency: string;
}

export interface TpconnectsSegment {
  segmentId: string;
  departure: { airport: string; dateTime: string };
  arrival: { airport: string; dateTime: string };
  marketingCarrier: string;
  operatingCarrier?: string;
  flightNumber: string;
  duration?: string;
  cabin?: string;
  bookingClass?: string;
  fareBasisCode?: string;
  equipment?: string;
  stops?: number;
}

export interface TpconnectsShopResponse {
  offers?: Array<{
    offerId: string;
    owner: string;
    expiresAt?: string;
    totalPrice: TpconnectsAmount;
    refundable?: boolean;
    changeable?: boolean;
    baggageAllowance?: string;
    journeys: Array<{ segments: TpconnectsSegment[] }>;
    fares?: Array<{
      passengerType: 'ADT' | 'CHD' | 'INF';
      base: TpconnectsAmount;
      taxes: TpconnectsAmount;
      total: TpconnectsAmount;
      count: number;
    }>;
  }>;
  errors?: Array<{ code?: string; message?: string }>;
}

export interface TpconnectsPriceResponse {
  offerId: string;
  owner: string;
  totalPrice: TpconnectsAmount;
  priceChanged?: boolean;
  available?: boolean;
  refundable?: boolean;
  changeable?: boolean;
  fares?: Array<{
    passengerType: 'ADT' | 'CHD' | 'INF';
    base: TpconnectsAmount;
    taxes: TpconnectsAmount;
    total: TpconnectsAmount;
    count: number;
  }>;
  errors?: Array<{ code?: string; message?: string }>;
}

export interface TpconnectsOrderResponse {
  orderId: string;
  owner: string;
  status: 'pending' | 'confirmed' | 'ticketed' | 'partially_ticketed' | 'cancelled' | 'completed';
  orderItems: Array<{
    orderItemId: string;
    offerItemRef: string;
    status: 'pending' | 'confirmed' | 'ticketed' | 'cancelled' | 'flown' | 'refunded';
    price: TpconnectsAmount;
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
    amount: TpconnectsAmount;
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
