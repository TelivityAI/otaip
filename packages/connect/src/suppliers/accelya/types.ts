/**
 * Accelya (FLX) NDC Offer/Order REST DTOs.
 */

export interface AccelyaMoney {
  amount: number | string;
  currency: string;
}

export interface AccelyaSegment {
  id: string;
  origin: string;
  destination: string;
  departureDateTime: string;
  arrivalDateTime: string;
  marketingCarrier: string;
  operatingCarrier?: string;
  flightNumber: string;
  bookingClass?: string;
  cabinClass?: string;
  fareBasisCode?: string;
  equipment?: string;
  duration?: string;
  stops?: number;
}

export interface AccelyaShopResponse {
  offers?: Array<{
    offerId: string;
    ownerCode: string;
    expiresAt?: string;
    totalAmount: AccelyaMoney;
    refundable?: boolean;
    changeable?: boolean;
    baggageAllowance?: string;
    segments: AccelyaSegment[];
    fareBreakdowns?: Array<{
      ptc: 'ADT' | 'CHD' | 'INF';
      baseFare: AccelyaMoney;
      taxes: AccelyaMoney;
      total: AccelyaMoney;
      count: number;
    }>;
  }>;
  errors?: Array<{ code?: string; detail?: string }>;
}

export interface AccelyaPriceResponse {
  offerId: string;
  ownerCode: string;
  totalAmount: AccelyaMoney;
  priceChanged?: boolean;
  available?: boolean;
  refundable?: boolean;
  changeable?: boolean;
  fareBreakdowns?: Array<{
    ptc: 'ADT' | 'CHD' | 'INF';
    baseFare: AccelyaMoney;
    taxes: AccelyaMoney;
    total: AccelyaMoney;
    count: number;
  }>;
  errors?: Array<{ code?: string; detail?: string }>;
}

export interface AccelyaOrderResponse {
  orderId: string;
  ownerCode: string;
  status: 'pending' | 'confirmed' | 'ticketed' | 'partially_ticketed' | 'cancelled' | 'completed';
  orderItems: Array<{
    orderItemId: string;
    offerItemRef: string;
    status: 'pending' | 'confirmed' | 'ticketed' | 'cancelled' | 'flown' | 'refunded';
    price: AccelyaMoney;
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
    amount: AccelyaMoney;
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
