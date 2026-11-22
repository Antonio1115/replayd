import * as Linking from "expo-linking";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { Platform, Share, Text } from "react-native";
import { confirm, Row, Section, SettingsScreen, ToggleRow } from "@/components/SettingsKit";
import { ErrorText } from "@/components/ui";
import { api, API_URL, type EmailStatus, type Privacy, type TwoFactorStatus } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { useColors } from "@/lib/theme";

const PRIVACY: { key: keyof Privacy; label: string; detail: string }[] = [
  { key: "private_profile", label: "Private profile", detail: "Only friends see your reviews, Top 4, bio and followers. Your ratings still count, anonymously, toward averages." },
  { key: "share_listening", label: "Share what I play", detail: "Friends see previews you play. When off, Replayd doesn't record them at all." },
  { key: "discoverable", label: "Show me in people search", detail: "When off, people can still reach your profile from a link or your reviews." },
];

/** Settings: profile, privacy, security and your account, like the website's Settings page. */
export default function SettingsHome() {
  const c = useColors();
  const { user, logout } = useAuth();
  const [privacy, setPrivacy] = useState<Privacy | null>(null);
  const [twoFactor, setTwoFactor] = useState<TwoFactorStatus | null>(null);
  const [email, setEmail] = useState<EmailStatus | null>(null);
  const [error, setError] = useState("");

  useFocusEffect(
    useCallback(() => {
      setError("");
      Promise.all([api.privacy(), api.twoFactor(), api.email()])
        .then(([p, t, e]) => {
          setPrivacy(p);
          setTwoFactor(t);
          setEmail(e);
        })
        .catch((err) => setError(err.message));
    }, []),
  );

  const toggle = async (key: keyof Privacy, value: boolean) => {
    if (!privacy) return;
    const next = { ...privacy, [key]: value };
    setPrivacy(next); // flip right away; put it back if saving fails
    setError("");
    try {
      setPrivacy(await api.setPrivacy(next));
    } catch (err: any) {
      setPrivacy(privacy);
      setError(err.message);
    }
  };

  const download = async () => {
    try {
      const json = JSON.stringify(await api.exportData(), null, 2);
      if (Platform.OS === "web") {
        const link = document.createElement("a");
        link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
        link.download = `replayd-${user?.username}.json`;
        link.click();
      } else {
        await Share.share({ title: "My Replayd data", message: json });
      }
    } catch (err: any) {
      setError(err.message);
    }
  };

  const emailValue = email ? (email.email ? (email.verified ? email.email : "Not verified") : "Add") : undefined;

  return (
    <SettingsScreen title="Settings">
      {!!error && <ErrorText>{error}</ErrorText>}

      <Section title="Profile">
        <Row icon="person-circle-outline" label="Edit profile" value="Name, bio" onPress={() => router.push("/settings/profile")} />
        <Row icon="bookmark-outline" label="Listen Later" onPress={() => router.push("/listen-later")} last />
      </Section>

      <Section title="Privacy" footer="Changes save right away.">
        {PRIVACY.map((p) => (
          <ToggleRow key={p.key} label={p.label} detail={p.detail} value={!!privacy?.[p.key]} disabled={!privacy} onChange={(v) => toggle(p.key, v)} />
        ))}
        <Row icon="hand-left-outline" label="Blocked accounts" onPress={() => router.push("/settings/blocked")} last />
      </Section>

      <Section title="Security">
        <Row icon="key-outline" label="Change password" onPress={() => router.push("/settings/password")} />
        <Row
          icon="shield-checkmark-outline"
          label="Two-factor authentication"
          value={twoFactor ? (twoFactor.enabled ? "On" : "Off") : undefined}
          onPress={() => router.push("/settings/two-factor")}
        />
        <Row icon="mail-outline" label="Email" value={emailValue} onPress={() => router.push("/settings/email")} />
        <Row icon="phone-portrait-outline" label="Where you're logged in" onPress={() => router.push("/settings/sessions")} last />
      </Section>

      <Section title="Your data">
        <Row icon="download-outline" label="Download your data" onPress={download} />
        <Row icon="trash-outline" label="Delete account" onPress={() => router.push("/settings/delete")} danger last />
      </Section>

      <Section title="About">
        <Row icon="document-text-outline" label="Terms of Service" onPress={() => Linking.openURL(`${API_URL}/terms`)} />
        <Row icon="lock-closed-outline" label="Privacy Policy" onPress={() => Linking.openURL(`${API_URL}/privacy`)} last />
      </Section>

      <Section>
        <Row icon="log-out-outline" label="Log out" onPress={() => confirm("Log out?", `You're logged in as @${user?.username}.`, "Log out", logout)} danger last />
      </Section>

      <Text style={{ color: c.muted, textAlign: "center", fontSize: 13 }}>Logged in as @{user?.username}</Text>
    </SettingsScreen>
  );
}
