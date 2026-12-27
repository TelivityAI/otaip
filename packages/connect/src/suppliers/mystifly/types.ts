/**
 * Mystifly (MyFareBox) REST/JSON DTOs.
 */

export interface MystiflyAmount {
  Amount: number | string;
  CurrencyCode: string;
}

export interface MystiflyError {
  Code?: string;
  Message?: string;
}

export interface MystiflySegment {
  DepartureAirportLocationCode: string;
  ArrivalAirportLocationCode: string;
  MarketingAirlineCode: string;
  OperatingAirlineCode?: string;
  FlightNumber: string;
  DepartureDateTime: string;
  ArrivalDateTime: string;
  JourneyDuration?: number;
  CabinClassCode?: string;
  ResBookDesigCode?: string;
  FareBasisCode?: string;
  Equipment?: string;
  StopQuantity?: number;
}

export interface MystiflyPaxFare {
  PassengerType: 'ADT' | 'CHD' | 'INF';
  Quantity: number;
  BaseFare: MystiflyAmount;
  TotalTax: MystiflyAmount;
  TotalFare: MystiflyAmount;
}

export interface MystiflyItinerary {
  FareSourceCode: string;
  ValidatingAirlineCode: string;
  OriginDestinationOptions: Array<{
    FlightSegments: MystiflySegment[];
  }>;
  AirItineraryPricingInfo: {
    FareType?: 'Public' | 'Private' | 'WebFare';
    ItinTotalFare: {
      BaseFare: MystiflyAmount;
      TotalTax: MystiflyAmount;
      TotalFare: MystiflyAmount;
    };
    PTC_FareBreakdowns?: MystiflyPaxFare[];
    IsRefundable?: boolean;
    IsChangeable?: boolean;
  };
  BaggageAllowance?: string;
  TicketTimeLimit?: string;
}

export interface MystiflySearchResponse {
  Success?: boolean;
  Data?: {
    PricedItineraries?: MystiflyItinerary[];
  };
  Errors?: MystiflyError[];
}

export interface MystiflyRevalidateResponse {
  Success?: boolean;
  Data?: {
    IsValid?: boolean;
    FareSourceCode?: string;
    PriceChanged?: boolean;
    AirItineraryPricingInfo?: MystiflyItinerary['AirItineraryPricingInfo'];
  };
  Errors?: MystiflyError[];
}

export interface MystiflyBookResponse {
  Success?: boolean;
  Data?: {
    UniqueID?: string;
    Status?: string;
    TktTimeLimit?: string;
    TotalFare?: MystiflyAmount;
    FlightItinerary?: MystiflyItinerary;
  };
  Errors?: MystiflyError[];
}

export interface MystiflyTripDetailsResponse {
  Success?: boolean;
  Data?: {
    TravelItinerary?: {
      UniqueID?: string;
      MFRef?: string;
      AirlinePNR?: string;
      BookingStatus?: string;
      TicketNumbers?: string[];
      TotalFare?: MystiflyAmount;
      OriginDestinationOptions?: Array<{
        FlightSegments: MystiflySegment[];
      }>;
      PassengerInfos?: Array<{
        PassengerType?: 'ADT' | 'CHD' | 'INF';
        Gender?: 'M' | 'F';
        GivenName?: string;
        Surname?: string;
        DateOfBirth?: string;
      }>;
    };
  };
  Errors?: MystiflyError[];
}

export interface MystiflyCancelResponse {
  Success?: boolean;
  Data?: {
    UniqueID?: string;
    Status?: string;
    Message?: string;
  };
  Errors?: MystiflyError[];
}
