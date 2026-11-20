import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { api } from "@/api.js";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import UserAvatar from "@/components/UserAvatar.jsx";
import { ErrorAlert } from "@/components/PageStates.jsx";

/** Settings card: everyone you've blocked, with a way to unblock them. */
export default function BlockedAccounts() {
  const [people, setPeople] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api.blocks().then(setPeople).catch((err) => setError(err.message));
  }, []);

  async function unblock(username) {
    setError("");
    try {
      await api.unblock(username);
      setPeople((list) => list.filter((p) => p.username !== username));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Blocked accounts</CardTitle>
        <CardDescription>
          You and these people can't see each other's profiles, reviews or activity, or follow or friend each other.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {people?.length === 0 && <p className="text-sm text-muted-foreground">You haven't blocked anyone.</p>}
        {people?.map((person) => (
          <div key={person.user_id} className="flex items-center gap-3">
            <UserAvatar name={person.username} src={person.avatar_url} size="sm" />
            <Link to={`/u/${person.username}`} className="min-w-0 flex-1 truncate text-sm font-medium hover:underline">
              {person.display_name || person.username}{" "}
              <span className="font-normal text-muted-foreground">@{person.username}</span>
            </Link>
            <Button variant="outline" size="sm" onClick={() => unblock(person.username)}>
              Unblock
            </Button>
          </div>
        ))}
        {error && <ErrorAlert>{error}</ErrorAlert>}
      </CardContent>
    </Card>
  );
}
