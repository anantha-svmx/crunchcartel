// Monday-morning feedback summary by email / WhatsApp, and the privacy clean-up: phone numbers older than
// PHONE_KEEP_DAYS are wiped. Vercel Cron calls this (vercel.json) with "Authorization: Bearer $CRON_SECRET".
// Data comes through the narrow REPORT_JOB_KEY functions, never the service_role key.
//
//   GET /api/cron/weekly-feedback                   last full week (Mon-Sun, IST), sent; old phone numbers wiped
//   GET /api/cron/weekly-feedback?week=2026-12-14   the week starting that Monday
//   GET /api/cron/weekly-feedback?dry=1             build it, send and wipe nothing, return the text

import { NextResponse, type NextRequest } from "next/server";
import { PHONE_KEEP_DAYS } from "@/lib/feedback/constants";
import { buildWeekly, weekLabel, weekRange, weeklyTemplateParams, weeklyText, type FeedbackRow } from "@/lib/feedback/weekly";
import { addDays, istToday } from "@/lib/reports/model";
import { deliverEmail, deliverWhatsApp } from "@/lib/reports/send";
import { anonClient } from "@/lib/supabase/anon";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not set" }, { status: 500 });
  if (req.headers.get("authorization") !== `Bearer ${secret}`) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const key = process.env.REPORT_JOB_KEY;
  if (!key) return NextResponse.json({ error: "REPORT_JOB_KEY is not set (Reports → Daily summary → Set up)" }, { status: 500 });

  const asked = req.nextUrl.searchParams.get("week");
  if (asked && !/^\d{4}-\d{2}-\d{2}$/.test(asked)) return NextResponse.json({ error: "week must be YYYY-MM-DD" }, { status: 400 });
  const { from, to } = weekRange(asked ?? addDays(istToday(), -7));

  const db = anonClient();
  // The week, last week and the four weeks before it (for "trending down").
  const { data, error } = await db.rpc("feedback_rows_for_job", { p_key: key, p_from: addDays(from, -28), p_to: to });
  if (error) return NextResponse.json({ error: error.message }, { status: 502 });

  const summary = buildWeekly(data as FeedbackRow[], from, to);
  const text = weeklyText(summary);
  if (req.nextUrl.searchParams.get("dry")) return NextResponse.json({ week: weekLabel(from, to), text });

  const results = await Promise.all([
    deliverEmail({ subject: `Crunch Cartel feedback · ${weekLabel(from, to)}`, text }, process.env),
    deliverWhatsApp(process.env.WHATSAPP_TEMPLATE_WEEKLY_FEEDBACK || "weekly_feedback_summary", weeklyTemplateParams(summary), process.env),
  ]);

  // Privacy: wipe phone numbers past their retention. Always runs on a real (not dry) call, even if sending failed.
  const purged = await db.rpc("purge_feedback_phones_for_job", { p_key: key, p_days: PHONE_KEEP_DAYS });
  const failed = results.some((r) => r.status === "failed") || !!purged.error;
  return NextResponse.json(
    { week: weekLabel(from, to), results, phonesWiped: purged.error ? `failed: ${purged.error.message}` : purged.data },
    { status: failed ? 502 : 200 },
  );
}
