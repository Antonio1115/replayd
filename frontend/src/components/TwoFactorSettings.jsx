import { useEffect, useState } from "react";
import { Copy, Download, ShieldCheck } from "lucide-react";
import { api } from "@/api.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ErrorAlert } from "@/components/PageStates.jsx";

function CodeInput({ id, value, onChange, label = "6-digit code" }) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        inputMode="numeric"
        autoComplete="one-time-code"
        maxLength={20}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-40 font-mono tracking-widest"
        required
      />
    </div>
  );
}

/** Shows new recovery codes once, with copy and download. */
function RecoveryCodes({ codes, onDone }) {
  const text = codes.join("\n");
  const download = () => {
    const url = URL.createObjectURL(new Blob([`Replayd recovery codes\n\n${text}\n`], { type: "text/plain" }));
    Object.assign(document.createElement("a"), { href: url, download: "replayd-recovery-codes.txt" }).click();
    URL.revokeObjectURL(url);
  };
  return (
    <div className="grid gap-3">
      <p className="text-sm">
        <strong>Save these recovery codes.</strong> Each one logs you in once if you lose your phone. They won't be
        shown again.
      </p>
      <ul className="grid grid-cols-2 gap-x-6 gap-y-1 rounded-lg bg-secondary/60 p-3 font-mono text-sm sm:w-fit">
        {codes.map((code) => (
          <li key={code}>{code}</li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" onClick={() => navigator.clipboard?.writeText(text)}>
          <Copy data-icon="inline-start" /> Copy
        </Button>
        <Button variant="outline" size="sm" onClick={download}>
          <Download data-icon="inline-start" /> Download
        </Button>
        <Button size="sm" onClick={onDone}>
          I've saved them
        </Button>
      </div>
    </div>
  );
}

/** Settings card: turn two-factor login on (QR code + confirm a code) or off, and manage recovery codes. */
export default function TwoFactorSettings() {
  const [status, setStatus] = useState(null);
  const [setup, setSetup] = useState(null); // { secret, otpauth_uri, qr }
  const [codes, setCodes] = useState(null); // recovery codes to show once
  const [mode, setMode] = useState(""); // "", "disable", "regenerate"
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const refresh = () => api.twoFactor().then(setStatus).catch((err) => setError(err.message));
  useEffect(() => {
    refresh();
  }, []);

  async function run(action) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const begin = () =>
    run(async () => {
      const next = await api.twoFactorSetup();
      const { default: QRCode } = await import("qrcode"); // only downloaded when someone sets this up
      const qr = await QRCode.toDataURL(next.otpauth_uri, { margin: 1, width: 192 });
      setSetup({ ...next, qr });
      setCode("");
    });

  const confirm = (e) => {
    e.preventDefault();
    run(async () => {
      const { recovery_codes } = await api.twoFactorEnable(code);
      setSetup(null);
      setCodes(recovery_codes);
      setCode("");
      await refresh();
    });
  };

  const disable = (e) => {
    e.preventDefault();
    run(async () => {
      await api.twoFactorDisable(password, code);
      setMode("");
      setCode("");
      setPassword("");
      await refresh();
    });
  };

  const regenerate = (e) => {
    e.preventDefault();
    run(async () => {
      const { recovery_codes } = await api.twoFactorRecoveryCodes(code);
      setMode("");
      setCode("");
      setCodes(recovery_codes);
      await refresh();
    });
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          Two-factor login
          {status?.enabled && (
            <Badge variant="secondary">
              <ShieldCheck /> On
            </Badge>
          )}
        </CardTitle>
        <CardDescription>
          Log in with a code from an authenticator app (like Google Authenticator, 1Password or Authy) as well as
          your password, so a stolen password isn't enough.
        </CardDescription>
      </CardHeader>
      <CardContent className="grid gap-4">
        {codes ? (
          <RecoveryCodes codes={codes} onDone={() => setCodes(null)} />
        ) : setup ? (
          <form onSubmit={confirm} className="grid gap-4">
            <ol className="grid list-decimal gap-1 pl-5 text-sm">
              <li>Scan this QR code with your authenticator app.</li>
              <li>Enter the 6-digit code it shows.</li>
            </ol>
            <div className="flex flex-wrap items-center gap-4">
              <img src={setup.qr} alt="QR code for your authenticator app" className="size-48 rounded-lg bg-white p-2 ring-1 ring-foreground/10" />
              <p className="max-w-56 text-xs text-muted-foreground">
                Can't scan it? Enter this key instead:
                <code className="mt-1 block break-all rounded bg-secondary px-2 py-1 font-mono text-foreground">{setup.secret}</code>
              </p>
            </div>
            <CodeInput id="tfa-confirm" value={code} onChange={setCode} />
            <div className="flex gap-2">
              <Button type="submit" disabled={busy}>
                Turn on
              </Button>
              <Button type="button" variant="ghost" onClick={() => setSetup(null)}>
                Cancel
              </Button>
            </div>
          </form>
        ) : status?.enabled ? (
          mode ? (
            <form onSubmit={mode === "disable" ? disable : regenerate} className="grid gap-3 sm:max-w-sm">
              {mode === "disable" && (
                <div className="grid gap-1.5">
                  <Label htmlFor="tfa-password">Password</Label>
                  <Input
                    id="tfa-password"
                    type="password"
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                </div>
              )}
              <CodeInput id="tfa-code" value={code} onChange={setCode} label="Code from your app (or a recovery code)" />
              <div className="flex gap-2">
                <Button type="submit" variant={mode === "disable" ? "destructive" : "default"} disabled={busy}>
                  {mode === "disable" ? "Turn off" : "Get new codes"}
                </Button>
                <Button type="button" variant="ghost" onClick={() => setMode("")}>
                  Cancel
                </Button>
              </div>
            </form>
          ) : (
            <div className="flex flex-wrap items-center gap-2">
              <span className="mr-auto text-sm text-muted-foreground">
                {status.recovery_codes_left} recovery code{status.recovery_codes_left === 1 ? "" : "s"} left
              </span>
              <Button variant="outline" size="sm" onClick={() => setMode("regenerate")}>
                New recovery codes
              </Button>
              <Button variant="destructive" size="sm" onClick={() => setMode("disable")}>
                Turn off
              </Button>
            </div>
          )
        ) : (
          status && (
            <Button className="justify-self-start" onClick={begin} disabled={busy}>
              <ShieldCheck data-icon="inline-start" /> Set up two-factor login
            </Button>
          )
        )}
        {error && <ErrorAlert>{error}</ErrorAlert>}
      </CardContent>
    </Card>
  );
}
