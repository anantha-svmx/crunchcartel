"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const STORAGE_KEY = "cc-owner-sound";
const REPEAT_MS = 30_000;

/**
 * Rings when a New order arrives, then every 30 s while any order is still New.
 * Uses Web Audio (no sound file). Browsers only allow sound after a tap on the page; the PIN entry
 * usually counts, otherwise `needsTap` is true and the page should show an "Enable sound" button.
 */
export function useOrderAlarm(newOrderIds: number[]) {
  const [enabled, setEnabled] = useState(true);
  const [needsTap, setNeedsTap] = useState(false);
  const ctxRef = useRef<AudioContext | null>(null);
  const seen = useRef<Set<number> | null>(null);

  useEffect(() => {
    setEnabled(localStorage.getItem(STORAGE_KEY) !== "off");
  }, []);

  const ensureContext = useCallback(async () => {
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    if (ctxRef.current.state === "suspended") await ctxRef.current.resume().catch(() => {});
    setNeedsTap(ctxRef.current.state !== "running");
    return ctxRef.current;
  }, []);

  const ring = useCallback(async () => {
    const ctx = await ensureContext();
    if (ctx.state !== "running") return;
    // Two bright beeps, high then higher.
    [0, 0.22].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "square";
      osc.frequency.value = i === 0 ? 880 : 1320;
      const t = ctx.currentTime + offset;
      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.exponentialRampToValueAtTime(0.25, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
      osc.connect(gain).connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.2);
    });
  }, [ensureContext]);

  // Try to start audio on the first tap anywhere.
  useEffect(() => {
    const onTap = () => ensureContext();
    window.addEventListener("pointerdown", onTap, { once: true });
    window.addEventListener("keydown", onTap, { once: true });
    ensureContext();
    return () => {
      window.removeEventListener("pointerdown", onTap);
      window.removeEventListener("keydown", onTap);
    };
  }, [ensureContext]);

  // Ring at once for an order we haven't seen before (not for ones already there on first load).
  const key = newOrderIds.join(",");
  useEffect(() => {
    const ids = key ? key.split(",").map(Number) : [];
    if (seen.current === null) {
      seen.current = new Set(ids);
      return;
    }
    const fresh = ids.some((id) => !seen.current!.has(id));
    ids.forEach((id) => seen.current!.add(id));
    if (fresh && enabled) ring();
  }, [key, enabled, ring]);

  // Keep reminding while anything is New.
  useEffect(() => {
    if (!enabled || !key) return;
    const id = setInterval(ring, REPEAT_MS);
    return () => clearInterval(id);
  }, [enabled, key, ring]);

  const toggle = () => {
    const next = !enabled;
    setEnabled(next);
    localStorage.setItem(STORAGE_KEY, next ? "on" : "off");
    if (next) ring();
  };

  return { enabled, toggle, needsTap, enable: () => ensureContext().then(ring), test: ring };
}
