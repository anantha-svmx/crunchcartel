import { OpenStatus } from "@/components/OpenStatus";
import { OrderButtons } from "@/components/OrderButtons";
import { pageMeta } from "@/lib/seo";
import { displayPhone, site } from "@/lib/site";
import { card, container } from "@/lib/ui";

export const metadata = pageMeta({
  title: "Contact",
  description: `Open ${site.hours.days.toLowerCase()}, ${site.hours.label}. Delivering to ${site.areas.join(", ")}, ${site.city}.`,
  path: "/contact",
});

export default function ContactPage() {
  return (
    <div className={`${container} pt-8`}>
      <h1 className="font-display text-h1 md:text-[3.5rem]">Contact</h1>
      <p className="mt-2 text-body-lg text-muted">Delivery only. Order on WhatsApp and pay by UPI: we send you a QR code in the chat.</p>

      <OrderButtons className="mt-6 max-w-xl" />

      <div className="mt-10 grid gap-4 md:grid-cols-3 md:gap-6">
        <section aria-labelledby="hours" className={card}>
          <h2 id="hours" className="font-display text-h4">
            Hours
          </h2>
          <p className="mt-2">{site.hours.days}</p>
          <p className="tabular-nums">{site.hours.label}</p>
          <div className="mt-2">
            <OpenStatus />
          </div>
        </section>

        <section aria-labelledby="area" className={card}>
          <h2 id="area" className="font-display text-h4">
            Area we deliver to
          </h2>
          <ul className="mt-2 space-y-1">
            {site.areas.map((a) => (
              <li key={a}>{a}</li>
            ))}
          </ul>
          <p className="mt-2 text-small text-muted">{site.city}. Outside these? Ask us, we&apos;ll tell you straight.</p>
        </section>

        <section aria-labelledby="reach" className={card}>
          <h2 id="reach" className="font-display text-h4">
            Reach us
          </h2>
          <p className="mt-2">WhatsApp: {site.whatsapp ? <span className="tabular-nums">{displayPhone()}</span> : "coming soon"}</p>
          <p className="mt-2 text-small text-muted">
            FSSAI Reg. No. <span className="tabular-nums text-text">{site.fssai}</span>
          </p>
        </section>
      </div>
    </div>
  );
}
