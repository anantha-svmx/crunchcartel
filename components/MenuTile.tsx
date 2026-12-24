import Image from "next/image";
import { rupees, type MenuItem } from "@/lib/menu";
import { whatsappLink } from "@/lib/site";
import { btn } from "@/lib/ui";
import { VegMark } from "./VegMark";

/** Menu item tile, in the order set by the brand guide §3. */
export function MenuTile({ item, priority = false }: { item: MenuItem; priority?: boolean }) {
  const soldOut = item.is_sold_out;
  const price = rupees(item.price_paise);
  const order = whatsappLink(`Hi Crunch Cartel! I'd like 1 × ${item.name} (${price}).`);
  const dim = soldOut ? "grayscale brightness-50" : "";

  return (
    <article className="flex h-full flex-col overflow-hidden rounded-card bg-surface shadow-neu">
      <div className="relative aspect-[4/3] bg-surface-2">
        {item.photo_url ? (
          <Image
            src={item.photo_url}
            alt={item.name}
            fill
            priority={priority}
            sizes="(min-width: 1024px) 33vw, (min-width: 640px) 50vw, 100vw"
            className={`object-cover ${dim}`}
          />
        ) : (
          <PhotoPlaceholder className={dim} />
        )}
        {soldOut && (
          <span className="absolute left-3 top-3 rounded-control bg-surface px-3 py-1 text-caption text-danger">
            Sold out
          </span>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-5">
        <div className="flex items-start gap-2">
          <VegMark veg={item.is_veg} className="mt-0.5" />
          <h3 className={`font-display text-h4 md:text-[1.375rem] ${soldOut ? "text-muted" : "text-text"}`}>
            {item.name}
          </h3>
        </div>
        {item.description && <p className="line-clamp-2 text-small text-muted">{item.description}</p>}
        <p className="text-caption text-text">{item.portion}</p>
        <p className="text-caption text-muted">
          {item.allergens ? `Contains: ${item.allergens}` : "Allergens: ask us before ordering"}
        </p>

        <div className="mt-auto flex items-center justify-between gap-3 pt-3">
          <p className={`font-display text-h4 tabular-nums ${soldOut ? "text-muted" : "text-accent"}`}>{price}</p>
          {soldOut || !order ? (
            <button type="button" disabled className={btn.disabled}>
              {soldOut ? "Sold out" : "Order"}
            </button>
          ) : (
            <a
              href={order}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`Order ${item.name} on WhatsApp`}
              className={btn.ghost}
            >
              Order
            </a>
          )}
        </div>
      </div>
    </article>
  );
}

/** Shown until we have our own photo for the item. */
function PhotoPlaceholder({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`grid h-full place-items-center bg-[radial-gradient(circle_at_30%_20%,#2a2418,transparent_60%)] ${className}`}
    >
      <svg viewBox="0 0 64 64" className="size-16 opacity-60">
        <circle cx="32" cy="32" r="28" fill="none" stroke="#E8B04A" strokeWidth="3" strokeDasharray="6 5" />
        <text x="32" y="40" textAnchor="middle" fontSize="22" fontWeight="800" fill="#E8B04A" fontFamily="system-ui">
          CC
        </text>
      </svg>
    </div>
  );
}
