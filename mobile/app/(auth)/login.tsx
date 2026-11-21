import { Ionicons } from "@expo/vector-icons";
import { LinearGradient } from "expo-linear-gradient";
import * as Linking from "expo-linking";
import { useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { BrandButton, Card, ErrorText, Field, GhostButton } from "@/components/ui";
import { API_URL } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useColors } from "@/lib/theme";

type Mode = "login" | "signup" | "code";

/** Log in, sign up, and the two-factor code step, all on one screen. */
export default function LoginScreen() {
  const c = useColors();
  const { login, loginTwoFactor, register } = useAuth();
  const [mode, setMode] = useState<Mode>("login");
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [agreed, setAgreed] = useState(false);
  const [challenge, setChallenge] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const submit = () =>
    run(async () => {
      if (mode === "code") return loginTwoFactor(challenge, code.trim());
      if (mode === "signup") {
        if (password.length < 8) throw new Error("Passwords need at least 8 characters.");
        if (password.toLowerCase() === username.trim().toLowerCase()) throw new Error("Your password can't be the same as your username.");
        return register(username.trim(), password);
      }
      const result = await login(username.trim(), password);
      if ("challenge" in result) {
        setChallenge(result.challenge);
        setMode("code");
      }
    });

  const switchTo = (next: Mode) => {
    setMode(next);
    setError("");
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.background }}>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: 24, gap: 28 }} keyboardShouldPersistTaps="handled">
          <View style={{ alignItems: "center", gap: 12 }}>
            <LinearGradient colors={[c.primary, c.brand2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ width: 88, height: 88, borderRadius: 44, alignItems: "center", justifyContent: "center" }}>
              <Ionicons name="disc" size={44} color={c.primaryForeground} />
            </LinearGradient>
            <Text style={{ fontSize: 32, fontWeight: "900", color: c.primary, letterSpacing: -0.5 }}>Replayd</Text>
            <Text style={{ color: c.muted, fontSize: 15 }}>Rate, review and share the music you love.</Text>
          </View>

          <Card>
            <Text style={{ fontSize: 20, fontWeight: "800", color: c.foreground }}>
              {mode === "code" ? "Enter your code" : mode === "signup" ? "Create your account" : "Welcome back"}
            </Text>
            {mode === "code" ? (
              <>
                <Field label="Code from your authenticator app" value={code} onChangeText={setCode} keyboardType="number-pad" autoComplete="one-time-code" textContentType="oneTimeCode" autoFocus />
                <Text style={{ color: c.muted, fontSize: 13 }}>Lost your phone? Enter one of your recovery codes instead.</Text>
              </>
            ) : (
              <>
                <Field label="Username" value={username} onChangeText={setUsername} autoComplete="username" textContentType="username" />
                <Field
                  label="Password"
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  autoComplete={mode === "signup" ? "new-password" : "current-password"}
                  textContentType={mode === "signup" ? "newPassword" : "password"}
                  onSubmitEditing={submit}
                />
              </>
            )}
            {mode === "signup" && (
              <Pressable onPress={() => setAgreed((v) => !v)} accessibilityRole="checkbox" accessibilityState={{ checked: agreed }} style={{ flexDirection: "row", gap: 10, alignItems: "flex-start" }}>
                <Ionicons name={agreed ? "checkbox" : "square-outline"} size={22} color={agreed ? c.primary : c.muted} />
                <Text style={{ flex: 1, color: c.muted, fontSize: 13, lineHeight: 19 }}>
                  I'm 13 or older and agree to the{" "}
                  <Text style={{ color: c.primary, fontWeight: "600" }} onPress={() => Linking.openURL(`${API_URL}/terms`)}>Terms of Service</Text> and{" "}
                  <Text style={{ color: c.primary, fontWeight: "600" }} onPress={() => Linking.openURL(`${API_URL}/privacy`)}>Privacy Policy</Text>.
                </Text>
              </Pressable>
            )}
            {!!error && <ErrorText>{error}</ErrorText>}
            <BrandButton
              title={mode === "code" ? "Verify" : mode === "signup" ? "Create account" : "Log in"}
              onPress={submit}
              busy={busy}
              disabled={mode === "code" ? !code : !username || !password || (mode === "signup" && !agreed)}
            />
            {mode === "login" && <GhostButton title="New here? Create an account" onPress={() => switchTo("signup")} />}
            {mode === "signup" && <GhostButton title="Have an account? Log in" onPress={() => switchTo("login")} />}
            {mode === "code" && <GhostButton title="Back" onPress={() => switchTo("login")} />}
            {mode === "login" && (
              <GhostButton title="Forgot password?" onPress={() => Linking.openURL(`${API_URL}/forgot-password`)} />
            )}
          </Card>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
