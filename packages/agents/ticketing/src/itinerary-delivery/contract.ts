/**
 * Pipeline contract for ItineraryDelivery (Agent 4.4).
 *
 * Action type: `mutation_reversible` — renders/dispatches passenger itinerary
 * notifications across email, SMS, or WhatsApp. Confidence floor 0.9.
 */

import { z } from 'zod';
import {
  resolveAirportStrict,
  type AgentContract,
  type SemanticIssue,
  type SemanticValidationResult,
  type ValidationContext,
} from '@otaip/core';

const channelSchema = z.enum(['EMAIL', 'SMS', 'WHATSAPP']);

export const itineraryDeliveryInputSchema = z.object({
  record_locator: z.string().min(1),
  passengers: z
    .array(
      z.object({
        name: z.string().min(1),
        ticket_number: z.string().min(1),
        frequent_flyer: z.string().optional(),
      }),
    )
    .min(1),
  flights: z
    .array(
      z.object({
        flight: z.string().min(1),
        origin: z.string().length(3),
        destination: z.string().length(3),
        departure_date: z.string().min(1),
        departure_time: z.string().optional(),
        arrival_time: z.string().optional(),
        terminal: z.string().optional(),
        cabin_class: z.string().optional(),
        booking_class: z.string().min(1),
        baggage_allowance: z.string().optional(),
        seat: z.string().optional(),
        aircraft: z.string().optional(),
      }),
    )
    .min(1),
  total_fare: z.string().optional(),
  fare_currency: z.string().length(3).optional(),
  contact: z.object({
    email: z.string().optional(),
    phone: z.string().optional(),
    whatsapp: z.string().optional(),
  }),
  channels: z.array(channelSchema).min(1),
  agency_name: z.string().optional(),
});

export const itineraryDeliveryOutputSchema = z.object({
  rendered: z.array(
    z.object({
      channel: channelSchema,
      content: z.string(),
      plain_text: z.string().optional(),
      subject: z.string().optional(),
      sms_segments: z.number().int().optional(),
    }),
  ),
  channels_rendered: z.array(channelSchema),
});

async function validate(
  input: z.output<typeof itineraryDeliveryInputSchema>,
  ctx: ValidationContext,
): Promise<SemanticValidationResult> {
  const issues: SemanticIssue[] = [];
  for (let i = 0; i < input.flights.length; i++) {
    const f = input.flights[i];
    if (!f) continue;
    issues.push(
      ...(await resolveAirportStrict(f.origin, ctx.reference, ['flights', i, 'origin'])),
      ...(await resolveAirportStrict(f.destination, ctx.reference, ['flights', i, 'destination'])),
    );
  }
  const errors = issues.filter((i) => i.severity === 'error');
  if (errors.length > 0) return { ok: false, issues };
  return { ok: true, warnings: issues };
}

export const itineraryDeliveryContract: AgentContract<
  typeof itineraryDeliveryInputSchema,
  typeof itineraryDeliveryOutputSchema
> = {
  agentId: '4.4',
  description: 'Render multi-channel travel itineraries for email, SMS, and WhatsApp delivery.',
  inputSchema: itineraryDeliveryInputSchema,
  outputSchema: itineraryDeliveryOutputSchema,
  actionType: 'mutation_reversible',
  confidenceThreshold: 0.9,
  outputContract: ['channels_rendered'],
  validate,
};
