import { router } from "expo-router";
import { useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { confirm, Note, SettingsScreen } from "@/components/SettingsKit";
import { ErrorText, Field, GhostButton } from "@/components/ui";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { radius, useColors } from "@/lib/theme";

/** Permanently delete your account and everything in it. Needs your password again. */
export default function DeleteAccount() {
  const c = useColors();
  const { user, forget } = useAuth();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const remove = () =>
    confirm("Delete your account?", "This can't be undone.", "Delete forever", async () => {
      setBusy(true);
      setError("");
      try {
        await api.deleteAccount(password);
        await forget(); // back to the login screen
      } catch (err: any) {
        setError(err.message);
        setBusy(false);
      }
    });

  return (
    <SettingsScreen title="Delete account">
      <Text style={{ color: c.foreground, fontSize: 20, fontWeight: "800" }}>Delete @{user?.username}?</Text>
      <Note>
        This permanently deletes your account: your reviews, ratings, Top 4, likes, friends, followers, Listen Later list and profile
        picture. It can't be undone. If you want a copy first, use Download your data in Settings.
      </Note>
      <Field label="Password" value={password} onChangeText={setPassword} secureTextEntry autoComplete="current-password" />
      {!!error && <ErrorText>{error}</ErrorText>}
      <Pressable
        onPress={remove}
        disabled={!password || busy}
        accessibilityRole="button"
        style={({ pressed }) => ({ opacity: !password ? 0.5 : pressed ? 0.85 : 1 })}
      >
        <View style={{ height: 48, borderRadius: radius.pill, backgroundColor: c.danger, alignItems: "center", justifyContent: "center" }}>
          {busy ? <ActivityIndicator color="#fff" /> : <Text style={{ color: "#fff", fontSize: 16, fontWeight: "700" }}>Delete my account</Text>}
        </View>
      </Pressable>
      <GhostButton title="Keep my account" onPress={() => (router.canGoBack() ? router.back() : router.replace("/settings"))} />
    </SettingsScreen>
  );
}
