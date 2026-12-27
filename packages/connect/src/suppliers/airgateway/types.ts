/**
 * AirGateway pure NDC REST/JSON DTOs.
 */

export interface AirGatewayAmount {
  value: number | string;
  currency: string;
}

export interface AirGatewaySegment {
  segmentKey: string;
  departure: { airportCode: string; dateTime: string };
  arrival: { airportCode: string; dateTime: string };
  marketingCarrier: { airlineID: string; flightNumber: string };
  operatingCarrier?: { airlineID: string };
  duration?: string;
  cabin?: string;
  classOfService?: string;
  fareBasisCode?: string;
  aircraftCode?: string;
  stops?: number;
}

export interface AirGatewayAirShoppingResponse {
  offers?: Array<{
    offerID: string;
    owner: string;
    expiration?: string;
    price: AirGatewayAmount;
    refundable?: boolean;
    changeable?: boolean;
    baggageAllowance?: string;
    flights: Array<{ segments: AirGatewaySegment[] }>;
    fares?: Array<{
      passengerType: 'ADT' | 'CHD' | 'INF';
      base: AirGatewayAmount;
      taxes: AirGatewayAmount;
      total: AirGatewayAmount;
      count: number;
    }>;
  }>;
  errors?: Array<{ code?: string; detail?: string }>;
}

export interface AirGatewayOfferPriceResponse {
  offerID: string;
  owner: string;
  price: AirGatewayAmount;
  priceChanged?: boolean;
  available?: boolean;
  refundable?: boolean;
  changeable?: boolean;
  fares?: Array<{
    passengerType: 'ADT' | 'CHD' | 'INF';
    base: AirGatewayAmount;
    taxes: AirGatewayAmount;
    total: AirGatewayAmount;
    count: number;
  }>;
  errors?: Array<{ code?: string; detail?: string }>;
}

export interface AirGatewayOrderResponse {
  id: string;
  owner: string;
  status: 'pending' | 'confirmed' | 'ticketed' | 'partially_ticketed' | 'cancelled' | 'completed';
  orderItems: Array<{
    orderItemId: string;
    offerItemRef: string;
    status: 'pending' | 'confirmed' | 'ticketed' | 'cancelled' | 'flown' | 'refunded';
    price: AirGatewayAmount;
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
    amount: AirGatewayAmount;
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
  errors?: Array<{ code?: string; detail?: string }>;
}
