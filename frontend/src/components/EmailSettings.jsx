import { useEffect, useState } from "react";
import { MailCheck, MailWarning } from "lucide-react";
import { api } from "@/api.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert } from "@/components/PageStates.jsx";

/** Settings card: add or change your email, and confirm it, so you can reset a forgotten password. */
export default function EmailSettings() {
  const [status, setStatus] = useState(null);
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    api.emailStatus().then(setStatus).catch((err) => setError(err.message));
  }, []);

  async function run(action, message) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      setStatus(await action());
      setNotice(message);
      return true;
    } catch (err) {
      setError(err.message);
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function save(event) {
    event.preventDefault();
    if (await run(() => api.setEmail(email.trim(), password), "We sent a confirmation link to that address.")) {
      setEditing(false);
      setPassword("");
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Email</CardTitle>
        <CardDescription>
          Only used to reset your password if you forget it. It isn't shown to anyone.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-3">
        {status && !editing && (
          <div className="flex flex-wrap items-center gap-2">
            {status.email ? (
              <>
                <span className="text-sm font-medium">{status.email}</span>
                {status.verified ? (
                  <Badge variant="secondary">
                    <MailCheck /> Confirmed
                  </Badge>
                ) : (
                  <Badge variant="outline" className="text-muted-foreground">
                    <MailWarning /> Not confirmed yet
                  </Badge>
                )}
              </>
            ) : (
              <span className="text-sm text-muted-foreground">No email added.</span>
            )}
            <span className="ml-auto flex gap-2">
              {status.email && !status.verified && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={busy}
                  onClick={() => run(api.resendEmail, "Sent a new confirmation link.")}
                >
                  Resend link
                </Button>
              )}
              <Button
                variant={status.email ? "outline" : "default"}
                size="sm"
                onClick={() => {
                  setEmail(status.email || "");
                  setEditing(true);
                  setNotice("");
                }}
              >
                {status.email ? "Change" : "Add email"}
              </Button>
            </span>
          </div>
        )}
        {editing && (
          <form onSubmit={save} className="grid gap-3 sm:max-w-sm">
            <div className="grid gap-1.5">
              <Label htmlFor="email-address">Email</Label>
              <Input id="email-address" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="email-password">Your password</Label>
              <Input
                id="email-password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>
                Save and send link
              </Button>
              <Button type="button" variant="ghost" onClick={() => setEditing(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
        {notice && <p className="text-sm text-primary">{notice}</p>}
        {status && !status.delivers && status.email && !status.verified && (
          <p className="text-xs text-muted-foreground">
            Email sending isn't set up on this server yet, so the link was written to the server log.
          </p>
        )}
        {error && <ErrorAlert>{error}</ErrorAlert>}
      </CardContent>
    </Card>
  );
}
