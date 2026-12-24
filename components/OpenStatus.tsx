"use client";

import { useEffect, useState } from "react";
import { site } from "@/lib/site";

/** "Open now" / "Closed" in Bengaluru time. Renders nothing until it runs in the browser. */
export function OpenStatus() {
  const [open, setOpen] = useState<boolean | null>(null);

  useEffect(() => {
    const check = () => {
      const hour = Number(
        new Intl.DateTimeFormat("en-GB", { hour: "2-digit", hourCycle: "h23", timeZone: "Asia/Kolkata" }).format(
          new Date(),
        ),
      );
      setOpen(hour >= site.hours.open && hour < site.hours.close);
    };
    check();
    const id = setInterval(check, 60_000);
    return () => clearInterval(id);
  }, []);

  if (open === null) return null;
  return (
    <span className={`inline-flex items-center gap-2 text-caption ${open ? "text-success" : "text-danger"}`}>
      <span aria-hidden="true" className={`size-2 rounded-full ${open ? "bg-success" : "bg-danger"}`} />
      {open ? "Open now" : "Closed now"}
    </span>
  );
}
