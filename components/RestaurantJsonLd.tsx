import { displayPhone, site } from "@/lib/site";

/** schema.org Restaurant markup, rendered on every public page. */
export function RestaurantJsonLd() {
  const data = {
    "@context": "https://schema.org",
    "@type": "Restaurant",
    "@id": `${site.url}/#restaurant`,
    name: site.name,
    url: site.url,
    description: site.description,
    image: `${site.url}/opengraph-image`,
    logo: `${site.url}/icon.svg`,
    ...(site.whatsapp && { telephone: displayPhone().replace(/\s/g, "") }),
    servesCuisine: ["Fried chicken", "Fast food", "Momos", "Snacks"],
    priceRange: "₹",
    acceptsReservations: false,
    hasMenu: `${site.url}/menu`,
    address: {
      "@type": "PostalAddress",
      addressLocality: site.city,
      addressRegion: site.region,
      addressCountry: "IN",
    },
    areaServed: site.areas.map((a) => ({ "@type": "Place", name: `${a}, ${site.city}` })),
    openingHoursSpecification: {
      "@type": "OpeningHoursSpecification",
      dayOfWeek: ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
      opens: `${String(site.hours.open).padStart(2, "0")}:00`,
      closes: `${String(site.hours.close).padStart(2, "0")}:00`,
    },
  };

  return (
    <script
      type="application/ld+json"
      // JSON.stringify output contains no "</script>": all values above are our own constants.
      dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }}
    />
  );
}
