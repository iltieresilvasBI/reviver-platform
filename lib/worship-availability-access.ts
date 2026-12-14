import type { getAccessContext } from "@/lib/auth";

export async function canReviewWorshipAvailability(ctx: Awaited<ReturnType<typeof getAccessContext>>) {
  if (!ctx.isAdmin) return false;
  const {data,error} = await ctx.supabase.rpc("can_review_worship_availability");
  return !error && data === true;
}
