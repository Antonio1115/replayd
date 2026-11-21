import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Disc3, MailCheck } from "lucide-react";
import { api } from "@/api.js";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert } from "@/components/PageStates.jsx";

/** The token from an email link. Links put it after "#" (never sent to the server, so it stays out of
 * logs); older links had "?token=". It's read once, then removed from the address bar and history. */
function useLinkToken() {
  const [token] = useState(() => {
    const fromHash = new URLSearchParams(window.location.hash.slice(1)).get("token");
    return fromHash || new URLSearchParams(window.location.search).get("token") || "";
  });
  useEffect(() => {
    if (token) window.history.replaceState(window.history.state, "", window.location.pathname);
  }, [token]);
  return token;
}

/** Centered card with the logo, used by the pages people reach from login or an email link. */
function Shell({ title, description, children }) {
  return (
    <div className="grid min-h-[calc(100vh-2rem)] place-items-center">
      <div className="grid w-full max-w-sm justify-items-center gap-6">
        <Link to="/" className="flex items-center gap-2 text-2xl font-black tracking-tight">
          <span className="grid size-9 place-items-center rounded-full bg-brand text-primary-foreground">
            <Disc3 className="size-5" />
          </span>
          <span className="text-brand">Replayd</span>
        </Link>
        <Card className="w-full">
          <CardHeader>
            <CardTitle className="text-lg">{title}</CardTitle>
            {description && <CardDescription>{description}</CardDescription>}
          </CardHeader>
          <CardContent className="grid gap-4">{children}</CardContent>
        </Card>
      </div>
    </div>
  );
}

export function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function send(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.forgotPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell
      title="Forgot your password?"
      description="Enter the email you confirmed in Settings and we'll send you a link to choose a new one."
    >
      {sent ? (
        <>
          <p className="flex items-start gap-2 text-sm">
            <MailCheck className="mt-0.5 size-4 shrink-0 text-primary" />
            If that address belongs to an account, a reset link is on its way. It works for 1 hour.
          </p>
          <Button asChild variant="secondary">
            <Link to="/login">Back to log in</Link>
          </Button>
        </>
      ) : (
        <form onSubmit={send} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="email">Email</Label>
            <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
          </div>
          {error && <ErrorAlert>{error}</ErrorAlert>}
          <Button type="submit" size="lg" disabled={busy}>
            Send reset link
          </Button>
          <Button asChild variant="ghost">
            <Link to="/login">Back to log in</Link>
          </Button>
        </form>
      )}
    </Shell>
  );
}

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const token = useLinkToken();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const mismatch = confirm && password !== confirm;

  async function save(event) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await api.resetPassword(token, password);
      navigate("/login", { replace: true, state: { notice: "Password changed. Log in with your new password." } });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Shell title="Choose a new password" description="You'll be logged out everywhere, then you can log in with it.">
      {!token ? (
        <ErrorAlert>This link is missing its code. Open the link from the email again.</ErrorAlert>
      ) : (
        <form onSubmit={save} className="grid gap-4">
          <div className="grid gap-2">
            <Label htmlFor="new-password">New password</Label>
            <Input
              id="new-password"
              type="password"
              autoComplete="new-password"
              minLength={8}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-2">
            <Label htmlFor="confirm-password">Confirm new password</Label>
            <Input
              id="confirm-password"
              type="password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              aria-invalid={mismatch || undefined}
              required
            />
            {mismatch && <p className="text-xs text-destructive">Passwords don't match.</p>}
          </div>
          {error && <ErrorAlert>{error}</ErrorAlert>}
          <Button type="submit" size="lg" disabled={busy || mismatch || password.length < 8}>
            Save new password
          </Button>
        </form>
      )}
    </Shell>
  );
}

export function VerifyEmailPage() {
  const token = useLinkToken();
  const [state, setState] = useState({ status: "checking" });

  useEffect(() => {
    if (!token) {
      setState({ status: "error", message: "This link is missing its code. Open the link from the email again." });
      return;
    }
    api
      .verifyEmail(token)
      .then((result) => setState({ status: "done", email: result.email }))
      .catch((err) => setState({ status: "error", message: err.message }));
  }, [token]);

  return (
    <Shell title="Confirm your email">
      {state.status === "checking" && <p className="text-sm text-muted-foreground">Checking your link…</p>}
      {state.status === "done" && (
        <p className="flex items-start gap-2 text-sm">
          <MailCheck className="mt-0.5 size-4 shrink-0 text-primary" />
          {state.email} is confirmed. You can now use it to reset your password if you ever need to.
        </p>
      )}
      {state.status === "error" && <ErrorAlert>{state.message}</ErrorAlert>}
      <Button asChild variant="secondary">
        <Link to="/">Go to Replayd</Link>
      </Button>
    </Shell>
  );
}
