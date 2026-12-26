import Image from "next/image";
import Link from "next/link";
import logo from "@/public/logo.png";
import { MenuSoon } from "@/components/MenuSoon";
import { MenuTile } from "@/components/MenuTile";
import { OpenStatus } from "@/components/OpenStatus";
import { OrderButtons } from "@/components/OrderButtons";
import { getMenu } from "@/lib/menu";
import { pageMeta } from "@/lib/seo";
import { site } from "@/lib/site";
import { card, container } from "@/lib/ui";

export const revalidate = 60;

export const metadata = pageMeta({ description: site.description, path: "/" });

export default async function HomePage() {
  const menu = await getMenu();
  const bestsellers = menu.filter((i) => i.is_bestseller && !i.is_sold_out);
  const combos = menu.filter((i) => i.category === "Combos");

  return (
    <>
      {/* Hero: type-led, so it paints fast on mobile data. */}
      <section className="relative overflow-hidden border-b border-surface-2">
        <div
          aria-hidden="true"
          className="pointer-events-none absolute -right-24 -top-24 size-[28rem] rounded-full bg-[radial-gradient(circle,rgba(232,176,74,0.22),transparent_65%)]"
        />
        <div className={`${container} relative grid items-center gap-8 py-14 md:grid-cols-[1fr_auto] md:py-24`}>
          <div>
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <span className="text-caption text-muted">
              {site.hours.days} · {site.hours.label}
            </span>
            <OpenStatus />
          </div>
          <h1 className="mt-4 max-w-3xl font-display text-h1 md:text-[3.5rem]">
            Crew&apos;s hungry? <span className="text-accent">We take crunch seriously.</span>
          </h1>
          <p className="mt-4 max-w-xl text-body-lg text-muted">
            Fried chicken, fries, momos and combos, delivered across {site.areas.slice(0, -1).join(", ")} and{" "}
            {site.areas.at(-1)}.
          </p>
          <OrderButtons className="mt-8 max-w-xl" />
          </div>
          {/* Desktop only: phones already see the logo in the header. */}
          <Image
            src={logo}
            alt=""
            sizes="(min-width: 1024px) 340px, 260px"
            className="hidden w-[260px] -rotate-6 drop-shadow-[0_12px_32px_rgba(0,0,0,0.6)] md:block lg:w-[340px]"
          />
        </div>
      </section>

      <section aria-labelledby="best" className={`${container} pt-12`}>
        <div className="flex items-end justify-between gap-4">
          <h2 id="best" className="font-display text-h2 md:text-[2.5rem]">
            Bestsellers
          </h2>
          <Link href="/menu" className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline">
            Full menu <span aria-hidden="true">&nbsp;→</span>
          </Link>
        </div>
        {bestsellers.length ? (
          <ul className="-mx-4 mt-4 flex snap-x snap-mandatory gap-4 overflow-x-auto px-4 pb-4 md:mx-0 md:grid md:grid-cols-3 md:gap-6 md:overflow-visible md:px-0 lg:grid-cols-4">
            {bestsellers.map((item) => (
              <li key={item.code} className="w-[78%] shrink-0 snap-start sm:w-[45%] md:w-auto">
                <MenuTile item={item} />
              </li>
            ))}
          </ul>
        ) : (
          <MenuSoon />
        )}
      </section>

      {combos.length > 0 && (
        <section aria-labelledby="combos" className={`${container} pt-12`}>
          <h2 id="combos" className="font-display text-h2 md:text-[2.5rem]">
            Feed the crew
          </h2>
          <p className="mt-2 text-muted">Combos for one hungry person or a whole room.</p>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-4">
            {combos.map((item) => (
              <li key={item.code}>
                <MenuTile item={item} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <section aria-labelledby="how" className={`${container} pt-12`}>
        <h2 id="how" className="font-display text-h2 md:text-[2.5rem]">
          How it works
        </h2>
        <ol className="mt-4 grid gap-4 md:grid-cols-3 md:gap-6">
          {[
            ["Pick", "Browse the menu. Veg only? Flip the switch."],
            ["Order", "WhatsApp us and pay by UPI QR, or find us on Swiggy and Zomato."],
            ["Crunch", "Your order goes in the fryer and out to your door."],
          ].map(([title, text], i) => (
            <li key={title} className={card}>
              <p className="font-display text-h3 text-accent tabular-nums">0{i + 1}</p>
              <p className="mt-1 font-display text-h4">{title}</p>
              <p className="mt-1 text-small text-muted">{text}</p>
            </li>
          ))}
        </ol>
      </section>
    </>
  );
}
