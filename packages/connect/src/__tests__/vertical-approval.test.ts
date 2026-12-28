import { describe, expect, it, vi } from 'vitest';
import {
  InMemoryBoundApprovalTokenStore,
  issueBoundApprovalToken,
  type ActivityAdapter,
  type ActivityBookRequest,
  type EventOrderRequest,
  type EventTicketingAdapter,
  type TransferAdapter,
  type TransferBookRequest,
} from '@otaip/core';
import {
  VerticalApprovalError,
  createApprovedVerticalOperations,
  verticalMutationApprovalInput,
} from '../vertical-approval.js';

const SECRET = 'test-vertical-approval-hmac-secret';
const SESSION_ID = 'sess-vertical-1';
const AGENT_ID = 'agent-vertical-1';

const ACTIVITY_REQ: ActivityBookRequest = {
  activityCode: 'E-A10-001',
  modalityCode: 'STD|EN|1',
  rateKey: 'rk-act-1',
  date: '2026-09-15',
  paxes: [{ age: 30 }],
  holder: { name: 'Alex', surname: 'Tester' },
  clientReference: 'ACT-REF-1',
  idempotencyKey: 'idemp-act-1',
};

const TRANSFER_REQ: TransferBookRequest = {
  transferCode: 'trf-1',
  holder: { name: 'Alex', surname: 'Tester' },
  passengers: [{ type: 'ADULT', name: 'Alex', surname: 'Tester' }],
  clientReference: 'TRF-REF-1',
  idempotencyKey: 'idemp-trf-1',
};

const ORDER_REQ: EventOrderRequest = {
  items: [
    {
      ticketGroupId: 'tg-1',
      quantity: 2,
      price: { amount: '110.00', currency: 'USD' },
    },
  ],
  clientReference: 'EVT-REF-1',
  idempotencyKey: 'idemp-evt-1',
};

function makeAdapters() {
  const bookActivity = vi.fn(async (req: ActivityBookRequest) => ({
    bookingReference: 'HB-ACT-1',
    status: 'CONFIRMED',
    clientReference: req.clientReference,
  }));
  const cancelActivity = vi.fn(async () => ({
    status: 'CANCELLED',
    cancellationReference: 'CXL-ACT-1',
  }));
  const bookTransfer = vi.fn(async (req: TransferBookRequest) => ({
    bookingReference: 'HB-TRF-1',
    status: 'CONFIRMED',
    clientReference: req.clientReference,
    pickupDetails: { location: 'BCN T1', time: '14:30' },
  }));
  const cancelTransfer = vi.fn(async () => ({
    status: 'CANCELLED',
    cancellationReference: 'CXL-TRF-1',
  }));
  const createOrder = vi.fn(async (req: EventOrderRequest) => ({
    orderId: 'TE-ORD-1',
    supplierId: 'ticket-evolution',
    state: 'accepted',
    clientReference: req.clientReference,
    totalPrice: { amount: '220.00', currency: 'USD' },
  }));

  const activity: ActivityAdapter = {
    supplierId: 'hotelbeds-activities',
    supplierName: 'Hotelbeds Activities',
    searchActivities: vi.fn(async () => []),
    bookActivity,
    cancelActivity,
    healthCheck: vi.fn(async () => ({ healthy: true, latencyMs: 1 })),
  };
  const transfer: TransferAdapter = {
    supplierId: 'hotelbeds-transfers',
    supplierName: 'Hotelbeds Transfers',
    searchTransfers: vi.fn(async () => []),
    bookTransfer,
    cancelTransfer,
    healthCheck: vi.fn(async () => ({ healthy: true, latencyMs: 1 })),
  };
  const eventTicketing: EventTicketingAdapter = {
    supplierId: 'ticket-evolution',
    supplierName: 'Ticket Evolution v9',
    searchEvents: vi.fn(async () => []),
    listTicketGroups: vi.fn(async () => []),
    createOrder,
    healthCheck: vi.fn(async () => ({ healthy: true, latencyMs: 1 })),
  };

  return {
    activity,
    transfer,
    eventTicketing,
    spies: { bookActivity, cancelActivity, bookTransfer, cancelTransfer, createOrder },
  };
}

function issueToken(operation: string, input: unknown): string {
  return issueBoundApprovalToken({
    sessionId: SESSION_ID,
    agentId: AGENT_ID,
    input: verticalMutationApprovalInput(operation, input),
    secret: SECRET,
  });
}

describe('createApprovedVerticalOperations', () => {
  it('rejects unapproved mutations across activities, transfers, and event ticketing', async () => {
    const { activity, transfer, eventTicketing, spies } = makeAdapters();
    const ops = createApprovedVerticalOperations(
      { activity, transfer, eventTicketing },
      { secret: SECRET, store: new InMemoryBoundApprovalTokenStore(), sessionId: SESSION_ID, agentId: AGENT_ID },
    );

    await expect(ops.bookActivity(ACTIVITY_REQ)).rejects.toMatchObject({
      code: 'APPROVAL_TOKEN_INVALID',
    });
    await expect(ops.cancelActivity('HB-ACT-1')).rejects.toMatchObject({
      code: 'APPROVAL_TOKEN_INVALID',
    });
    await expect(ops.bookTransfer(TRANSFER_REQ)).rejects.toMatchObject({
      code: 'APPROVAL_TOKEN_INVALID',
    });
    await expect(ops.cancelTransfer('HB-TRF-1')).rejects.toMatchObject({
      code: 'APPROVAL_TOKEN_INVALID',
    });
    await expect(ops.createOrder(ORDER_REQ)).rejects.toMatchObject({
      code: 'APPROVAL_TOKEN_INVALID',
    });

    expect(spies.bookActivity).not.toHaveBeenCalled();
    expect(spies.cancelActivity).not.toHaveBeenCalled();
    expect(spies.bookTransfer).not.toHaveBeenCalled();
    expect(spies.cancelTransfer).not.toHaveBeenCalled();
    expect(spies.createOrder).not.toHaveBeenCalled();
  });

  it('authorizes each operation once with a valid bound HMAC token and blocks replays', async () => {
    const { activity, transfer, eventTicketing, spies } = makeAdapters();
    const store = new InMemoryBoundApprovalTokenStore();
    const ops = createApprovedVerticalOperations(
      { activity, transfer, eventTicketing },
      { secret: SECRET, store, sessionId: SESSION_ID, agentId: AGENT_ID },
    );

    const actBookTok = issueToken('bookActivity', ACTIVITY_REQ);
    const actRes = await ops.bookActivity(ACTIVITY_REQ, actBookTok);
    expect(actRes.bookingReference).toBe('HB-ACT-1');
    await expect(ops.bookActivity(ACTIVITY_REQ, actBookTok)).rejects.toMatchObject({
      code: 'APPROVAL_TOKEN_REPLAYED',
    });
    expect(spies.bookActivity).toHaveBeenCalledTimes(1);

    const actCancelInput = { bookingReference: 'HB-ACT-1', idempotencyKey: 'cxl-act-1' };
    const actCancelTok = issueToken('cancelActivity', actCancelInput);
    const actCxl = await ops.cancelActivity('HB-ACT-1', { idempotencyKey: 'cxl-act-1' }, actCancelTok);
    expect(actCxl.status).toBe('CANCELLED');
    await expect(
      ops.cancelActivity('HB-ACT-1', { idempotencyKey: 'cxl-act-1' }, actCancelTok),
    ).rejects.toMatchObject({ code: 'APPROVAL_TOKEN_REPLAYED' });
    expect(spies.cancelActivity).toHaveBeenCalledTimes(1);

    const trfBookTok = issueToken('bookTransfer', TRANSFER_REQ);
    const trfRes = await ops.bookTransfer(TRANSFER_REQ, trfBookTok);
    expect(trfRes.bookingReference).toBe('HB-TRF-1');
    await expect(ops.bookTransfer(TRANSFER_REQ, trfBookTok)).rejects.toMatchObject({
      code: 'APPROVAL_TOKEN_REPLAYED',
    });
    expect(spies.bookTransfer).toHaveBeenCalledTimes(1);

    const trfCancelInput = { bookingReference: 'HB-TRF-1', idempotencyKey: 'cxl-trf-1' };
    const trfCancelTok = issueToken('cancelTransfer', trfCancelInput);
    const trfCxl = await ops.cancelTransfer('HB-TRF-1', { idempotencyKey: 'cxl-trf-1' }, trfCancelTok);
    expect(trfCxl.status).toBe('CANCELLED');
    await expect(
      ops.cancelTransfer('HB-TRF-1', { idempotencyKey: 'cxl-trf-1' }, trfCancelTok),
    ).rejects.toMatchObject({ code: 'APPROVAL_TOKEN_REPLAYED' });
    expect(spies.cancelTransfer).toHaveBeenCalledTimes(1);

    const evtTok = issueToken('createOrder', ORDER_REQ);
    const evtRes = await ops.createOrder(ORDER_REQ, evtTok);
    expect(evtRes.orderId).toBe('TE-ORD-1');
    await expect(ops.createOrder(ORDER_REQ, evtTok)).rejects.toMatchObject({
      code: 'APPROVAL_TOKEN_REPLAYED',
    });
    expect(spies.createOrder).toHaveBeenCalledTimes(1);
  });

  it('blocks cross-operation and cross-vertical token reuse', async () => {
    const { activity, transfer, eventTicketing, spies } = makeAdapters();
    const ops = createApprovedVerticalOperations(
      { activity, transfer, eventTicketing },
      { secret: SECRET, store: new InMemoryBoundApprovalTokenStore(), sessionId: SESSION_ID, agentId: AGENT_ID },
    );

    const activityTok = issueToken('bookActivity', ACTIVITY_REQ);
    await expect(ops.bookTransfer(TRANSFER_REQ, activityTok)).rejects.toBeInstanceOf(
      VerticalApprovalError,
    );
    await expect(ops.bookTransfer(TRANSFER_REQ, activityTok)).rejects.toMatchObject({
      code: 'APPROVAL_TOKEN_INPUT_MISMATCH',
    });
    await expect(ops.createOrder(ORDER_REQ, activityTok)).rejects.toMatchObject({
      code: 'APPROVAL_TOKEN_INPUT_MISMATCH',
    });

    const sameRefTok = issueToken('cancelActivity', { bookingReference: 'REF-SHARED' });
    await expect(ops.cancelTransfer('REF-SHARED', undefined, sameRefTok)).rejects.toMatchObject({
      code: 'APPROVAL_TOKEN_INPUT_MISMATCH',
    });

    expect(spies.bookTransfer).not.toHaveBeenCalled();
    expect(spies.cancelTransfer).not.toHaveBeenCalled();
    expect(spies.createOrder).not.toHaveBeenCalled();
  });

  it('rejects forged tokens without calling any adapter', async () => {
    const { activity, spies } = makeAdapters();
    const ops = createApprovedVerticalOperations(
      { activity },
      { secret: SECRET, store: new InMemoryBoundApprovalTokenStore(), sessionId: SESSION_ID, agentId: AGENT_ID },
    );

    await expect(
      ops.bookActivity(ACTIVITY_REQ, 'v1.forged.0000000000000000000000000000000000000000000000000000000000000000'),
    ).rejects.toMatchObject({ code: 'APPROVAL_TOKEN_FORGED' });
    expect(spies.bookActivity).not.toHaveBeenCalled();
  });
});
