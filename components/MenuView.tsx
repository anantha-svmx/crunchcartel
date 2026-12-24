"use client";

import { useEffect, useMemo, useState } from "react";
import { groupByCategory, type MenuItem } from "@/lib/menu";
import { MenuTile } from "./MenuTile";

/** Menu with a veg-only switch (kept in ?veg=1) and sticky category chips. */
export function MenuView({ items }: { items: MenuItem[] }) {
  const [vegOnly, setVegOnly] = useState(false);

  useEffect(() => {
    setVegOnly(new URLSearchParams(window.location.search).get("veg") === "1");
  }, []);

  const toggle = () => {
    const next = !vegOnly;
    setVegOnly(next);
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("veg", "1");
    else url.searchParams.delete("veg");
    window.history.replaceState(null, "", url);
  };

  const categories = useMemo(
    () => groupByCategory(vegOnly ? items.filter((i) => i.is_veg) : items),
    [items, vegOnly],
  );

  return (
    <>
      <div className="sticky top-16 z-30 -mx-4 border-b border-surface-2 bg-bg/95 px-4 py-3 backdrop-blur md:-mx-6 md:px-6">
        <div className="flex flex-col gap-3 md:flex-row md:items-center">
          <button
            type="button"
            role="switch"
            aria-checked={vegOnly}
            onClick={toggle}
            className="inline-flex min-h-11 items-center gap-3 self-start rounded-control pr-2 font-semibold focus-visible:outline-none focus-visible:ring-2 ring-accent"
          >
            <span
              aria-hidden="true"
              className={`relative h-7 w-12 rounded-full border transition motion-reduce:transition-none ${
                vegOnly ? "border-success bg-success" : "border-line bg-surface-2 shadow-neu-inset"
              }`}
            >
              <span
                className={`absolute top-0.5 size-5 rounded-full bg-text transition-all motion-reduce:transition-none ${
                  vegOnly ? "left-6" : "left-0.5"
                }`}
              />
            </span>
            Veg only
          </button>

          <nav aria-label="Menu categories" className="-mx-4 overflow-x-auto px-4 md:mx-0 md:px-0">
            <ul className="flex gap-2">
              {categories.map((c) => (
                <li key={c.slug}>
                  <a
                    href={`#${c.slug}`}
                    className="inline-flex min-h-11 items-center whitespace-nowrap rounded-control bg-surface-2 px-4 text-small font-semibold hover:text-accent focus-visible:outline-none focus-visible:ring-2 ring-accent"
                  >
                    {c.name}
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </div>
      </div>

      {categories.length === 0 && (
        <p className="mt-10 text-body-lg text-muted">No veg items on the menu right now.</p>
      )}

      {categories.map((c, ci) => (
        <section key={c.slug} id={c.slug} aria-labelledby={`h-${c.slug}`} className="mt-10">
          <h2 id={`h-${c.slug}`} className="font-display text-h2 md:text-[2.5rem]">
            {c.name}
          </h2>
          <ul className="mt-4 grid gap-4 sm:grid-cols-2 md:gap-6 lg:grid-cols-3">
            {c.items.map((item, ii) => (
              <li key={item.code}>
                <MenuTile item={item} priority={ci === 0 && ii === 0} />
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
