"use client";

import { useMemo, useState } from "react";
import { ErrorText, field, label, Loading, Notice, PageHeader, TextLink } from "@/components/owner/ui";
import { useLive } from "@/components/owner/useLive";
import { CHANNEL_LABEL, loadItems, rpc, rs, when, type Channel } from "@/lib/owner/data";
import {
  buildImport,
  detectMapping,
  FIELD_LABEL,
  FIELDS,
  itemKey,
  missingFields,
  parseCsv,
  REQUIRED,
  type Mapping,
} from "@/lib/orders/csv";
import { STATUS_LABEL } from "@/lib/orders/status";
import { btn, card } from "@/lib/ui";

const MAX_BYTES = 5 * 1024 * 1024;
const SAMPLE = "/samples/partner-orders-sample.csv";

/**
 * Nightly import of partner dashboard exports (download the CSV from the Swiggy or Zomato partner
 * dashboard yourself: we never store partner passwords or scrape). Safe to re-import: known order
 * IDs are updated, not duplicated, and stock is never deducted twice.
 */
export default function ImportPage() {
  const { data: menu, error } = useLive(loadItems, ["menu_items"]);
  const [channel, setChannel] = useState<Channel>("swiggy");
  const [fileName, setFileName] = useState("");
  const [rows, setRows] = useState<string[][] | null>(null);
  const [mapping, setMapping] = useState<Mapping>({});
  const [overrides, setOverrides] = useState<Map<string, string>>(new Map());
  const [formError, setFormError] = useState("");
  const [result, setResult] = useState<{ inserted: number; updated: number; unchanged: number } | null>(null);
  const [busy, setBusy] = useState(false);

  const menuRefs = useMemo(() => (menu ?? []).map((m) => ({ code: m.code, name: m.name })), [menu]);
  const built = useMemo(() => (rows ? buildImport(rows, mapping, menuRefs, overrides) : null), [rows, mapping, menuRefs, overrides]);
  const missing = missingFields(mapping);

  async function onFile(file: File) {
    setFormError("");
    setResult(null);
    if (file.size > MAX_BYTES) return setFormError("File is over 5 MB. Export a shorter date range.");
    const parsed = parseCsv(await file.text());
    if (parsed.length < 2) return setFormError("That file has no order rows.");
    setFileName(file.name);
    setRows(parsed);
    setMapping(detectMapping(parsed[0]));
    setOverrides(new Map());
  }

  async function runImport() {
    if (!built?.orders.length) return;
    const skip = built.errors.length;
    if (skip && !confirm(`Import ${built.orders.length} order(s) and skip ${skip} row(s) with problems?`)) return;
    setBusy(true);
    setFormError("");
    try {
      setResult(await rpc("import_orders", { p_channel: channel, p_orders: built.orders }));
    } catch (e) {
      setFormError(`Nothing was imported: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  }

  const names = new Map(menuRefs.map((m) => [m.code, m.name]));

  return (
    <>
      <TextLink href="/owner/orders">← New order</TextLink>
      <PageHeader title="Import partner orders" />
      <p className="mt-2 max-w-2xl text-small text-muted">
        Export yesterday&apos;s orders as CSV from the Swiggy or Zomato partner dashboard, then upload it here. Orders you
        already entered are matched by order ID and updated, never doubled.{" "}
        <a href={SAMPLE} download className="text-accent underline">Download a sample file</a>.
      </p>
      <ErrorText>{error || formError}</ErrorText>

      {!menu ? (
        <Loading what="menu" />
      ) : (
        <div className="mt-6 space-y-6">
          <section className={`${card} grid gap-5 md:grid-cols-2`} aria-label="File">
            <fieldset>
              <legend className={label}>Platform</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {(["swiggy", "zomato", "direct"] as Channel[]).map((c) => (
                  <label
                    key={c}
                    className={`flex min-h-11 cursor-pointer items-center rounded-control px-4 text-small font-semibold has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-accent ${
                      channel === c ? "bg-accent text-accent-on" : "bg-surface-2"
                    }`}
                  >
                    <input type="radio" name="channel" checked={channel === c} onChange={() => { setChannel(c); setResult(null); }} className="sr-only" />
                    {CHANNEL_LABEL[c]}
                  </label>
                ))}
              </div>
            </fieldset>
            <div>
              <p className={label}>CSV file</p>
              <label className={`${btn.ghost} mt-2 cursor-pointer`}>
                {fileName ? `Change file (${fileName})` : "Choose CSV file"}
                <input type="file" accept=".csv,text/csv" className="sr-only" onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
              </label>
            </div>
          </section>

          {rows && built && (
            <>
              <section className={card} aria-labelledby="map-h">
                <h2 id="map-h" className="font-display text-h4">Columns</h2>
                <p className="mt-1 text-small text-muted">Matched automatically. Fix any that are wrong.</p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
                  {FIELDS.map((f) => (
                    <div key={f}>
                      <label htmlFor={`map-${f}`} className="text-caption text-muted">
                        {FIELD_LABEL[f]}
                        {REQUIRED.includes(f) ? " *" : " (optional)"}
                      </label>
                      <select
                        id={`map-${f}`}
                        value={mapping[f] ?? ""}
                        onChange={(e) => setMapping({ ...mapping, [f]: e.target.value === "" ? undefined : Number(e.target.value) })}
                        className={`${field} mt-1 ${missing.includes(f) ? "ring-2 ring-danger" : ""}`}
                      >
                        <option value="">— none —</option>
                        {rows[0].map((h, i) => (
                          <option key={i} value={i}>{h || `Column ${i + 1}`}</option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
                {mapping.status === undefined && <p className="mt-2 text-caption text-muted">No status column: every row is treated as Delivered.</p>}
              </section>

              {built.unknownItems.size > 0 && (
                <section className={card} aria-labelledby="items-h">
                  <h2 id="items-h" className="font-display text-h4">Items we don&apos;t recognise</h2>
                  <p className="mt-1 text-small text-muted">Match each name to a menu item once; it applies to every row.</p>
                  <ul className="mt-3 grid gap-3 md:grid-cols-2">
                    {[...built.unknownItems].map(([name, n]) => (
                      <li key={name} className="flex flex-wrap items-center gap-3">
                        <span className="min-w-40 flex-1 text-small">
                          “{name}” <span className="text-muted">× {n}</span>
                        </span>
                        <label className="sr-only" htmlFor={`fix-${name}`}>Menu item for {name}</label>
                        <select
                          id={`fix-${name}`}
                          value={overrides.get(itemKey(name)) ?? ""}
                          onChange={(e) => {
                            const next = new Map(overrides);
                            if (e.target.value) next.set(itemKey(name), e.target.value);
                            else next.delete(itemKey(name));
                            setOverrides(next);
                          }}
                          className={`${field} w-56`}
                        >
                          <option value="">Choose…</option>
                          {menuRefs.map((m) => (
                            <option key={m.code} value={m.code}>{m.name}</option>
                          ))}
                        </select>
                      </li>
                    ))}
                  </ul>
                </section>
              )}

              <section className={card} aria-labelledby="preview-h">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 id="preview-h" className="font-display text-h4">
                    Preview: <span className="text-success">{built.orders.length} ready</span>
                    {built.errors.length > 0 && <span className="text-danger"> · {built.errors.length} with problems</span>}
                  </h2>
                  <button
                    type="button"
                    onClick={runImport}
                    disabled={busy || !built.orders.length || missing.length > 0}
                    className={busy || !built.orders.length || missing.length ? btn.disabled : btn.primary}
                  >
                    {busy ? "Importing…" : `Import ${built.orders.length} order(s) to ${CHANNEL_LABEL[channel]}`}
                  </button>
                </div>
                {missing.length > 0 && (
                  <p className="mt-2 text-small text-danger">Choose a column for: {missing.map((f) => FIELD_LABEL[f]).join(", ")}.</p>
                )}
                {result && (
                  <Notice>
                    Done: {result.inserted} new, {result.updated} updated, {result.unchanged} already up to date.
                  </Notice>
                )}

                {built.errors.length > 0 && (
                  <ul className="mt-3 space-y-1 text-small text-danger">
                    {built.errors.slice(0, 30).map((e) => (
                      <li key={e.row}>Line {e.row}: {e.message}</li>
                    ))}
                    {built.errors.length > 30 && <li>…and {built.errors.length - 30} more.</li>}
                  </ul>
                )}

                {built.orders.length > 0 && (
                  <div className="mt-4 overflow-x-auto">
                    <table className="w-full min-w-[640px] text-small tabular-nums">
                      <thead className="text-left text-caption text-muted">
                        <tr>
                          <th className="py-1 font-semibold">Order ID</th>
                          <th className="font-semibold">Placed</th>
                          <th className="font-semibold">Items</th>
                          <th className="font-semibold">Amount</th>
                          <th className="font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody>
                        {built.orders.slice(0, 50).map((o) => (
                          <tr key={o.external_order_id} className="border-t border-surface-2">
                            <td className="py-2 font-semibold">{o.external_order_id}</td>
                            <td className="text-muted">{when(o.ordered_at)}</td>
                            <td>{o.lines.map((l) => `${l.qty} × ${names.get(l.menu_code)}`).join(", ")}</td>
                            <td>{rs(o.amount_paise)}</td>
                            <td className={o.status === "cancelled" ? "text-danger" : ""}>{STATUS_LABEL[o.status]}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                    {built.orders.length > 50 && <p className="mt-2 text-caption text-muted">Showing 50 of {built.orders.length}.</p>}
                  </div>
                )}
              </section>
            </>
          )}
        </div>
      )}
    </>
  );
}
