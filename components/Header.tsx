"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { nav } from "@/lib/site";
import { container } from "@/lib/ui";

const linkBase =
  "flex min-h-11 items-center rounded-control px-4 font-semibold focus-visible:outline-none focus-visible:ring-2 ring-accent";

export function Header() {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  useEffect(() => setOpen(false), [pathname]);

  const isActive = (href: string) => pathname === href || pathname.startsWith(`${href}/`);

  return (
    <header className="sticky top-0 z-40 border-b border-surface-2 bg-bg/95 backdrop-blur">
      <div className={`${container} flex h-16 items-center justify-between`}>
        <Link
          href="/"
          className="flex min-h-11 items-center gap-2 rounded-control font-display text-h4 font-extrabold focus-visible:outline-none focus-visible:ring-2 ring-accent"
        >
          <span aria-hidden="true" className="grid size-9 place-items-center rounded-control bg-accent text-small font-extrabold text-accent-on">
            CC
          </span>
          Crunch Cartel
        </Link>

        <nav aria-label="Main" className="hidden md:block">
          <ul className="flex gap-1">
            {nav.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={isActive(l.href) ? "page" : undefined}
                  className={`${linkBase} ${isActive(l.href) ? "text-accent" : "text-text hover:bg-surface-2"}`}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          aria-expanded={open}
          aria-controls="mobile-nav"
          aria-label={open ? "Close menu" : "Open menu"}
          className="grid size-11 place-items-center rounded-control border border-line md:hidden focus-visible:outline-none focus-visible:ring-2 ring-accent"
        >
          <svg viewBox="0 0 24 24" className="size-6" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            {open ? <path d="M6 6l12 12M18 6 6 18" /> : <path d="M4 7h16M4 12h16M4 17h16" />}
          </svg>
        </button>
      </div>

      {open && (
        <nav id="mobile-nav" aria-label="Main" className="border-t border-surface-2 bg-bg md:hidden">
          <ul className={`${container} flex flex-col py-2`}>
            {nav.map((l) => (
              <li key={l.href}>
                <Link
                  href={l.href}
                  aria-current={isActive(l.href) ? "page" : undefined}
                  className={`${linkBase} min-h-12 ${isActive(l.href) ? "text-accent" : "text-text"}`}
                >
                  {l.label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      )}
    </header>
  );
}
