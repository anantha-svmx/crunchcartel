"use client";

import type { Session } from "@supabase/supabase-js";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { supabase } from "@/lib/supabase/client";
import { btn, container } from "@/lib/ui";
import { lockAndSignOut, PinScreen, usePinStatus } from "./PinGate";
import { ErrorText, field } from "./ui";
import { useLive } from "./useLive";

const NAV = [
  { href: "/owner", label: "Dashboard" },
  { href: "/owner/orders", label: "New order" },
  { href: "/owner/orders/import", label: "Import" },
  { href: "/owner/menu", label: "Menu" },
  { href: "/owner/stock", label: "Stock" },
  { href: "/owner/stock/purchase", label: "Add purchase" },
  { href: "/owner/stock/wastage", label: "Wastage" },
  { href: "/owner/alerts", label: "Alerts" },
  { href: "/owner/reports", label: "Reports" },
  { href: "/owner/feedback", label: "Feedback" },
  { href: "/owner/costing", label: "Costing" },
];

/**
 * Sign-in, owner role and PIN gates, then navigation, for every /owner page.
 * The database enforces the same rules: a locked session sees no owner data.
 */
export function OwnerShell({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session));
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => setSession(s));
    return () => sub.subscription.unsubscribe();
  }, []);

  if (session === undefined) return <p className="p-6 text-muted">Loading…</p>;
  if (!session) return <SignIn />;
  if (session.user.app_metadata?.role !== "owner") {
    return (
      <main className="mx-auto max-w-sm p-6">
        <h1 className="font-display text-h3">Not an owner account</h1>
        <p className="mt-2 text-muted">{session.user.email} doesn&apos;t have the owner role.</p>
        <button type="button" className={`${btn.ghost} mt-4`} onClick={() => supabase.auth.signOut()}>
          Sign out
        </button>
      </main>
    );
  }
  // A new password sign-in remounts, so the PIN status is fetched again.
  return <Unlocked key={`${session.user.id}:${session.user.last_sign_in_at}`}>{children}</Unlocked>;
}

function Unlocked({ children }: { children: React.ReactNode }) {
  const { status, error, check } = usePinStatus();
  if (error && !status) return <main className="mx-auto max-w-sm p-6"><ErrorText>{error}</ErrorText></main>;
  if (!status) return <p className="p-6 text-muted">Checking PIN…</p>;
  if (!status.unlocked) return <PinScreen status={status} onDone={check} />;
  return (
    <>
      <OwnerNav onLock={async () => { await supabase.rpc("lock_owner"); await check(); }} />
      <LowRatingBanner />
      <main className={`${container} pb-16 pt-6`}>{children}</main>
    </>
  );
}

/** Shows on every owner screen the moment a rating of 2 or less comes in (Realtime), until it is handled. */
function LowRatingBanner() {
  const { data } = useLive(async () => {
    const { data, error } = await supabase.from("alerts").select("id, message").eq("kind", "low_rating").is("resolved_at", null).order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return data as { id: number; message: string }[];
  }, ["alerts"]);
  if (!data?.length) return null;
  return (
    <div role="alert" className="border-b border-danger/40 bg-surface">
      <div className={`${container} flex flex-wrap items-center justify-between gap-2 py-2 text-small`}>
        <p>
          <span className="font-semibold text-danger">
            <span aria-hidden="true">▼ </span>
            {data.length === 1 ? "Low rating:" : `${data.length} low ratings:`}
          </span>{" "}
          {data[0].message}
        </p>
        <Link href="/owner/feedback?view=low" className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline">
          Open feedback →
        </Link>
      </div>
    </div>
  );
}

function OwnerNav({ onLock }: { onLock: () => void }) {
  const pathname = usePathname();
  const { data: openAlerts } = useLive(async () => {
    const { count, error } = await supabase.from("alerts").select("id", { count: "exact", head: true }).is("resolved_at", null);
    if (error) throw new Error(error.message);
    return count ?? 0;
  }, ["alerts"]);

  // Longest matching prefix wins, so /owner/stock/purchase doesn't also light up "Stock".
  // Dashboard (/owner) only matches exactly.
  const active = NAV.filter((n) => pathname === n.href || (n.href !== "/owner" && pathname.startsWith(`${n.href}/`))).sort(
    (a, b) => b.href.length - a.href.length,
  )[0]?.href;

  return (
    <header className="sticky top-0 z-40 border-b border-surface-2 bg-bg/95 backdrop-blur">
      <div className={`${container} flex items-center gap-3 py-2`}>
        <span className="font-display text-h4 text-accent">CC Owner</span>
        <nav aria-label="Owner" className="-mx-1 flex-1 overflow-x-auto">
          <ul className="flex gap-1">
            {NAV.map((n) => (
              <li key={n.href}>
                <Link
                  href={n.href}
                  aria-current={active === n.href ? "page" : undefined}
                  className={`inline-flex min-h-11 items-center gap-2 whitespace-nowrap rounded-control px-3 text-small font-semibold focus-visible:outline-none focus-visible:ring-2 ring-accent ${
                    active === n.href ? "bg-surface-2 text-accent" : "text-text hover:bg-surface-2"
                  }`}
                >
                  {n.label}
                  {n.href === "/owner/alerts" && !!openAlerts && (
                    <span className="grid min-w-6 place-items-center rounded-full bg-danger px-1.5 text-caption text-bg tabular-nums">
                      {openAlerts}
                      <span className="sr-only"> open</span>
                    </span>
                  )}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <button
          type="button"
          onClick={onLock}
          className="min-h-11 whitespace-nowrap rounded-control px-3 text-small font-semibold text-text hover:bg-surface-2"
        >
          Lock
        </button>
        <button
          type="button"
          onClick={lockAndSignOut}
          className="min-h-11 whitespace-nowrap rounded-control px-3 text-small text-muted hover:text-text"
        >
          Sign out
        </button>
      </div>
    </header>
  );
}

function SignIn() {
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <main className="mx-auto max-w-sm p-6">
      <h1 className="font-display text-h2">Owner sign in</h1>
      <form
        className="mt-4 flex flex-col gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          setBusy(true);
          const f = new FormData(e.currentTarget);
          const { error } = await supabase.auth.signInWithPassword({
            email: String(f.get("email")),
            password: String(f.get("password")),
          });
          setBusy(false);
          setError(error ? error.message : "");
        }}
      >
        <label className="sr-only" htmlFor="email">Email</label>
        <input id="email" name="email" type="email" required autoComplete="email" placeholder="Email" className={field} />
        <label className="sr-only" htmlFor="password">Password</label>
        <input id="password" name="password" type="password" required autoComplete="current-password" placeholder="Password" className={field} />
        <button disabled={busy} className={busy ? btn.disabled : btn.primary}>
          {busy ? "Signing in…" : "Sign in"}
        </button>
      </form>
      {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
    </main>
  );
}
