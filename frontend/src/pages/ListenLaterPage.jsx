import { useEffect, useState } from "react";
import { Bookmark } from "lucide-react";
import { api } from "@/api.js";
import { ItemCard } from "@/components/ItemShelf.jsx";
import { EmptyState, ErrorAlert, ListSkeleton } from "@/components/PageStates.jsx";

/** Your listen-later list. Only you can see it; reviewing something takes it off. */
export default function ListenLaterPage() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.listenLater().then(setItems).catch((err) => setError(err.message));
  }, []);

  return (
    <div className="grid gap-4">
      <header className="grid gap-1">
        <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
          <Bookmark className="size-6 text-primary" /> Listen Later
        </h1>
        <p className="text-sm text-muted-foreground">
          Music you've saved to get to. Only you can see this list, and reviewing something takes it off.
        </p>
      </header>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {!items && !error && <ListSkeleton />}
      {items?.length === 0 && (
        <EmptyState icon={Bookmark}>Nothing saved yet. Use "Listen later" on any album or song page.</EmptyState>
      )}
      {items?.length > 0 && (
        <div className="grid grid-cols-2 gap-1 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {items.map((item) => (
            <ItemCard key={item.item_id} item={item} />
          ))}
        </div>
      )}
    </div>
  );
}
