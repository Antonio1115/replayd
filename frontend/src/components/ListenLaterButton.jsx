import { useEffect, useState } from "react";
import { Bookmark } from "lucide-react";
import { api } from "@/api.js";
import { Button } from "@/components/ui/button";

/** Save or unsave an album or song to your listen-later list. */
export default function ListenLaterButton({ item }) {
  const [saved, setSaved] = useState(null);

  useEffect(() => {
    setSaved(null);
    api.isListenLater(item.item_id).then((r) => setSaved(r.saved)).catch(() => setSaved(false));
  }, [item.item_id]);

  async function toggle() {
    const next = !saved;
    setSaved(next);
    try {
      if (next) {
        const { item_id, item_type, title, artist, artwork_url, release_date } = item;
        await api.saveListenLater({ item_id, item_type, title, artist, artwork_url, release_date });
      } else {
        await api.unsaveListenLater(item.item_id);
      }
    } catch {
      setSaved(!next);
    }
  }

  if (saved === null) return null;
  return (
    <Button variant="ghost" size="sm" onClick={toggle} aria-pressed={saved}>
      <Bookmark data-icon="inline-start" className={saved ? "fill-current text-primary" : undefined} />
      {saved ? "Saved to Listen Later" : "Listen later"}
    </Button>
  );
}
