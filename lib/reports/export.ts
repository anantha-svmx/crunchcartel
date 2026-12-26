// Excel and PDF exports of a sales report. One set of table definitions (reportSections) feeds both
// files, so they always agree. Works in the browser (download buttons) and in Node (sample script).

import {
  CHANNEL_NAME,
  CHANNELS,
  HEAT_RAMP_LIGHT,
  WEEKDAYS,
  heatGrid,
  heatHours,
  heatStep,
  hourLabel,
  itemTotals,
  periodLabel,
  rangeLabel,
  reconStatus,
  rs,
  totals,
  totalsByChannel,
  unsettledRuns,
  type ReportBundle,
} from "./model";

export type Kind = "text" | "money" | "int" | "pct";
export type Col = { header: string; kind: Kind; width?: number };
export type Cell = string | number | null;
export type Section = {
  sheet: string; // Excel sheet name (≤ 31 chars)
  title: string;
  note?: string;
  cols: Col[];
  rows: Cell[][];
  total?: Cell[];
  flagged?: Set<number>; // row indexes to highlight (needs attention)
};

const money = (header: string, width = 14): Col => ({ header, kind: "money", width });
const int = (header: string, width = 9): Col => ({ header, kind: "int", width });
const text = (header: string, width = 18): Col => ({ header, kind: "text", width });
const pctCol = (header: string, width = 10): Col => ({ header, kind: "pct", width });

/** Every table in the report, money in paise. */
export function reportSections(b: ReportBundle): Section[] {
  const all = totals(b.sales);
  const byCh = totalsByChannel(b.sales);

  const summary: Section = {
    sheet: "Summary",
    title: "Summary by channel",
    note: "Net payout = gross sales − commission (incl. GST on it) − payment gateway fees. Cancelled orders are not counted.",
    cols: [text("Channel"), int("Orders"), money("Gross sales"), money("Commission"), money("Gateway fees"), money("Net payout"), money("Avg order value")],
    rows: CHANNELS.filter((c) => byCh[c].orders).map((c) => {
      const t = byCh[c];
      return [CHANNEL_NAME[c], t.orders, t.gross, t.commission, t.gateway, t.net, t.aov];
    }),
    total: ["Total", all.orders, all.gross, all.commission, all.gateway, all.net, all.aov],
  };

  const sales: Section = {
    sheet: "Sales by period",
    title: `Sales by ${b.grain}`,
    cols: [text(b.grain === "day" ? "Day" : b.grain === "week" ? "Week" : "Month", 20), text("Channel", 10), int("Orders"), money("Gross sales"), money("Commission"), money("Gateway fees"), money("Net payout"), money("Avg order value")],
    rows: b.sales.map((r) => [periodLabel(r.period_start, b.grain), CHANNEL_NAME[r.channel], r.orders, r.gross_paise, r.commission_paise, r.gateway_paise, r.net_paise, r.aov_paise]),
    total: ["Total", "", all.orders, all.gross, all.commission, all.gateway, all.net, all.aov],
  };

  const itemRows = (ch: "all" | (typeof CHANNELS)[number]) => itemTotals(b.items, ch);
  const items: Section = {
    sheet: "Items",
    title: "Item-wise sales and margin (all channels)",
    note:
      "Each order's amount and fees are shared across its items by menu price. Cost = food (incl. wastage) + packaging + utilities, " +
      "as on the Costing screen when the order was placed. Margin is blank when an item's recipe isn't fully costed. " +
      `Highlighted: margin below ${b.redFlagBps / 100}% (the Costing screen's red flag).`,
    cols: [text("Item", 26), int("Qty", 7), money("Gross sales"), money("Commission & fees"), money("Net"), money("Cost"), money("Margin"), pctCol("Margin %")],
    rows: [],
    flagged: new Set(),
  };
  itemRows("all").forEach((t, i) => {
    items.rows.push([t.name, t.qty, t.gross_paise, t.fees_paise, t.net_paise, t.cost_paise, t.margin_paise, t.marginPct]);
    if (t.marginPct !== null && t.marginPct < b.redFlagBps / 100) items.flagged!.add(i);
  });

  const itemsByChannel: Section = {
    sheet: "Items by channel",
    title: "Item-wise sales and margin by channel",
    note: `Highlighted: margin below ${b.redFlagBps / 100}%.`,
    cols: [text("Channel", 10), text("Item", 26), int("Qty", 7), money("Gross sales"), money("Net"), money("Margin"), pctCol("Margin %")],
    rows: [],
    flagged: new Set(),
  };
  for (const c of CHANNELS) {
    for (const t of itemRows(c)) {
      if (t.marginPct !== null && t.marginPct < b.redFlagBps / 100) itemsByChannel.flagged!.add(itemsByChannel.rows.length);
      itemsByChannel.rows.push([CHANNEL_NAME[c], t.name, t.qty, t.gross_paise, t.net_paise, t.margin_paise, t.marginPct]);
    }
  }

  const payouts: Section = {
    sheet: "Payouts",
    title: "Payout reconciliation",
    note: `Expected = our net payout for the orders in the statement's period. Highlighted when off by more than ${rs(b.reconTolPaise)}.`,
    cols: [text("Channel", 10), text("Period", 20), text("Paid on", 12), text("Reference", 22), int("Orders"), money("Expected"), money("Actual"), money("Difference"), text("Status", 26)],
    rows: b.settlements.map((s) => [
      CHANNEL_NAME[s.channel],
      rangeLabel(s.period_start, s.period_end),
      s.paid_on ?? "",
      s.reference ?? "",
      s.orders,
      s.expected_paise,
      s.actual_paise,
      s.diff_paise,
      reconStatus(s).label,
    ]),
    flagged: new Set(b.settlements.flatMap((s, i) => (s.flagged ? [i] : []))),
  };

  const runs = unsettledRuns(b.unsettled);
  const awaiting: Section = {
    sheet: "Awaiting payout",
    title: "Awaiting payout (no statement entered yet)",
    cols: [text("Channel", 10), text("Order days", 24), int("Orders"), money("Expected")],
    rows: runs.map((r) => [CHANNEL_NAME[r.channel], rangeLabel(r.from, r.to), r.orders, r.expected_paise]),
    total: runs.length ? ["Total", "", runs.reduce((a, r) => a + r.orders, 0), runs.reduce((a, r) => a + r.expected_paise, 0)] : undefined,
  };

  return [summary, sales, items, itemsByChannel, payouts, awaiting];
}

/** Peak-hours grid (orders, all channels): rows Mon..Sun, columns = hours shown. */
export function heatSection(b: ReportBundle) {
  const grid = heatGrid(b.heat, "all");
  const hours = heatHours(grid);
  const max = Math.max(0, ...grid.flat());
  return { grid, hours, max, header: ["", ...hours.map(hourLabel)], rows: grid.map((row, d) => [WEEKDAYS[d], ...hours.map((h) => row[h])]) };
}

export const reportTitle = (b: ReportBundle) => `Crunch Cartel · Sales report · ${rangeLabel(b.from, b.to)}`;
export const reportFileName = (b: ReportBundle, ext: "xlsx" | "pdf") => `crunch-cartel-sales-${b.from}${b.from === b.to ? "" : `_to_${b.to}`}.${ext}`;

function generatedLabel(b: ReportBundle) {
  return new Date(b.generatedAt).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short" }) + " IST";
}

// ── Excel ────────────────────────────────────────────────────────────────────

const FLAG_FILL = "#FDE7D9";
const HEAD_FILL = "#F3E1BC";

export async function toXlsx(b: ReportBundle): Promise<ArrayBuffer> {
  const { default: writeXlsxFile } = await import("write-excel-file/universal-single-thread");
  type Row = Parameters<typeof writeXlsxFile>[0] extends (infer S)[] ? (S extends { data: infer D } ? D : never) : never;

  const cell = (v: Cell, kind: Kind, extra: Record<string, unknown> = {}) => {
    if (v === null || v === "") return { value: null, ...extra };
    if (kind === "money") return { value: Number(v) / 100, type: Number, format: "#,##0.00", ...extra };
    if (kind === "int") return { value: Number(v), type: Number, format: "#,##0", ...extra };
    if (kind === "pct") return { value: Number(v) / 100, type: Number, format: "0.0%", ...extra };
    return { value: String(v), type: String, ...extra };
  };

  const sheets = reportSections(b).map((s) => {
    const data = [
      [{ value: reportTitle(b), fontWeight: "bold", fontSize: 13 }],
      [{ value: `Generated ${generatedLabel(b)}`, textColor: "#666666" }],
      [{ value: s.title + (s.cols.some((c) => c.kind === "money") ? "  (amounts in Rs)" : ""), fontWeight: "bold" }],
      ...(s.note ? [[{ value: s.note, textColor: "#666666", fontStyle: "italic" }]] : []),
      [],
      s.cols.map((c) => ({ value: c.header, fontWeight: "bold", backgroundColor: HEAD_FILL, align: c.kind === "text" ? "left" : "right", wrap: true })),
      ...s.rows.map((r, i) => r.map((v, j) => cell(v, s.cols[j].kind, s.flagged?.has(i) ? { backgroundColor: FLAG_FILL } : {}))),
      ...(s.total ? [s.total.map((v, j) => cell(v, s.cols[j].kind, { fontWeight: "bold", topBorderStyle: "thin", topBorderColor: "#999999" }))] : []),
      ...(s.rows.length ? [] : [[{ value: "Nothing in this period.", textColor: "#666666" }]]),
    ];
    return { sheet: s.sheet, data: data as Row, columns: s.cols.map((c) => ({ width: c.width ?? 14 })) };
  });

  const heat = heatSection(b);
  sheets.push({
    sheet: "Peak hours",
    data: [
      [{ value: reportTitle(b), fontWeight: "bold", fontSize: 13 }],
      [{ value: "Peak hours: orders by weekday and hour (IST), all channels", fontWeight: "bold" }],
      [],
      heat.header.map((h) => ({ value: h, fontWeight: "bold", backgroundColor: HEAD_FILL, align: "center" })),
      ...heat.rows.map((r) =>
        r.map((v, j) => {
          if (j === 0) return { value: String(v), fontWeight: "bold" };
          const step = heatStep(Number(v), heat.max);
          return step === null
            ? { value: Number(v), type: Number, align: "center", textColor: "#999999" }
            : { value: Number(v), type: Number, align: "center", backgroundColor: HEAT_RAMP_LIGHT[step].fill, textColor: HEAT_RAMP_LIGHT[step].ink };
        }),
      ),
    ] as Row,
    columns: [{ width: 8 }, ...heat.hours.map(() => ({ width: 8 }))],
  });

  return writeXlsxFile(sheets as Parameters<typeof writeXlsxFile>[0] & unknown[], { fontFamily: "Calibri", fontSize: 11 }).toArrayBuffer();
}

// ── PDF ──────────────────────────────────────────────────────────────────────

const hex = (h: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];

function pdfText(v: Cell, kind: Kind): string {
  if (v === "") return "";
  if (v === null) return "–";
  if (kind === "money") return rs(Number(v));
  if (kind === "int") return Number(v).toLocaleString("en-IN");
  if (kind === "pct") return `${Number(v).toFixed(1)}%`;
  return String(v);
}

export async function toPdf(b: ReportBundle): Promise<ArrayBuffer> {
  const [{ jsPDF }, { autoTable }] = await Promise.all([import("jspdf"), import("jspdf-autotable")]);
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4", compress: true });
  const W = doc.internal.pageSize.getWidth();
  const M = 36;
  let y = M;

  const lastY = () => (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY;
  const room = (need: number) => {
    if (y + need > doc.internal.pageSize.getHeight() - M) {
      doc.addPage();
      y = M;
    }
  };

  // Header + headline numbers.
  doc.setFont("helvetica", "bold").setFontSize(16).text(reportTitle(b), M, y + 8);
  doc.setFont("helvetica", "normal").setFontSize(9).setTextColor(110).text(`Generated ${generatedLabel(b)} · amounts in Rs`, M, y + 24);
  doc.setTextColor(20);
  y += 44;

  const t = totals(b.sales);
  const tiles: [string, string][] = [
    ["Orders", t.orders.toLocaleString("en-IN")],
    ["Gross sales", rs(t.gross)],
    ["Commission & fees", rs(t.fees)],
    ["Net payout", rs(t.net)],
    ["Avg order value", rs(t.aov)],
  ];
  const tw = (W - 2 * M - 4 * 10) / 5;
  tiles.forEach(([label, value], i) => {
    const x = M + i * (tw + 10);
    doc.setDrawColor(220).setFillColor(248, 246, 241).roundedRect(x, y, tw, 46, 4, 4, "FD");
    doc.setFontSize(8).setTextColor(110).text(label, x + 10, y + 16);
    doc.setFont("helvetica", "bold").setFontSize(14).setTextColor(20).text(value, x + 10, y + 36);
    doc.setFont("helvetica", "normal");
  });
  y += 66;

  for (const s of reportSections(b)) {
    room(80);
    doc.setFont("helvetica", "bold").setFontSize(11).text(s.title, M, y);
    doc.setFont("helvetica", "normal");
    y += 6;
    if (s.note) {
      const lines = doc.setFontSize(8).setTextColor(110).splitTextToSize(s.note, W - 2 * M);
      doc.text(lines, M, y + 10);
      doc.setTextColor(20);
      y += 4 + lines.length * 10;
    }
    autoTable(doc, {
      startY: y + 4,
      margin: { left: M, right: M },
      head: [s.cols.map((c) => c.header)],
      body: s.rows.length ? s.rows.map((r) => r.map((v, j) => pdfText(v, s.cols[j].kind))) : [[{ content: "Nothing in this period.", colSpan: s.cols.length }]],
      foot: s.total ? [s.total.map((v, j) => pdfText(v, s.cols[j].kind))] : undefined,
      showFoot: "lastPage",
      theme: "grid",
      styles: { fontSize: 8, cellPadding: 3, lineColor: 225, lineWidth: 0.5, textColor: 20 },
      headStyles: { fillColor: hex(HEAD_FILL), textColor: 20, fontStyle: "bold" },
      footStyles: { fillColor: [245, 245, 245], textColor: 20, fontStyle: "bold" },
      columnStyles: Object.fromEntries(s.cols.map((c, j) => [j, { halign: c.kind === "text" ? "left" : "right" }])),
      didParseCell: (d) => {
        if (d.section === "body" && s.flagged?.has(d.row.index)) d.cell.styles.fillColor = hex(FLAG_FILL);
        if (d.section !== "body") d.cell.styles.halign = s.cols[d.column.index]?.kind === "text" ? "left" : "right";
      },
    });
    y = lastY() + 22;
  }

  // Peak hours heat grid.
  const heat = heatSection(b);
  room(40 + 8 * 18);
  doc.setFont("helvetica", "bold").setFontSize(11).text("Peak hours: orders by weekday and hour (IST), all channels", M, y);
  doc.setFont("helvetica", "normal");
  autoTable(doc, {
    startY: y + 8,
    margin: { left: M, right: M },
    head: [heat.header],
    body: heat.rows.map((r) => r.map((v, j) => (j === 0 ? String(v) : Number(v) ? String(v) : ""))),
    theme: "grid",
    styles: { fontSize: 8, cellPadding: 4, halign: "center", lineColor: 235, lineWidth: 0.5, textColor: 20 },
    headStyles: { fillColor: hex(HEAD_FILL), textColor: 20 },
    columnStyles: { 0: { halign: "left", fontStyle: "bold" } },
    didParseCell: (d) => {
      if (d.section !== "body" || d.column.index === 0) return;
      const v = heat.grid[d.row.index][heat.hours[d.column.index - 1]];
      const step = heatStep(v, heat.max);
      if (step !== null) {
        d.cell.styles.fillColor = hex(HEAT_RAMP_LIGHT[step].fill);
        d.cell.styles.textColor = hex(HEAT_RAMP_LIGHT[step].ink);
      }
    },
  });
  y = lastY() + 12;
  doc.setFontSize(8).setTextColor(110).text(`Darker = more orders. Busiest cell: ${heat.max} orders.`, M, y);

  // Page numbers.
  const pages = doc.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i).setFontSize(8).setTextColor(140).text(`Page ${i} of ${pages}`, W - M, doc.internal.pageSize.getHeight() - 18, { align: "right" });
  }
  return doc.output("arraybuffer");
}
