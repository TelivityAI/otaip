/**
 * @otaip/aidm-xml — public barrel.
 */

export {
  AidmXmlError,
} from './types.js';
export type {
  AidmEnvelopeMeta,
  AidmMessageKind,
  AidmOfferEnvelope,
  AidmOrderCancelRq,
  AidmOrderChangeRq,
  AidmOrderCreateRq,
  AidmOrderEnvelope,
  AidmProfile,
  AidmXmlErrorCode,
} from './types.js';

export {
  decodeXmlText,
  escapeXml,
  parseXmlSafe,
  serializeXml,
} from './xml-codec.js';
export type {
  SerializeXmlOptions,
  XmlElement,
  XmlParseLimits,
} from './xml-codec.js';

export {
  detectAidmMessageKind,
  parseOfferXml,
  parseOrderCancelRQ,
  parseOrderChangeRQ,
  parseOrderCreateRQ,
  parseOrderCreateRS,
  parseOrderViewRS,
  serializeOfferXml,
  serializeOrderCancelRQ,
  serializeOrderChangeRQ,
  serializeOrderCreateRQ,
  serializeOrderCreateRS,
  serializeOrderViewRS,
} from './mapper.js';
