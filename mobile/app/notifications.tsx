import { Ionicons } from "@expo/vector-icons";
import { router, Stack } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import Avatar from "@/components/Avatar";
import { ErrorText } from "@/components/ui";
import { api, type AppNotification } from "@/lib/api";
import { timeAgo } from "@/lib/format";
import { useColors } from "@/lib/theme";

const TEXT: Record<AppNotification["kind"], (n: AppNotification) => string> = {
  follow: () => "started following you",
  friend_request: () => "sent you a friend request",
  friend_accept: () => "accepted your friend request",
  like: (n) => (n.review?.title ? `liked your review of ${n.review.title}` : "liked your review"),
};
const ICON: Record<AppNotification["kind"], keyof typeof Ionicons.glyphMap> = {
  follow: "person-add",
  friend_request: "people",
  friend_accept: "checkmark-circle",
  like: "heart",
};

/** Follows, friend requests and likes. Opening this screen marks them read. */
export default function NotificationsScreen() {
  const c = useColors();
  const [items, setItems] = useState<AppNotification[] | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .notifications()
      .then((list) => {
        setItems(list);
        if (list.some((n) => !n.read)) api.markNotificationsRead().catch(() => {});
      })
      .catch((err) => setError(err.message));
  }, []);

  const open = (n: AppNotification) =>
    n.kind === "like" && n.review ? router.push(`/item/${n.review.item_id}`) : n.kind === "friend_request" ? router.push("/friends") : router.push(`/u/${n.actor.username}`);

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Notifications", headerStyle: { backgroundColor: c.background }, headerTintColor: c.primary, headerTitleStyle: { color: c.foreground }, headerShadowVisible: false }} />
      <FlatList
        style={{ backgroundColor: c.background }}
        contentContainerStyle={{ padding: 20, paddingBottom: 120 }}
        data={items ?? []}
        keyExtractor={(n) => String(n.id)}
        ListHeaderComponent={error ? <ErrorText>{error}</ErrorText> : undefined}
        ListEmptyComponent={items ? <Text style={{ color: c.muted, textAlign: "center", paddingVertical: 30 }}>Nothing yet. Follows, friend requests and likes show up here.</Text> : undefined}
        renderItem={({ item: n }) => (
          <Pressable onPress={() => open(n)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: c.border }}>
            <View>
              <Avatar name={n.actor.username} url={n.actor.avatar_url} size={40} />
              <View style={{ position: "absolute", right: -4, bottom: -4, width: 20, height: 20, borderRadius: 10, backgroundColor: c.primary, alignItems: "center", justifyContent: "center", borderWidth: 2, borderColor: c.background }}>
                <Ionicons name={ICON[n.kind]} size={10} color={c.primaryForeground} />
              </View>
            </View>
            <Text style={{ flex: 1, color: c.foreground, lineHeight: 20 }}>
              <Text style={{ fontWeight: "700" }}>{n.actor.display_name || n.actor.username}</Text> {TEXT[n.kind](n)}
              <Text style={{ color: c.muted }}>  {timeAgo(n.created_at)}</Text>
            </Text>
            {!n.read && <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: c.brand2 }} accessibilityLabel="New" />}
          </Pressable>
        )}
      />
    </>
  );
}
