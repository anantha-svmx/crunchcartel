// CSV import mapper for partner order exports (Swiggy / Zomato dashboards) and our own sample format.
// Pure functions: parse → detect columns → map rows to orders, with errors per row.
//
// Partner export columns vary and change over time, so nothing here assumes one exact layout:
// headers are matched against aliases, and the owner can pick any column the matcher misses.

import type { Status } from "./status";

// ── CSV parsing (RFC 4180: quotes, escaped quotes, commas and newlines inside quotes, BOM, CRLF) ──

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let quoted = false;
  const s = text.replace(/^\uFEFF/, "");

  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === ",") {
      row.push(cell);
      cell = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && s[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += c;
  }
  if (cell !== "" || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return rows.filter((r) => r.some((c) => c.trim() !== ""));
}

// ── Column detection ─────────────────────────────────────────────────────────

export const FIELDS = ["external_order_id", "ordered_at", "items", "amount", "status"] as const;
export type Field = (typeof FIELDS)[number];
export const REQUIRED: Field[] = ["external_order_id", "ordered_at", "items", "amount"];

export const FIELD_LABEL: Record<Field, string> = {
  external_order_id: "Order ID",
  ordered_at: "Order date & time",
  items: "Items",
  amount: "Amount",
  status: "Status",
};

const norm = (s: string) => s.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, " ").trim();

/** Lower-case aliases, compared after removing punctuation. Extend as real exports show up. */
export const HEADER_ALIASES: Record<Field, string[]> = {
  external_order_id: ["order id", "order no", "order number", "order ref", "orderid", "id"],
  ordered_at: ["order time", "order date", "ordered at", "placed at", "order placed at", "created at", "order datetime", "date", "time"],
  items: ["items", "order items", "item details", "item name", "dishes", "order details"],
  amount: ["amount", "order total", "total", "total amount", "bill amount", "order value", "grand total", "customer payable"],
  status: ["status", "order status", "state", "final status"],
};

export type Mapping = Partial<Record<Field, number>>;

/** Best column for each field: exact alias first, then a header that contains an alias. */
export function detectMapping(headers: string[]): Mapping {
  const h = headers.map(norm);
  const used = new Set<number>();
  const mapping: Mapping = {};
  for (const exact of [true, false]) {
    for (const field of FIELDS) {
      if (mapping[field] !== undefined) continue;
      for (const alias of HEADER_ALIASES[field]) {
        const i = h.findIndex((x, idx) => !used.has(idx) && (exact ? x === alias : x.includes(alias)));
        if (i >= 0) {
          mapping[field] = i;
          used.add(i);
          break;
        }
      }
    }
  }
  return mapping;
}

export const missingFields = (m: Mapping) => REQUIRED.filter((f) => m[f] === undefined);

// ── Cell parsers ─────────────────────────────────────────────────────────────

/** "Rs 1,234.50", "₹299", "INR 99" → paise. */
export function parseAmount(text: string): number | null {
  const t = text.replace(/(rs\.?|inr|₹|,|\s)/gi, "");
  if (!/^\d+(\.\d{1,2})?$/.test(t)) return null;
  return Math.round(Number(t) * 100);
}

/**
 * Indian exports are day-first. Accepts ISO ("2026-12-24 19:45", with or without seconds or zone),
 * "24-12-2026 19:45", "24/12/2026 7:45 PM", "24 Dec 2026 19:45". Times without a zone are IST.
 * Returns an ISO string, or null.
 */
export function parseDate(text: string): string | null {
  const t = text.trim();
  const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})[T ](\d{1,2}):(\d{2})(?::(\d{2}))?(\.\d+)?\s*(Z|[+-]\d{2}:?\d{2})?$/i);
  const dmy = t.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})[ ,T]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
  const named = t.match(/^(\d{1,2})[ -]([a-z]{3})[a-z]*[ -,]+(\d{4})[ ,]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
  const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

  let y: number, mo: number, d: number, h: number, mi: number, se: number;
  let zone = "+05:30";
  let ampm: string | undefined;
  if (iso) {
    [y, mo, d, h, mi, se] = [iso[1], iso[2], iso[3], iso[4], iso[5], iso[6] ?? "0"].map(Number);
    if (iso[8]) zone = iso[8].toUpperCase() === "Z" ? "Z" : iso[8].replace(/^([+-]\d{2})(\d{2})$/, "$1:$2");
  } else if (dmy) {
    [d, mo, y, h, mi, se] = [dmy[1], dmy[2], dmy[3], dmy[4], dmy[5], dmy[6] ?? "0"].map(Number);
    ampm = dmy[7];
  } else if (named) {
    mo = MONTHS.indexOf(named[2].toLowerCase()) + 1;
    if (!mo) return null;
    [d, y, h, mi, se] = [named[1], named[3], named[4], named[5], named[6] ?? "0"].map(Number);
    ampm = named[7];
  } else return null;

  if (ampm) {
    if (h < 1 || h > 12) return null;
    h = (h % 12) + (ampm.toLowerCase() === "pm" ? 12 : 0);
  }
  if (mo < 1 || mo > 12 || d < 1 || d > 31 || h > 23 || mi > 59 || se > 59) return null;
  const p = (n: number, w = 2) => String(n).padStart(w, "0");
  const out = new Date(`${p(y, 4)}-${p(mo)}-${p(d)}T${p(h)}:${p(mi)}:${p(se)}${zone}`);
  if (Number.isNaN(out.getTime())) return null;
  // Reject impossible dates such as 31-02, which Date would roll into March.
  if (zone === "+05:30" && new Date(out.getTime() + 330 * 60_000).getUTCDate() !== d) return null;
  return out.toISOString();
}

const STATUS_ALIASES: [RegExp, Status][] = [
  [/^(delivered|completed|complete|fulfilled|success)$/, "delivered"],
  [/^(cancelled|canceled|rejected|refunded|failed|timed out|declined)/, "cancelled"],
  [/^(picked up|out for delivery|dispatched|on the way|in transit)$/, "picked_up"],
  [/^(ready|food ready|ready for pickup|ready to pickup)$/, "ready"],
  [/^(preparing|in kitchen|food preparing|being prepared)$/, "preparing"],
  [/^(accepted|confirmed|acknowledged)$/, "accepted"],
  [/^(new|placed|pending|received)$/, "new"],
];

/** Partner status text → our status. Empty means the order happened: delivered. */
export function mapStatus(text: string): Status | null {
  const t = norm(text);
  if (!t) return "delivered";
  return STATUS_ALIASES.find(([re]) => re.test(t))?.[1] ?? null;
}

// ── Items ────────────────────────────────────────────────────────────────────

export type MenuRef = { code: string; name: string };
export type ItemLine = { menu_code: string; qty: number };

/** Normalised name → code, for names and codes. Bracketed portions ("[150 g]") are ignored. */
export function menuIndex(menu: MenuRef[]): Map<string, string> {
  const idx = new Map<string, string>();
  for (const m of menu) {
    idx.set(itemKey(m.name), m.code);
    idx.set(itemKey(m.code), m.code);
  }
  return idx;
}

export const itemKey = (name: string) => norm(name.replace(/[[(][^\])]*[\])]/g, ""));

/**
 * "2 x Chicken Popcorn, 1 x Sixer Combo", "Chicken Popcorn x2; Sixer Combo x1",
 * "Chicken Popcorn (2) | Peri Peri Fries" → [{name, qty}]. Separators: , ; | newline.
 */
export function splitItems(text: string): { name: string; qty: number }[] {
  return text
    .split(/[,;|\n]+/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((part) => {
      let m = part.match(/^(\d+)\s*[x×*]\s*(.+)$/i) ?? part.match(/^(\d+)\s+(.+)$/);
      if (m) return { name: m[2].trim(), qty: Number(m[1]) };
      m = part.match(/^(.+?)\s*[x×*]\s*(\d+)$/i);
      if (m) return { name: m[1].trim(), qty: Number(m[2]) };
      m = part.match(/^(.+?)\s*\(\s*(\d+)\s*\)$/);
      if (m) return { name: m[1].trim(), qty: Number(m[2]) };
      return { name: part, qty: 1 };
    });
}

// ── Rows → orders ────────────────────────────────────────────────────────────

export type ImportOrder = {
  external_order_id: string;
  ordered_at: string;
  amount_paise: number;
  status: Status;
  lines: ItemLine[];
};

export type RowError = { row: number; message: string }; // row = line number in the file

export type BuildResult = {
  orders: ImportOrder[];
  errors: RowError[];
  /** Item names that matched nothing on the menu, with how often they appear. */
  unknownItems: Map<string, number>;
};

/**
 * @param rows        parsed CSV including the header row
 * @param overrides   owner's fixes for unknown item names: itemKey(name) → menu code
 */
export function buildImport(
  rows: string[][],
  mapping: Mapping,
  menu: MenuRef[],
  overrides: Map<string, string> = new Map(),
): BuildResult {
  const idx = menuIndex(menu);
  const orders: ImportOrder[] = [];
  const errors: RowError[] = [];
  const unknownItems = new Map<string, number>();
  const seen = new Map<string, number>();
  const cell = (r: string[], f: Field) => (mapping[f] === undefined ? "" : (r[mapping[f]!] ?? "").trim());

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i];
    const line = i + 1;
    const problems: string[] = [];

    const id = cell(r, "external_order_id");
    if (!id) problems.push("no order ID");
    else if (seen.has(id)) problems.push(`order ID ${id} is also on line ${seen.get(id)}`);
    else seen.set(id, line);

    const orderedAt = parseDate(cell(r, "ordered_at"));
    if (!orderedAt) problems.push(`can't read the date "${cell(r, "ordered_at")}"`);

    const amount = parseAmount(cell(r, "amount"));
    if (amount === null) problems.push(`can't read the amount "${cell(r, "amount")}"`);

    const status = mapStatus(cell(r, "status"));
    if (!status) problems.push(`unknown status "${cell(r, "status")}"`);

    const parts = splitItems(cell(r, "items"));
    if (!parts.length) problems.push("no items");
    const lines = new Map<string, number>();
    for (const p of parts) {
      const key = itemKey(p.name);
      const code = overrides.get(key) ?? idx.get(key);
      if (!code) {
        unknownItems.set(p.name, (unknownItems.get(p.name) ?? 0) + 1);
        problems.push(`unknown item "${p.name}"`);
        continue;
      }
      if (!(p.qty > 0)) problems.push(`bad quantity for "${p.name}"`);
      lines.set(code, (lines.get(code) ?? 0) + p.qty);
    }

    if (problems.length) errors.push({ row: line, message: problems.join("; ") });
    else
      orders.push({
        external_order_id: id,
        ordered_at: orderedAt!,
        amount_paise: amount!,
        status: status!,
        lines: [...lines].map(([menu_code, qty]) => ({ menu_code, qty })),
      });
  }
  return { orders, errors, unknownItems };
}
