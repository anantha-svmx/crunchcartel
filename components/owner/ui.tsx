"use client";

import Link from "next/link";

// Shared bits for the owner screens, in the brand guide's style.
export const field =
  "h-12 w-full rounded-control bg-surface-2 px-3 text-text shadow-neu-inset placeholder:text-muted tabular-nums " +
  "focus-visible:outline-none focus-visible:ring-2 ring-accent";
export const label = "text-small font-semibold";

export function PageHeader({ title, children }: { title: string; children?: React.ReactNode }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <h1 className="font-display text-h2">{title}</h1>
      {children}
    </div>
  );
}

export function ErrorText({ children }: { children: React.ReactNode }) {
  if (!children) return null;
  return (
    <p role="alert" className="mt-3 rounded-control bg-surface px-4 py-3 text-small text-danger">
      {children}
    </p>
  );
}

export function Notice({ children, tone = "success" }: { children: React.ReactNode; tone?: "success" | "warning" }) {
  if (!children) return null;
  return (
    <p role="status" className={`mt-3 rounded-control bg-surface px-4 py-3 text-small ${tone === "success" ? "text-success" : "text-warning"}`}>
      {children}
    </p>
  );
}

export function Loading({ what }: { what: string }) {
  return <p className="mt-6 text-muted">Loading {what}…</p>;
}

/** Accessible on/off switch. */
export function Switch({
  checked,
  onChange,
  label: text,
  disabled,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={text}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="inline-flex min-h-11 items-center rounded-control px-1 focus-visible:outline-none focus-visible:ring-2 ring-accent disabled:opacity-60"
    >
      <span
        aria-hidden="true"
        className={`relative h-7 w-12 rounded-full border transition motion-reduce:transition-none ${
          checked ? "border-success bg-success" : "border-line bg-surface-2 shadow-neu-inset"
        }`}
      >
        <span
          className={`absolute top-0.5 size-5 rounded-full bg-text transition-all motion-reduce:transition-none ${
            checked ? "left-6" : "left-0.5"
          }`}
        />
      </span>
    </button>
  );
}

export function PortionsBadge({ portions, min }: { portions: number | null; min: number }) {
  if (portions === null) return <span className="text-caption text-muted">Not tracked</span>;
  const tone = portions >= min ? (portions < min * 2 ? "text-warning" : "text-success") : "text-danger";
  return <span className={`text-caption tabular-nums ${tone}`}>{portions} left</span>;
}

export function TextLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline">
      {children}
    </Link>
  );
}
