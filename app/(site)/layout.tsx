import { Footer } from "@/components/Footer";
import { Header } from "@/components/Header";
import { RestaurantJsonLd } from "@/components/RestaurantJsonLd";

/** Public site shell. The owner tools under /owner do not use it. */
export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-control focus:bg-accent focus:px-4 focus:py-3 focus:font-bold focus:text-accent-on"
      >
        Skip to content
      </a>
      <Header />
      <main id="main">{children}</main>
      <Footer />
      <RestaurantJsonLd />
    </>
  );
}
