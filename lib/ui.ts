// Button classes from 08_brand_guide.md §3. One primary per view.
const base =
  "inline-flex items-center justify-center gap-2 rounded-control h-12 px-6 font-bold whitespace-nowrap " +
  "focus-visible:outline-none focus-visible:ring-2 ring-accent ring-offset-2 ring-offset-bg";
const press =
  "active:scale-[0.97] transition duration-150 motion-reduce:transition-none motion-reduce:active:scale-100";

export const btn = {
  primary: `${base} ${press} bg-accent text-accent-on hover:bg-accent-hover`,
  ghost: `${base} ${press} border border-line text-text hover:bg-surface-2`,
  disabled: `${base} bg-surface-2 text-muted cursor-not-allowed`,
};

export const card = "rounded-card bg-surface p-5 shadow-neu";
export const container = "mx-auto w-full max-w-6xl px-4 md:px-6";
