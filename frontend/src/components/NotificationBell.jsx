import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import { Bell } from "lucide-react";
import { api } from "@/api.js";
import { useAuth } from "@/auth.jsx";
import { Button } from "@/components/ui/button";

export const NOTIFICATIONS_READ = "replayd:notifications-read";

/** Bell in the top bar with the number of unread notifications. Checks every minute and when the tab
 * comes back into focus. */
export default function NotificationBell() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!user) return undefined;
    const check = () => {
      if (document.visibilityState === "visible") api.unreadNotifications().then((r) => setCount(r.count)).catch(() => {});
    };
    const cleared = () => setCount(0);
    check();
    const timer = setInterval(check, 60_000);
    window.addEventListener("focus", check);
    window.addEventListener(NOTIFICATIONS_READ, cleared);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", check);
      window.removeEventListener(NOTIFICATIONS_READ, cleared);
    };
  }, [user, pathname]);

  if (!user) return null;
  const label = count ? `Notifications (${count} unread)` : "Notifications";
  return (
    <Button asChild variant="ghost" size="icon-sm" className="relative text-muted-foreground">
      <Link to="/notifications" aria-label={label} title={label}>
        <Bell />
        {count > 0 && (
          <span className="absolute -top-0.5 -right-0.5 grid h-4 min-w-4 place-items-center rounded-full bg-brand px-1 text-[10px] font-bold text-primary-foreground tabular-nums">
            {count > 9 ? "9+" : count}
          </span>
        )}
      </Link>
    </Button>
  );
}
