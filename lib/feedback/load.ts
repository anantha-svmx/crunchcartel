import { rpc } from "@/lib/owner/data";
import type { FeedbackRow } from "./weekly";

/** Feedback rows (no phone numbers) for IST days from..to, for the weekly summary. */
export const loadFeedbackRows = (from: string, to: string) => rpc<FeedbackRow[]>("feedback_rows", { p_from: from, p_to: to });
