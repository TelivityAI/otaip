/**
 * AirGateway NDC JSON API v1.2 wire-schema types.
 *
 * Derived directly from https://api.airgateway.net/v1.2/swagger.json
 * (Swagger 2.0, info.version "1.2", 34 paths).
 */

// ============================================================
// SHARED / PRIMITIVE SCHEMAS
// ============================================================

export interface AirGatewayTravelers {
  ADT: number;
  CHD?: number;
  INF?: number;
  YAD?: number;
  V14?: number;
  VFR?: number;
  VNN?: number;
  VNF?: number;
}

export interface AirGatewayDepartureArrivalASRQ {
  airportCode: string;
  date?: string;
  time?: string;
}

export interface AirGatewayOriginDestinationASRQ {
  departure: AirGatewayDepartureArrivalASRQ;
  arrival: AirGatewayDepartureArrivalASRQ;
  cabin?: string;
  flightNumbers?: string[];
  type?: '' | 'keep';
}

export interface AirGatewayPreferencesAS {
  cabin?: string[];
  checkedBaggageIncluded?: boolean;
  maxDuration?: string[];
  maxDurationRatio?: number[];
  maxStops?: number[];
  nonStop?: boolean;
}

export interface AirGatewayFlightPointData {
  airportCode: string;
  airportName?: string;
  city?: string;
  countryCode?: string;
  date?: string;
  terminalName?: string;
  time?: string;
  timezone?: string;
}

export interface AirGatewayMarketingCarrier {
  airlineID: string;
  name: string;
  flightNumber: string;
}

export interface AirGatewayOperatingCarrier {
  airlineID: string;
  name: string;
  flightNumber?: string;
}

export interface AirGatewayEquipment {
  aircraftCode?: string;
  aircraftName?: string;
  name?: string;
}

export interface AirGatewayFlightDetailFare {
  basisCode?: string;
  cabin?: string;
  code?: string;
  marketingName?: string;
  priceClassName?: string;
  type?: string;
}

export interface AirGatewayClassOfService {
  cabinDesignator?: string;
  code?: string;
  disclosureRefs?: string[];
  fare?: AirGatewayFlightDetailFare;
  generalClassCode?: string;
  refs?: string;
}

export interface AirGatewayStopLocation {
  airportCode?: string;
  airportName?: string;
}

export interface AirGatewayFlightDetail {
  classOfService?: AirGatewayClassOfService;
  duration?: string;
  flightDistance?: string;
  seatsLeft?: string;
  segmentType?: string;
  segmentTypeDefinition?: string;
  stopLocations?: AirGatewayStopLocation[];
  stopQuantity?: string;
}

export interface AirGatewayOriginDestinationRSInner {
  departure?: AirGatewayFlightPointData;
  arrival?: AirGatewayFlightPointData;
}

export interface AirGatewayFlightSegment {
  ODRef?: string;
  segmentID?: string;
  flightNumber?: string;
  fareCode?: string;
  isSecureFlight?: boolean;
  marketingCarrier: AirGatewayMarketingCarrier;
  operatingCarrier?: AirGatewayOperatingCarrier;
  originDestination: AirGatewayOriginDestinationRSInner;
  equipment: AirGatewayEquipment;
  detail?: AirGatewayFlightDetail;
}

export interface AirGatewayBaggageAllowanceItemOption {
  quantity?: number;
  weight?: number;
  unit?: string;
  description?: string;
}

export interface AirGatewayBaggageAllowanceItem {
  chooseType?: 'one' | 'many';
  options?: AirGatewayBaggageAllowanceItemOption[];
  passengerRefs?: string;
  type?: string;
}

export interface AirGatewayBaggageAllowance {
  carryOn?: AirGatewayBaggageAllowanceItem[];
  checked?: AirGatewayBaggageAllowanceItem[];
}

export interface AirGatewayFlight {
  key?: string;
  duration?: string;
  departure?: AirGatewayFlightPointData;
  arrival?: AirGatewayFlightPointData;
  baggageAllowance?: AirGatewayBaggageAllowance;
  segments: AirGatewayFlightSegment[];
}

export interface AirGatewayPriceDetailRate {
  total?: number;
  breakdown?: Array<{
    code?: string;
    total?: number;
    description?: string;
    currency?: string;
  }>;
}

export interface AirGatewayPriceDetailBreakdown {
  offerItemID?: string;
  passengerRefs?: string;
  passengerType?: string;
  base?: number;
  surcharge?: number;
  tax?: AirGatewayPriceDetailRate;
  fee?: AirGatewayPriceDetailRate;
  penalty?: AirGatewayPriceDetailRate;
  total?: number;
  type?: '' | 'seat' | 'service';
}

export interface AirGatewayPriceDetail {
  currency?: string;
  base?: number;
  surcharge?: number;
  tax?: AirGatewayPriceDetailRate;
  fee?: AirGatewayPriceDetailRate;
  penalty?: AirGatewayPriceDetailRate;
  total?: number;
  breakdown?: AirGatewayPriceDetailBreakdown[];
}

export interface AirGatewayPrice {
  consumer?: AirGatewayPriceDetail;
  provider?: AirGatewayPriceDetail;
}

export interface AirGatewayPenaltyAmount {
  amount?: number;
  currency?: string;
  remark?: string;
}

export interface AirGatewayPenalty {
  applicationCode?: string;
  applicationDescription?: string;
  description?: string;
  type?: string;
  amounts?: AirGatewayPenaltyAmount[];
}

export interface AirGatewayDisclosure {
  listKey?: string;
  descriptions?: Array<{ text?: string; category?: string }>;
}

export interface AirGatewayDocument {
  documentID: string;
  documentType:
    | ''
    | 'PP'
    | 'NI'
    | 'V'
    | 'GC'
    | 'RDS'
    | 'KT'
    | 'CUIL'
    | 'CUIT'
    | 'CDI'
    | 'VCI'
    | 'RUC'
    | 'RUT'
    | 'RUN'
    | 'D'
    | 'DNI'
    | 'CI'
    | 'CE'
    | 'VP'
    | 'EP'
    | 'ECI'
    | 'VAT'
    | 'NIT'
    | 'AC'
    | 'MI'
    | 'N1'
    | 'IP'
    | '710'
    | 'GSTP'
    | 'GSTN'
    | 'CPF'
    | 'CNPJ';
  citizenshipCountryCode?: string;
  expirationDate?: string;
  issueDate?: string;
  issuingCountryCode?: string;
  residenceCountryCode?: string;
  token?: string;
}

export type AirGatewayPassengerTitle =
  | 'MR'
  | 'MS'
  | 'MRS'
  | 'MSTR'
  | 'CHD'
  | 'INF'
  | 'MISS'
  | 'CAPT'
  | 'PROF'
  | 'DR'
  | 'DAME'
  | 'LADY'
  | 'LORD'
  | 'THE RT HON'
  | 'RABBI'
  | 'REV'
  | 'SIR'
  | 'BARONESS'
  | 'BARON'
  | 'VISCOUNT'
  | 'VISCOUNTESS';

export interface AirGatewayPassengerData {
  name: string;
  surname?: string;
  title?: AirGatewayPassengerTitle;
  gender?: 'Male' | 'Female' | '';
  birthdate?: string;
  email?: string;
  phone?: string;
  contactDataRefused?: boolean;
  contactInfoRef?: string;
}

export interface AirGatewayServiceRequest {
  action?: string;
  owner?: string;
  quantity?: number;
  segmentKey?: string;
  serviceID?: string;
  text?: string;
}

export interface AirGatewayPassenger {
  travelerReference?: string;
  passengerType?: string;
  infantReference?: string;
  data?: AirGatewayPassengerData;
  documents?: AirGatewayDocument[];
  fareBasisCodes?: Record<string, string>;
  services?: AirGatewayServiceRequest[];
}

export interface AirGatewayPayment {
  method: string;
  approvalCode?: string;
  cardCode?: string;
  cardHolderEmail?: string;
  cardHolderName?: string;
  cardHolderSurname?: string;
  cardHolderTitle?: string;
  cardNumber?: string;
  cardType?: string;
  cashEmail?: string;
  cashName?: string;
  cashSurname?: string;
  cashTitle?: string;
  expiration?: string;
  remark?: string;
  seriesCode?: string;
  surchargeType?: string;
}

export interface AirGatewayOrderLog {
  code?: string;
  text?: string;
  type?: string;
}

export interface AirGatewayTrace {
  requestID?: string;
  sessionID?: string;
}

export interface AirGatewayBookingReferenceResponse {
  airlineID?: string;
  id?: string;
  otherID?: string;
  alternativeIDs?: Array<{ id?: string; providerID?: string }>;
}

export interface AirGatewayTicketCoupon {
  couponNumber?: string;
  status?: string;
  statusDefinition?: string;
}

export interface AirGatewayTicketInfo {
  ticketNumber?: string;
  dateOfIssue?: string;
  timeOfIssue?: string;
  passengerRef?: string;
  typeCode?: string;
  typeCodeDefinition?: string;
  numberOfBooklets?: number;
  linkedTo?: string;
  TicketExchangeNumber?: string;
  fakeTicket?: boolean;
  price?: AirGatewayPrice;
  coupons?: AirGatewayTicketCoupon[];
}

// ============================================================
// ENDPOINT REQUEST / RESPONSE PAYLOADS
// ============================================================

export interface AirGatewayAirShoppingPayload {
  originDestinations: AirGatewayOriginDestinationASRQ[];
  travelers?: AirGatewayTravelers;
  passengers?: AirGatewayPassenger[];
  preferences?: AirGatewayPreferencesAS;
  metadata?: Record<string, unknown>;
}

export interface AirGatewayAirShoppingOffer {
  offerID?: string;
  offerType?: 'oneWay' | 'roundTrip' | 'multiCity';
  owner?: string;
  provider?: string;
  createdAt?: number;
  offerExpiration?: string;
  paymentTimeLimit?: string;
  maxNumberOfStops?: number;
  flights?: AirGatewayFlight[];
  price?: AirGatewayPrice;
  disclosures?: AirGatewayDisclosure[];
  code?: string;
  detail?: string;
  group?: string;
}

export interface AirGatewayAirShoppingMedia {
  result?: AirGatewayAirShoppingOffer[];
}

export interface AirGatewayOfferPricePayload {
  offerID?: string;
  offerIDs?: string[];
  passengers?: AirGatewayPassenger[];
  reshopOfferID?: string;
  services?: AirGatewayServiceRequest[];
  type?: '' | 'UpsellOptions';
  metadata?: Record<string, unknown>;
}

export interface AirGatewayOfferPriceMedia {
  offerID?: string;
  shoppingResponseID?: string;
  owner?: string;
  createdAt?: number;
  offerExpiration?: string;
  paymentTimeLimit?: string;
  instantPayment?: string;
  bookingCreationOnPaymentInfo?: boolean;
  flights?: AirGatewayFlight[];
  passengers?: AirGatewayPassenger[];
  price?: AirGatewayPrice;
  disclosures?: AirGatewayDisclosure[];
  requestID?: string;
  sessionID?: string;
  status?: number;
  trace?: AirGatewayTrace;
  warnings?: AirGatewayOrderLog[];
  code?: string;
  detail?: string;
  group?: string;
}

export interface AirGatewayOrderCreatePayload {
  shoppingResponseID: string;
  passengers: AirGatewayPassenger[];
  payment?: AirGatewayPayment;
  corporateID?: string;
  loyaltyProgramAccount?: string;
  metas?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
}

export interface AirGatewayOrderRetrievePayload {
  id: string;
}

export interface AirGatewayOrderChangePayload {
  id: string;
  action?: '' | 'accept_disruption' | 'split_order' | 'issue_pending_items_on_hold_mode';
  reshopOfferID?: string;
  passengers?: AirGatewayPassenger[];
  passengerUpdate?: AirGatewayPassenger;
  services?: AirGatewayServiceRequest[];
  payment?: AirGatewayPayment;
  paymentInfoID?: string;
  loyaltyProgramAccount?: string;
}

export interface AirGatewayOrderCancelPayload {
  id: string;
  type?: 'void' | 'refund' | '';
}

export interface AirGatewayOrderCancelMedia {
  orderID?: string;
  trace?: AirGatewayTrace;
  warnings?: AirGatewayOrderLog[];
}

export interface AirGatewayAirDocIssuePayload {
  id: string;
  payment: AirGatewayPayment;
}

export interface AirGatewayOrderCreateMedia {
  id?: string;
  orderID?: string;
  externalOrderID?: string;
  pnr?: string;
  owner?: string;
  agency?: string;
  status?: string;
  bookingDate?: string;
  bookingType?: string;
  createdAt?: string;
  updatedAt?: string;
  paymentTimeLimit?: string;
  priceGuaranteeTimeLimit?: string;
  readyToTicketIssue?: boolean;
  bookingReference?: AirGatewayBookingReferenceResponse;
  flights?: AirGatewayFlight[];
  passengers?: AirGatewayPassenger[];
  price?: AirGatewayPrice;
  penalties?: AirGatewayPenalty[];
  tickets?: AirGatewayTicketInfo[];
  disclosures?: AirGatewayDisclosure[];
  error?: string;
  warnings?: AirGatewayOrderLog[];
  trace?: AirGatewayTrace;
  wasAuth3DS?: boolean;
}

export interface AirGatewayProviderListMedia {
  providers?: Array<Record<string, unknown>>;
}
