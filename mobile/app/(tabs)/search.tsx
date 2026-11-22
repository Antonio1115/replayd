import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useEffect, useState } from "react";
import { FlatList, Pressable, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Avatar from "@/components/Avatar";
import { PLAYER_BAR_SPACE } from "@/components/PlayerBar";
import { Stars } from "@/components/Stars";
import { ErrorText } from "@/components/ui";
import { api, type Item, type PersonResult } from "@/lib/api";
import { radius, useColors } from "@/lib/theme";

type Kind = "all" | "album" | "song" | "people";
const KINDS: { value: Kind; label: string }[] = [
  { value: "all", label: "All" },
  { value: "album", label: "Albums" },
  { value: "song", label: "Songs" },
  { value: "people", label: "People" },
];

/** Search music (from Apple Music) or people on Replayd. Searches after you stop typing for a moment. */
export default function SearchScreen() {
  const c = useColors();
  const [term, setTerm] = useState("");
  const [kind, setKind] = useState<Kind>("all");
  const [items, setItems] = useState<Item[]>([]);
  const [people, setPeople] = useState<PersonResult[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const q = term.trim();
    if (!q) {
      setItems([]);
      setPeople([]);
      return;
    }
    let stale = false;
    const timer = setTimeout(async () => {
      setBusy(true);
      setError("");
      try {
        if (kind === "people") {
          const found = await api.people(q);
          if (!stale) setPeople(found);
        } else {
          const found = await api.search(q, kind);
          if (!stale) setItems(found);
        }
      } catch (err: any) {
        if (!stale) setError(err.message);
      } finally {
        if (!stale) setBusy(false);
      }
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [term, kind]);

  const empty = !!term.trim() && !busy && !error && (kind === "people" ? people.length === 0 : items.length === 0);

  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: c.background }}>
      <View style={{ padding: 20, paddingBottom: 8, gap: 12 }}>
        <Text style={{ fontSize: 28, fontWeight: "900", color: c.foreground, letterSpacing: -0.6 }}>Search</Text>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8, backgroundColor: c.card, borderColor: c.border, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 12 }}>
          <Ionicons name="search" size={18} color={c.muted} />
          <TextInput
            value={term}
            onChangeText={setTerm}
            placeholder={kind === "people" ? "Search people" : "Songs, albums, artists"}
            placeholderTextColor={c.muted}
            autoCorrect={false}
            returnKeyType="search"
            accessibilityLabel="Search"
            style={{ flex: 1, height: 46, color: c.foreground, fontSize: 16 }}
          />
          {!!term && (
            <Pressable onPress={() => setTerm("")} hitSlop={8} accessibilityLabel="Clear search">
              <Ionicons name="close-circle" size={18} color={c.muted} />
            </Pressable>
          )}
        </View>
        <View style={{ flexDirection: "row", gap: 8 }}>
          {KINDS.map((k) => {
            const active = k.value === kind;
            return (
              <Pressable
                key={k.value}
                onPress={() => setKind(k.value)}
                accessibilityRole="radio"
                accessibilityState={{ checked: active }}
                style={{ backgroundColor: active ? c.primary : c.secondary, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7 }}
              >
                <Text style={{ color: active ? c.primaryForeground : c.secondaryForeground, fontWeight: "600" }}>{k.label}</Text>
              </Pressable>
            );
          })}
        </View>
        {!!error && <ErrorText>{error}</ErrorText>}
        {busy && <Text style={{ color: c.muted }}>Searching…</Text>}
        {empty && <Text style={{ color: c.muted }}>No results for “{term.trim()}”.</Text>}
      </View>
      {kind === "people" ? (
        <FlatList
          data={people}
          keyExtractor={(p) => String(p.user_id)}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: PLAYER_BAR_SPACE + 20 }}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item: p }) => (
            <Pressable onPress={() => router.push(`/u/${p.username}`)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10 }}>
              <Avatar name={p.username} url={p.avatar_url} size={44} />
              <View style={{ flex: 1 }}>
                <Text style={{ color: c.foreground, fontWeight: "700" }}>{p.display_name || p.username}</Text>
                <Text style={{ color: c.muted, fontSize: 13 }}>@{p.username} · {p.followers_count} followers</Text>
              </View>
            </Pressable>
          )}
        />
      ) : (
        <FlatList
          data={items}
          keyExtractor={(i) => i.item_id}
          contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: PLAYER_BAR_SPACE + 20 }}
          keyboardShouldPersistTaps="handled"
          renderItem={({ item }) => (
            <Pressable onPress={() => router.push(`/item/${item.item_id}`)} style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 8 }}>
              {item.artwork_url ? <Image source={item.artwork_url} style={{ width: 56, height: 56, borderRadius: radius.sm }} /> : <View style={{ width: 56, height: 56, borderRadius: radius.sm, backgroundColor: c.secondary }} />}
              <View style={{ flex: 1, gap: 2 }}>
                <Text numberOfLines={1} style={{ color: c.foreground, fontWeight: "700" }}>{item.title}</Text>
                <Text numberOfLines={1} style={{ color: c.muted, fontSize: 13 }}>{item.item_type === "song" ? "Song" : "Album"} · {item.artist}</Text>
                {item.review_count > 0 && <Stars value={item.avg_rating} size={12} />}
              </View>
              <Ionicons name="chevron-forward" size={18} color={c.muted} />
            </Pressable>
          )}
        />
      )}
    </SafeAreaView>
  );
}
