import { useState } from "react";
import { Note, SettingsScreen, Success } from "@/components/SettingsKit";
import { BrandButton, ErrorText, Field } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";

/** Change your password. Logs you out everywhere else; this phone stays logged in. */
export default function ChangePassword() {
  const { replaceSession } = useAuth();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const save = async () => {
    setError("");
    setDone(false);
    if (next.length < 8) return setError("Use at least 8 characters.");
    if (next !== again) return setError("The new passwords don't match.");
    setBusy(true);
    try {
      await replaceSession(await api.changePassword(current, next));
      setCurrent("");
      setNext("");
      setAgain("");
      setDone(true);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <SettingsScreen title="Change password">
      <Note>Changing your password logs you out on every other device. You stay logged in here.</Note>
      <Field label="Current password" value={current} onChangeText={setCurrent} secureTextEntry autoComplete="current-password" textContentType="password" />
      <Field label="New password" value={next} onChangeText={setNext} secureTextEntry autoComplete="new-password" textContentType="newPassword" placeholder="At least 8 characters" />
      <Field label="New password again" value={again} onChangeText={setAgain} secureTextEntry autoComplete="new-password" textContentType="newPassword" onSubmitEditing={save} />
      {!!error && <ErrorText>{error}</ErrorText>}
      {done && <Success>Password changed. Other devices have been logged out.</Success>}
      <BrandButton title="Change password" onPress={save} busy={busy} disabled={!current || !next || !again} />
    </SettingsScreen>
  );
}
