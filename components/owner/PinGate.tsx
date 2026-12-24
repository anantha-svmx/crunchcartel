"use client";

import { useCallback, useEffect, useState } from "react";
import { rpc } from "@/lib/owner/data";
import { supabase } from "@/lib/supabase/client";
import { btn } from "@/lib/ui";
import { ErrorText, field } from "./ui";

export type PinStatus = { has_pin: boolean; unlocked: boolean; can_set_pin: boolean; locked_until: string | null };

/**
 * PIN lock in front of the owner tools. The database enforces it too: until this session is
 * unlocked, every owner table reads as empty and every owner function refuses.
 * Re-checks every minute and when the tab regains focus, because unlocks expire after 12 hours.
 */
export function usePinStatus() {
  const [status, setStatus] = useState<PinStatus | null>(null);
  const [error, setError] = useState("");

  const check = useCallback(async () => {
    try {
      setStatus(await rpc<PinStatus>("pin_status", {}));
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  useEffect(() => {
    check();
    const id = setInterval(check, 60_000);
    const onFocus = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
  }, [check]);

  return { status, error, check };
}

export function PinScreen({ status, onDone }: { status: PinStatus; onDone: () => void }) {
  const [mode, setMode] = useState<"enter" | "set">(status.has_pin ? "enter" : "set");
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center p-6">
      {mode === "set" ? (
        <SetPin status={status} onDone={onDone} onCancel={status.has_pin ? () => setMode("enter") : undefined} />
      ) : (
        <EnterPin status={status} onDone={onDone} onForgot={() => setMode("set")} />
      )}
    </main>
  );
}

function EnterPin({ status, onDone, onForgot }: { status: PinStatus; onDone: () => void; onForgot: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  const [lockedUntil, setLockedUntil] = useState<string | null>(status.locked_until);
  const [busy, setBusy] = useState(false);
  const locked = !!lockedUntil && new Date(lockedUntil).getTime() > Date.now();

  async function submit(value = pin) {
    if (value.length < 4 || busy) return;
    setBusy(true);
    try {
      const r = await rpc<{ ok: boolean; attempts_left?: number; locked_until?: string }>("unlock_with_pin", { p_pin: value });
      if (r.ok) return onDone();
      setPin("");
      if (r.locked_until) {
        setLockedUntil(r.locked_until);
        setError("");
      } else setError(`Wrong PIN. ${r.attempts_left} ${r.attempts_left === 1 ? "try" : "tries"} left.`);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="font-display text-h2">Enter PIN</h1>
      <p className="mt-1 text-small text-muted">Crunch Cartel owner tools are locked.</p>
      {locked ? (
        <p role="alert" className="mt-6 rounded-control bg-surface p-4 text-danger">
          Too many wrong PINs. Try again after{" "}
          {new Date(lockedUntil!).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" })}.
        </p>
      ) : (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            submit();
          }}
          className="mt-6"
        >
          <PinInput value={pin} onChange={setPin} onComplete={submit} label="PIN" autoFocus />
          <Keypad value={pin} onChange={setPin} />
          <ErrorText>{error}</ErrorText>
          <button type="submit" disabled={pin.length < 4 || busy} className={`${pin.length < 4 || busy ? btn.disabled : btn.primary} mt-4 w-full`}>
            {busy ? "Checking…" : "Unlock"}
          </button>
        </form>
      )}
      <div className="mt-6 flex justify-between text-small">
        <button type="button" onClick={onForgot} className="min-h-11 text-muted hover:text-text">
          Forgot PIN?
        </button>
        <SignOutButton />
      </div>
    </>
  );
}

function SetPin({ status, onDone, onCancel }: { status: PinStatus; onDone: () => void; onCancel?: () => void }) {
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!status.can_set_pin) {
    return (
      <>
        <h1 className="font-display text-h2">Reset your PIN</h1>
        <p className="mt-2 text-muted">
          For safety, sign out and sign back in with your email and password. You can then set a new PIN within 10
          minutes.
        </p>
        <div className="mt-6 flex gap-3">
          <SignOutButton primary />
          {onCancel && (
            <button type="button" onClick={onCancel} className={btn.ghost}>
              Back
            </button>
          )}
        </div>
      </>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (!/^\d{4,8}$/.test(first)) return setError("Use 4 to 8 digits.");
    if (first !== second) return setError("The two PINs don't match.");
    if (/^(\d)\1+$/.test(first) || "0123456789".includes(first) || "9876543210".includes(first)) {
      return setError("Too easy to guess. Avoid repeats like 1111 and runs like 1234.");
    }
    setBusy(true);
    try {
      await rpc("set_owner_pin", { p_pin: first });
      onDone();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h1 className="font-display text-h2">{status.has_pin ? "Set a new PIN" : "Set your PIN"}</h1>
      <p className="mt-1 text-small text-muted">4 to 8 digits. You&apos;ll use it to unlock the owner tools on this device.</p>
      <form onSubmit={submit} className="mt-6 space-y-4">
        <PinInput value={first} onChange={setFirst} label="New PIN" autoFocus />
        <PinInput value={second} onChange={setSecond} label="Repeat PIN" />
        <ErrorText>{error}</ErrorText>
        <div className="flex gap-3">
          <button type="submit" disabled={busy} className={`${busy ? btn.disabled : btn.primary} flex-1`}>
            {busy ? "Saving…" : "Save PIN"}
          </button>
          {onCancel && (
            <button type="button" onClick={onCancel} className={btn.ghost}>
              Back
            </button>
          )}
        </div>
      </form>
    </>
  );
}

function PinInput({
  value,
  onChange,
  onComplete,
  label,
  autoFocus,
}: {
  value: string;
  onChange: (v: string) => void;
  onComplete?: (v: string) => void;
  label: string;
  autoFocus?: boolean;
}) {
  const id = label.toLowerCase().replace(/\s+/g, "-");
  return (
    <div>
      <label htmlFor={id} className="text-small font-semibold">
        {label}
      </label>
      <input
        id={id}
        type="password"
        inputMode="numeric"
        autoComplete="off"
        maxLength={8}
        autoFocus={autoFocus}
        value={value}
        onChange={(e) => {
          const v = e.target.value.replace(/\D/g, "").slice(0, 8);
          onChange(v);
          if (v.length === 8) onComplete?.(v);
        }}
        className={`${field} mt-2 text-center font-display text-h3 tracking-[0.5em]`}
      />
    </div>
  );
}

/** On-screen keypad for the kitchen tablet. */
function Keypad({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const key = "grid h-14 place-items-center rounded-control bg-surface-2 font-display text-h3 active:scale-[0.97] motion-reduce:active:scale-100 focus-visible:outline-none focus-visible:ring-2 ring-accent";
  return (
    <div className="mt-4 grid grid-cols-3 gap-2" aria-label="Keypad">
      {["1", "2", "3", "4", "5", "6", "7", "8", "9"].map((d) => (
        <button key={d} type="button" className={key} onClick={() => onChange((value + d).slice(0, 8))}>
          {d}
        </button>
      ))}
      <button type="button" className={`${key} text-body`} onClick={() => onChange("")} aria-label="Clear">
        Clear
      </button>
      <button type="button" className={key} onClick={() => onChange((value + "0").slice(0, 8))}>
        0
      </button>
      <button type="button" className={key} onClick={() => onChange(value.slice(0, -1))} aria-label="Delete last digit">
        ⌫
      </button>
    </div>
  );
}

export async function lockAndSignOut() {
  await supabase.rpc("lock_owner");
  await supabase.auth.signOut();
}

function SignOutButton({ primary = false }: { primary?: boolean }) {
  return (
    <button type="button" onClick={lockAndSignOut} className={primary ? btn.primary : "min-h-11 text-muted hover:text-text"}>
      Sign out
    </button>
  );
}
