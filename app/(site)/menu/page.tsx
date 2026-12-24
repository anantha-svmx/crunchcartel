import { MenuSoon } from "@/components/MenuSoon";
import { MenuView } from "@/components/MenuView";
import { StickyOrderBar } from "@/components/StickyOrderBar";
import { getMenu } from "@/lib/menu";
import { pageMeta } from "@/lib/seo";
import { container } from "@/lib/ui";

export const revalidate = 60;

export const metadata = pageMeta({
  title: "Menu",
  description:
    "Chicken popcorn, strips, wings, fries, burgers, fried momos, samosas, rolls and combos. Prices and portions, veg filter included.",
  path: "/menu",
});

export default async function MenuPage() {
  const items = await getMenu();

  return (
    <div className={`${container} pb-28 pt-8 md:pb-8`}>
      <h1 className="font-display text-h1 md:text-[3.5rem]">Menu</h1>
      <p className="mt-2 max-w-2xl text-small text-muted">
        Portions are approximate. Veg and non-veg items are made in the same kitchen. Ask us about allergens before
        you order.
      </p>

      {items.length ? <MenuView items={items} /> : <MenuSoon />}

      <StickyOrderBar />
    </div>
  );
}
