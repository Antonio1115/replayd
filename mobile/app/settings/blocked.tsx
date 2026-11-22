import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, Text, View } from "react-native";
import Avatar from "@/components/Avatar";
import { Note, Section, SettingsScreen } from "@/components/SettingsKit";
import { ErrorText } from "@/components/ui";
import { api, type BlockedAccount } from "@/lib/api";
import { radius, useColors } from "@/lib/theme";

/** Accounts you've blocked, with Unblock. */
export default function Blocked() {
  const c = useColors();
  const [blocked, setBlocked] = useState<BlockedAccount[] | null>(null);
  const [error, setError] = useState("");

  const load = useCallback(() => api.blocked().then(setBlocked).catch((err) => setError(err.message)), []);
  useEffect(() => {
    load();
  }, [load]);

  const unblock = async (username: string) => {
    try {
      await api.unblock(username);
      load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  return (
    <SettingsScreen title="Blocked accounts">
      <Note>Blocked accounts can't see your profile or reviews or follow you, and you won't see theirs. They aren't told.</Note>
      {!!error && <ErrorText>{error}</ErrorText>}
      {!blocked ? (
        !error && <ActivityIndicator color={c.primary} />
      ) : blocked.length === 0 ? (
        <Text style={{ color: c.muted, textAlign: "center", paddingVertical: 24 }}>You haven't blocked anyone.</Text>
      ) : (
        <Section>
          {blocked.map((b, i) => (
            <View
              key={b.user_id}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, padding: 14, borderBottomWidth: i === blocked.length - 1 ? 0 : 1, borderBottomColor: c.border }}
            >
              <Avatar name={b.username} url={b.avatar_url} size={40} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.foreground, fontWeight: "700" }}>{b.display_name || b.username}</Text>
                <Text style={{ color: c.muted, fontSize: 13 }}>@{b.username}</Text>
              </View>
              <Pressable
                onPress={() => unblock(b.username)}
                accessibilityRole="button"
                accessibilityLabel={`Unblock ${b.username}`}
                style={{ backgroundColor: c.secondary, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7 }}
              >
                <Text style={{ color: c.secondaryForeground, fontWeight: "700" }}>Unblock</Text>
              </Pressable>
            </View>
          ))}
        </Section>
      )}
    </SettingsScreen>
  );
}
