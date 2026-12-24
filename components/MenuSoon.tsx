import { whatsappLink } from "@/lib/site";
import { card } from "@/lib/ui";

/** Shown while no menu item is active and priced. */
export function MenuSoon() {
  const wa = whatsappLink("Hi Crunch Cartel! What's on the menu today?");
  return (
    <div className={`${card} mt-6`}>
      <p className="font-display text-h3">Menu drops soon.</p>
      <p className="mt-2 text-muted">
        We&apos;re locking in prices.{" "}
        {wa ? (
          <>
            Ask us on{" "}
            <a href={wa} target="_blank" rel="noopener noreferrer" className="text-accent underline underline-offset-4">
              WhatsApp
            </a>{" "}
            for today&apos;s list.
          </>
        ) : (
          "Check back shortly."
        )}
      </p>
    </div>
  );
}
