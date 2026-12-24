import Link from "next/link";
import { pageMeta } from "@/lib/seo";
import { site } from "@/lib/site";
import { btn, card, container } from "@/lib/ui";

export const metadata = pageMeta({
  title: "About",
  description: "Crunch Cartel is a small cloud-kitchen crew in Bengaluru East, frying chicken and snacks for delivery.",
  path: "/about",
});

export default function AboutPage() {
  return (
    <div className={`${container} pt-8`}>
      <h1 className="max-w-3xl font-display text-h1 md:text-[3.5rem]">
        A small crew that takes <span className="text-accent">crunch</span> seriously.
      </h1>

      <div className="mt-8 grid gap-6 md:grid-cols-[2fr_1fr]">
        <div className="space-y-4 text-body-lg text-muted">
          <p>
            Crunch Cartel is a delivery-only kitchen in {site.city}. We fry chicken, fries, momos and snacks, and we
            send them out across {site.areas.join(", ")}.
          </p>
          <p>
            The &quot;cartel&quot; is just us: the crew on the shift, picky about the coat, the crunch and the dip. No
            dine-in, no fuss. You order, we fry, it travels.
          </p>
          <p>
            Portions on the menu are written out in grams and pieces, so you know what&apos;s coming before you order.
          </p>
        </div>

        <aside className={`${card} h-fit`}>
          <h2 className="font-display text-h4">Good to know</h2>
          <ul className="mt-3 space-y-2 text-small text-muted">
            <li>Veg and non-veg items are made in the same kitchen.</li>
            <li>Allergens: ask us on WhatsApp before you order.</li>
            <li>
              FSSAI Reg. No. <span className="tabular-nums text-text">{site.fssai}</span>
            </li>
          </ul>
        </aside>
      </div>

      <Link href="/menu" className={`${btn.primary} mt-10`}>
        See the menu
      </Link>
    </div>
  );
}
