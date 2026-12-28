/**
 * Base Hotel Source Adapter interface.
 *
 * Every hotel distribution source (Amadeus, Hotelbeds, Duffel, GDS) implements
 * this interface. For v0.1.0, all adapters use mock/sandbox data.
 *
 * Domain source: OTAIP Lodging Knowledge Base §1 (Distribution Channels)
 */

import type {
  HotelSearchParams,
  HotelSourceAdapter as CoreHotelSourceAdapter,
} from '@otaip/core';
import type { RawHotelResult } from '../../types/hotel-common.js';

export type { HotelSearchParams };

export interface HotelSourceAdapter extends CoreHotelSourceAdapter<RawHotelResult> {
  /** Unique adapter identifier */
  readonly adapterId: string;
  /** Human-readable adapter name */
  readonly adapterName: string;

  /** Search for available hotels */
  searchHotels(params: HotelSearchParams): Promise<RawHotelResult[]>;

  /** Check if the adapter is available and responding */
  isAvailable(): Promise<boolean>;
}
