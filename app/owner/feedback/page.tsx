"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { Loading, PageHeader } from "@/components/owner/ui";
import { Inbox } from "./inbox";
import { PartnerReview } from "./partner";
import { WeeklyTab } from "./weekly";

const TABS = [
  { id: "inbox", label: "Inbox" },
  { id: "weekly", label: "Weekly summary" },
  { id: "partner", label: "Add Swiggy / Zomato review" },
] as const;
type Tab = (typeof TABS)[number]["id"];

function FeedbackScreen() {
  const params = useSearchParams();
  const [tab, setTab] = useState<Tab>((TABS.find((t) => t.id === params.get("tab"))?.id ?? "inbox") as Tab);

  return (
    <>
      <PageHeader title="Feedback">
        <Link href="/owner/feedback/sticker" className="inline-flex min-h-11 items-center font-semibold text-accent hover:underline">
          QR sticker (A7) →
        </Link>
      </PageHeader>

      <div role="tablist" aria-label="Feedback" className="mt-6 flex gap-1 overflow-x-auto border-b border-surface-2">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-11 whitespace-nowrap border-b-2 px-4 font-semibold focus-visible:outline-none focus-visible:ring-2 ring-accent ${
              tab === t.id ? "border-accent text-text" : "border-transparent text-muted hover:text-text"
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" className="mt-6">
        {tab === "inbox" ? <Inbox initialView={params.get("view") === "low" ? "low" : "all"} /> : tab === "weekly" ? <WeeklyTab /> : <PartnerReview onSaved={() => setTab("inbox")} />}
      </div>
    </>
  );
}

export default function FeedbackPage() {
  return (
    <Suspense fallback={<Loading what="feedback" />}>
      <FeedbackScreen />
    </Suspense>
  );
}
