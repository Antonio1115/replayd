import { useState } from "react";
import { Heart } from "lucide-react";
import { api } from "@/api.js";
import { useAuth } from "@/auth.jsx";
import { cn } from "@/lib/utils";

/** Heart + count under a review. Updates right away and rolls back if the server says no. */
export default function LikeButton({ review }) {
  const { user } = useAuth();
  const [state, setState] = useState({ liked: review.liked_by_me, count: review.like_count ?? 0 });
  const mine = user && user.username === review.username;
  const canLike = user && !mine;

  async function toggle() {
    const before = state;
    const liked = !state.liked;
    setState({ liked, count: state.count + (liked ? 1 : -1) });
    try {
      const result = liked ? await api.likeReview(review.id) : await api.unlikeReview(review.id);
      setState({ liked: result.liked_by_me, count: result.like_count });
    } catch {
      setState(before);
    }
  }

  if (!canLike && state.count === 0) return null;
  const label = state.count === 1 ? "1 like" : `${state.count} likes`;

  return canLike ? (
    <button
      type="button"
      onClick={toggle}
      aria-pressed={state.liked}
      aria-label={state.liked ? `Unlike (${label})` : `Like (${label})`}
      className={cn(
        "flex w-fit items-center gap-1 rounded-full py-0.5 pr-1.5 text-xs text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50",
        state.liked && "text-brand-2 hover:text-brand-2"
      )}
    >
      <Heart className={cn("size-4 transition-transform active:scale-90", state.liked && "fill-current")} />
      {state.count > 0 && <span className="tabular-nums">{state.count}</span>}
    </button>
  ) : (
    <span className="flex w-fit items-center gap-1 text-xs text-muted-foreground" title={label}>
      <Heart className="size-4" />
      <span className="tabular-nums">{state.count}</span>
    </span>
  );
}
