"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useMemo, useState } from "react";
import { ErrorText, Loading, PageHeader } from "@/components/owner/ui";
import { CHANNEL_LABEL, type Channel } from "@/lib/owner/data";
import { feedbackUrl, stickerPdf, stickerShapes, stickerSvg } from "@/lib/feedback/sticker";
import { supabase } from "@/lib/supabase/client";
import { btn, card } from "@/lib/ui";

type OrderInfo = { id: number; channel: Channel; external_order_id: string | null; feedback_code: string };

function StickerScreen() {
  const orderId = useSearchParams().get("order");
  const [order, setOrder] = useState<OrderInfo | null | undefined>(orderId ? undefined : null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!orderId) return;
    supabase
      .from("orders")
      .select("id, channel, external_order_id, feedback_code")
      .eq("id", Number(orderId))
      .maybeSingle()
      .then(({ data, error: e }) => {
        if (e) setError(e.message);
        else if (!data) setError("Order not found.");
        setOrder((data as OrderInfo | null) ?? null);
      });
  }, [orderId]);

  const url = feedbackUrl(order?.feedback_code);
  const svg = useMemo(() => stickerSvg(stickerShapes(url), "/logo.png"), [url]);

  async function download() {
    setBusy(true);
    try {
      const logo = new Uint8Array(await (await fetch("/logo.png")).arrayBuffer());
      const bytes = await stickerPdf(stickerShapes(url), logo);
      const href = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }));
      Object.assign(document.createElement("a"), { href, download: `crunch-cartel-feedback-sticker${order ? `-order-${order.id}` : ""}.pdf` }).click();
      setTimeout(() => URL.revokeObjectURL(href), 10_000);
    } catch (e) {
      setError(`Couldn't make the PDF: ${e instanceof Error ? e.message : e}`);
    } finally {
      setBusy(false);
    }
  }

  if (order === undefined && !error) return <Loading what="order" />;

  return (
    <>
      {/* Printing: the page is exactly A7 and only the sticker is drawn. */}
      <style>{`
        @media print {
          @page { size: 74mm 105mm; margin: 0 }
          html, body { margin: 0 !important; background: #fff !important }
          /* Remove (not just hide) everything except the sticker and the elements that contain it: hidden things
             still take up room, which would print extra blank pages. */
          body *:not(.sticker-print):not(.sticker-print *):not(:has(.sticker-print)) { display: none !important }
          .sticker-print { position: absolute; left: 0; top: 0; width: 74mm; height: 105mm; margin: 0 !important }
          .sticker-print svg { width: 74mm !important; height: 105mm !important; display: block }
        }
      `}</style>

      <PageHeader title="Feedback sticker (A7)">
        <Link href="/owner/feedback" className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline">
          ← Feedback
        </Link>
      </PageHeader>
      <ErrorText>{error}</ErrorText>

      <div className="mt-6 grid gap-8 md:grid-cols-[auto_1fr]">
        <div className="sticker-print w-[18.5rem] max-w-full overflow-hidden rounded-control shadow-neu [&_svg]:block [&_svg]:h-auto [&_svg]:w-full" dangerouslySetInnerHTML={{ __html: svg }} />

        <div className="space-y-4">
          <section className={card}>
            <h2 className="font-display text-h4">{order ? `Order ${order.external_order_id ?? `#${order.id}`}` : "Generic sticker"}</h2>
            <p className="mt-1 text-small text-muted">
              {order
                ? `${CHANNEL_LABEL[order.channel]} · this QR is only for this order, so the rating is linked to what was in it.`
                : "Not tied to an order: ratings still come in, but we can't tell which items they were about. Use it for a pre-printed roll."}
            </p>
            <p className="mt-3 break-all text-caption text-muted">QR opens: {url}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button type="button" className={btn.primary} onClick={() => window.print()}>
                Print
              </button>
              <button type="button" className={btn.ghost} onClick={download} disabled={busy}>
                {busy ? "Preparing…" : "Download PDF"}
              </button>
            </div>
          </section>

          <section className={`${card} text-small text-muted`}>
            <h2 className="font-display text-h4 text-text">Printing tips</h2>
            <ul className="mt-2 list-disc space-y-1 pl-5">
              <li>Size is A7: 74 × 105 mm. In the print window choose paper size A7 (or your label size), scale 100%, margins none.</li>
              <li>Use a matte or glossy white sticker sheet. Print the black background fully, so check the printer has enough ink.</li>
              <li>Stick it on the bag or box lid, flat, not across a fold. Test-scan one with your phone before a batch.</li>
              {order && (
                <li>
                  Pre-printing a roll instead? <Link href="/owner/feedback/sticker" className="text-accent hover:underline">Open the generic sticker</Link>.
                </li>
              )}
            </ul>
          </section>
        </div>
      </div>
    </>
  );
}

export default function StickerPage() {
  return (
    <Suspense fallback={<Loading what="sticker" />}>
      <StickerScreen />
    </Suspense>
  );
}
