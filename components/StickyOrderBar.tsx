import { site, whatsappLink } from "@/lib/site";
import { btn } from "@/lib/ui";
import { WhatsAppIcon } from "./OrderButtons";

/** Mobile-only order bar, pinned to the bottom of the menu page. */
export function StickyOrderBar() {
  const wa = whatsappLink();
  if (!wa && !site.swiggyUrl && !site.zomatoUrl) return null;
  const small = "h-12 px-3 text-small";
  return (
    <div className="fixed inset-x-0 bottom-0 z-40 border-t border-surface-2 bg-bg/95 p-3 backdrop-blur md:hidden">
      <div className="flex gap-2">
        {wa && (
          <a href={wa} target="_blank" rel="noopener noreferrer" className={`${btn.primary} ${small} flex-[2]`}>
            <WhatsAppIcon /> WhatsApp
          </a>
        )}
        {site.swiggyUrl && (
          <a href={site.swiggyUrl} target="_blank" rel="noopener noreferrer" className={`${btn.ghost} ${small} flex-1`}>
            Swiggy
          </a>
        )}
        {site.zomatoUrl && (
          <a href={site.zomatoUrl} target="_blank" rel="noopener noreferrer" className={`${btn.ghost} ${small} flex-1`}>
            Zomato
          </a>
        )}
      </div>
    </div>
  );
}
