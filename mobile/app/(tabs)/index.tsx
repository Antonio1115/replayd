import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { FlatList, Pressable, RefreshControl, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { PLAYER_BAR_SPACE } from "@/components/PlayerBar";
import Shelf from "@/components/Shelf";
import { ErrorText } from "@/components/ui";
import { api, type Shelf as ShelfData } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { radius, useColors } from "@/lib/theme";

const FILTERS = [
  { value: "all", label: "All" },
  { value: "album", label: "Albums" },
  { value: "song", label: "Songs" },
];

function greeting() {
  const hour = new Date().getHours();
  return hour < 5 ? "Good evening" : hour < 12 ? "Good morning" : hour < 18 ? "Good afternoon" : "Good evening";
}

/** Home: the same shelves as the website (trending, top rated, genres, classics), pulled to refresh. */
export default function HomeScreen() {
  const c = useColors();
  const { user } = useAuth();
  const [filter, setFilter] = useState("all");
  const [shelves, setShelves] = useState<ShelfData[] | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [unread, setUnread] = useState(0);

  // The bell's count: checked whenever Home comes back into view.
  useFocusEffect(useCallback(() => { api.unreadNotifications().then((r) => setUnread(r.count)).catch(() => {}); }, []));

  const load = useCallback(async () => {
    setError("");
    try {
      setShelves((await api.home(filter)).sections);
    } catch (err: any) {
      setError(err.message);
    }
  }, [filter]);

  useEffect(() => {
    setShelves(null);
    load();
  }, [load]);

  const refresh = async () => {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  };

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: c.background }}>
      <FlatList
        data={shelves ?? []}
        keyExtractor={(shelf) => shelf.id}
        renderItem={({ item }) => <Shelf shelf={item} />}
        contentContainerStyle={{ paddingTop: 16, paddingBottom: PLAYER_BAR_SPACE + 16, gap: 28 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={refresh} tintColor={c.primary} />}
        ListHeaderComponent={
          <View style={{ paddingHorizontal: 20, gap: 14 }}>
            <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 12 }}>
              <Text style={{ flex: 1, fontSize: 28, fontWeight: "900", color: c.foreground, letterSpacing: -0.6 }}>
                {greeting()}
                {user && <Text style={{ color: c.primary }}>, {user.username}</Text>}
              </Text>
              <Pressable onPress={() => router.push("/notifications")} hitSlop={10} accessibilityLabel={unread ? `Notifications, ${unread} unread` : "Notifications"} style={{ paddingTop: 6 }}>
                <Ionicons name="notifications-outline" size={26} color={c.foreground} />
                {unread > 0 && (
                  <View style={{ position: "absolute", top: 2, right: -6, minWidth: 18, height: 18, borderRadius: 9, backgroundColor: c.brand2, alignItems: "center", justifyContent: "center", paddingHorizontal: 4 }}>
                    <Text style={{ color: "#fff", fontSize: 11, fontWeight: "800" }}>{unread > 9 ? "9+" : unread}</Text>
                  </View>
                )}
              </Pressable>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="radiogroup">
              {FILTERS.map((f) => {
                const active = f.value === filter;
                return (
                  <Pressable
                    key={f.value}
                    onPress={() => setFilter(f.value)}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: active }}
                    style={{ backgroundColor: active ? c.primary : c.secondary, borderRadius: radius.pill, paddingHorizontal: 16, paddingVertical: 8 }}
                  >
                    <Text style={{ color: active ? c.primaryForeground : c.secondaryForeground, fontWeight: "600" }}>{f.label}</Text>
                  </Pressable>
                );
              })}
            </View>
            {!!error && <ErrorText>{error}</ErrorText>}
            {!shelves && !error && <Text style={{ color: c.muted }}>Loading…</Text>}
          </View>
        }
      />
    </SafeAreaView>
  );
}
