/**
 * Mews Connector API v1 wire types derived from
 * `https://api.mews.com/swagger/connector/swagger.yaml` (OpenAPI 3.0.4).
 */

export interface MewsAuthTriple {
  ClientToken: string;
  AccessToken: string;
  Client: string;
}

export interface MewsAmount {
  Currency: string;
  NetValue: number;
  GrossValue: number;
  TaxValues?: Array<{ Code?: string; Value?: number }>;
}

export type MewsServiceOrderState =
  | 'Inquired'
  | 'Confirmed'
  | 'Started'
  | 'Processed'
  | 'Canceled'
  | 'Optional'
  | 'Requested';

export interface MewsConfigurationResponse {
  NowUtc: string;
  Enterprise: {
    Id: string;
    Name: string;
    TimeZoneIdentifier: string;
    Address?: {
      Line1?: string;
      City?: string;
      PostalCode?: string;
      CountryCode?: string;
    };
    Currencies?: Array<{ Code: string; Precision: number }>;
  };
  Service?: {
    Id: string;
    Name?: string;
  };
}

export interface MewsResourceCategory {
  Id: string;
  EnterpriseId: string;
  ServiceId: string;
  IsActive: boolean;
  Type: string;
  Names: Record<string, string>;
  ShortNames: Record<string, string>;
  Descriptions?: Record<string, string>;
  Capacity: number;
  ExtraCapacity: number;
}

export interface MewsResourceCategoryResult {
  ResourceCategories: MewsResourceCategory[];
  Cursor?: string | null;
}

export interface MewsServiceAvailabilityResultV20240122 {
  TimeUnitStartsUtc: string[];
  ResourceCategoryAvailabilities: Array<{
    ResourceCategoryId: string;
    Metrics: {
      UsableResources?: number[];
      ConfirmedReservations?: number[];
      OutOfOrderBlocks?: number[];
      ActiveResources?: number[];
      [k: string]: number[] | undefined;
    };
  }>;
}

export interface MewsRate {
  Id: string;
  GroupId: string;
  ServiceId: string;
  IsActive: boolean;
  IsEnabled: boolean;
  IsPublic: boolean;
  IsDefault: boolean;
  Name?: string;
  Names: Record<string, string>;
  ShortName?: string;
}

export interface MewsRateResult {
  Rates: MewsRate[];
  Cursor?: string | null;
}

export interface MewsCategoryPricing {
  CategoryId: string;
  AmountPrices?: MewsAmount[];
}

export interface MewsRatePricingResult {
  Currency: string;
  TimeUnitStartsUtc: string[];
  BaseAmountPrices: MewsAmount[];
  CategoryPrices: MewsCategoryPricing[];
}

export interface MewsReservationPrice {
  Identifier?: string | null;
  TotalAmount: MewsAmount;
}

export interface MewsReservationPricingResult {
  ReservationPrices: MewsReservationPrice[];
}

export interface MewsCustomerResponse {
  Id: string;
  FirstName?: string | null;
  LastName?: string | null;
  Email?: string | null;
}

export interface MewsAddedReservationItem {
  Identifier?: string | null;
  Reservation: {
    Id: string;
    Number?: string | null;
    State?: MewsServiceOrderState;
    StartUtc?: string;
    EndUtc?: string;
  };
}

export interface MewsReservationAdditionResult {
  Reservations: MewsAddedReservationItem[];
}

export interface MewsReservationRecord {
  Id: string;
  ServiceId?: string;
  Number?: string | null;
  State?: MewsServiceOrderState;
  ChannelNumber?: string | null;
  StartUtc?: string;
  EndUtc?: string;
}

export interface MewsReservationServiceOrderResult {
  Reservations: MewsReservationRecord[];
  Cursor?: string | null;
}

export interface MewsMultipleReservationResult {
  ReservationIds: string[];
}

export interface MewsErrorResponse {
  Message?: string;
  Details?: string;
}
