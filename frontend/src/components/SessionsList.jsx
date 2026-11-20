import { useEffect, useState } from "react";
import { Laptop, Smartphone } from "lucide-react";
import { api, timeAgo } from "@/api.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorAlert } from "@/components/PageStates.jsx";

const isPhone = (device) => /iPhone|iPad|Android/.test(device);

/** Settings card: every device you're logged in on, with a way to log each one out. */
export default function SessionsList() {
  const [sessions, setSessions] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.sessions().then(setSessions).catch((err) => setError(err.message));
  }, []);

  async function end(id) {
    setError("");
    try {
      await api.endSession(id);
      setSessions((list) => list.filter((s) => s.id !== id));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Where you're logged in</CardTitle>
        <CardDescription>If you don't recognize a device, log it out and change your password.</CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {sessions?.map((session) => {
          const Icon = isPhone(session.device) ? Smartphone : Laptop;
          return (
            <div key={session.id} className="flex items-center gap-3">
              <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-secondary-foreground">
                <Icon className="size-4" />
              </span>
              <div className="grid min-w-0 flex-1">
                <span className="flex items-center gap-2 text-sm font-medium">
                  {session.device}
                  {session.current && <Badge variant="secondary">This device</Badge>}
                </span>
                <span className="text-xs text-muted-foreground">
                  Active {timeAgo(session.last_seen_at)} · logged in {timeAgo(session.created_at)}
                </span>
              </div>
              {!session.current && (
                <Button variant="outline" size="sm" onClick={() => end(session.id)}>
                  Log out
                </Button>
              )}
            </div>
          );
        })}
        {error && <ErrorAlert>{error}</ErrorAlert>}
      </CardContent>
    </Card>
  );
}
