import * as Clipboard from "expo-clipboard";
import * as Linking from "expo-linking";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { Note, SettingsScreen, Success } from "@/components/SettingsKit";
import { BrandButton, Card, ErrorText, Field, GhostButton } from "@/components/ui";
import { api, type TwoFactorStatus } from "@/lib/api";
import { radius, useColors } from "@/lib/theme";

type Mode = "status" | "setup" | "codes" | "disable" | "regenerate";

/** Tap to copy `text`. Shows the text itself unless `hideText` (for long text already shown above). */
function CopyText({ text, label, hideText }: { text: string; label: string; hideText?: boolean }) {
  const c = useColors();
  const [copied, setCopied] = useState(false);
  return (
    <Pressable
      onPress={async () => {
        await Clipboard.setStringAsync(text);
        setCopied(true);
      }}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={{ backgroundColor: c.secondary, borderRadius: radius.md, padding: 14, gap: 4 }}
    >
      {!hideText && (
        <Text selectable style={{ color: c.foreground, fontFamily: "monospace", fontSize: 15, letterSpacing: 1 }}>
          {text}
        </Text>
      )}
      <Text style={{ color: c.primary, fontWeight: "700", fontSize: hideText ? 15 : 13, textAlign: hideText ? "center" : "left" }}>
        {copied ? "Copied" : hideText ? label : "Tap to copy"}
      </Text>
    </Pressable>
  );
}

/** Two-factor authentication: a 6-digit code from an authenticator app on top of the password. */
export default function TwoFactor() {
  const c = useColors();
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [mode, setMode] = useState<Mode>("status");
  const [setup, setSetup] = useState<{ secret: string; otpauth_uri: string } | null>(null);
  const [codes, setCodes] = useState<string[]>([]);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.twoFactor().then(setStatus).catch((err) => setError(err.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  const go = (next: Mode) => {
    setMode(next);
    setCode("");
    setPassword("");
    setError("");
  };

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const startSetup = () =>
    run(async () => {
      setSetup(await api.startTwoFactor());
      go("setup");
    });

  const enable = () =>
    run(async () => {
      setCodes((await api.enableTwoFactor(code.trim())).recovery_codes);
      go("codes");
      load();
    });

  const regenerate = () =>
    run(async () => {
      setCodes((await api.newRecoveryCodes(code.trim())).recovery_codes);
      go("codes");
      load();
    });

  const disable = () =>
    run(async () => {
      await api.disableTwoFactor(password, code.trim());
      go("status");
      load();
    });

  const codeField = (onSubmit: () => void, label = "6-digit code") => (
    <Field label={label} value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" maxLength={20} onSubmitEditing={onSubmit} />
  );

  if (!status) {
    return <SettingsScreen title="Two-factor">{error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={c.primary} />}</SettingsScreen>;
  }

  return (
    <SettingsScreen title="Two-factor">
      {mode === "status" && (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 10 }}>
            <View style={{ width: 10, height: 10, borderRadius: 5, backgroundColor: status.enabled ? "#12B76A" : c.muted }} />
            <Text style={{ color: c.foreground, fontSize: 18, fontWeight: "800" }}>{status.enabled ? "On" : "Off"}</Text>
          </View>
          {status.enabled ? (
            <>
              <Note>
                Logging in asks for a code from your authenticator app. You have {status.recovery_codes_left} unused recovery code
                {status.recovery_codes_left === 1 ? "" : "s"} for when you don't have your phone.
              </Note>
              <BrandButton title="Get new recovery codes" onPress={() => go("regenerate")} />
              <GhostButton title="Turn off two-factor" onPress={() => go("disable")} />
            </>
          ) : (
            <>
              <Note>
                Add a second step to logging in: a 6-digit code from an authenticator app (Google Authenticator, 1Password, Authy…), so
                your password alone isn't enough.
              </Note>
              <BrandButton title="Set up two-factor" onPress={startSetup} busy={busy} />
            </>
          )}
        </>
      )}

      {mode === "setup" && setup && (
        <>
          <Note>1. Add Replayd to your authenticator app. On this phone, tap the button; otherwise enter the key by hand.</Note>
          <BrandButton title="Open authenticator app" onPress={() => Linking.openURL(setup.otpauth_uri).catch(() => setError("No authenticator app found. Enter the key by hand."))} />
          <CopyText text={setup.secret} label="Copy setup key" />
          <Note>2. Enter the 6-digit code it shows.</Note>
          {codeField(enable)}
          <BrandButton title="Turn on" onPress={enable} busy={busy} disabled={code.trim().length < 6} />
          <GhostButton title="Cancel" onPress={() => go("status")} />
        </>
      )}

      {mode === "codes" && (
        <>
          <Success>Two-factor is on.</Success>
          <Note>
            Save these recovery codes somewhere safe, like a password manager. Each one works once if you lose your phone. They won't be
            shown again.
          </Note>
          <Card>
            <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
              {codes.map((r) => (
                <Text key={r} selectable style={{ color: c.foreground, fontFamily: "monospace", fontSize: 15, width: "46%" }}>
                  {r}
                </Text>
              ))}
            </View>
          </Card>
          <CopyText text={codes.join("\n")} label="Copy all codes" hideText />
          <BrandButton title="I saved them" onPress={() => go("status")} />
        </>
      )}

      {mode === "regenerate" && (
        <>
          <Note>Your old recovery codes stop working. Enter a code from your authenticator app to continue.</Note>
          {codeField(regenerate)}
          <BrandButton title="Get new codes" onPress={regenerate} busy={busy} disabled={code.trim().length < 6} />
          <GhostButton title="Cancel" onPress={() => go("status")} />
        </>
      )}

      {mode === "disable" && (
        <>
          <Note>To turn off two-factor, enter your password and a code from your authenticator app (or a recovery code).</Note>
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
          {codeField(disable, "Code or recovery code")}
          <BrandButton title="Turn off" onPress={disable} busy={busy} disabled={!password || code.trim().length < 6} />
          <GhostButton title="Cancel" onPress={() => go("status")} />
        </>
      )}

      {!!error && <ErrorText>{error}</ErrorText>}
    </SettingsScreen>
  );
}
