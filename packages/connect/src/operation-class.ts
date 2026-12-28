/**
 * Safe vs unsafe Connect adapter operation classification.
 *
 * Unsafe operations must not be blindly auto-retried after an ambiguous
 * failure. They require OUTCOME_UNKNOWN → reconcile via getBookingStatus
 * (or supplier getOrder) before any re-issue.
 */

export type AdapterOperationClass = 'safe' | 'unsafe';

export type AdapterOperationName =
  | 'searchFlights'
  | 'priceItinerary'
  | 'createBooking'
  | 'getBookingStatus'
  | 'requestTicketing'
  | 'cancelBooking'
  | 'healthCheck'
  | 'searchHotels'
  | 'getPropertyDetails'
  | 'checkRate'
  | 'getHotelBooking'
  | 'listHotelBookings'
  | 'simulateHotelCancel'
  | 'bookHotel'
  | 'modifyBooking'
  | 'modifyHotelBooking'
  | 'cancelHotelBooking'
  | 'searchRail'
  | 'quoteRail'
  | 'getRailBooking'
  | 'bookRail'
  | 'cancelRail'
  | 'searchCars'
  | 'quoteCar'
  | 'getCarBooking'
  | 'bookCar'
  | 'modifyCarBooking'
  | 'cancelCarBooking'
  | 'searchTransfers'
  | 'getTransferBooking'
  | 'bookTransfer'
  | 'cancelTransfer'
  | 'searchActivities'
  | 'getActivityBooking'
  | 'bookActivity'
  | 'cancelActivity'
  | 'searchSailings'
  | 'quoteSailing'
  | 'getCruiseBooking'
  | 'holdSailing'
  | 'bookSailing'
  | 'cancelCruiseBooking'
  | 'quoteInsurance'
  | 'getPolicyStatus'
  | 'purchasePolicy'
  | 'cancelPolicy'
  | 'getPaymentStatus'
  | 'verifyWebhook'
  | 'authorizePayment'
  | 'capturePayment'
  | 'voidPayment'
  | 'refundPayment'
  | string;

const SAFE_OPS = new Set<string>([
  // Air & shared
  'searchFlights',
  'priceItinerary',
  'getBookingStatus',
  'healthCheck',
  // Lodging
  'searchHotels',
  'getPropertyDetails',
  'checkRate',
  'getHotelBooking',
  'listHotelBookings',
  'simulateHotelCancel',
  // Rail
  'searchRail',
  'quoteRail',
  'getRailBooking',
  // Car rental
  'searchCars',
  'quoteCar',
  'getCarBooking',
  // Transfers
  'searchTransfers',
  'getTransferBooking',
  // Activities
  'searchActivities',
  'getActivityBooking',
  // Cruise
  'searchSailings',
  'quoteSailing',
  'getCruiseBooking',
  // Insurance
  'quoteInsurance',
  'getPolicyStatus',
  // Payments (read / verify only)
  'getPaymentStatus',
  'verifyWebhook',
]);

const UNSAFE_OPS = new Set<string>([
  // Air & shared
  'createBooking',
  'requestTicketing',
  'cancelBooking',
  'modifyBooking',
  // Lodging
  'bookHotel',
  'modifyHotelBooking',
  'cancelHotelBooking',
  // Rail
  'bookRail',
  'cancelRail',
  // Car rental
  'bookCar',
  'modifyCarBooking',
  'cancelCarBooking',
  // Transfers
  'bookTransfer',
  'cancelTransfer',
  // Activities
  'bookActivity',
  'cancelActivity',
  // Cruise
  'holdSailing',
  'bookSailing',
  'cancelCruiseBooking',
  // Insurance
  'purchasePolicy',
  'cancelPolicy',
  // Payments
  'authorizePayment',
  'capturePayment',
  'voidPayment',
  'refundPayment',
]);

/**
 * Classify an adapter operation. Unknown names default to unsafe
 * (fail closed for money-path safety).
 */
export function classifyAdapterOperation(operation: AdapterOperationName): AdapterOperationClass {
  if (SAFE_OPS.has(operation)) return 'safe';
  if (UNSAFE_OPS.has(operation)) return 'unsafe';
  // Nested steps like createBooking:commit are unsafe if they contain a mutation root.
  for (const unsafe of UNSAFE_OPS) {
    if (operation === unsafe || operation.startsWith(`${unsafe}:`)) return 'unsafe';
  }
  for (const safe of SAFE_OPS) {
    if (operation === safe || operation.startsWith(`${safe}:`)) return 'safe';
  }
  return 'unsafe';
}

export function isUnsafeAdapterOperation(operation: AdapterOperationName): boolean {
  return classifyAdapterOperation(operation) === 'unsafe';
}
