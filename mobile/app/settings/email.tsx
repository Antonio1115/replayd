import { useEffect, useState } from "react";
import { ActivityIndicator, Text, View } from "react-native";
import { Note, SettingsScreen, Success } from "@/components/SettingsKit";
import { BrandButton, ErrorText, Field, GhostButton } from "@/components/ui";
import { api, type EmailStatus } from "@/lib/api";
import { useColors } from "@/lib/theme";

/** Your email: used only to reset a forgotten password. Adding or changing it sends a verification link. */
export default function Email() {
  const c = useColors();
  const [status, setStatus] = useState<EmailStatus | null>(null);
  const [editing, setEditing] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    api
      .email()
      .then((s) => {
        setStatus(s);
        setEditing(!s.email);
      })
      .catch((err) => setError(err.message));
  }, []);

  const run = async (action: () => Promise<EmailStatus>, done: string) => {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      setStatus(await action());
      setMessage(done);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  const save = () =>
    run(async () => {
      const next = await api.setEmail(email.trim(), password);
      setEditing(false);
      setPassword("");
      return next;
    }, "Check your inbox for a link to verify it.");

  if (!status) {
    return <SettingsScreen title="Email">{error ? <ErrorText>{error}</ErrorText> : <ActivityIndicator color={c.primary} />}</SettingsScreen>;
  }

  return (
    <SettingsScreen title="Email">
      <Note>Your email is only used to reset your password if you forget it. Nobody else sees it.</Note>
      {!status.delivers && <Note>(This server isn't set up to send email yet, so verification links only appear in its log.)</Note>}

      {!!status.email && !editing && (
        <View style={{ gap: 6 }}>
          <Text style={{ color: c.foreground, fontSize: 17, fontWeight: "700" }}>{status.email}</Text>
          <Text style={{ color: status.verified ? "#12B76A" : c.danger, fontWeight: "600" }}>{status.verified ? "Verified" : "Not verified yet"}</Text>
        </View>
      )}

      {editing ? (
        <>
          <Field label="Email" value={email} onChangeText={setEmail} keyboardType="email-address" autoComplete="email" textContentType="emailAddress" placeholder="you@example.com" />
          <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" onSubmitEditing={save} />
          <BrandButton title={status.email ? "Change email" : "Add email"} onPress={save} busy={busy} disabled={!email.trim() || !password} />
          {!!status.email && <GhostButton title="Cancel" onPress={() => setEditing(false)} />}
        </>
      ) : (
        <>
          {!status.verified && <BrandButton title="Send the link again" onPress={() => run(api.resendEmail, "Sent. Check your inbox.")} busy={busy} />}
          <GhostButton
            title="Change email"
            onPress={() => {
              setEmail(status.email ?? "");
              setEditing(true);
              setMessage("");
            }}
          />
        </>
      )}

      {!!message && <Success>{message}</Success>}
      {!!error && <ErrorText>{error}</ErrorText>}
    </SettingsScreen>
  );
}
