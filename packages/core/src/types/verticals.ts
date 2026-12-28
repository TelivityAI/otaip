/**
 * Shared vertical adapter interfaces, canonical domain-neutral lifecycle types,
 * and capability manifests for non-air travel verticals.
 *
 * Travel-industry domain rules (cancellation penalty bases, EU rail rights,
 * cruise deposit schedules, insurance underwriting/cooling-off) are NOT
 * invented here — gaps carry explicit `TODO: DOMAIN_QUESTION` markers.
 */

// ---------------------------------------------------------------------------
// Shared primitives
// ---------------------------------------------------------------------------

/** Monetary amount using a decimal string for precision (never floating point). */
export interface MoneyAmount {
  /** Decimal string (e.g. "125.50"). Use decimal.js for arithmetic. */
  readonly amount: string;
  /** ISO 4217 three-letter currency code. */
  readonly currency: string;
}

/** WGS 84 geographic coordinates. */
export interface GeoCoordinates {
  readonly latitude: number;
  readonly longitude: number;
}

/** Uniform health probe result for vertical adapters. */
export interface VerticalHealthStatus {
  readonly healthy: boolean;
  readonly latencyMs: number;
}

/** Named options for vertical cancel operations (avoids positional arg mismatches). */
export interface VerticalCancelOptions {
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

/** Named options for car quote operations. */
export interface CarQuoteOptions {
  readonly searchId?: string;
  readonly signal?: AbortSignal;
}

// ---------------------------------------------------------------------------
// Vertical channel capability manifests
// ---------------------------------------------------------------------------

export type LodgingChannelKind =
  | 'bedbank'
  | 'gds'
  | 'direct'
  | 'ota'
  | 'crs'
  | 'pms'
  | 'channel_manager';

export type LodgingChannelFunction =
  | 'availability'
  | 'check_rate'
  | 'book'
  | 'modify'
  | 'cancel_simulation'
  | 'cancel'
  | 'list_bookings'
  | 'get_booking';

export interface LodgingChannelCapability {
  readonly channelId: string;
  readonly channelKind: LodgingChannelKind;
  /** ISO 3166 country codes the channel sources content from (or "*"). */
  readonly supportedMarkets: readonly string[];
  readonly supportedFunctions: readonly LodgingChannelFunction[];
  /** False when the supplier returns net cost and the platform sets markup. */
  readonly setsRetailPrice: boolean;
  /** Optional sandbox/evaluation daily request cap. */
  readonly testEnvDailyRequestLimit?: number;
  /** ISO date or timestamp when the manifest was last reviewed. */
  readonly updatedAt: string;
}

export type ActivitiesChannelKind = 'activities-bedbank' | 'activities-ota' | 'direct';

export type ActivitiesChannelFunction = 'availability' | 'hold' | 'book' | 'cancel' | 'get_booking';

export interface ActivitiesChannelCapability {
  readonly channelId: string;
  readonly channelKind: ActivitiesChannelKind;
  readonly supportedMarkets: readonly string[];
  readonly supportedFunctions: readonly ActivitiesChannelFunction[];
  readonly setsRetailPrice: boolean;
  /** Whether the supplier may return ON_REQUEST on booking confirmation. */
  readonly supportsOnRequest: boolean;
  readonly testEnvDailyRequestLimit?: number;
  readonly updatedAt: string;
}

export type TransfersChannelKind = 'transfers-bedbank' | 'transfers-aggregator' | 'direct';

export type TransfersChannelFunction = 'availability' | 'book' | 'cancel' | 'get_booking';

export interface TransfersChannelCapability {
  readonly channelId: string;
  readonly channelKind: TransfersChannelKind;
  readonly supportedMarkets: readonly string[];
  readonly supportedFunctions: readonly TransfersChannelFunction[];
  readonly setsRetailPrice: boolean;
  /** Whether the supplier may return ON_REQUEST on booking confirmation. */
  readonly supportsOnRequest: boolean;
  readonly supportsRoundTrip: boolean;
  readonly testEnvDailyRequestLimit?: number;
  readonly updatedAt: string;
}

export type CarChannelKind = 'car-aggregator' | 'car-direct' | 'gds';

export type CarChannelFunction = 'search' | 'quote' | 'book' | 'modify' | 'cancel' | 'retrieve';

export interface CarChannelCapability {
  readonly channelId: string;
  readonly channelKind: CarChannelKind;
  readonly supportedMarkets: readonly string[];
  readonly supportedFunctions: readonly CarChannelFunction[];
  readonly testEnvDailyRequestLimit?: number;
  readonly updatedAt: string;
}

export type RailChannelKind = 'rail-aggregator' | 'rail-direct' | 'gds';

export type RailChannelFunction =
  | 'search'
  | 'quote'
  | 'book'
  | 'modify'
  | 'cancel'
  | 'retrieve'
  | 'refund_quote';

export interface RailChannelCapability {
  readonly channelId: string;
  readonly channelKind: RailChannelKind;
  readonly supportedMarkets: readonly string[];
  readonly supportedFunctions: readonly RailChannelFunction[];
  readonly testEnvDailyRequestLimit?: number;
  readonly updatedAt: string;
}

export type CruiseChannelKind = 'cruise-aggregator' | 'cruise-direct' | 'gds';

export type CruiseChannelFunction = 'search' | 'quote' | 'hold' | 'book' | 'cancel' | 'retrieve';

export interface CruiseChannelCapability {
  readonly channelId: string;
  readonly channelKind: CruiseChannelKind;
  readonly supportedMarkets: readonly string[];
  readonly supportedFunctions: readonly CruiseChannelFunction[];
  readonly testEnvDailyRequestLimit?: number;
  readonly updatedAt: string;
}

export type InsuranceChannelKind = 'insurance-aggregator' | 'insurance-direct';

export type InsuranceChannelFunction = 'quote' | 'purchase' | 'cancel' | 'status';

export interface InsuranceChannelCapability {
  readonly channelId: string;
  readonly channelKind: InsuranceChannelKind;
  readonly supportedMarkets: readonly string[];
  readonly supportedFunctions: readonly InsuranceChannelFunction[];
  readonly testEnvDailyRequestLimit?: number;
  readonly updatedAt: string;
}

export type EventTicketingChannelKind = 'secondary-exchange' | 'primary-ticketing' | 'aggregator';

export type EventTicketingChannelFunction =
  | 'search_events'
  | 'list_inventory'
  | 'create_order'
  | 'get_order';

export interface EventTicketingChannelCapability {
  readonly channelId: string;
  readonly channelKind: EventTicketingChannelKind;
  readonly supportedMarkets: readonly string[];
  readonly supportedFunctions: readonly EventTicketingChannelFunction[];
  /** True when orders cannot be cancelled or refunded once accepted by the seller. */
  readonly isFinalSale: boolean;
  readonly testEnvDailyRequestLimit?: number;
  readonly updatedAt: string;
}

export type VerticalChannelCapability =
  | LodgingChannelCapability
  | ActivitiesChannelCapability
  | TransfersChannelCapability
  | CarChannelCapability
  | RailChannelCapability
  | CruiseChannelCapability
  | InsuranceChannelCapability
  | EventTicketingChannelCapability;

// ---------------------------------------------------------------------------
// Lodging (HotelSourceAdapter compat + LodgingAdapter lifecycle)
// ---------------------------------------------------------------------------

/** Search parameters compatible with the lodging search aggregator. */
export interface HotelSearchParams {
  destination: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  adults: number;
  children?: number;
  currency?: string;
}

/**
 * Search-only hotel source adapter interface compatible with both
 * `@otaip/agents-lodging` and standalone lodging adapters.
 * Generic parameter avoids a circular dependency between core and lodging agents.
 */
export interface HotelSourceAdapter<TResult = unknown> {
  readonly adapterId: string;
  readonly adapterName: string;
  searchHotels(params: HotelSearchParams): Promise<TResult[]>;
  isAvailable(): Promise<boolean>;
}

export interface LodgingSearchRequest {
  readonly destination: string;
  readonly checkIn: string;
  readonly checkOut: string;
  readonly rooms: number;
  readonly adults: number;
  readonly childrenAges?: readonly number[];
  readonly currency?: string;
  readonly signal?: AbortSignal;
}

export interface LodgingRateSummary {
  readonly rateKey: string;
  readonly roomCode?: string;
  readonly roomName?: string;
  readonly totalPrice: MoneyAmount;
  readonly refundable?: boolean;
  readonly mealPlan?: string;
}

export interface LodgingPropertyOffer {
  readonly propertyId: string;
  readonly supplierId: string;
  readonly propertyName: string;
  readonly coordinates?: GeoCoordinates;
  readonly rates: readonly LodgingRateSummary[];
}

export interface LodgingCheckRateRequest {
  readonly rateKey: string;
  readonly currency?: string;
  readonly signal?: AbortSignal;
}

export interface LodgingCheckRateResult {
  readonly rateKey: string;
  readonly available: boolean;
  readonly priceChanged: boolean;
  readonly totalPrice: MoneyAmount;
  readonly refundable?: boolean;
}

export interface LodgingGuest {
  readonly firstName: string;
  readonly lastName: string;
  readonly email?: string;
  readonly phone?: string;
}

export interface LodgingBookRequest {
  readonly rateKey: string;
  readonly holder: LodgingGuest;
  readonly guests?: readonly LodgingGuest[];
  readonly clientReference: string;
  /** Required by guarded executors for idempotent money-path booking. */
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

export type LodgingBookingStatus =
  | 'confirmed'
  | 'pending'
  | 'cancelled'
  | 'modified'
  | 'on_request'
  | 'failed';

export interface LodgingBookResult {
  readonly bookingReference: string;
  readonly supplierId: string;
  readonly status: LodgingBookingStatus | (string & {});
  readonly clientReference: string;
  readonly totalPrice?: MoneyAmount;
  readonly pmsConfirmation?: string;
  readonly crsConfirmation?: string;
}

export interface LodgingModifyRequest {
  readonly bookingReference: string;
  readonly checkIn?: string;
  readonly checkOut?: string;
  readonly guests?: readonly LodgingGuest[];
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

export interface LodgingCancelResult {
  readonly bookingReference: string;
  readonly status: 'cancelled' | (string & {});
  readonly cancellationReference?: string;
  readonly penaltyAmount?: MoneyAmount;
}

// TODO: DOMAIN_QUESTION: [Lodging] Confirm canonical nightly rate source for cancellation penalty calculation (rate at booking vs cancellation, CRS vs PMS rate, tax-inclusive vs exclusive) and mandatory/resort fee refundability rules before standardizing penalty structures across LodgingAdapter implementations.

export interface LodgingAdapter {
  readonly supplierId: string;
  readonly supplierName: string;
  searchHotels(request: LodgingSearchRequest): Promise<LodgingPropertyOffer[]>;
  checkRate?(request: LodgingCheckRateRequest): Promise<LodgingCheckRateResult>;
  bookHotel(request: LodgingBookRequest): Promise<LodgingBookResult>;
  getHotelBooking?(bookingReference: string): Promise<LodgingBookResult>;
  modifyHotelBooking?(request: LodgingModifyRequest): Promise<LodgingBookResult>;
  cancelHotelBooking?(
    bookingReference: string,
    idempotencyKey?: string,
  ): Promise<LodgingCancelResult>;
  healthCheck(): Promise<VerticalHealthStatus>;
}

// ---------------------------------------------------------------------------
// Activities
// ---------------------------------------------------------------------------

export interface ActivitySearchRequest {
  destination: string;
  /** ISO date — first day of the activity window. */
  dateFrom: string;
  /** ISO date — last day of the activity window. */
  dateTo: string;
  /** Pax breakdown. `children` is an array of ages, not a count. */
  paxes: { adults: number; children?: number[] };
  category?: string;
  signal?: AbortSignal;
}

/**
 * Cancellation policy class (`'NOR'` = refundable, `'NRF'` = non-refundable,
 * or supplier-specific policy code passed through verbatim).
 */
export type ActivityCancellationPolicy = 'NOR' | 'NRF' | (string & {});

export interface ActivityCancellationPenalty {
  dateFrom: string;
  /** Penalty amount as decimal string. */
  amount: string;
  currency?: string;
}

export interface ActivityModality {
  code: string;
  name: string;
  /** Supplier-issued rate identifier required by booking APIs when distinct from `code`. */
  rateKey?: string;
  /** Supplier-issued slot/availability identifier for stateful booking flows. */
  availabilityId?: string;
  price: MoneyAmount;
  childPrice?: MoneyAmount;
  boxOfficePrice?: MoneyAmount;
  maxPax: number;
  schedule?: string[];
}

export interface ActivityOffer {
  activityCode: string;
  name: string;
  description: string;
  modalities: ActivityModality[];
  duration: string;
  location: GeoCoordinates;
  images: string[];
  cancellationPolicy: ActivityCancellationPolicy;
  cancellationPolicies?: ActivityCancellationPenalty[];
}

export interface ActivityBookRequest {
  activityCode: string;
  modalityCode: string;
  rateKey?: string;
  availabilityId?: string;
  /** ISO date of the chosen activity slot. */
  date: string;
  /** Optional ISO end date for multi-day activities. */
  dateTo?: string;
  language?: string;
  paxes: Array<{ age: number }>;
  holder: { name: string; surname: string };
  answers?: ReadonlyArray<{ questionCode: string; answer: string }>;
  clientReference: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export type ActivityBookingStatus = 'CONFIRMED' | 'PRECONFIRMED' | 'CANCELLED' | (string & {});

export interface ActivityBookResponse {
  bookingReference: string;
  status: ActivityBookingStatus;
  clientReference: string;
  voucherUrl?: string;
}

export interface ActivityCancelResponse {
  status: 'CANCELLED' | (string & {});
  cancellationReference: string;
}

// TODO: DOMAIN_QUESTION: [Lodging] Confirm voucher access semantics, ON_REQUEST confirm handling, and cancellation penalty timezone rules for non-bedbank activity suppliers.

export interface ActivityAdapter {
  readonly supplierId: string;
  readonly supplierName: string;
  searchActivities(request: ActivitySearchRequest): Promise<ActivityOffer[]>;
  preconfirmActivity?(request: ActivityBookRequest): Promise<ActivityBookResponse>;
  bookActivity(request: ActivityBookRequest): Promise<ActivityBookResponse>;
  reconfirmActivity?(
    bookingReference: string,
    options?: { language?: string; idempotencyKey?: string; signal?: AbortSignal },
  ): Promise<ActivityBookResponse>;
  getActivityBooking?(bookingReference: string): Promise<ActivityBookResponse>;
  /**
   * Cancel an activity booking. Legacy adapters whose second argument is a
   * supplier flag (e.g. `HotelbedsAdapter.cancelActivity(ref, 'CANCELLATION', opts)`)
   * should wrap this contract instead of delegating positionally.
   */
  cancelActivity?(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<ActivityCancelResponse>;
  healthCheck(): Promise<VerticalHealthStatus>;
}

// ---------------------------------------------------------------------------
// Transfers
// ---------------------------------------------------------------------------

export type TransferLocationType = 'IATA' | 'ATLAS' | 'GPS' | 'PORT' | 'STATION' | (string & {});

export interface TransferLocation {
  type: TransferLocationType;
  code: string;
}

export interface TransferSearchRequest {
  from: TransferLocation;
  to: TransferLocation;
  outboundDate: string;
  outboundTime: string;
  adults: number;
  children?: number;
  infants?: number;
  language?: string;
  signal?: AbortSignal;
}

export type TransferType = 'PRIVATE' | 'SHARED' | 'LUXURY' | (string & {});

export interface TransferCancellationPenalty {
  /** Decimal string amount. */
  amount: string;
  from: string;
  currencyId?: string;
  utcOffset?: string;
}

export interface TransferOffer {
  transferCode: string;
  transferType: TransferType;
  vehicleType: string;
  maxPassengers: number;
  price: MoneyAmount;
  totalPrice?: MoneyAmount;
  pickupInfo: { location: string; time: string };
  dropoffInfo: { location: string; estimatedTime: string };
  cancellationPolicy: string;
  cancellationPolicies?: TransferCancellationPenalty[];
}

export interface TransferBookRequest {
  transferCode: string;
  language?: string;
  holder: { name: string; surname: string; email?: string; phone?: string };
  passengers: Array<{ type: 'ADULT' | 'CHILD'; name: string; surname: string }>;
  transferDetails?: ReadonlyArray<{
    type: 'FLIGHT' | 'CRUISE' | 'TRAIN' | (string & {});
    direction: 'ARRIVAL' | 'DEPARTURE' | (string & {});
    code: string;
    companyName?: string;
  }>;
  clientReference: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
}

export type TransferBookingStatus =
  | 'CONFIRMED'
  | 'CANCELLED'
  | 'MODIFIED'
  | 'ON_REQUEST'
  | (string & {});

export interface TransferBookResponse {
  bookingReference: string;
  status: TransferBookingStatus;
  clientReference: string;
  pickupDetails: { location: string; time: string; instructions?: string };
}

export interface TransferCancelResponse {
  status: 'CANCELLED' | (string & {});
  cancellationReference: string;
}

// TODO: DOMAIN_QUESTION: [Lodging] Confirm pickup/dropoff timezone conventions, round-trip modeling, and ON_REQUEST confirmation semantics across transfer aggregators.

export interface TransferAdapter {
  readonly supplierId: string;
  readonly supplierName: string;
  searchTransfers(request: TransferSearchRequest): Promise<TransferOffer[]>;
  bookTransfer(request: TransferBookRequest): Promise<TransferBookResponse>;
  getTransferBooking?(bookingReference: string): Promise<TransferBookResponse>;
  cancelTransfer?(
    bookingReference: string,
    options?: VerticalCancelOptions,
  ): Promise<TransferCancelResponse>;
  healthCheck(): Promise<VerticalHealthStatus>;
}

// ---------------------------------------------------------------------------
// Car Rental (canonical Car* types promoted from @otaip/adapter-duffel)
// ---------------------------------------------------------------------------

export type CarCategory =
  | 'compact'
  | 'economy'
  | 'standard'
  | 'full_size'
  | 'premium'
  | 'luxury'
  | 'suv'
  | 'van';

export type CarTransmission = 'automatic' | 'manual';
export type CarPaymentType = 'guarantee' | 'prepaid' | 'postpaid';
export type CarBookingStatus = 'confirmed' | 'cancelled';

export interface CarSearchLocation {
  latitude: number;
  longitude: number;
  /** Search radius in kilometres. */
  radius?: number;
}

export interface CarSearchRequest {
  /** ISO date. */
  pickupDate: string;
  /** HH:mm 24-hour. */
  pickupTime: string;
  pickupLocation: CarSearchLocation;
  dropoffDate: string;
  dropoffTime: string;
  dropoffLocation: CarSearchLocation;
  driver: {
    age: number;
    /** ISO 3166-1 alpha-2. */
    residenceCountryCode: string;
  };
  signal?: AbortSignal;
}

export interface CarLocation {
  address: string;
  latitude: number;
  longitude: number;
  phone?: string;
  openingHours?: string;
}

export interface CarBaggage {
  small: number;
  large: number;
}

export interface CarDetails {
  name: string;
  category: CarCategory | string;
  type: string;
  transmission: CarTransmission;
  fuel: string;
  /** ACRISS four-letter code (e.g. `CDAV`). */
  acrissCode: string;
  maxPassengers: number;
  baggage: CarBaggage;
  airConditioning: boolean;
  images: string[];
}

export interface CarSupplier {
  name: string;
  logoUrl?: string;
}

export interface CarRate {
  rateId: string;
  searchId: string;
  car: CarDetails;
  supplier: CarSupplier;
  pickupLocation: CarLocation;
  dropoffLocation: CarLocation;
  baseAmount: MoneyAmount;
  totalAmount: MoneyAmount;
  paymentType: CarPaymentType;
}

export interface CarSearchResult {
  searchId: string;
  rates: CarRate[];
}

export interface CarCondition {
  title: string;
  text: string;
}

export interface CarCharge {
  amount: string;
  currency: string;
  description: string;
}

export interface CarMileage {
  unlimited: boolean;
  included?: number;
  unit?: string;
}

export interface CarQuote {
  quoteId: string;
  rateId: string;
  searchId: string;
  car: CarDetails;
  supplier: CarSupplier;
  pickupLocation: CarLocation;
  dropoffLocation: CarLocation;
  totalAmount: MoneyAmount;
  conditions: CarCondition[];
  charges: CarCharge[];
  mileage?: CarMileage;
  privacyPolicies: string[];
}

export interface CarDriver {
  givenName: string;
  familyName: string;
  email: string;
  phoneNumber: string;
  /** ISO date. */
  dateOfBirth?: string;
}

export type CarPayment =
  | { method: 'card'; cardId: string }
  | { method: string; [k: string]: unknown };

export interface CarBookRequest {
  quoteId: string;
  driver: CarDriver;
  payment?: CarPayment;
  inboundFlightNumber?: string;
  metadata?: Record<string, string>;
  signal?: AbortSignal;
  /** Required in live/guarded mode for idempotency. */
  idempotencyKey?: string;
}

export interface CarBookResponse {
  bookingId: string;
  status: CarBookingStatus;
  reference: string;
  confirmedAt: string;
  car: CarDetails;
  supplier: CarSupplier;
  pickupLocation: CarLocation;
  dropoffLocation: CarLocation;
  totalAmount: MoneyAmount;
}

export interface CarCancelResponse {
  status: 'cancelled';
  cancelledAt: string;
}

// TODO: DOMAIN_QUESTION: [Other] Confirm pickup/dropoff timezone rules, maximum search radius bounds, driver-age surcharge handling, and deposit/no-show terms across car rental suppliers.

export interface CarRentalAdapter {
  readonly supplierId: string;
  readonly supplierName: string;
  searchCars(request: CarSearchRequest): Promise<CarSearchResult>;
  /**
   * Fetch a binding quote for a car rate. Legacy adapters taking a positional
   * `AbortSignal` (e.g. `DuffelAdapter.quoteCar(rateId, signal)`) should wrap
   * this contract rather than passing options directly.
   */
  quoteCar?(rateId: string, options?: CarQuoteOptions): Promise<CarQuote>;
  bookCar(request: CarBookRequest): Promise<CarBookResponse>;
  getCarBooking?(bookingId: string): Promise<CarBookResponse>;
  modifyCarBooking?(
    bookingId: string,
    changes: Readonly<Record<string, unknown>>,
    idempotencyKey?: string,
  ): Promise<CarBookResponse>;
  /**
   * Cancel a car booking. Legacy adapters taking a positional `AbortSignal`
   * (e.g. `DuffelAdapter.cancelCarBooking(id, signal)`) should wrap this contract.
   */
  cancelCarBooking?(
    bookingId: string,
    options?: VerticalCancelOptions,
  ): Promise<CarCancelResponse>;
  healthCheck(): Promise<VerticalHealthStatus>;
}

// ---------------------------------------------------------------------------
// Rail (minimal lifecycle-only contract)
// ---------------------------------------------------------------------------

export interface RailStationRef {
  readonly code: string;
  readonly name?: string;
}

export interface RailPassenger {
  readonly passengerId?: string;
  readonly givenName: string;
  readonly surname: string;
  readonly dateOfBirth?: string;
  readonly email?: string;
}

export interface RailSearchRequest {
  readonly origin: RailStationRef;
  readonly destination: RailStationRef;
  /** ISO date or datetime. */
  readonly departure: string;
  readonly returnDeparture?: string;
  readonly passengers: readonly { type: string; count: number }[];
  readonly currency?: string;
  readonly signal?: AbortSignal;
}

export interface RailOffer {
  readonly offerId: string;
  readonly supplierId: string;
  readonly origin: RailStationRef;
  readonly destination: RailStationRef;
  readonly departure: string;
  readonly arrival: string;
  readonly totalPrice: MoneyAmount;
  readonly carrier?: string;
}

export interface RailQuote {
  readonly quoteId: string;
  readonly offerId: string;
  readonly supplierId: string;
  readonly available: boolean;
  readonly priceChanged: boolean;
  readonly totalPrice: MoneyAmount;
  readonly expiresAt?: string;
}

export interface RailBookRequest {
  readonly offerId: string;
  readonly passengers: readonly RailPassenger[];
  readonly clientReference: string;
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

export type RailBookingStatus = 'pending' | 'confirmed' | 'ticketed' | 'cancelled' | 'failed';

export interface RailBookResponse {
  readonly bookingId: string;
  readonly supplierId: string;
  readonly status: RailBookingStatus | (string & {});
  readonly reference?: string;
  readonly totalPrice?: MoneyAmount;
}

export interface RailCancelResponse {
  readonly bookingId: string;
  readonly status: 'cancelled' | (string & {});
  readonly cancellationReference?: string;
  readonly refundAmount?: MoneyAmount;
}

// TODO: DOMAIN_QUESTION: [Other] Confirm rail domain rules before implementing policy logic: EU Rail Passenger Rights (EC 2021/782) delay compensation, seat reservation separation, open-return validity, and carrier-specific exchange/refund quote semantics.

export interface RailAdapter {
  readonly supplierId: string;
  readonly supplierName: string;
  searchRail(request: RailSearchRequest): Promise<RailOffer[]>;
  quoteRail?(offerId: string): Promise<RailQuote>;
  bookRail(request: RailBookRequest): Promise<RailBookResponse>;
  getRailBooking?(bookingId: string): Promise<RailBookResponse>;
  cancelRail?(bookingId: string, idempotencyKey?: string): Promise<RailCancelResponse>;
  healthCheck(): Promise<VerticalHealthStatus>;
}

// ---------------------------------------------------------------------------
// Cruise (minimal lifecycle-only contract)
// ---------------------------------------------------------------------------

export interface CruiseSearchRequest {
  readonly embarkationDateFrom: string;
  readonly embarkationDateTo: string;
  readonly region?: string;
  readonly departurePort?: string;
  readonly guests: number;
  readonly currency?: string;
  readonly signal?: AbortSignal;
}

export interface CruiseSailingOffer {
  readonly sailingId: string;
  readonly supplierId: string;
  readonly cruiseLine: string;
  readonly shipName: string;
  readonly embarkationDate: string;
  readonly nights: number;
  readonly totalPrice: MoneyAmount;
}

export interface CruiseQuote {
  readonly quoteId: string;
  readonly sailingId: string;
  readonly supplierId: string;
  readonly cabinCategory: string;
  readonly available: boolean;
  readonly totalPrice: MoneyAmount;
  readonly expiresAt?: string;
}

export interface CruiseGuest {
  readonly givenName: string;
  readonly surname: string;
  readonly dateOfBirth?: string;
  readonly nationality?: string;
}

export interface CruiseBookRequest {
  readonly quoteId: string;
  readonly guests: readonly CruiseGuest[];
  readonly clientReference: string;
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

export type CruiseBookingStatus = 'held' | 'confirmed' | 'cancelled' | 'failed';

export interface CruiseBookResponse {
  readonly bookingId: string;
  readonly supplierId: string;
  readonly status: CruiseBookingStatus | (string & {});
  readonly reference?: string;
  readonly totalPrice?: MoneyAmount;
}

export interface CruiseCancelResponse {
  readonly bookingId: string;
  readonly status: 'cancelled' | (string & {});
  readonly cancellationReference?: string;
  readonly penaltyAmount?: MoneyAmount;
}

// TODO: DOMAIN_QUESTION: [Other] Confirm cruise domain rules before implementing policy logic: deposit schedules, final-payment deadlines, port taxes/gratuities inclusion, option-hold expiry, and stepped cancellation penalty tiers.

export interface CruiseAdapter {
  readonly supplierId: string;
  readonly supplierName: string;
  searchSailings(request: CruiseSearchRequest): Promise<CruiseSailingOffer[]>;
  quoteSailing?(sailingId: string, cabinCategory?: string): Promise<CruiseQuote>;
  holdSailing?(request: CruiseBookRequest): Promise<CruiseBookResponse>;
  bookSailing(request: CruiseBookRequest): Promise<CruiseBookResponse>;
  getCruiseBooking?(bookingId: string): Promise<CruiseBookResponse>;
  cancelCruiseBooking?(bookingId: string, idempotencyKey?: string): Promise<CruiseCancelResponse>;
  healthCheck(): Promise<VerticalHealthStatus>;
}

// ---------------------------------------------------------------------------
// Travel Insurance (minimal lifecycle-only contract)
// ---------------------------------------------------------------------------

export interface InsuranceTraveler {
  readonly givenName: string;
  readonly surname: string;
  readonly dateOfBirth?: string;
  readonly residenceCountry?: string;
}

export interface InsuranceQuoteRequest {
  readonly tripStartDate: string;
  readonly tripEndDate: string;
  readonly tripValue: MoneyAmount;
  readonly travelers: readonly InsuranceTraveler[];
  readonly destinationCountries?: readonly string[];
  readonly signal?: AbortSignal;
}

export interface InsuranceQuote {
  readonly quoteId: string;
  readonly supplierId: string;
  readonly planName: string;
  readonly premium: MoneyAmount;
  readonly expiresAt?: string;
}

export interface InsurancePurchaseRequest {
  readonly quoteId: string;
  readonly travelers: readonly InsuranceTraveler[];
  readonly contactEmail: string;
  readonly clientReference: string;
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

export type InsurancePolicyStatus = 'pending' | 'active' | 'cancelled' | 'expired' | 'failed';

export interface InsurancePolicyResponse {
  readonly policyId: string;
  readonly supplierId: string;
  readonly status: InsurancePolicyStatus | (string & {});
  readonly policyNumber?: string;
  readonly premium?: MoneyAmount;
}

export interface InsuranceCancelResponse {
  readonly policyId: string;
  readonly status: 'cancelled' | (string & {});
  readonly cancellationReference?: string;
  readonly refundAmount?: MoneyAmount;
}

// TODO: DOMAIN_QUESTION: [Other] Confirm travel insurance domain rules before implementing policy logic: underwriting eligibility/age limits, cooling-off free-look periods by jurisdiction, mandatory disclosures, and partial trip-cancellation refund rules.

export interface InsuranceAdapter {
  readonly supplierId: string;
  readonly supplierName: string;
  quoteInsurance(request: InsuranceQuoteRequest): Promise<InsuranceQuote[]>;
  purchasePolicy(request: InsurancePurchaseRequest): Promise<InsurancePolicyResponse>;
  getPolicyStatus?(policyId: string): Promise<InsurancePolicyResponse>;
  cancelPolicy?(policyId: string, idempotencyKey?: string): Promise<InsuranceCancelResponse>;
  healthCheck(): Promise<VerticalHealthStatus>;
}

// ---------------------------------------------------------------------------
// Event Ticketing (minimal lifecycle-only contract)
// ---------------------------------------------------------------------------

export interface EventSearchRequest {
  readonly query?: string;
  readonly city?: string;
  readonly countryCode?: string;
  readonly dateFrom?: string;
  readonly dateTo?: string;
  readonly category?: string;
  readonly limit?: number;
  readonly signal?: AbortSignal;
}

export interface EventSummary {
  readonly eventId: string;
  readonly supplierId: string;
  readonly name: string;
  readonly occursAt: string;
  readonly venueName?: string;
  readonly city?: string;
  readonly countryCode?: string;
  readonly category?: string;
  readonly coordinates?: GeoCoordinates;
  readonly availableCount?: number;
}

export interface TicketListingQuery {
  readonly eventId: string;
  readonly quantity?: number;
  readonly section?: string;
  readonly type?: 'event' | 'parking' | (string & {});
  readonly instantDeliveryOnly?: boolean;
  readonly signal?: AbortSignal;
}

export interface TicketGroupOffer {
  readonly ticketGroupId: string;
  readonly eventId: string;
  readonly type: 'event' | 'parking' | (string & {});
  readonly section: string;
  readonly row: string;
  readonly availableQuantity: number;
  readonly splits: readonly number[];
  readonly wholesalePrice: MoneyAmount;
  readonly retailPrice?: MoneyAmount;
  readonly deliveryFormat?: string;
  readonly eticket?: boolean;
  readonly instantDelivery?: boolean;
  readonly inHand?: boolean;
  readonly publicNotes?: string;
  readonly wheelchair?: boolean;
}

export interface EventOrderItemRequest {
  readonly ticketGroupId: string;
  readonly quantity: number;
  readonly price: MoneyAmount;
  readonly deliveryFormat?: string;
}

export interface EventOrderRequest {
  readonly items: readonly EventOrderItemRequest[];
  readonly clientReference: string;
  readonly buyer?: {
    readonly firstName?: string;
    readonly lastName?: string;
    readonly email?: string;
    readonly phone?: string;
  };
  readonly idempotencyKey?: string;
  readonly signal?: AbortSignal;
}

export type EventOrderState =
  | 'pending'
  | 'accepted'
  | 'completed'
  | 'rejected'
  | 'pending_substitution'
  | (string & {});

export interface EventOrderResponse {
  readonly orderId: string;
  readonly supplierId: string;
  readonly state: EventOrderState;
  readonly clientReference: string;
  readonly totalPrice?: MoneyAmount;
  readonly deliveryFormat?: string;
  readonly createdAt?: string;
}

// TODO: DOMAIN_QUESTION: [Other] Confirm secondary-market event ticketing policy rules before implementing commercial logic: all-in fee and markup disclosure requirements by jurisdiction, substitution acceptance/rejection rules for pending_substitution orders, and tax/shipping calculation responsibility.

export interface EventTicketingAdapter {
  readonly supplierId: string;
  readonly supplierName: string;
  searchEvents(request: EventSearchRequest): Promise<EventSummary[]>;
  listTicketGroups(query: TicketListingQuery): Promise<TicketGroupOffer[]>;
  createOrder(request: EventOrderRequest): Promise<EventOrderResponse>;
  getOrder?(orderId: string): Promise<EventOrderResponse>;
  healthCheck(): Promise<VerticalHealthStatus>;
}
