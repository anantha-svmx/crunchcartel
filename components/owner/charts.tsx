"use client";

// Small SVG / HTML charts for the owner Reports screen. No chart library: three chart types,
// each with a hover tooltip, a legend where there is more than one series, and a table beside it
// on the screen, so no value is only readable by hovering.

import { useState } from "react";
import { CHANNEL_COLOR, CHANNEL_NAME, CHANNELS, HEAT_RAMP, WEEKDAYS, heatStep, hourLabel, type Channel } from "@/lib/reports/model";

const INK = "#F5F5F0";
const INK_2 = "#A3A39B";
const GRID = "#303030";
const SURFACE = "#171717";

/** Clean axis ticks: 0, step, 2·step … covering max. */
function ticks(max: number, count = 4): number[] {
  if (max <= 0) return [0];
  const raw = max / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) ?? 10 * mag;
  return Array.from({ length: Math.ceil(max / step) + 1 }, (_, i) => i * step);
}

const compactRs = (paise: number) => {
  const r = paise / 100;
  if (r >= 1e5) return `${(r / 1e5).toFixed(r >= 1e6 ? 0 : 1).replace(/\.0$/, "")}L`;
  if (r >= 1e3) return `${(r / 1e3).toFixed(r >= 1e4 ? 0 : 1).replace(/\.0$/, "")}k`;
  return `${Math.round(r)}`;
};

function Tooltip({ x, y, children }: { x: number | string; y: number; children: React.ReactNode }) {
  return (
    <div
      role="tooltip"
      className="pointer-events-none absolute z-10 min-w-40 -translate-x-1/2 -translate-y-full rounded-control border border-surface-2 bg-bg px-3 py-2 text-caption shadow-lg"
      style={{ left: x, top: y - 8 }}
    >
      {children}
    </div>
  );
}

export function ChannelLegend({ channels = CHANNELS }: { channels?: Channel[] }) {
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-1 text-caption text-muted">
      {channels.map((c) => (
        <li key={c} className="flex items-center gap-1.5">
          <span aria-hidden="true" className="size-2.5 rounded-sm" style={{ background: CHANNEL_COLOR[c] }} />
          {CHANNEL_NAME[c]}
        </li>
      ))}
    </ul>
  );
}

// ── Stacked columns: gross sales per period, split by channel ──

export type ColumnDatum = { key: string; label: string; total: number } & Record<Channel, number>;

export function StackedColumns({ data, format }: { data: ColumnDatum[]; format: (paise: number) => string }) {
  const [hover, setHover] = useState<number | null>(null);
  const W = 720;
  const H = 240;
  const pad = { l: 44, r: 8, t: 12, b: 28 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const max = Math.max(0, ...data.map((d) => d.total));
  const t = ticks(max);
  const top = t.at(-1) || 1;
  const y = (v: number) => pad.t + ih - (v / top) * ih;
  const band = iw / Math.max(1, data.length);
  const bw = Math.min(24, band * 0.6);
  const labelEvery = Math.ceil(data.length / 10);

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" role="img" aria-label="Gross sales by period and channel. Values are in the table below.">
        {t.map((v) => (
          <g key={v}>
            <line x1={pad.l} x2={W - pad.r} y1={y(v)} y2={y(v)} stroke={GRID} strokeWidth={1} />
            <text x={pad.l - 6} y={y(v) + 4} textAnchor="end" fontSize={11} fill={INK_2}>
              {compactRs(v)}
            </text>
          </g>
        ))}
        {data.map((d, i) => {
          const cx = pad.l + band * i + band / 2;
          let acc = 0;
          const segs = CHANNELS.filter((c) => d[c] > 0);
          return (
            <g key={d.key} opacity={hover === null || hover === i ? 1 : 0.55}>
              {segs.map((c, si) => {
                const y0 = y(acc);
                acc += d[c];
                const y1 = y(acc);
                const isTop = si === segs.length - 1;
                // 2px surface gap between stacked segments.
                const h = Math.max(0, y0 - y1 - (si > 0 ? 2 : 0));
                const r = isTop ? Math.min(4, h) : 0;
                const x0 = cx - bw / 2;
                const yb = y1 + h; // bottom of this segment (square)
                const path = `M${x0},${yb} V${y1 + r} Q${x0},${y1} ${x0 + r},${y1} H${x0 + bw - r} Q${x0 + bw},${y1} ${x0 + bw},${y1 + r} V${yb} Z`;
                return <path key={c} d={path} fill={CHANNEL_COLOR[c]} />;
              })}
              {i % labelEvery === 0 && (
                <text x={cx} y={H - 8} textAnchor="middle" fontSize={11} fill={INK_2}>
                  {d.label}
                </text>
              )}
              <rect
                x={pad.l + band * i}
                y={pad.t}
                width={band}
                height={ih}
                fill="transparent"
                onMouseEnter={() => setHover(i)}
                onMouseLeave={() => setHover(null)}
              />
            </g>
          );
        })}
        <line x1={pad.l} x2={W - pad.r} y1={y(0)} y2={y(0)} stroke={INK_2} strokeWidth={1} />
      </svg>
      {hover !== null && data[hover] && (
        <Tooltip x={`${((pad.l + band * hover + band / 2) / W) * 100}%`} y={0}>
          <p className="font-semibold text-text">{data[hover].label}</p>
          {CHANNELS.map((c) => (
            <p key={c} className="flex items-center justify-between gap-4 text-muted">
              <span className="flex items-center gap-1.5">
                <span aria-hidden="true" className="size-2 rounded-sm" style={{ background: CHANNEL_COLOR[c] }} />
                {CHANNEL_NAME[c]}
              </span>
              <span className="tabular-nums text-text">{format(data[hover][c])}</span>
            </p>
          ))}
          <p className="mt-1 flex justify-between gap-4 border-t border-surface-2 pt-1 font-semibold text-text">
            <span>Total</span>
            <span className="tabular-nums">{format(data[hover].total)}</span>
          </p>
        </Tooltip>
      )}
    </div>
  );
}

// ── Horizontal bars: one series (top items) ──

export function HBars({
  rows,
  color = CHANNEL_COLOR.direct,
  max: fixedMax,
}: {
  rows: { key: string; label: string; value: number; display: string; note?: string; color?: string }[];
  color?: string;
  /** A fixed scale (e.g. 5 for ratings). Default: the biggest row. */
  max?: number;
}) {
  const max = fixedMax ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <ul className="space-y-2">
      {rows.map((r) => (
        <li key={r.key} className="grid grid-cols-[minmax(0,10rem)_1fr] items-center gap-3 text-small" title={r.note ? `${r.label}: ${r.display} · ${r.note}` : `${r.label}: ${r.display}`}>
          <span className="truncate text-muted">{r.label}</span>
          <span className="flex items-center gap-2">
            <span className="h-3 rounded-r-[4px]" style={{ width: `${Math.max(1, (r.value / max) * 85)}%`, background: r.color ?? color }} />
            <span className="whitespace-nowrap tabular-nums text-text">{r.display}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}

// ── Heatmap: weekday × hour ──

export function Heatmap({
  grid,
  hours,
  describe,
}: {
  grid: number[][];
  hours: number[];
  describe: (v: number) => string;
}) {
  const [hover, setHover] = useState<{ d: number; h: number } | null>(null);
  const max = Math.max(0, ...grid.flat());
  // Legend from the values actually on the grid: each colour with the range it covers.
  const legendSteps = HEAT_RAMP.map((s, i) => {
    const vals = grid.flat().filter((v) => heatStep(v, max) === i);
    return { ...s, from: Math.min(...vals), to: Math.max(...vals), used: vals.length > 0 };
  }).filter((s) => s.used);

  return (
    <div>
      <div className="relative overflow-x-auto">
        <table className="w-full min-w-[36rem] border-separate border-spacing-[2px] text-caption" aria-label="Orders by weekday and hour">
          <thead>
            <tr>
              <th className="w-12" />
              {hours.map((h) => (
                <th key={h} scope="col" className="pb-1 text-center font-normal text-muted">
                  {hourLabel(h).replace(" ", "\u00a0")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row, d) => (
              <tr key={d}>
                <th scope="row" className="pr-2 text-left font-semibold text-muted">
                  {WEEKDAYS[d]}
                </th>
                {hours.map((h) => {
                  const v = row[h];
                  const step = heatStep(v, max);
                  const on = hover?.d === d && hover.h === h;
                  return (
                    <td
                      key={h}
                      onMouseEnter={() => setHover({ d, h })}
                      onMouseLeave={() => setHover(null)}
                      title={`${WEEKDAYS[d]} ${hourLabel(h)}–${hourLabel((h + 1) % 24)}: ${describe(v)}`}
                      className="relative h-9 rounded-[4px] text-center tabular-nums"
                      style={{
                        background: step === null ? SURFACE : HEAT_RAMP[step].fill,
                        color: step === null ? INK_2 : HEAT_RAMP[step].ink,
                        outline: on ? `2px solid ${INK}` : undefined,
                      }}
                    >
                      {v ? v.toLocaleString("en-IN") : ""}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {max > 0 && (
        <div className="mt-3 flex flex-wrap items-center gap-2 text-caption text-muted">
          <span>Fewer</span>
          {legendSteps.map((s, i) => (
            <span key={i} className="flex items-center gap-1">
              <span aria-hidden="true" className="h-3 w-6 rounded-sm" style={{ background: s.fill }} />
              <span className="tabular-nums">{s.from === s.to ? s.to : `${s.from}–${s.to}`}</span>
            </span>
          ))}
          <span>More</span>
        </div>
      )}
    </div>
  );
}
