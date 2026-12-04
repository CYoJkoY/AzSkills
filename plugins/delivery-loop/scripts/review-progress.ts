import type { ScoreResult } from "./score.ts";
import type { ReviewRecord } from "./state.ts";

export const MAX_CLEAN_REVIEWS = 5;

export function cleanReviewStreak(previous: ReviewRecord | null, headSha: string, result: ScoreResult): number {
  if (result.verdict !== "PASS" || result.score !== 5 || result.gates.some((gate) => gate.status === "fail") ||
      Object.values(result.counts).some((count) => count !== 0)) return 0;
  const prior = previous?.headSha === headSha && previous.verdict === "PASS" && previous.score === 5 && previous.engine === "egm"
    ? previous.cleanStreak ?? 0 : 0;
  return Math.min(MAX_CLEAN_REVIEWS, prior + 1);
}

export function reviewConverged(review: ReviewRecord | null, headSha: string, required = MAX_CLEAN_REVIEWS): boolean {
  return review !== null && review.headSha === headSha && review.verdict === "PASS" && review.score === 5 &&
    review.engine === "egm" && (review.cleanStreak ?? 0) >= required;
}
