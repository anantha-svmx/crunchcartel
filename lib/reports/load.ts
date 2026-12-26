import { must, rpc } from "@/lib/owner/data";
import { supabase } from "@/lib/supabase/client";
import { normalizeBundle, type DailySummary, type Grain, type ReportBundle } from "./model";

/** Everything the Reports screen and the exports need for one date range. */
export async function loadReport(from: string, to: string, grain: Grain): Promise<ReportBundle> {
  const [sales, items, heat, settlements, unsettled, settings] = await Promise.all([
    rpc<ReportBundle["sales"]>("report_sales", { p_from: from, p_to: to, p_grain: grain }),
    rpc<ReportBundle["items"]>("report_items", { p_from: from, p_to: to }),
    rpc<ReportBundle["heat"]>("report_heatmap", { p_from: from, p_to: to }),
    rpc<ReportBundle["settlements"]>("report_settlements_in", { p_from: from, p_to: to }),
    // Money still to come is shown whatever the range: an old unpaid week matters today.
    supabase.from("report_unsettled").select("*").order("day").then(must<ReportBundle["unsettled"]>),
    supabase.from("settings").select("recon_tol_paise, red_flag_bps").single().then(must<{ recon_tol_paise: number; red_flag_bps: number }>),
  ]);
  return normalizeBundle({
    from,
    to,
    grain,
    generatedAt: new Date().toISOString(),
    reconTolPaise: settings.recon_tol_paise,
    redFlagBps: settings.red_flag_bps,
    sales,
    items,
    heat,
    settlements,
    unsettled,
  });
}

export const loadDailySummary = (day: string) => rpc<DailySummary>("daily_summary", { p_day: day });
