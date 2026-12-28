/**
 * Wire types derived strictly from Priceline Partner Network's 5 OAS 3.1.0 specs:
 *   - https://api.rezserver.com/api/hotel/downloads/openapi.json
 *   - https://api.rezserver.com/api/air/downloads/openapi.json
 *   - https://api.rezserver.com/api/car/downloads/openapi.json
 *   - https://api.rezserver.com/api/insurance/downloads/openapi.json
 *   - https://api.rezserver.com/api/vp/downloads/openapi.json
 */

export interface PricelinePriceDetails {
  readonly baseline_currency?: string;
  readonly baseline_total?: number;
  readonly display_currency?: string;
  readonly display_price?: number;
  readonly display_sub_total?: number;
  readonly display_total?: number;
  readonly display_all_in_total?: number;
}

export interface PricelineHotelRate {
  readonly ppn_bundle?: string;
  readonly rate_plan_code?: string;
  readonly rate_tracking_id?: string;
  readonly available_rooms?: number;
  readonly board_type?: string;
  readonly refund_type?: string;
  readonly price_details?: PricelinePriceDetails;
}

export interface PricelineHotelRoom {
  readonly id?: string;
  readonly title?: string;
  readonly rate_data?: readonly PricelineHotelRate[];
}

export interface PricelineHotelItem {
  readonly id: string;
  readonly name: string;
  readonly geo?: {
    readonly latitude?: number;
    readonly longitude?: number;
  };
  readonly room_data?: readonly PricelineHotelRoom[];
}

export interface PricelineHotelAvailabilityEnvelope {
  readonly 'getHotelExpress.Availability'?: {
    readonly results?: {
      readonly status?: string;
      readonly status_code?: number;
      readonly hotel_data?: readonly PricelineHotelItem[];
    };
  };
}

export interface PricelineHotelContractEnvelope {
  readonly 'getHotelExpress.Contract'?: {
    readonly results?: {
      readonly status?: string;
      readonly status_code?: number;
      readonly hotel_data?: readonly PricelineHotelItem[];
    };
  };
}

export interface PricelineHotelBookEnvelope {
  readonly 'getHotelExpress.Book'?: {
    readonly results?: {
      readonly status?: string;
      readonly status_code?: number;
      readonly book_data?: {
        readonly request_id?: string;
        readonly session_id?: string;
        readonly itinerary?: {
          readonly id?: string;
          readonly code?: string;
          readonly confirmation_number?: string;
          readonly status?: string;
        };
      };
    };
  };
}

export interface PricelineHotelLookUpEnvelope {
  readonly 'getHotelExpress.LookUp'?: {
    readonly results?: {
      readonly status?: string;
      readonly status_code?: number;
      readonly result?: {
        readonly itinerary?: {
          readonly id?: string;
          readonly code?: string;
          readonly status?: string;
          readonly partner_tripid?: string;
        };
        readonly price_details?: PricelinePriceDetails;
      };
    };
  };
}

export interface PricelineHotelCancelEnvelope {
  readonly 'getHotelExpress.Cancel'?: {
    readonly results?: {
      readonly status?: string;
      readonly status_code?: number;
      readonly status_desc?: string;
    };
  };
}

export interface PricelineAutoSuggestRequest {
  readonly query: string;
  readonly maxResults?: number;
}

export interface PricelineAutoSuggestResponse {
  readonly 'getHotelAutoSuggestV2'?: {
    readonly results?: {
      readonly status?: string;
      readonly result?: {
        readonly cities?: readonly {
          readonly city?: string;
          readonly country?: string;
          readonly latitude?: number;
          readonly longitude?: number;
        }[];
        readonly hotels?: readonly Record<string, unknown>[];
        readonly airports?: readonly Record<string, unknown>[];
      };
    };
  };
}

export interface PricelineFlightRoundTripRequest {
  readonly adults: number;
  readonly departureDates: readonly [string, string];
  readonly originAirportCode: string;
  readonly destinationAirportCode: string;
  readonly cabinClass?: string;
  readonly requestedCurrency?: string;
}

export interface PricelineFlightRoundTripResponse {
  readonly 'getAirFlightRoundTrip'?: {
    readonly results?: {
      readonly status?: string;
      readonly result?: {
        readonly sid?: string;
        readonly itinerary_count?: number;
        readonly itinerary_data?: readonly Record<string, unknown>[];
      };
    };
  };
}

export interface PricelineFlightContractResponse {
  readonly 'getAirFlightContract'?: {
    readonly results?: {
      readonly status?: string;
      readonly result?: {
        readonly itinerary_data?: Record<string, unknown>;
      };
    };
  };
}

export interface PricelineCarSearchRequest {
  readonly pickupDate: string;
  readonly dropoffDate: string;
  readonly pickupAirportCode: string;
  readonly pickupTime?: string;
  readonly dropoffTime?: string;
  readonly currency?: string;
  readonly driverAge?: number;
}

export interface PricelineCarResultsResponse {
  readonly 'getCarResultsRequest'?: {
    readonly results?: {
      readonly status?: string;
      readonly rc_inventory_count?: number;
      readonly car_companies?: readonly { readonly code?: string; readonly name?: string }[];
      readonly results_list?: readonly Record<string, unknown>[];
    };
  };
}

export interface PricelineCarContractResponse {
  readonly 'getCarContractRequest'?: {
    readonly results?: {
      readonly status?: string;
      readonly contractStatus?: string;
      readonly partnerCode?: string;
      readonly partnerName?: string;
    };
  };
}

export interface PricelineInsuranceQuoteRequest {
  readonly products: string;
  readonly adults: number;
  readonly children?: number;
  readonly currency?: string;
}

export interface PricelineInsuranceQuoteResponse {
  readonly 'getInsuranceQuote'?: {
    readonly results?: {
      readonly status?: string;
      readonly quotes?: readonly {
        readonly provider?: string;
        readonly product?: string;
        readonly ppn_bundle?: string;
      }[];
    };
  };
}

export interface PricelineInsuranceLookUpResponse {
  readonly 'getInsuranceLookUp'?: {
    readonly results?: {
      readonly status?: string;
      readonly lookup_result?: {
        readonly itinerary?: {
          readonly status?: string;
          readonly confirmation_number?: string;
          readonly partner_tripid?: string;
        };
        readonly booked_currency?: string;
      };
    };
  };
}

export interface PricelineHotelCountriesResponse {
  readonly 'getSharedBOF2.Downloads.Hotel.Countries'?: {
    readonly results?: {
      readonly status?: string;
      readonly countries?: readonly {
        readonly country_code_ppn?: string;
        readonly country?: string;
      }[];
    };
  };
}
