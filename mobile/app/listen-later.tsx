import { Image } from "expo-image";
import { router, Stack, useFocusEffect } from "expo-router";
import { useCallback, useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { ErrorText } from "@/components/ui";
import { api, type Item } from "@/lib/api";
import { radius, useColors } from "@/lib/theme";

/** Your listen-later list. Private; reviewing something takes it off. */
export default function ListenLaterScreen() {
  const c = useColors();
  const [items, setItems] = useState<Item[] | null>(null);
  const [error, setError] = useState("");

  useFocusEffect(useCallback(() => { api.listenLater().then(setItems).catch((err) => setError(err.message)); }, []));

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "Listen Later", headerStyle: { backgroundColor: c.background }, headerTintColor: c.primary, headerTitleStyle: { color: c.foreground }, headerShadowVisible: false }} />
      <FlatList
        style={{ backgroundColor: c.background }}
        contentContainerStyle={{ padding: 20, paddingBottom: 120, gap: 14 }}
        data={items ?? []}
        numColumns={2}
        columnWrapperStyle={{ gap: 14 }}
        keyExtractor={(i) => i.item_id}
        ListHeaderComponent={error ? <ErrorText>{error}</ErrorText> : <Text style={{ color: c.muted }}>Only you can see this list. Reviewing something takes it off.</Text>}
        ListEmptyComponent={items ? <Text style={{ color: c.muted, paddingVertical: 24 }}>Nothing saved yet. Tap the bookmark on any album or song.</Text> : undefined}
        renderItem={({ item }) => (
          <Pressable onPress={() => router.push(`/item/${item.item_id}`)} style={{ flex: 1, gap: 6 }}>
            <View style={{ aspectRatio: 1, borderRadius: radius.md, overflow: "hidden", backgroundColor: c.secondary }}>
              {!!item.artwork_url && <Image source={item.artwork_url} style={{ width: "100%", height: "100%" }} />}
            </View>
            <Text numberOfLines={1} style={{ color: c.foreground, fontWeight: "700" }}>{item.title}</Text>
            <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12, marginTop: -4 }}>{item.artist}</Text>
          </Pressable>
        )}
      />
    </>
  );
}
