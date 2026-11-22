import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import { confirm, Note, Section, SettingsScreen } from "@/components/SettingsKit";
import { ErrorText } from "@/components/ui";
import { api, type LoginSession } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { useColors } from "@/lib/theme";

/** Every device logged in to your account, with a button to log each one out. */
export default function Sessions() {
  const c = useColors();
  const [sessions, setSessions] = useState<LoginSession[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => api.sessions().then(setSessions).catch((err) => setError(err.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  const end = (s: LoginSession) =>
    confirm("Log out this device?", s.device, "Log out", async () => {
      try {
        await api.endSession(s.id);
        load();
      } catch (err: any) {
        setError(err.message);
      }
    });

  return (
    <SettingsScreen title="Where you're logged in">
      <Note>If you see a device you don't recognize, log it out and change your password.</Note>
      {!!error && <ErrorText>{error}</ErrorText>}
      {!sessions ? (
        !error && <ActivityIndicator color={c.primary} />
      ) : (
        <Section>
          {sessions.map((s, i) => (
            <View
              key={s.id}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 16, borderBottomWidth: i === sessions.length - 1 ? 0 : 1, borderBottomColor: c.border }}
            >
              <Ionicons name={/browser|chrome|safari|firefox|edge|windows|mac/i.test(s.device) ? "desktop-outline" : "phone-portrait-outline"} size={22} color={c.primary} />
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={{ color: c.foreground, fontWeight: "700" }}>{s.device}</Text>
                <Text style={{ color: s.current ? "#12B76A" : c.muted, fontSize: 13 }}>
                  {s.current ? "This device" : `Active ${timeAgo(s.last_seen_at)}`} · logged in {timeAgo(s.created_at)}
                </Text>
              </View>
              {!s.current && (
                <Pressable onPress={() => end(s)} hitSlop={8} accessibilityRole="button" accessibilityLabel={`Log out ${s.device}`}>
                  <Text style={{ color: c.danger, fontWeight: "700" }}>Log out</Text>
                </Pressable>
              )}
            </View>
          ))}
        </Section>
      )}
    </SettingsScreen>
  );
}
