/**
 * Mystifly OnePoint REST API v1 wire-schema types.
 *
 * Request schemas derived directly from:
 *   https://restapidemo.myfarebox.com/api/docs/v1/swagger.json (OAS 3.0.1, v1)
 * Response payload complexTypes cross-verified from:
 *   https://onepointdemo.myfarebox.com/V2/OnePoint.svc?singleWsdl
 */

// ============================================================
// ENUMS (from OAS 3.0.1 & WSDL)
// ============================================================

export type MystiflyTarget = 'Development' | 'Test' | 'Production';
export type MystiflyPricingSourceType = 'Public' | 'Private' | 'All';
export type MystiflyRequestOptions = 'Fifty' | 'Hundred' | 'TwoHundred' | 'FiveHundred' | 'Thousand';
export type MystiflyCabinType = 'Y' | 'S' | 'C' | 'J' | 'F' | 'P';
export type MystiflyAirTripType = 'OneWay' | 'Return' | 'Circle' | 'OpenJaw' | 'Other';
export type MystiflyPassengerType = 'ADT' | 'CHD' | 'INF' | 'SEA' | 'SRC' | 'MRE' | 'LBR' | 'VAC' | 'STU';
export type MystiflyPassengerTitle = 'MR' | 'SIR' | 'LORD' | 'MRS' | 'LADY' | 'MISS' | 'MSTR' | 'INF' | 'MS';
export type MystiflyGender = 'M' | 'F' | 'U';
export type MystiflyIsRefundable = 'Yes' | 'No' | 'InformationNotAvailable';
export type MystiflyFareType = 'Default' | 'Public' | 'Private' | 'WebFare';

// ============================================================
// GENERIC ENVELOPE (observed in OAS GetPaymentStatusCapturedRS)
// ============================================================

export interface MystiflyEnvelope<T> {
  Success?: boolean;
  Message?: string;
  Data?: T;
}

export interface MystiflyError {
  Code?: string;
  Message?: string;
}

export interface MystiflyFare {
  Amount?: string;
  CurrencyCode?: string;
  DecimalPlaces?: number;
}

export interface MystiflyTax {
  Amount?: string;
  CurrencyCode?: string;
  DecimalPlaces?: number;
  TaxCode?: string;
}

// ============================================================
// AUTH — POST /api/CreateSession
// ============================================================

export interface MystiflyCreateSessionRQ {
  AccountNumber: string;
  UserName: string;
  Password: string;
}

export interface MystiflySessionCreateRS {
  SessionId?: string;
  SessionStatus?: boolean;
  ConversationId?: string;
  Target?: MystiflyTarget;
  Errors?: MystiflyError[];
}

// ============================================================
// SEARCH — POST /api/v1/Search/Flight & /api/v2/Search/Flight
// ============================================================

export interface MystiflyOriginDestinationInformation {
  DepartureDateTime: string;
  DepartureWindow?: string;
  ArrivalWindow?: string;
  OriginLocationCode: string;
  DestinationLocationCode: string;
}

export interface MystiflyPassengerTypeQuantity {
  Code: MystiflyPassengerType;
  Quantity: number;
}

export interface MystiflyTravelPreferences {
  MaxStopsQuantity?: 'All' | 'Direct' | 'OneStop' | string;
  VendorPreferenceCodes?: string[];
  VendorExcludeCodes?: string[];
  CabinPreference?: MystiflyCabinType;
  AirTripType?: MystiflyAirTripType;
}

export interface MystiflyAirLowFareSearchRQ {
  OriginDestinationInformations: MystiflyOriginDestinationInformation[];
  TravelPreferences?: MystiflyTravelPreferences;
  PricingSourceType?: MystiflyPricingSourceType;
  IsRefundable?: boolean;
  IsInfantWithSeat?: boolean;
  PassengerTypeQuantities: MystiflyPassengerTypeQuantity[];
  RequestOptions?: MystiflyRequestOptions;
  NearByAirports?: boolean;
  IsResidentFare?: boolean;
  Nationality?: string;
  Target?: MystiflyTarget;
  ConversationId?: string;
  Provider?: string;
  FareSourceCode?: string;
}

export interface MystiflyOperatingAirline {
  Code?: string;
  Equipment?: string;
  FlightNumber?: string;
}

export interface MystiflyFlightSegment {
  DepartureAirportLocationCode?: string;
  ArrivalAirportLocationCode?: string;
  DepartureDateTime?: string;
  ArrivalDateTime?: string;
  FlightNumber?: string;
  MarketingAirlineCode?: string;
  OperatingAirline?: MystiflyOperatingAirline;
  JourneyDuration?: number;
  CabinClassCode?: string;
  CabinClassText?: string;
  ResBookDesigCode?: string;
  ResBookDesigText?: string;
  StopQuantity?: number;
  StopQuantityInfo?: { LocationCode?: string };
  FareBasisCodes?: Array<{ Value?: string } | string>;
  Baggage?: Array<{ Value?: string } | string>;
  Eticket?: boolean;
}

export interface MystiflyOriginDestinationOption {
  FlightSegments?: MystiflyFlightSegment[];
}

export interface MystiflyItinTotalFare {
  ActualFare?: MystiflyFare;
  BaseFare?: MystiflyFare;
  EquivFare?: MystiflyFare;
  ServiceTax?: MystiflyFare;
  TotalTax?: MystiflyFare;
  TotalFare?: MystiflyFare;
}

export interface MystiflyPassengerFare {
  BaseFare?: MystiflyFare;
  EquivFare?: MystiflyFare;
  ServiceTax?: MystiflyFare;
  Taxes?: MystiflyTax[];
  TotalFare?: MystiflyFare;
}

export interface MystiflyPenalty {
  Allowed?: boolean;
  Amount?: string;
  CurrencyCode?: string;
  PenaltyType?: string;
  Remarks?: string;
}

export interface MystiflyPTCFareBreakdown {
  PassengerTypeQuantity?: MystiflyPassengerTypeQuantity;
  PassengerFare?: MystiflyPassengerFare;
  FareBasisCodes?: string[];
  BaggageInfo?: string[] | { Baggage?: string[] };
  PenaltiesInfo?: MystiflyPenalty[];
}

export interface MystiflyAirItineraryPricingInfo {
  FareSourceCode?: string;
  FareType?: MystiflyFareType;
  IsRefundable?: MystiflyIsRefundable;
  IsCommissionable?: string;
  ItinTotalFare?: MystiflyItinTotalFare;
  PTC_FareBreakdowns?: MystiflyPTCFareBreakdown[];
  DivideInPartyIndicator?: boolean;
}

export interface MystiflyPricedItinerary {
  AirItineraryPricingInfo?: MystiflyAirItineraryPricingInfo;
  DirectionInd?: MystiflyAirTripType;
  OriginDestinationOptions?: MystiflyOriginDestinationOption[];
  ValidatingAirlineCode?: string;
  TicketType?: string;
  HoldAllowed?: string;
  IsPassportMandatory?: boolean;
  VoidWindowTLinMins?: string;
  Provider?: string;
  GDS?: string;
  SequenceNumber?: number;
}

export interface MystiflyAirLowFareSearchRS {
  PricedItineraries?: MystiflyPricedItinerary[];
  Success?: boolean;
  Errors?: MystiflyError[];
  ConversationId?: string;
  TraceId?: string;
  Target?: MystiflyTarget;
}

// ============================================================
// REVALIDATE — POST /api/v1/Revalidate/Flight
// ============================================================

export interface MystiflyAirRevalidateRQ {
  FareSourceCode: string;
  Target?: MystiflyTarget;
  ConversationId?: string;
}

export interface MystiflyAirRevalidateRS {
  IsValid?: boolean;
  PricedItineraries?: MystiflyPricedItinerary[];
  Success?: boolean;
  Errors?: MystiflyError[];
  ConversationId?: string;
  TraceId?: string;
  Target?: MystiflyTarget;
}

// ============================================================
// BOOK — POST /api/v1/Book/Flight
// ============================================================

export interface MystiflyPassport {
  PassportNumber?: string;
  ExpiryDate?: string;
  Country?: string;
}

export interface MystiflyPassengerName {
  PassengerTitle?: MystiflyPassengerTitle;
  PassengerFirstName: string;
  PassengerLastName: string;
}

export interface MystiflyAirTraveler {
  PassengerType: MystiflyPassengerType;
  Gender: MystiflyGender;
  PassengerName: MystiflyPassengerName;
  DateOfBirth?: string;
  Passport?: MystiflyPassport;
  PassengerNationality?: string;
  FrequentFlyerNumber?: string;
}

export interface MystiflyTravelerInfo {
  AirTravelers: MystiflyAirTraveler[];
  CountryCode: string;
  AreaCode: string;
  PhoneNumber: string;
  Email: string;
  PostCode?: string;
}

export interface MystiflyAirBookRQ {
  FareSourceCode: string;
  TravelerInfo: MystiflyTravelerInfo;
  Target?: MystiflyTarget;
  ClientReferenceNo?: string;
  ConversationId?: string;
  LccHoldBooking?: boolean;
}

export interface MystiflyAirBookRS {
  UniqueID?: string;
  Status?: string;
  Success?: boolean;
  TktTimeLimit?: string;
  IsPriceChange?: string;
  IsScheduleChange?: string;
  Errors?: MystiflyError[];
  ConversationId?: string;
  TraceId?: string;
  Target?: MystiflyTarget;
}

// ============================================================
// ORDER TICKET — POST /api/v1/OrderTicket
// ============================================================

export interface MystiflyAirOrderTicketRQ {
  UniqueID: string;
  FareSourceCode?: string;
  Target?: MystiflyTarget;
  ClientReferenceNo?: string;
  ConversationId?: string;
}

export interface MystiflyAirOrderTicketRS {
  UniqueID?: string;
  Success?: boolean;
  Message?: string;
  Errors?: MystiflyError[];
  ConversationId?: string;
  TraceId?: string;
  Target?: MystiflyTarget;
}

// ============================================================
// CANCEL — POST /api/v1/Booking/Cancel
// ============================================================

export interface MystiflyAirCancelRQ {
  UniqueID: string;
  Target?: MystiflyTarget;
  ConversationId?: string;
}

export interface MystiflyAirCancelRS {
  UniqueID?: string;
  Success?: boolean;
  Errors?: MystiflyError[];
  ConversationId?: string;
  TraceId?: string;
  Target?: MystiflyTarget;
}

// ============================================================
// TRIP DETAILS — GET /api/TripDetails/{MFRef}
// ============================================================

export interface MystiflyReservationItem {
  ItemRPH?: number;
  AirlinePNR?: string;
  MarketingAirlineCode?: string;
  OperatingAirlineCode?: string;
  FlightNumber?: string;
  DepartureAirportLocationCode?: string;
  ArrivalAirportLocationCode?: string;
  DepartureDateTime?: string;
  ArrivalDateTime?: string;
  JourneyDuration?: string;
  CabinClassText?: string;
  ResBookDesigCode?: string;
  AirEquipmentType?: string;
  StopQuantity?: number;
  FlightStatus?: string;
}

export interface MystiflyETicket {
  ItemRPH?: number;
  TicketStatus?: string;
  eTicketNumber?: string;
}

export interface MystiflyCustomer {
  PassengerType?: MystiflyPassengerType;
  PaxName?: MystiflyPassengerName;
  Gender?: MystiflyGender;
  DateOfBirth?: string;
}

export interface MystiflyCustomerInfo {
  Customer?: MystiflyCustomer;
  ETickets?: MystiflyETicket[];
}

export interface MystiflyTripDetailsPassengerFare {
  EquiFare?: MystiflyFare;
  ServiceTax?: MystiflyFare;
  Tax?: MystiflyFare;
  TotalFare?: MystiflyFare;
}

export interface MystiflyTripDetailsPTCFareBreakdown {
  PassengerTypeQuantity?: MystiflyPassengerTypeQuantity;
  TripDetailsPassengerFare?: MystiflyTripDetailsPassengerFare;
}

export interface MystiflyTravelItinerary {
  UniqueID?: string;
  BookingStatus?: string;
  TicketStatus?: string;
  Origin?: string;
  Destination?: string;
  FareType?: string;
  ItineraryInfo?: {
    ReservationItems?: MystiflyReservationItem[];
    CustomerInfos?: MystiflyCustomerInfo[];
    TripDetailsPTC_FareBreakdowns?: MystiflyTripDetailsPTCFareBreakdown[];
    VoidingWindow?: string;
  };
}

export interface MystiflyAirTripDetailsRS {
  TravelItinerary?: MystiflyTravelItinerary;
  Provider?: string;
  Success?: boolean;
  Errors?: MystiflyError[];
  ConversationId?: string;
  Target?: MystiflyTarget;
}
