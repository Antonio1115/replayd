import { useEffect, useState } from "react";
import { api } from "@/api.js";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { StarInput } from "@/components/Stars.jsx";
import { ErrorAlert } from "@/components/PageStates.jsx";

/** Change the rating or text of your own review. */
export function EditReviewDialog({ review, open, onOpenChange, onSaved }) {
  const [rating, setRating] = useState(review.rating);
  const [body, setBody] = useState(review.body);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (open) {
      setRating(review.rating);
      setBody(review.body);
      setError("");
    }
  }, [open, review]);

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      onSaved(await api.updateReview(review.id, { rating, body }));
      onOpenChange(false);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <form onSubmit={save} className="grid gap-4">
          <DialogHeader>
            <DialogTitle>Edit your review</DialogTitle>
            <DialogDescription>
              {review.title} · {review.artist}
            </DialogDescription>
          </DialogHeader>
          <StarInput value={rating} onChange={setRating} />
          <Textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            maxLength={2000}
            rows={4}
            placeholder="Write your thoughts here..."
            aria-label="Review"
          />
          {error && <ErrorAlert>{error}</ErrorAlert>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={busy || !rating}>
              {busy ? "Saving…" : "Save changes"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Confirm, then delete your own review. */
export function DeleteReviewDialog({ review, open, onOpenChange, onDeleted }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function remove() {
    setBusy(true);
    setError("");
    try {
      await api.deleteReview(review.id);
      onOpenChange(false);
      onDeleted();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Delete this review?</DialogTitle>
          <DialogDescription>
            Your review of {review.title} and its rating will be removed. This can't be undone.
          </DialogDescription>
        </DialogHeader>
        {error && <ErrorAlert>{error}</ErrorAlert>}
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button variant="destructive" onClick={remove} disabled={busy}>
            {busy ? "Deleting…" : "Delete review"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
