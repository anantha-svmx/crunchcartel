import Image from "next/image";
import Link from "next/link";
import logo from "@/public/logo.png";
import { displayPhone, nav, site, whatsappLink } from "@/lib/site";
import { container } from "@/lib/ui";

export function Footer() {
  const wa = whatsappLink();
  return (
    <footer className="mt-16 border-t border-surface-2 bg-surface">
      <div className={`${container} grid gap-8 py-10 md:grid-cols-3`}>
        <div>
          <Image src={logo} alt="Crunch Cartel" sizes="96px" className="h-24 w-auto" />
          <p className="mt-2 text-small text-muted">Fried chicken and snacks. Delivery only.</p>
        </div>

        <div className="text-small">
          <h2 className="text-caption uppercase tracking-wider text-muted">Hours & area</h2>
          <p className="mt-2">
            {site.hours.days}, {site.hours.label}
          </p>
          <p className="mt-1 text-muted">Delivering to {site.areas.join(", ")}, {site.city}</p>
          {wa && (
            <p className="mt-1">
              WhatsApp:{" "}
              <a href={wa} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4 hover:text-accent">
                {displayPhone()}
              </a>
            </p>
          )}
        </div>

        <nav aria-label="Footer">
          <h2 className="text-caption uppercase tracking-wider text-muted">Pages</h2>
          <ul className="mt-1 grid grid-cols-2">
            {nav.map((l) => (
              <li key={l.href}>
                <Link href={l.href} className="inline-flex min-h-11 items-center text-small hover:text-accent">
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <div className="border-t border-surface-2">
        <div className={`${container} flex flex-col gap-2 py-5 text-caption text-muted sm:flex-row sm:items-center sm:justify-between`}>
          {/* Add the official FSSAI logo file here once you have it (brand guide §6). */}
          <p>
            FSSAI Reg. No. <span className="tabular-nums text-text">{site.fssai}</span>
          </p>
          <p>© {new Date().getFullYear()} Crunch Cartel</p>
        </div>
      </div>
    </footer>
  );
}
