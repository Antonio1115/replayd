import { useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import { Disc3 } from "lucide-react";
import { useAuth } from "@/auth.jsx";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";
import { ErrorAlert } from "@/components/PageStates.jsx";

export default function LoginPage() {
  const { login, loginTwoFactor, register } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [challenge, setChallenge] = useState(""); // set when the account needs a two-factor code
  const [code, setCode] = useState("");
  const [agreed, setAgreed] = useState(false); // 13+ and the Terms, needed to sign up

  async function run(action) {
    setError("");
    setBusy(true);
    try {
      const result = await action();
      if (result?.challenge) {
        setChallenge(result.challenge);
        return;
      }
      navigate(location.state?.from || "/", { replace: true });
    } catch (err) {
      setError(err.message);
      if (err.status === 401 && challenge && /expired/.test(err.message)) setChallenge("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative isolate grid min-h-[calc(100vh-2rem)] place-items-center">
      {/* Soft purple glow behind the form. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,var(--color-primary)_0%,transparent_60%)] opacity-20 dark:opacity-30"
      />
      <div className="grid w-full max-w-sm justify-items-center gap-6">
        <div className="grid justify-items-center gap-3 text-center">
          <div className="grid size-28 place-items-center rounded-full bg-brand text-primary-foreground shadow-xl shadow-primary/30 ring-8 ring-secondary">
            <Disc3 className="size-12 animate-[spin_8s_linear_infinite] motion-reduce:animate-none" />
          </div>
          <div className="grid gap-1">
            <span className="text-brand text-3xl font-black tracking-tight">Replayd</span>
            <span className="text-sm text-muted-foreground">Rate, review and share the music you love.</span>
          </div>
        </div>

        <Card className="w-full">
          <CardHeader>
            <CardTitle className="text-lg">Welcome</CardTitle>
            <CardDescription>Log in or create an account to rate and review music.</CardDescription>
          </CardHeader>
          <CardContent>
            {challenge ? (
              <form
                className="grid gap-4"
                onSubmit={(e) => {
                  e.preventDefault();
                  run(() => loginTwoFactor(challenge, code.trim()));
                }}
              >
                <div className="grid gap-2">
                  <Label htmlFor="code">Code from your authenticator app</Label>
                  <Input
                    id="code"
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    autoFocus
                    maxLength={20}
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    className="font-mono tracking-widest"
                    required
                  />
                  <p className="text-xs text-muted-foreground">Lost your phone? Enter one of your recovery codes instead.</p>
                </div>
                {error && <ErrorAlert>{error}</ErrorAlert>}
                <Button type="submit" size="lg" disabled={busy}>
                  Verify
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => {
                    setChallenge("");
                    setCode("");
                    setError("");
                  }}
                >
                  Back
                </Button>
              </form>
            ) : (
            <form
              className="grid gap-4"
              onSubmit={(e) => {
                e.preventDefault();
                run(() => login(username.trim(), password));
              }}
            >
              <div className="grid gap-2">
                <Label htmlFor="username">Username</Label>
                <Input
                  id="username"
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                  autoComplete="username"
                  required
                />
              </div>
              <div className="grid gap-2">
                <div className="flex items-baseline justify-between">
                  <Label htmlFor="password">Password</Label>
                  <Link to="/forgot-password" className="text-xs font-medium text-primary hover:underline">
                    Forgot password?
                  </Link>
                </div>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  autoComplete="current-password"
                  required
                />
              </div>
              {location.state?.notice && !error && (
                <p className="rounded-md bg-secondary px-3 py-2 text-sm text-secondary-foreground">{location.state.notice}</p>
              )}
              {error && <ErrorAlert>{error}</ErrorAlert>}
              <Button type="submit" size="lg" disabled={busy}>
                Log in
              </Button>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                <Separator className="flex-1" />
                new here?
                <Separator className="flex-1" />
              </div>
              <Button
                type="button"
                variant="secondary"
                size="lg"
                disabled={busy || !username || !password || !agreed}
                onClick={() =>
                  password.length < 8
                    ? setError("Passwords need at least 8 characters.")
                    : password.toLowerCase() === username.trim().toLowerCase()
                      ? setError("Your password can't be the same as your username.")
                      : run(() => register(username.trim(), password))
                }
              >
                Create Account
              </Button>
              <label className="flex items-start gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={agreed}
                  onChange={(e) => setAgreed(e.target.checked)}
                  aria-label="I'm 13 or older and agree to the Terms of Service and Privacy Policy"
                  className="mt-0.5 size-4 shrink-0 accent-primary"
                />
                <span>
                  I'm 13 or older and agree to the{" "}
                  <Link to="/terms" className="font-medium text-primary hover:underline">
                    Terms of Service
                  </Link>{" "}
                  and{" "}
                  <Link to="/privacy" className="font-medium text-primary hover:underline">
                    Privacy Policy
                  </Link>
                  . New passwords need at least 8 characters.
                </span>
              </label>
            </form>
            )}
          </CardContent>
        </Card>

        <Button asChild variant="link" size="sm" className="text-muted-foreground">
          <Link to="/">Continue browsing without an account</Link>
        </Button>
      </div>
    </div>
  );
}
