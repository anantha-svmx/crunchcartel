import { Suspense } from "react";
import { FeedbackForm } from "@/components/FeedbackForm";
import { pageMeta } from "@/lib/seo";
import { container } from "@/lib/ui";

export const metadata = pageMeta({
  title: "Feedback",
  description: "Tell the Crunch Cartel crew what to keep, fix or add. Every message gets read.",
  path: "/feedback",
});

export default function FeedbackPage() {
  return (
    <div className={`${container} max-w-2xl pt-8`}>
      <h1 className="font-display text-h1 md:text-[3.5rem]">Feedback</h1>
      <p className="mt-2 text-body-lg text-muted">Good, bad or soggy: tell us straight. It takes 30 seconds.</p>
      <div className="relative mt-8">
        {/* The form reads ?o= (the order code on the package sticker) in the browser, so this page stays static and fast. */}
        <Suspense fallback={null}>
          <FeedbackForm />
        </Suspense>
      </div>
    </div>
  );
}
