// Builds the feedback samples from dummy data, with the real migrations, SQL and code:
//   PGlite (Postgres in WASM) → dummy_sales.sql + dummy_feedback.sql → feedback_rows() → buildWeekly()
// Writes into docs/samples/: the weekly summary (text + JSON) and the A7 sticker (SVG, PDF, PNG).
// Run: npm run sample:feedback
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import sharp from "sharp";
import { all, asUnlockedOwner, freshDb } from "../supabase/tests/harness";
import { feedbackUrl, stickerPdf, stickerShapes, stickerSvg } from "../lib/feedback/sticker";
import { buildWeekly, weeklyText, type FeedbackRow } from "../lib/feedback/weekly";

const ROOT = join(__dirname, "..");
const OUT = join(ROOT, "docs", "samples");
const FROM = "2026-12-14";
const TO = "2026-12-20";

function addDays(day: string, n: number) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

async function main() {
  mkdirSync(OUT, { recursive: true });

  // 1. The weekly summary, from dummy data.
  const db = await freshDb();
  await db.exec(readFileSync(join(ROOT, "supabase", "samples", "dummy_sales.sql"), "utf8"));
  await db.exec(readFileSync(join(ROOT, "supabase", "samples", "dummy_feedback.sql"), "utf8"));
  await asUnlockedOwner(db);
  const [{ r }] = await all<{ r: FeedbackRow[] }>(db, "select feedback_rows($1, $2) as r", [addDays(FROM, -28), TO]);
  const summary = buildWeekly(r, FROM, TO);
  writeFileSync(join(OUT, "weekly-feedback-sample.txt"), weeklyText(summary) + "\n");
  writeFileSync(join(OUT, "weekly-feedback-sample.json"), JSON.stringify(summary, null, 2) + "\n");

  // 2. The A7 sticker (generic: no order code). Per-order stickers come from the owner app.
  const logo = readFileSync(join(ROOT, "public", "logo.png"));
  const shapes = stickerShapes(feedbackUrl());
  const svg = stickerSvg(shapes, `data:image/png;base64,${logo.toString("base64")}`);
  writeFileSync(join(OUT, "feedback-sticker-A7.svg"), svg);
  writeFileSync(join(OUT, "feedback-sticker-A7.pdf"), Buffer.from(await stickerPdf(shapes, new Uint8Array(logo))));
  await sharp(Buffer.from(svg), { density: 300 }).png({ compressionLevel: 9 }).toFile(join(OUT, "feedback-sticker-A7.png"));

  console.log(`Wrote weekly-feedback-sample.{txt,json} and feedback-sticker-A7.{svg,pdf,png} to docs/samples/ (${r.length} dummy ratings in the window)`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
