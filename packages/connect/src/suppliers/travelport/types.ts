/**
 * Travelport+ REST JSON DTO types (Air Search / Price / Reservation / Ticketing).
 *
 * Minimal structural subset matching Travelport+ JSON Air API v11 envelopes.
 */

export interface TravelportMoney {
  value: number | string;
  currencyCode?: { value: string };
}

export interface TravelportFlight {
  id: string;
  carrier: string;
  number: string;
  operatingCarrier?: string;
  equipment?: string;
  Departure: {
    location: string;
    date: string;
    time: string;
  };
  Arrival: {
    location: string;
    date: string;
    time: string;
  };
  duration?: string;
  stops?: number;
}

export interface TravelportPassengerCriteria {
  number: number;
  passengerTypeCode: 'ADT' | 'CHD' | 'INF';
}

export interface TravelportSearchRequest {
  CatalogProductOfferingsQueryRequest: {
    CatalogProductOfferingsRequest: {
      offersPerPage: number;
      contentSourceList: string[];
      PassengerCriteria: TravelportPassengerCriteria[];
      SearchCriteriaFlight: Array<{
        departureDate: string;
        From: { value: string };
        To: { value: string };
      }>;
      SearchModifiersAir?: {
        CabinPreference?: Array<{ cabins: string[] }>;
        CarrierPreference?: Array<{ carriers: string[]; preferenceType: 'Preferred' }>;
        ConnectionPreferences?: Array<{ maxConnections: number }>;
      };
      CurrencyCode?: string;
    };
  };
}

export interface TravelportCatalogOffering {
  id: string;
  ProductBrandOptions?: Array<{
    flightRefs: string[];
    ProductBrandOffering: Array<{
      Identifier?: { value: string };
      BestCombinablePrice?: {
        Base?: number | string;
        TotalTaxes?: number | string;
        TotalPrice?: number | string;
        CurrencyCode?: { value: string };
        PriceBreakdown?: Array<{
          PassengerTypeCode?: string;
          quantity?: number;
          Amount?: {
            Base?: number | string;
            TotalTaxes?: number | string;
            Total?: number | string;
            CurrencyCode?: { value: string };
          };
        }>;
      };
      Product?: Array<{
        FlightSegment?: Array<{
          flightRef?: string;
          classOfService?: string;
          cabin?: string;
          fareBasisCode?: string;
        }>;
      }>;
      TermsAndConditions?: {
        validatingCarrier?: string;
        refundable?: boolean;
        changeable?: boolean;
        baggageAllowance?: string;
        expiryDate?: string;
      };
    }>;
  }>;
}

export interface TravelportSearchResponse {
  CatalogProductOfferingsResponse?: {
    CatalogProductOfferings?: {
      CatalogProductOffering?: TravelportCatalogOffering[];
    };
    ReferenceList?: Array<{
      '@type'?: string;
      Flight?: TravelportFlight[];
    }>;
  };
  Result?: {
    Error?: Array<{ Message?: string; StatusCode?: number }>;
  };
}

export interface TravelportPriceResponse {
  OfferListResponse?: {
    OfferID?: Array<{
      id: string;
      Price?: {
        Base?: number | string;
        TotalTaxes?: number | string;
        TotalPrice?: number | string;
        CurrencyCode?: { value: string };
      };
      PriceChanged?: boolean;
      TermsAndConditionsFull?: Array<{
        refundable?: boolean;
        changeable?: boolean;
      }>;
    }>;
  };
  Result?: {
    Error?: Array<{ Message?: string }>;
  };
}

export interface TravelportReservationResponse {
  ReservationResponse?: {
    Reservation?: {
      Identifier?: { value: string };
      Receipt?: Array<{
        Confirmation?: {
          Locator?: { value: string };
          source?: string;
        };
      }>;
      Offer?: Array<{
        Price?: {
          TotalPrice?: number | string;
          CurrencyCode?: { value: string };
        };
      }>;
      Traveler?: Array<{
        PassengerTypeCode?: string;
        gender?: string;
        PersonName?: { Given?: string; Surname?: string };
        birthDate?: string;
      }>;
      FormOfPayment?: Array<{
        PaymentCard?: unknown;
      }>;
      Ticket?: Array<{
        ticketNumber?: string;
      }>;
      status?: string;
    };
  };
  Result?: {
    Error?: Array<{ Message?: string }>;
  };
}

export interface TravelportCancelResponse {
  Result?: {
    Warning?: Array<{ Message?: string }>;
    Error?: Array<{ Message?: string }>;
  };
  status?: string;
}
