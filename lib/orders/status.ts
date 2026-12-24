// Order status rules and today's KPIs. Pure functions, mirrored from the database's
// apply_order_status(); keep the two in step.

export const FLOW = ["new", "accepted", "preparing", "ready", "picked_up", "delivered"] as const;
export type FlowStatus = (typeof FLOW)[number];
export type Status = FlowStatus | "cancelled";

export const STATUS_LABEL: Record<Status, string> = {
  new: "New",
  accepted: "Accepted",
  preparing: "Preparing",
  ready: "Ready",
  picked_up: "Picked up",
  delivered: "Delivered",
  cancelled: "Cancelled",
};

/** Button text for moving an order on from each status. */
export const ADVANCE_LABEL: Partial<Record<Status, string>> = {
  new: "Accept",
  accepted: "Start prep",
  preparing: "Ready",
  ready: "Picked up",
  picked_up: "Delivered",
};

export const OPEN: Status[] = ["new", "accepted", "preparing", "ready", "picked_up"];
export const isOpen = (s: Status) => OPEN.includes(s);

export function nextStatus(s: Status): FlowStatus | null {
  const i = FLOW.indexOf(s as FlowStatus);
  return i >= 0 && i < FLOW.length - 1 ? FLOW[i + 1] : null;
}

export function previousStatus(s: Status): FlowStatus | null {
  const i = FLOW.indexOf(s as FlowStatus);
  return i > 0 ? FLOW[i - 1] : null;
}

/** Forward jumps, one step back, or cancel from an open status. */
export function canTransition(from: Status, to: Status): boolean {
  if (from === to || from === "cancelled") return false;
  if (to === "cancelled") return from !== "delivered";
  const a = FLOW.indexOf(from as FlowStatus);
  const b = FLOW.indexOf(to as FlowStatus);
  return b > a || b === a - 1;
}

/** Cancelling returns stock only before preparation starts. */
export const cancelReturnsStock = (from: Status) => from === "new" || from === "accepted";

export type OrderTimes = {
  status: Status;
  ordered_at: string;
  accepted_at: string | null;
  preparing_at: string | null;
  ready_at: string | null;
  cancelled_at?: string | null;
  amount_paise: number | null;
};

const ms = (iso: string | null | undefined) => (iso ? new Date(iso).getTime() : null);

/** Prep runs from Accepted (or Preparing, if Accepted was skipped) until Ready. */
export function prepStart(o: OrderTimes): number | null {
  return ms(o.accepted_at) ?? ms(o.preparing_at);
}

/** Minutes of prep so far (open orders) or in total (ready and later). null if prep never started. */
export function prepMinutes(o: OrderTimes, now: number): number | null {
  const start = prepStart(o);
  if (start === null) return null;
  const end = ms(o.ready_at) ?? (o.status === "accepted" || o.status === "preparing" ? now : null);
  return end === null ? null : Math.max(0, (end - start) / 60_000);
}

export type SlaState = "ok" | "warn" | "late";

/** Red once prep passes the SLA; amber from 75% of it. Only for orders being prepared. */
export function slaState(o: OrderTimes, now: number, slaMinutes: number): SlaState | null {
  if (o.status !== "accepted" && o.status !== "preparing") return null;
  const m = prepMinutes(o, now);
  if (m === null) return null;
  if (m > slaMinutes) return "late";
  if (m >= slaMinutes * 0.75) return "warn";
  return "ok";
}

/** Midnight in Bengaluru, as a UTC timestamp. */
export function istDayStart(now: number): number {
  const day = new Date(now).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }); // YYYY-MM-DD
  return new Date(`${day}T00:00:00+05:30`).getTime();
}

export type Kpis = {
  orders: number;
  revenuePaise: number;
  avgPrepMinutes: number | null;
  cancellations: number;
};

/**
 * Today = placed since midnight IST.
 * orders and revenue exclude cancelled; avg prep covers orders that reached Ready today.
 */
export function todayKpis(orders: OrderTimes[], now: number): Kpis {
  const start = istDayStart(now);
  const today = orders.filter((o) => (ms(o.ordered_at) ?? 0) >= start);
  const live = today.filter((o) => o.status !== "cancelled");
  const preps = orders
    .filter((o) => (ms(o.ready_at) ?? 0) >= start)
    .map((o) => prepMinutes(o, now))
    .filter((m): m is number => m !== null);
  return {
    orders: live.length,
    revenuePaise: live.reduce((s, o) => s + (o.amount_paise ?? 0), 0),
    avgPrepMinutes: preps.length ? preps.reduce((a, b) => a + b, 0) / preps.length : null,
    cancellations: today.length - live.length,
  };
}

/** 75 → "1:15"; 4.5 → "4:30". */
export function fmtMinutes(m: number): string {
  const total = Math.floor(m * 60);
  const h = Math.floor(total / 3600);
  const mm = Math.floor((total % 3600) / 60);
  const ss = total % 60;
  return h ? `${h}:${String(mm).padStart(2, "0")}:${String(ss).padStart(2, "0")}` : `${mm}:${String(ss).padStart(2, "0")}`;
}
