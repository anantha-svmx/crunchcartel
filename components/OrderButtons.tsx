import { site, whatsappLink } from "@/lib/site";
import { btn } from "@/lib/ui";

type Props = {
  /** Make WhatsApp the gold primary. Turn off where another primary already exists on the view. */
  primary?: boolean;
  className?: string;
};

/** WhatsApp + Swiggy + Zomato. Platforms without a link yet show as "coming soon". */
export function OrderButtons({ primary = true, className = "" }: Props) {
  const wa = whatsappLink();
  return (
    <div className={`flex flex-wrap gap-3 ${className}`}>
      {wa ? (
        <a href={wa} target="_blank" rel="noopener noreferrer" className={`${primary ? btn.primary : btn.ghost} w-full sm:w-auto`}>
          <WhatsAppIcon /> Order on WhatsApp
        </a>
      ) : (
        <span aria-disabled="true" className={`${btn.disabled} w-full sm:w-auto`}>
          WhatsApp ordering soon
        </span>
      )}
      <PlatformLink name="Swiggy" href={site.swiggyUrl} />
      <PlatformLink name="Zomato" href={site.zomatoUrl} />
    </div>
  );
}

function PlatformLink({ name, href }: { name: string; href: string }) {
  if (!href) {
    return (
      <span aria-disabled="true" className={`${btn.disabled} flex-1 sm:flex-none`}>
        {name} · soon
      </span>
    );
  }
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={`${btn.ghost} flex-1 sm:flex-none`}>
      {name} <span aria-hidden="true">↗</span>
      <span className="sr-only">(opens {name})</span>
    </a>
  );
}

export function WhatsAppIcon() {
  return (
    <svg viewBox="0 0 24 24" className="size-5" aria-hidden="true" fill="currentColor">
      <path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2Zm0 18.2c-1.5 0-3-.4-4.3-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2Zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2c0 1.3.9 2.5 1 2.7.1.2 1.8 2.8 4.4 3.9 1.6.7 2.3.8 3.1.6.5-.1 1.5-.6 1.7-1.2.2-.6.2-1.1.1-1.2l-.4-.2Z" />
    </svg>
  );
}
