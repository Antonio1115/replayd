import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Bell, Heart, UserCheck, UserPlus, Users } from "lucide-react";
import { api, timeAgo } from "@/api.js";
import { cn } from "@/lib/utils";
import { Card, CardContent } from "@/components/ui/card";
import UserAvatar from "@/components/UserAvatar.jsx";
import { EmptyState, ErrorAlert, ListSkeleton } from "@/components/PageStates.jsx";
import { NOTIFICATIONS_READ } from "@/components/NotificationBell.jsx";

const KINDS = {
  follow: { Icon: UserPlus, text: () => "started following you", link: (n) => `/u/${n.actor.username}` },
  friend_request: { Icon: Users, text: () => "sent you a friend request", link: () => "/friends" },
  friend_accept: { Icon: UserCheck, text: () => "accepted your friend request", link: (n) => `/u/${n.actor.username}` },
  like: {
    Icon: Heart,
    text: (n) => (n.review?.title ? `liked your review of ${n.review.title}` : "liked your review"),
    link: (n) => (n.review?.item_id ? `/item/${n.review.item_id}` : `/u/${n.actor.username}`),
  },
};

export default function NotificationsPage() {
  const [items, setItems] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .notifications()
      .then((list) => {
        setItems(list); // shown with their unread dots, then marked read
        if (list.some((n) => !n.read)) {
          api.markNotificationsRead().then(() => window.dispatchEvent(new Event(NOTIFICATIONS_READ)));
        }
      })
      .catch((err) => setError(err.message));
  }, []);

  return (
    <div className="mx-auto grid w-full max-w-2xl gap-4">
      <h1 className="flex items-center gap-2 text-2xl font-extrabold tracking-tight">
        <Bell className="size-6 text-primary" /> Notifications
      </h1>
      {error && <ErrorAlert>{error}</ErrorAlert>}
      {!items && !error && <ListSkeleton />}
      {items?.length === 0 && (
        <EmptyState icon={Bell}>Nothing yet. When people follow you, friend you or like your reviews, it shows up here.</EmptyState>
      )}
      {items?.length > 0 && (
        <Card size="sm">
          <CardContent className="grid divide-y">
            {items.map((n) => {
              const kind = KINDS[n.kind];
              if (!kind) return null;
              const name = n.actor.display_name || n.actor.username;
              return (
                <Link
                  key={n.id}
                  to={kind.link(n)}
                  className={cn(
                    "-mx-2 flex items-center gap-3 rounded-md px-2 py-3 transition-colors hover:bg-secondary/60",
                    !n.read && "bg-secondary/40"
                  )}
                >
                  <span className="relative shrink-0">
                    <UserAvatar name={n.actor.username} src={n.actor.avatar_url} size="sm" />
                    <span className="absolute -right-1 -bottom-1 grid size-4 place-items-center rounded-full bg-brand text-primary-foreground ring-2 ring-card">
                      <kind.Icon className="size-2.5" />
                    </span>
                  </span>
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="font-semibold">{name}</span> {kind.text(n)}
                    <span className="block text-xs text-muted-foreground">{timeAgo(n.created_at)}</span>
                  </span>
                  {!n.read && <span className="size-2 shrink-0 rounded-full bg-brand" aria-label="New" />}
                </Link>
              );
            })}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
