"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/lib/supabase/client";

/**
 * Loads data and reloads it whenever one of the given tables changes (Supabase Realtime),
 * so a purchase entered on one phone shows on another straight away.
 */
export function useLive<T>(load: () => Promise<T>, tables: string[]) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState("");
  const loadRef = useRef(load);
  loadRef.current = load;

  const reload = useCallback(async () => {
    try {
      setData(await loadRef.current());
      setError("");
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    }
  }, []);

  const key = tables.join(",");
  useEffect(() => {
    reload();
    const channel = supabase.channel(`live:${key}:${Math.random().toString(36).slice(2)}`);
    for (const table of key.split(",")) {
      channel.on("postgres_changes", { event: "*", schema: "public", table }, () => reload());
    }
    channel.subscribe();
    return () => {
      supabase.removeChannel(channel);
    };
  }, [key, reload]);

  return { data, error, reload };
}
