import { readFileSync } from "node:fs";
import { join } from "node:path";
import { unzipSync, strFromU8 } from "fflate";
import { describe, expect, it } from "vitest";
import { heatSection, reportFileName, reportSections, toPdf, toXlsx } from "./export";
import type { ReportBundle } from "./model";

// The sample report's data (docs/samples, from supabase/samples/dummy_sales.sql via npm run sample:report).
const sample: ReportBundle = JSON.parse(readFileSync(join(__dirname, "..", "..", "docs", "samples", "sales-report-sample.json"), "utf8"));
const empty: ReportBundle = { ...sample, sales: [], items: [], heat: [], settlements: [], unsettled: [] };

describe("report sections", () => {
  it("summary totals agree with the per-period rows", () => {
    const [summary, sales] = reportSections(sample);
    expect(summary.total).toEqual(sales.total!.filter((_, i) => i !== 1)); // same numbers, minus the channel column
    const gross = sales.rows.reduce((a, r) => a + Number(r[3]), 0);
    expect(summary.total![2]).toBe(gross);
  });

  it("highlights low-margin items and flagged payouts", () => {
    const s = reportSections(sample);
    const items = s.find((x) => x.sheet === "Items")!;
    for (const i of items.flagged!) expect(Number(items.rows[i][7])).toBeLessThan(sample.redFlagBps / 100);
    const payouts = s.find((x) => x.sheet === "Payouts")!;
    expect(payouts.flagged!.size).toBe(sample.settlements.filter((x) => x.flagged).length);
  });

  it("heat grid covers 7 days and the open hours", () => {
    const h = heatSection(sample);
    expect(h.rows).toHaveLength(7);
    expect(h.hours[0]).toBe(12);
    expect(h.rows.flat().filter((v) => typeof v === "number").reduce((a, v) => a + Number(v), 0)).toBe(
      sample.sales.reduce((a, r) => a + r.orders, 0),
    );
  });

  it("names files by range", () => {
    expect(reportFileName(sample, "pdf")).toBe("crunch-cartel-sales-2026-11-23_to_2026-12-20.pdf");
    expect(reportFileName({ ...sample, to: sample.from }, "xlsx")).toBe("crunch-cartel-sales-2026-11-23.xlsx");
  });
});

describe("files", () => {
  it("writes an .xlsx with one sheet per report", async () => {
    const files = unzipSync(new Uint8Array(await toXlsx(sample)));
    const wb = strFromU8(files["xl/workbook.xml"]);
    for (const name of ["Summary", "Sales by period", "Items", "Items by channel", "Payouts", "Awaiting payout", "Peak hours"]) {
      expect(wb).toContain(`name="${name}"`);
    }
    const strings = strFromU8(files["xl/sharedStrings.xml"]);
    expect(strings).toContain("Short by Rs 420.00");
  });

  it("writes a PDF, also for an empty period", async () => {
    for (const b of [sample, empty]) {
      const bytes = new Uint8Array(await toPdf(b));
      expect(new TextDecoder().decode(bytes.slice(0, 5))).toBe("%PDF-");
    }
  });
});
