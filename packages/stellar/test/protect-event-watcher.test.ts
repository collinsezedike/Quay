import { describe, expect, it } from "vitest";
import {
  InMemoryProtectEventCursorStore,
  ProtectEventWatcher,
  type ProtectEventRpcClient,
  type RawRpcEvent,
} from "../src/protect-event-watcher";

const CONTRACT_ID = "CAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";

function rawEvent(
  id: string,
  kind: string,
  orderId: string,
  extra: Partial<RawRpcEvent> = {},
): RawRpcEvent {
  return {
    id,
    contractId: CONTRACT_ID,
    type: kind,
    topic: [kind],
    value: JSON.stringify({ orderId, seller: "GSELLER", buyer: "GBUYER", amount: "10", remaining: "0" }),
    ledger: 1000,
    ledgerClosedAt: "2026-01-01T00:00:00Z",
    transactionId: id,
    ...extra,
  };
}

function fakeRpc(events: RawRpcEvent[], cursors: string[] = []): ProtectEventRpcClient & { calls: Array<Record<string, unknown>> } {
  const calls: Array<Record<string, unknown>> = [];
  return {
    calls,
    async getEvents(request: Record<string, unknown>) {
      calls.push(request);
      const cursor = request.cursor ? (request.cursor as string) : undefined;
      const limit = request.limit as number;
      const start = cursor ? events.findIndex((e) => e.id === cursor) + 1 : 0;
      const slice = events.slice(start, start + limit);
      const nextCursor = slice.length ? slice[slice.length - 1].id : undefined;
      return {
        events: slice,
        latestLedger: 1000,
        cursor: nextCursor,
      };
    },
  };
}

describe("ProtectEventWatcher", () => {
  it("fetches events after the stored cursor and persists the new cursor", async () => {
    const store = new InMemoryProtectEventCursorStore();
    const rpc = fakeRpc([rawEvent("e1", "protected_order.paid", "o1"), rawEvent("e2", "protected_order.accepted", "o1")]);
    const watcher = new ProtectEventWatcher({ rpc, contractIds: [CONTRACT_ID], cursorStore: store });

    const events = await watcher.fetchEvents();

    expect(events).toHaveLength(2);
    expect(events[0]).toMatchObject({
      eventId: "e1",
      contractId: CONTRACT_ID,
      orderId: "o1",
      kind: "paid",
    });
    expect(events[1]).toMatchObject({ eventId: "e2", kind: "accepted" });
    expect(watcher.getCursor()).resolves.toBe("e2");
    await expect(watcher.getCursor()).resolves.toBe("e2");
    expect(store.get).toBeDefined();
    const stored = await store.get();
    expect(stored).toBe("e2");
  });

  it("resumes from the persisted cursor instead of replaying old events", async () => {
    const store = new InMemoryProtectEventCursorStore();
    const rpc = fakeRpc([rawEvent("e1", "protected_order.paid", "o1"), rawEvent("e2", "protected_order.accepted", "o1")]);
    await store.set("e1");
    const watcher = new ProtectEventWatcher({ rpc, contractIds: [CONTRACT_ID], cursorStore: store });

    const events = await watcher.fetchEvents();

    expect(events).toHaveLength(1);
    expect(events[0].eventId).toBe("e2");
  });

  it("sends the cursor to the RPC so getEvents starts after it", async () => {
    const store = new InMemoryProtectEventCursorStore();
    const rpc = fakeRpc([]);
    const watcher = new ProtectEventWatcher({ rpc, contractIds: [CONTRACT_ID], cursorStore: store });
    await watcher.setCursor("e1");

    await watcher.fetchEvents();

    expect(rpc.calls).toHaveLength(1);
    expect(rpc.calls[0]).toMatchObject({ contractIds: [CONTRACT_ID], cursor: "e1" });
  });
});
