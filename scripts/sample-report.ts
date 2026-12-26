// Builds the sample sales report (Excel + PDF) from dummy data, with the real migrations, report
// SQL and export code: PGlite (Postgres in WASM) → supabase/samples/dummy_sales.sql → report
// functions → lib/reports/export.ts. Run: npm run sample:report
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { all, asUnlockedOwner, freshDb, one } from "../supabase/tests/harness";
import { reportFileName, toPdf, toXlsx } from "../lib/reports/export";
import { normalizeBundle, summaryText, type DailySummary, type ReportBundle } from "../lib/reports/model";

const FROM = "2026-11-23";
const TO = "2026-12-20";
const OUT = join(__dirname, "..", "docs", "samples");

async function main() {
  const db = await freshDb();
  await db.exec(readFileSync(join(__dirname, "..", "supabase", "samples", "dummy_sales.sql"), "utf8"));
  await asUnlockedOwner(db);

  const settings = await one<{ recon_tol_paise: number; red_flag_bps: number }>(db, "select recon_tol_paise, red_flag_bps from settings");
  const bundle = normalizeBundle({
    from: FROM,
    to: TO,
    grain: "week",
    generatedAt: "2026-12-21T04:30:00.000Z",
    reconTolPaise: settings.recon_tol_paise,
    redFlagBps: settings.red_flag_bps,
    sales: await all(db, "select * from report_sales($1, $2, 'week')", [FROM, TO]),
    items: await all(db, "select * from report_items($1, $2)", [FROM, TO]),
    heat: await all(db, "select * from report_heatmap($1, $2)", [FROM, TO]),
    settlements: await all(db, "select * from report_settlements_in($1, $2)", [FROM, TO]),
    unsettled: await all(db, "select * from report_unsettled where day between $1 and $2", [FROM, TO]),
  } as ReportBundle);

  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, reportFileName(bundle, "xlsx")), Buffer.from(await toXlsx(bundle)));
  writeFileSync(join(OUT, reportFileName(bundle, "pdf")), Buffer.from(await toPdf(bundle)));
  writeFileSync(join(OUT, "sales-report-sample.json"), JSON.stringify(bundle, null, 2) + "\n");

  const summary = (await one<{ s: DailySummary }>(db, "select daily_summary($1) as s", [TO])).s;
  writeFileSync(join(OUT, "daily-summary-sample.txt"), summaryText(summary) + "\n");
  console.log(`Wrote ${reportFileName(bundle, "xlsx")}, ${reportFileName(bundle, "pdf")}, sales-report-sample.json, daily-summary-sample.txt to docs/samples/`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
