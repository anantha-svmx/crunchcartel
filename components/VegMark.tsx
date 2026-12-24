/** FSSAI-style mark on a white tile so it stays visible on dark (brand guide §3). */
export function VegMark({ veg, className = "" }: { veg: boolean; className?: string }) {
  const colour = veg ? "#0F7B34" : "#7A3E12";
  return (
    <span
      role="img"
      aria-label={veg ? "Vegetarian" : "Non-vegetarian"}
      className={`inline-grid size-5 shrink-0 place-items-center rounded-[3px] bg-white ${className}`}
    >
      <svg viewBox="0 0 16 16" className="size-4" aria-hidden="true">
        <rect x="1" y="1" width="14" height="14" rx="1.5" fill="none" stroke={colour} strokeWidth="1.6" />
        {veg ? <circle cx="8" cy="8" r="3.8" fill={colour} /> : <path d="M8 3.6 12.4 11.8H3.6Z" fill={colour} />}
      </svg>
    </span>
  );
}
