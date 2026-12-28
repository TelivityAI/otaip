/** Agent 20.9 — Transfer Search (TransferAdapter / legacy Hotelbeds Transfers wrapper). */

import type { TransferLocationType } from '@otaip/core';

export interface TransferSearchAgentInput {
  originType: 'A' | 'H' | 'G' | TransferLocationType;
  originCode: string;
  destinationType: 'A' | 'H' | 'G' | TransferLocationType;
  destinationCode: string;
  outboundDate: string;
  outboundTime?: string;
  adults?: number;
  children?: number;
}

export interface TransferSearchAgentOffer {
  transferCode: string;
  transferType: string;
  vehicleType: string;
  price: string;
  currency: string;
  supplierId?: string;
}

export interface TransferSearchAgentOutput {
  offers: TransferSearchAgentOffer[];
}
