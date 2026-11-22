import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { ActivityIndicator, Alert, Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from "react-native";
import Avatar from "@/components/Avatar";
import { PLAYER_BAR_SPACE } from "@/components/PlayerBar";
import ReportSheet from "@/components/ReportSheet";
import ReviewCard from "@/components/ReviewCard";
import { ErrorText } from "@/components/ui";
import { api, type Profile, type Review } from "@/lib/api";
import { radius, useColors } from "@/lib/theme";

const FRIEND_LABEL = { none: "Add Friend", outgoing: "Request Sent", incoming: "Accept Request", friends: "Friends" } as const;

function Stat({ value, label }: { value: number; label: string }) {
  const c = useColors();
  return (
    <View style={[styles.stat, { backgroundColor: c.secondary }]}>
      <Text style={{ color: c.foreground, fontSize: 18, fontWeight: "800" }}>{value}</Text>
      <Text style={{ color: c.muted, fontSize: 11 }}>{label}</Text>
    </View>
  );
}

/** A profile: picture, name, bio, counts, follow / friend buttons, Top 4 and reviews. Used for your own
 * Profile tab and for other people's pages. */
export default function ProfileView({ username, header }: { username: string; header?: ReactNode }) {
  const c = useColors();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [menu, setMenu] = useState(false);
  const [reporting, setReporting] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const p = await api.profile(username);
      setProfile(p);
      setReviews(p.can_view ? await api.userReviews(username) : []);
    } catch (err: any) {
      setError(err.message);
    }
  }, [username]);

  useEffect(() => {
    load();
  }, [load]);

  async function act(action: () => Promise<unknown>) {
    setBusy(true);
    try {
      await action();
      await load();
    } catch (err: any) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function confirmBlock() {
    const message = `Block ${username}? You won't see each other's profiles, reviews or activity, and you'll stop following and being friends. They won't be told.`;
    const go = () => act(() => api.block(username));
    if (Platform.OS === "web") {
      if (globalThis.confirm?.(message)) go();
    } else {
      Alert.alert(`Block ${username}?`, message.slice(message.indexOf("?") + 2), [
        { text: "Cancel", style: "cancel" },
        { text: "Block", style: "destructive", onPress: go },
      ]);
    }
  }

  if (error && !profile) return <View style={{ padding: 20 }}><ErrorText>{error}</ErrorText></View>;
  if (!profile) return <ActivityIndicator color={c.primary} style={{ marginTop: 40 }} />;

  return (
    <ScrollView
      style={{ backgroundColor: c.background }}
      contentContainerStyle={{ padding: 20, gap: 18, paddingBottom: PLAYER_BAR_SPACE + 40 }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={c.primary} />}
    >
      {header}
      <View style={{ flexDirection: "row", alignItems: "center", gap: 16 }}>
        <Avatar name={profile.username} url={profile.avatar_url} size={76} />
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={{ color: c.foreground, fontSize: 22, fontWeight: "900" }}>{profile.display_name || profile.username}</Text>
          <Text style={{ color: c.muted }}>@{profile.username}</Text>
        </View>
        {!profile.is_me && (
          <Pressable onPress={() => setMenu((m) => !m)} hitSlop={10} accessibilityLabel="More options">
            <Ionicons name="ellipsis-horizontal" size={22} color={c.muted} />
          </Pressable>
        )}
      </View>
      {menu && !profile.is_me && (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable onPress={() => { setMenu(false); setReporting(true); }} style={[styles.button, { backgroundColor: c.secondary }]}>
            <Ionicons name="flag-outline" size={16} color={c.secondaryForeground} />
            <Text style={{ color: c.secondaryForeground, fontWeight: "700" }}>Report</Text>
          </Pressable>
          <Pressable
            onPress={() => { setMenu(false); profile.blocked ? act(() => api.unblock(username)) : confirmBlock(); }}
            style={[styles.button, { backgroundColor: c.secondary }]}
          >
            <Ionicons name="ban" size={16} color={c.danger} />
            <Text style={{ color: c.danger, fontWeight: "700" }}>{profile.blocked ? "Unblock" : "Block"}</Text>
          </Pressable>
        </View>
      )}
      {!profile.is_me && <ReportSheet target={{ target_type: "user", username }} what="account" visible={reporting} onClose={() => setReporting(false)} />}
      {!!profile.bio && <Text style={{ color: c.foreground, lineHeight: 20 }}>{profile.bio}</Text>}
      <View style={{ flexDirection: "row", gap: 8 }}>
        <Stat value={profile.friends_count} label="Friends" />
        <Stat value={profile.followers_count} label="Followers" />
        <Stat value={profile.following_count} label="Following" />
        <Stat value={profile.review_count} label="Reviews" />
      </View>

      {!profile.is_me && !profile.blocked && (
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Pressable
            disabled={busy || profile.friendship === "outgoing"}
            onPress={() => act(() => (profile.friendship === "friends" ? api.removeFriend(username) : api.addFriend(username)))}
            style={[styles.button, { backgroundColor: profile.friendship === "friends" ? c.secondary : c.primary }]}
          >
            <Ionicons name={profile.friendship === "friends" ? "people" : "person-add"} size={16} color={profile.friendship === "friends" ? c.secondaryForeground : c.primaryForeground} />
            <Text style={{ color: profile.friendship === "friends" ? c.secondaryForeground : c.primaryForeground, fontWeight: "700" }}>{FRIEND_LABEL[profile.friendship]}</Text>
          </Pressable>
          <Pressable
            disabled={busy}
            onPress={() => act(() => (profile.is_following ? api.unfollow(username) : api.follow(username)))}
            style={[styles.button, { backgroundColor: c.secondary }]}
          >
            <Text style={{ color: c.secondaryForeground, fontWeight: "700" }}>{profile.is_following ? "Following" : "Follow"}</Text>
          </Pressable>
        </View>
      )}
      {profile.is_me && (
        <Pressable onPress={() => router.push("/listen-later")} style={[styles.button, { backgroundColor: c.secondary, flex: 0 }]}>
          <Ionicons name="bookmark-outline" size={16} color={c.secondaryForeground} />
          <Text style={{ color: c.secondaryForeground, fontWeight: "700" }}>Listen Later</Text>
        </Pressable>
      )}
      {!!error && <ErrorText>{error}</ErrorText>}

      {!profile.can_view ? (
        <View style={{ alignItems: "center", gap: 8, paddingVertical: 30 }}>
          <Ionicons name={profile.blocked ? "ban" : "lock-closed"} size={32} color={c.primary} />
          <Text style={{ color: c.foreground, fontWeight: "800", fontSize: 16 }}>{profile.blocked ? "You blocked this account" : "This profile is private"}</Text>
          <Text style={{ color: c.muted, textAlign: "center" }}>{profile.blocked ? "Unblock them from the … menu above to see their profile." : "Add them as a friend to see their reviews and Top 4."}</Text>
        </View>
      ) : (
        <>
          <Text style={{ color: c.foreground, fontSize: 18, fontWeight: "800" }}>{profile.is_me ? "My" : "Their"} Top 4</Text>
          <View style={{ flexDirection: "row", gap: 8 }}>
            {[0, 1, 2, 3].map((i) => {
              const album = profile.favorite_albums[i];
              // Each slot is a square that takes a quarter of the row; the artwork fills it.
              return album ? (
                <Pressable key={album.item_id} style={[styles.top4, { backgroundColor: c.secondary }]} onPress={() => router.push(`/item/${album.item_id}`)} accessibilityLabel={album.title}>
                  {!!album.artwork_url && <Image source={album.artwork_url} style={StyleSheet.absoluteFill} contentFit="cover" />}
                </Pressable>
              ) : (
                <View key={i} style={[styles.top4, { borderWidth: 1, borderStyle: "dashed", borderColor: c.border }]} />
              );
            })}
          </View>
          <Text style={{ color: c.foreground, fontSize: 18, fontWeight: "800" }}>{profile.is_me ? "My" : "Their"} Reviews</Text>
          {reviews.length === 0 && <Text style={{ color: c.muted }}>No reviews yet.</Text>}
          {reviews.map((r) => (
            <ReviewCard key={r.id} review={r} onDeleted={profile.is_me ? (id) => setReviews((list) => list.filter((x) => x.id !== id)) : undefined} />
          ))}
        </>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  stat: { flex: 1, alignItems: "center", paddingVertical: 10, borderRadius: radius.md },
  button: { flex: 1, height: 42, borderRadius: radius.pill, flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "center" },
  top4: { flex: 1, aspectRatio: 1, borderRadius: radius.sm, overflow: "hidden" },
});
