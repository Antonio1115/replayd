import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import * as Linking from "expo-linking";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Avatar from "@/components/Avatar";
import { PLAYER_BAR_SPACE } from "@/components/PlayerBar";
import Segmented from "@/components/Segmented";
import { Stars } from "@/components/Stars";
import { ErrorText } from "@/components/ui";
import { api, type Activity, type Person } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { radius, useColors } from "@/lib/theme";

type Tab = "activity" | "friends" | "requests";

const VERB: Record<Activity["kind"], string> = {
  review: "reviewed",
  top4: "added to their Top 4",
  listen: "played",
  now_playing: "is listening to",
  scrobble: "listened to",
};

function ActivityRow({ a }: { a: Activity }) {
  const c = useColors();
  const open = () => (a.item_id ? router.push(`/item/${a.item_id}`) : a.url ? Linking.openURL(a.url) : undefined);
  return (
    <View style={{ flexDirection: "row", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.border }}>
      <Pressable onPress={() => router.push(`/u/${a.username}`)}>
        <Avatar name={a.username} url={a.avatar_url} size={36} />
      </Pressable>
      <View style={{ flex: 1, gap: 6 }}>
        <Text style={{ color: c.foreground }}>
          <Text style={{ fontWeight: "700" }} onPress={() => router.push(`/u/${a.username}`)}>{a.username}</Text>
          <Text style={{ color: c.muted }}> {VERB[a.kind]}{a.kind === "now_playing" ? " " : ""} · {timeAgo(a.created_at)}</Text>
        </Text>
        <Pressable onPress={open} style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
          {a.artwork_url ? <Image source={a.artwork_url} style={{ width: 48, height: 48, borderRadius: radius.sm }} /> : <View style={{ width: 48, height: 48, borderRadius: radius.sm, backgroundColor: c.secondary }} />}
          <View style={{ flex: 1 }}>
            <Text numberOfLines={1} style={{ color: c.foreground, fontWeight: "600" }}>{a.title}</Text>
            <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13 }}>{a.artist}</Text>
            {a.rating != null && <Stars value={a.rating} size={12} />}
          </View>
          {(a.kind === "now_playing" || a.kind === "scrobble") && <Ionicons name="radio-outline" size={16} color={c.muted} accessibilityLabel="From Last.fm" />}
        </Pressable>
        {!!a.body && <Text style={{ color: c.foreground, lineHeight: 20 }}>{a.body}</Text>}
      </View>
    </View>
  );
}

function PersonRow({ p, actions }: { p: Person; actions?: React.ReactNode }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
      <Pressable onPress={() => router.push(`/u/${p.username}`)} style={{ flexDirection: "row", alignItems: "center", gap: 12, flex: 1 }}>
        <Avatar name={p.username} url={p.avatar_url} size={44} />
        <View style={{ flex: 1 }}>
          <Text style={{ color: c.foreground, fontWeight: "700" }}>{p.display_name || p.username}</Text>
          <Text style={{ color: c.muted, fontSize: 13 }}>@{p.username}</Text>
        </View>
      </Pressable>
      {actions}
    </View>
  );
}

/** Friends: what your friends are rating and listening to, your friends, and friend requests. */
export default function FriendsScreen() {
  const c = useColors();
  const [tab, setTab] = useState<Tab>("activity");
  const [activity, setActivity] = useState<Activity[]>([]);
  const [friends, setFriends] = useState<Person[]>([]);
  const [requests, setRequests] = useState<{ incoming: Person[]; outgoing: Person[] }>({ incoming: [], outgoing: [] });
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);

  const load = useCallback(async () => {
    setError("");
    try {
      const [a, f, r] = await Promise.all([api.friendActivity(), api.friends(), api.friendRequests()]);
      setActivity(a);
      setFriends(f);
      setRequests(r);
    } catch (err: any) {
      setError(err.message);
    }
  }, []);

  useFocusEffect(useCallback(() => { load(); }, [load]));

  const respond = async (username: string, accept: boolean) => {
    try {
      await (accept ? api.acceptFriend(username) : api.removeFriend(username));
      await load();
    } catch (err: any) {
      setError(err.message);
    }
  };

  const button = (label: string, onPress: () => void, primary = false) => (
    <Pressable onPress={onPress} style={{ backgroundColor: primary ? c.primary : c.secondary, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7 }}>
      <Text style={{ color: primary ? c.primaryForeground : c.secondaryForeground, fontWeight: "700" }}>{label}</Text>
    </Pressable>
  );

  const header = (
    <View style={{ gap: 12, paddingBottom: 8 }}>
      <Text style={{ fontSize: 28, fontWeight: "900", color: c.foreground, letterSpacing: -0.6 }}>Friends</Text>
      <Segmented<Tab>
        value={tab}
        onChange={setTab}
        options={[
          { value: "activity", label: "Activity" },
          { value: "friends", label: `Friends${friends.length ? ` (${friends.length})` : ""}` },
          { value: "requests", label: `Requests${requests.incoming.length ? ` (${requests.incoming.length})` : ""}` },
        ]}
      />
      {!!error && <ErrorText>{error}</ErrorText>}
    </View>
  );

  const empty = (text: string) => <Text style={{ color: c.muted, paddingVertical: 24, textAlign: "center" }}>{text}</Text>;
  const refresh = <RefreshControl refreshing={refreshing} onRefresh={async () => { setRefreshing(true); await load(); setRefreshing(false); }} tintColor={c.primary} />;
  const container = { paddingHorizontal: 20, paddingBottom: PLAYER_BAR_SPACE + 20 };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ paddingHorizontal: 20, paddingTop: 20 }}>{header}</View>
      {tab === "activity" && (
        <FlatList data={activity} keyExtractor={(a) => `${a.kind}-${a.id}`} renderItem={({ item }) => <ActivityRow a={item} />} contentContainerStyle={container} refreshControl={refresh}
          ListEmptyComponent={empty("When your friends review, add to their Top 4 or play something, it shows up here.")} />
      )}
      {tab === "friends" && (
        <FlatList data={friends} keyExtractor={(p) => String(p.user_id)} renderItem={({ item }) => <PersonRow p={item} />} contentContainerStyle={container} refreshControl={refresh}
          ListEmptyComponent={empty("No friends yet. Find people in Search → People and tap Add Friend.")} />
      )}
      {tab === "requests" && (
        <FlatList
          data={[...requests.incoming.map((p) => ({ p, incoming: true })), ...requests.outgoing.map((p) => ({ p, incoming: false }))]}
          keyExtractor={({ p, incoming }) => `${incoming ? "in" : "out"}-${p.user_id}`}
          renderItem={({ item: { p, incoming } }) => (
            <PersonRow
              p={p}
              actions={
                <View style={{ flexDirection: "row", gap: 8 }}>
                  {incoming ? (
                    <>
                      {button("Accept", () => respond(p.username, true), true)}
                      {button("Decline", () => respond(p.username, false))}
                    </>
                  ) : (
                    button("Cancel", () => respond(p.username, false))
                  )}
                </View>
              }
            />
          )}
          contentContainerStyle={container}
          refreshControl={refresh}
          ListEmptyComponent={empty("No friend requests right now.")}
        />
      )}
    </SafeAreaView>
  );
}
