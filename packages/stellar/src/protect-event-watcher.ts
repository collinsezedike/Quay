import type { rpc } from "@stellar/stellar-sdk";
import type { ProtectedEvent, ProtectedEventKind } from "@checkout/core";

export type ProtectEventRpcClient = Pick<rpc.Server, "getEvents">;

export interface RawRpcEvent {
  id: string;
  contractId: string;
  type: string;
  topic: string[];
  value: string;
  ledger: number;
  ledgerClosedAt: string;
  transactionId?: string;
  inSuccessfulContractCall?: boolean;
}

export interface RpcEventsPage {
  events: RawRpcEvent[];
  latestLedger: number;
  cursor?: string;
}

export interface ProtectEventCursorStore {
  get(): Promise<string | null>;
  set(cursor: string): Promise<void>;
}

export class InMemoryProtectEventCursorStore implements ProtectEventCursorStore {
  private cursor: string | null = null;

  async get(): Promise<string | null> {
    return this.cursor;
  }

  async set(cursor: string): Promise<void> {
    this.cursor = cursor;
  }
}

function mapEventKind(raw: string): ProtectedEventKind {
  const lower = raw.toLowerCase();
  if (lower.includes("paid")) return "paid";
  if (lower.includes("accepted")) return "accepted";
  if (lower.includes("refunded")) return "refunded";
  if (lower.includes("reclaimed")) return "reclaimed";
  if (lower.includes("confirmed")) return "confirmed";
  if (lower.includes("released")) return "released";
  return "paid";
}

function parseEventValue(value: string, kind: ProtectedEventKind): Partial<ProtectedEvent> {
  try {
    const parsed = JSON.parse(value);
    return {
      orderId: parsed.orderId ?? parsed.order_id,
      seller: parsed.seller,
      buyer: parsed.buyer,
      amount: parsed.amount,
      remaining: parsed.remaining,
      acceptDeadline: parsed.acceptDeadline ?? parsed.accept_deadline,
      releaseAt: parsed.releaseAt ?? parsed.release_at,
    };
  } catch {
    return {};
  }
}

export interface ProtectEventWatcherOptions {
  rpc: ProtectEventRpcClient;
  contractIds: string[];
  cursorStore: ProtectEventCursorStore;
  pageSize?: number;
  log?: (msg: string) => void;
}

export class ProtectEventWatcher {
  private readonly rpc: ProtectEventRpcClient;
  private readonly contractIds: string[];
  private readonly cursorStore: ProtectEventCursorStore;
  private readonly pageSize: number;
  private readonly log: (msg: string) => void;
  private cursor: string | null = null;
  private initialized = false;

  constructor(opts: ProtectEventWatcherOptions) {
    this.rpc = opts.rpc;
    this.contractIds = opts.contractIds;
    this.cursorStore = opts.cursorStore;
    this.pageSize = opts.pageSize ?? 100;
    this.log = opts.log ?? (() => {});
  }

  private async init(): Promise<void> {
    if (this.initialized) return;
    this.cursor = await this.cursorStore.get();
    this.initialized = true;
  }

  async getCursor(): Promise<string | null> {
    await this.init();
    return this.cursor;
  }

  async setCursor(cursor: string): Promise<void> {
    await this.init();
    this.cursor = cursor;
    await this.cursorStore.set(cursor);
  }

  async fetchEvents(limit?: number): Promise<ProtectedEvent[]> {
    await this.init();

    const response = await this.rpc.getEvents({
      contractIds: this.contractIds,
      cursor: this.cursor ?? undefined,
      limit: limit ?? this.pageSize,
    });

    if (!response.events.length) {
      return [];
    }

    const events: ProtectedEvent[] = response.events.map((raw) => {
      const kind = mapEventKind(raw.type);
      const parsed = parseEventValue(raw.value, kind);

      return {
        eventId: raw.id,
        contractId: raw.contractId,
        orderId: parsed.orderId ?? "",
        kind,
        seller: parsed.seller ?? "",
        buyer: parsed.buyer ?? "",
        amount: parsed.amount ?? "0",
        remaining: parsed.remaining ?? "0",
        acceptDeadline: parsed.acceptDeadline,
        releaseAt: parsed.releaseAt,
        txHash: raw.transactionId,
        ledger: raw.ledger,
        ledgerClosedAt: raw.ledgerClosedAt ? Date.parse(raw.ledgerClosedAt) : Date.now(),
        notifiedAt: null,
        createdAt: Date.now(),
      };
    });

    this.cursor = response.cursor ?? response.events[response.events.length - 1].id;
    await this.cursorStore.set(this.cursor);

    return events;
  }

  async *iterate(limit?: number): AsyncGenerator<ProtectedEvent[]> {
    while (true) {
      const events = await this.fetchEvents(limit);
      if (events.length === 0) break;
      yield events;
    }
  }
}