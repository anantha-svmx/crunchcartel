import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import {
  buildImport,
  detectMapping,
  itemKey,
  mapStatus,
  missingFields,
  parseAmount,
  parseCsv,
  parseDate,
  splitItems,
  type MenuRef,
} from "./csv";

const MENU: MenuRef[] = [
  { code: "CC001", name: "Chicken Popcorn" },
  { code: "CC004", name: "Chicken Strips" },
  { code: "CC007", name: "Chicken Wings" },
  { code: "CC009", name: "Peri Peri Fries" },
  { code: "CC011", name: "Veg Burger" },
  { code: "CC016", name: "Paneer Tikka Momos" },
  { code: "CC017", name: "Chicken Momos" },
  { code: "CC030", name: "Sixer Combo" },
];

describe("parseCsv", () => {
  it("handles quotes, escaped quotes, commas and newlines in cells, CRLF and a BOM", () => {
    const text = '\uFEFFa,b,c\r\n1,"x, y","say ""hi"""\r\n2,"line1\nline2",\r\n\r\n';
    expect(parseCsv(text)).toEqual([
      ["a", "b", "c"],
      ["1", "x, y", 'say "hi"'],
      ["2", "line1\nline2", ""],
    ]);
  });

  it("keeps a last line with no newline", () => {
    expect(parseCsv("a\n1")).toEqual([["a"], ["1"]]);
  });
});

describe("detectMapping", () => {
  it("finds our sample headers", () => {
    const m = detectMapping(["Order ID", "Order Time", "Items", "Order Total", "Status"]);
    expect(m).toEqual({ external_order_id: 0, ordered_at: 1, items: 2, amount: 3, status: 4 });
    expect(missingFields(m)).toEqual([]);
  });

  it("matches other spellings and ignores case and punctuation", () => {
    const m = detectMapping(["order_no", "Placed At", "Item Details", "Bill Amount (Rs)", "ORDER STATUS", "Customer"]);
    expect(m).toEqual({ external_order_id: 0, ordered_at: 1, items: 2, amount: 3, status: 4 });
  });

  it("reports what it couldn't find", () => {
    const m = detectMapping(["Ref", "When", "Items"]);
    expect(missingFields(m)).toEqual(["external_order_id", "ordered_at", "amount"]);
  });

  it("never maps two fields to one column", () => {
    const m = detectMapping(["Order ID", "Order Date", "Total", "Items"]);
    expect(new Set(Object.values(m)).size).toBe(Object.values(m).length);
  });
});

describe("cell parsers", () => {
  it("parseAmount reads rupees with symbols and commas", () => {
    expect(parseAmount("Rs 377.00")).toBe(37700);
    expect(parseAmount("₹ 1,196")).toBe(119600);
    expect(parseAmount("INR 99.5")).toBe(9950);
    expect(parseAmount("")).toBeNull();
    expect(parseAmount("free")).toBeNull();
    expect(parseAmount("-50")).toBeNull();
  });

  it("parseDate reads day-first Indian formats as IST", () => {
    const at = "2026-12-24T13:35:00.000Z"; // 19:05 IST
    expect(parseDate("24-12-2026 19:05")).toBe(at);
    expect(parseDate("24/12/2026 7:05 PM")).toBe(at);
    expect(parseDate("24 Dec 2026 19:05")).toBe(at);
    expect(parseDate("2026-12-24 19:05")).toBe(at);
    expect(parseDate("2026-12-24T13:35:00Z")).toBe(at);
    expect(parseDate("24/12/2026 12:30 AM")).toBe("2026-12-23T19:00:00.000Z");
  });

  it("parseDate rejects nonsense and impossible dates", () => {
    expect(parseDate("31-02-2026 10:00")).toBeNull();
    expect(parseDate("24-13-2026 10:00")).toBeNull();
    expect(parseDate("yesterday")).toBeNull();
    expect(parseDate("24-12-2026")).toBeNull(); // no time
  });

  it("mapStatus understands partner wording", () => {
    expect(mapStatus("Delivered")).toBe("delivered");
    expect(mapStatus("COMPLETED")).toBe("delivered");
    expect(mapStatus("")).toBe("delivered");
    expect(mapStatus("Cancelled by customer")).toBe("cancelled");
    expect(mapStatus("Rejected")).toBe("cancelled");
    expect(mapStatus("Out for delivery")).toBe("picked_up");
    expect(mapStatus("Food Ready")).toBe("ready");
    expect(mapStatus("Teleported")).toBeNull();
  });

  it("splitItems reads common item formats", () => {
    expect(splitItems("2 x Chicken Popcorn, 1 x Peri-Peri Fries")).toEqual([
      { name: "Chicken Popcorn", qty: 2 },
      { name: "Peri-Peri Fries", qty: 1 },
    ]);
    expect(splitItems("Sixer Combo x4; Veg Burger")).toEqual([
      { name: "Sixer Combo", qty: 4 },
      { name: "Veg Burger", qty: 1 },
    ]);
    expect(splitItems("Paneer Tikka Momos (2) | Chicken Momos")).toEqual([
      { name: "Paneer Tikka Momos", qty: 2 },
      { name: "Chicken Momos", qty: 1 },
    ]);
    expect(splitItems("3 Chicken Wings")).toEqual([{ name: "Chicken Wings", qty: 3 }]);
  });

  it("itemKey ignores case, punctuation and bracketed portions", () => {
    expect(itemKey("Peri-Peri Fries")).toBe(itemKey("peri peri fries"));
    expect(itemKey("Chicken Strips [5 pcs]")).toBe(itemKey("Chicken Strips"));
  });
});

describe("buildImport", () => {
  const sample = parseCsv(readFileSync(join(__dirname, "../../public/samples/partner-orders-sample.csv"), "utf8"));

  it("maps every row of the sample file", () => {
    const r = buildImport(sample, detectMapping(sample[0]), MENU);
    expect(r.errors).toEqual([]);
    expect(r.orders).toEqual([
      {
        external_order_id: "SAMPLE-1001",
        ordered_at: "2026-12-24T13:35:00.000Z",
        amount_paise: 37700,
        status: "delivered",
        lines: [
          { menu_code: "CC001", qty: 2 },
          { menu_code: "CC009", qty: 1 },
        ],
      },
      {
        external_order_id: "SAMPLE-1002",
        ordered_at: "2026-12-24T14:10:00.000Z",
        amount_paise: 119600,
        status: "delivered",
        lines: [{ menu_code: "CC030", qty: 4 }],
      },
      {
        external_order_id: "SAMPLE-1003",
        ordered_at: "2026-12-24T14:45:00.000Z",
        amount_paise: 24800,
        status: "cancelled",
        lines: [
          { menu_code: "CC004", qty: 1 },
          { menu_code: "CC011", qty: 1 },
        ],
      },
      {
        external_order_id: "SAMPLE-1004",
        ordered_at: "2026-12-24T15:32:00.000Z",
        amount_paise: 39700,
        status: "delivered",
        lines: [
          { menu_code: "CC016", qty: 2 },
          { menu_code: "CC017", qty: 1 },
        ],
      },
      {
        external_order_id: "SAMPLE-1005",
        ordered_at: "2026-12-24T16:00:00.000Z",
        amount_paise: 15900,
        status: "delivered",
        lines: [{ menu_code: "CC007", qty: 1 }],
      },
    ]);
  });

  it("reports bad rows by file line number and keeps the good ones", () => {
    const rows = parseCsv(
      [
        "Order ID,Order Time,Items,Total,Status",
        "A1,24-12-2026 19:00,Chicken Popcorn,119,Delivered",
        "A1,24-12-2026 19:10,Chicken Popcorn,119,Delivered",
        ",24-12-2026 19:20,Chicken Popcorn,119,Delivered",
        "A3,someday,Coke 300 ml,abc,Lost",
      ].join("\n"),
    );
    const r = buildImport(rows, detectMapping(rows[0]), MENU);
    expect(r.orders.map((o) => o.external_order_id)).toEqual(["A1"]);
    expect(r.errors).toEqual([
      { row: 3, message: "order ID A1 is also on line 2" },
      { row: 4, message: "no order ID" },
      {
        row: 5,
        message: 'can\'t read the date "someday"; can\'t read the amount "abc"; unknown status "Lost"; unknown item "Coke 300 ml"',
      },
    ]);
    expect([...r.unknownItems]).toEqual([["Coke 300 ml", 1]]);
  });

  it("uses the owner's mapping for unknown item names and merges repeated items", () => {
    const rows = parseCsv("Order ID,Order Time,Items,Total\nB1,24-12-2026 19:00,\"Crispy Popcorn Box, Chicken Popcorn\",238");
    const overrides = new Map([[itemKey("Crispy Popcorn Box"), "CC001"]]);
    const r = buildImport(rows, detectMapping(rows[0]), MENU, overrides);
    expect(r.errors).toEqual([]);
    expect(r.orders[0].lines).toEqual([{ menu_code: "CC001", qty: 2 }]);
    expect(r.orders[0].status).toBe("delivered"); // no status column → delivered
  });
});
