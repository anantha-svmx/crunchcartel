import type { Metadata } from "next";
import CostingCalculator from "./CostingCalculator";

export const metadata: Metadata = { title: "Costing", robots: { index: false } };

export default function CostingPage() {
  return <CostingCalculator />;
}
