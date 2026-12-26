// Nightly sales summary by WhatsApp / email. Vercel Cron calls this at REPORT_TIME (vercel.json),
// sending "Authorization: Bearer $CRON_SECRET". Data comes through daily_summary_for_job with the
// narrow REPORT_JOB_KEY, never the service_role key.
//
//   GET /api/cron/daily-summary                 today's summary (IST; yesterday's if REPORT_FOR=yesterday), sent
//   GET /api/cron/daily-summary?day=2026-12-20  that day
//   GET /api/cron/daily-summary?dry=1           build it, send nothing, return the text

import { NextResponse, type NextRequest } from "next/server";
import { addDays, istToday, summaryText, type DailySummary } from "@/lib/reports/model";
import { sendEmail, sendWhatsApp } from "@/lib/reports/send";
import { anonClient } from "@/lib/supabase/anon";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const key = process.env.REPORT_JOB_KEY;
  if (!key) return NextResponse.json({ error: "REPORT_JOB_KEY is not set (Reports → Daily summary → Set up)" }, { status: 500 });

  // REPORT_FOR=yesterday when the job runs in the morning.
  const day = req.nextUrl.searchParams.get("day") ?? (process.env.REPORT_FOR === "yesterday" ? addDays(istToday(), -1) : istToday());
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NextResponse.json({ error: "day must be YYYY-MM-DD" }, { status: 400 });

  const { data, error } = await anonClient().rpc("daily_summary_for_job", { p_key: key, p_day: day });
  if (error) return NextResponse.json({ error: error.message }, { status: 502 });
  const summary = data as DailySummary;

  if (req.nextUrl.searchParams.get("dry")) return NextResponse.json({ day, text: summaryText(summary) });

  const results = await Promise.all([sendEmail(summary, process.env), sendWhatsApp(summary, process.env)]);
  const failed = results.some((r) => r.status === "failed");
  return NextResponse.json({ day, results }, { status: failed ? 502 : 200 });
}
