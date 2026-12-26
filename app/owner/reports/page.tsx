"use client";

import { useEffect, useMemo, useState } from "react";
import { ErrorText, field, label, Loading, PageHeader } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import { loadReport } from "@/lib/reports/load";
import { PRESET_LABEL, PRESETS, istToday, presetRange, rangeLabel, type Grain, type Preset, type ReportBundle } from "@/lib/reports/model";
import { btn } from "@/lib/ui";
import { ItemsTab, PayoutsTab, PeakTab, SalesTab } from "./tabs";

const TABS = [
  { id: "sales", label: "Sales" },
  { id: "items", label: "Items & margin" },
  { id: "payouts", label: "Payouts" },
  { id: "peak", label: "Peak hours" },
] as const;
type Tab = (typeof TABS)[number]["id"];

const chip = (on: boolean) =>
  `inline-flex min-h-11 items-center rounded-control px-4 text-small font-semibold focus-visible:outline-none focus-visible:ring-2 ring-accent ${
    on ? "bg-accent text-accent-on" : "bg-surface text-text hover:bg-surface-2"
  }`;

export default function ReportsPage() {
  const today = istToday();
  const [preset, setPreset] = useState<Preset | "custom">("last7");
  const [custom, setCustom] = useState(() => presetRange("last7", today));
  const [grain, setGrain] = useState<Grain>("day");
  const [tab, setTab] = useState<Tab>("sales");
  const [exporting, setExporting] = useState<"" | "xlsx" | "pdf">("");
  const [exportError, setExportError] = useState("");

  const range = preset === "custom" ? custom : presetRange(preset, today);
  const rangeError = range.from > range.to ? "The start date is after the end date." : "";

  const { data, error, reload } = useLive<ReportBundle | null>(
    () => (rangeError ? Promise.resolve(null) : loadReport(range.from, range.to, grain)),
    ["orders", "order_lines", "settlements", "settings"],
  );
  // Reload when the range or grouping changes (useLive reloads on database changes).
  useEffect(() => {
    reload();
  }, [range.from, range.to, grain, reload]);

  const stale = data && (data.from !== range.from || data.to !== range.to || data.grain !== grain);

  async function download(kind: "xlsx" | "pdf") {
    if (!data) return;
    setExporting(kind);
    setExportError("");
    try {
      const { toXlsx, toPdf, reportFileName } = await import("@/lib/reports/export");
      const bytes = kind === "xlsx" ? await toXlsx(data) : await toPdf(data);
      const type = kind === "xlsx" ? "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" : "application/pdf";
      const url = URL.createObjectURL(new Blob([bytes], { type }));
      const a = Object.assign(document.createElement("a"), { href: url, download: reportFileName(data, kind) });
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (e) {
      setExportError(`Export failed: ${e instanceof Error ? e.message : e}`);
    } finally {
      setExporting("");
    }
  }

  const title = useMemo(() => rangeLabel(range.from, range.to), [range.from, range.to]);

  return (
    <>
      <PageHeader title="Sales reports">
        <div className="flex gap-2">
          <button type="button" className={btn.ghost} disabled={!data || !!exporting} onClick={() => download("xlsx")}>
            {exporting === "xlsx" ? "Preparing…" : "Excel"}
          </button>
          <button type="button" className={btn.ghost} disabled={!data || !!exporting} onClick={() => download("pdf")}>
            {exporting === "pdf" ? "Preparing…" : "PDF"}
          </button>
        </div>
      </PageHeader>

      {/* One filter row for the whole screen. */}
      <section aria-label="Date range" className="mt-6 space-y-3">
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <button key={p} type="button" aria-pressed={preset === p} className={chip(preset === p)} onClick={() => setPreset(p)}>
              {PRESET_LABEL[p]}
            </button>
          ))}
          <button
            type="button"
            aria-pressed={preset === "custom"}
            className={chip(preset === "custom")}
            onClick={() => {
              setCustom(range);
              setPreset("custom");
            }}
          >
            Custom
          </button>
        </div>
        {preset === "custom" && (
          <div className="flex flex-wrap items-end gap-3">
            <label className="block">
              <span className={label}>From</span>
              <input type="date" className={`${field} mt-1`} value={custom.from} max={today} onChange={(e) => e.target.value && setCustom({ ...custom, from: e.target.value })} />
            </label>
            <label className="block">
              <span className={label}>To</span>
              <input type="date" className={`${field} mt-1`} value={custom.to} max={today} onChange={(e) => e.target.value && setCustom({ ...custom, to: e.target.value })} />
            </label>
          </div>
        )}
        <p className="text-small text-muted">
          {title} · IST · cancelled orders not counted{stale ? " · updating…" : ""}
        </p>
      </section>

      <ErrorText>{rangeError || error || exportError}</ErrorText>

      <div role="tablist" aria-label="Report" className="mt-6 flex gap-1 overflow-x-auto border-b border-surface-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-11 whitespace-nowrap border-b-2 px-4 font-semibold focus-visible:outline-none focus-visible:ring-2 ring-accent ${
              tab === t.id ? "border-accent text-text" : "border-transparent text-muted hover:text-text"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="mt-6">
        {!data ? (
          !error && !rangeError && <Loading what="report" />
        ) : tab === "sales" ? (
          <SalesTab data={data} grain={grain} setGrain={setGrain} />
        ) : tab === "items" ? (
          <ItemsTab data={data} />
        ) : tab === "payouts" ? (
          <PayoutsTab data={data} onChange={reload} />
        ) : (
          <PeakTab data={data} />
        )}
      </div>
    </>
  );
}
