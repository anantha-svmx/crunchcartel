import { describe, expect, it } from "vitest";
import {
  canTransition,
  cancelReturnsStock,
  fmtMinutes,
  istDayStart,
  nextStatus,
  prepMinutes,
  previousStatus,
  slaState,
  todayKpis,
  type OrderTimes,
} from "./status";

// 25 Dec 2026, 20:00 IST
const NOW = new Date("2026-12-25T20:00:00+05:30").getTime();
const at = (hhmm: string, day = "2026-12-25") => new Date(`${day}T${hhmm}:00+05:30`).toISOString();

const order = (o: Partial<OrderTimes>): OrderTimes => ({
  status: "new",
  ordered_at: at("19:00"),
  accepted_at: null,
  preparing_at: null,
  ready_at: null,
  amount_paise: 10000,
  ...o,
});

describe("transitions", () => {
  it("moves along the flow", () => {
    expect(nextStatus("new")).toBe("accepted");
    expect(nextStatus("picked_up")).toBe("delivered");
    expect(nextStatus("delivered")).toBeNull();
    expect(nextStatus("cancelled")).toBeNull();
    expect(previousStatus("accepted")).toBe("new");
    expect(previousStatus("new")).toBeNull();
  });

  it("allows forward jumps, one step back, and cancel while open", () => {
    expect(canTransition("new", "ready")).toBe(true);
    expect(canTransition("ready", "preparing")).toBe(true);
    expect(canTransition("ready", "accepted")).toBe(false);
    expect(canTransition("picked_up", "cancelled")).toBe(true);
    expect(canTransition("delivered", "cancelled")).toBe(false);
    expect(canTransition("cancelled", "new")).toBe(false);
    expect(canTransition("new", "new")).toBe(false);
  });

  it("returns stock on cancel only before prep starts", () => {
    expect(cancelReturnsStock("new")).toBe(true);
    expect(cancelReturnsStock("accepted")).toBe(true);
    expect(cancelReturnsStock("preparing")).toBe(false);
  });
});

describe("prep timer and SLA (20 min)", () => {
  it("runs from Accepted while preparing", () => {
    const o = order({ status: "preparing", accepted_at: at("19:45") });
    expect(prepMinutes(o, NOW)).toBe(15);
    expect(slaState(o, NOW, 20)).toBe("warn"); // 15 ≥ 75% of 20
  });

  it("turns red after the SLA", () => {
    const o = order({ status: "accepted", accepted_at: at("19:39") });
    expect(prepMinutes(o, NOW)).toBe(21);
    expect(slaState(o, NOW, 20)).toBe("late");
  });

  it("is green early on and falls back to Preparing time when Accepted was skipped", () => {
    const o = order({ status: "preparing", preparing_at: at("19:55") });
    expect(prepMinutes(o, NOW)).toBe(5);
    expect(slaState(o, NOW, 20)).toBe("ok");
  });

  it("stops at Ready and has no SLA colour afterwards", () => {
    const o = order({ status: "ready", accepted_at: at("19:30"), ready_at: at("19:48") });
    expect(prepMinutes(o, NOW)).toBe(18);
    expect(slaState(o, NOW, 20)).toBeNull();
  });

  it("has no timer before prep starts", () => {
    expect(prepMinutes(order({ status: "new" }), NOW)).toBeNull();
  });

  it("formats minutes as m:ss or h:mm:ss", () => {
    expect(fmtMinutes(4.5)).toBe("4:30");
    expect(fmtMinutes(75)).toBe("1:15:00");
  });
});

describe("today's KPIs", () => {
  it("counts IST midnight onwards", () => {
    expect(new Date(istDayStart(NOW)).toISOString()).toBe("2026-12-24T18:30:00.000Z");
  });

  it("orders and revenue exclude cancellations; avg prep covers orders ready today", () => {
    const orders = [
      order({ status: "delivered", amount_paise: 37700, accepted_at: at("18:00"), ready_at: at("18:16") }), // 16 min
      order({ status: "picked_up", amount_paise: 29900, accepted_at: at("19:00"), ready_at: at("19:24") }), // 24 min
      order({ status: "preparing", amount_paise: 11900, accepted_at: at("19:50") }), // not ready: not in avg
      order({ status: "cancelled", amount_paise: 24800 }),
      order({ status: "delivered", amount_paise: 50000, ordered_at: at("23:00", "2026-12-24"), ready_at: at("23:20", "2026-12-24"), accepted_at: at("23:05", "2026-12-24") }), // yesterday
    ];
    expect(todayKpis(orders, NOW)).toEqual({
      orders: 3,
      revenuePaise: 37700 + 29900 + 11900,
      avgPrepMinutes: 20,
      cancellations: 1,
    });
  });

  it("has no average before anything is ready", () => {
    expect(todayKpis([order({})], NOW).avgPrepMinutes).toBeNull();
  });
});
