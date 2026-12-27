/**
 * Kyte NDC & LCC REST/JSON DTOs.
 */

export interface KyteAmount {
  amount: number | string;
  currency: string;
}

export interface KyteSegment {
  id: string;
  origin: string;
  destination: string;
  departureTime: string;
  arrivalTime: string;
  marketingCarrier: string;
  operatingCarrier?: string;
  flightNumber: string;
  duration?: string;
  cabin?: string;
  bookingClass?: string;
  fareBasis?: string;
  aircraft?: string;
  stops?: number;
}

export interface KyteSearchResponse {
  offers?: Array<{
    offerId: string;
    carrier: string;
    expiresAt?: string;
    totalPrice: KyteAmount;
    refundable?: boolean;
    changeable?: boolean;
    baggageAllowance?: string;
    slices: Array<{ segments: KyteSegment[] }>;
    fares?: Array<{
      passengerType: 'ADT' | 'CHD' | 'INF';
      base: KyteAmount;
      taxes: KyteAmount;
      total: KyteAmount;
      count: number;
    }>;
  }>;
  errors?: Array<{ code?: string; message?: string }>;
}

export interface KytePriceResponse {
  offerId: string;
  carrier: string;
  totalPrice: KyteAmount;
  priceChanged?: boolean;
  available?: boolean;
  refundable?: boolean;
  changeable?: boolean;
  fares?: Array<{
    passengerType: 'ADT' | 'CHD' | 'INF';
    base: KyteAmount;
    taxes: KyteAmount;
    total: KyteAmount;
    count: number;
  }>;
  errors?: Array<{ code?: string; message?: string }>;
}

export interface KyteOrderResponse {
  orderId: string;
  carrier: string;
  status: 'pending' | 'confirmed' | 'ticketed' | 'partially_ticketed' | 'cancelled' | 'completed';
  orderItems: Array<{
    orderItemId: string;
    offerItemRef: string;
    status: 'pending' | 'confirmed' | 'ticketed' | 'cancelled' | 'flown' | 'refunded';
    price: KyteAmount;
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
    amount: KyteAmount;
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
