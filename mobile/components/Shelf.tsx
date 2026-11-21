import { Image } from "expo-image";
import { router } from "expo-router";
import { FlatList, Pressable, StyleSheet, Text, View } from "react-native";
import type { Item, Shelf as ShelfData } from "@/lib/api";
import { radius, useColors } from "@/lib/theme";

const CARD = 140;

function ItemCard({ item, rank }: { item: Item; rank?: number }) {
  const c = useColors();
  return (
    <Pressable
      onPress={() => router.push(`/item/${item.item_id}`)}
      style={({ pressed }) => ({ width: CARD, gap: 6, opacity: pressed ? 0.7 : 1 })}
      accessibilityRole="button"
      accessibilityLabel={`${item.title} by ${item.artist}`}
    >
      <View>
        {item.artwork_url ? (
          <Image source={item.artwork_url} style={[styles.art, { backgroundColor: c.secondary }]} contentFit="cover" transition={150} />
        ) : (
          <View style={[styles.art, { backgroundColor: c.secondary }]} />
        )}
        {rank !== undefined && (
          <View style={[styles.rank, { backgroundColor: c.card }]}>
            <Text style={{ color: c.primary, fontWeight: "800", fontSize: 12 }}>{rank}</Text>
          </View>
        )}
      </View>
      <Text numberOfLines={1} style={{ color: c.foreground, fontWeight: "700", fontSize: 14 }}>{item.title}</Text>
      <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12, marginTop: -4 }}>
        {item.item_type === "song" ? "Song" : "Album"} · {item.artist}
      </Text>
    </Pressable>
  );
}

/** A titled, sideways-scrolling row of albums or songs, like the website's Home shelves. */
export default function Shelf({ shelf }: { shelf: ShelfData }) {
  const c = useColors();
  return (
    <View style={{ gap: 10 }}>
      <View style={{ paddingHorizontal: 20 }}>
        <Text style={{ color: c.foreground, fontSize: 20, fontWeight: "800", letterSpacing: -0.3 }}>{shelf.title}</Text>
        <Text style={{ color: c.muted, fontSize: 13 }}>{shelf.subtitle}</Text>
      </View>
      <FlatList
        horizontal
        data={shelf.items}
        keyExtractor={(item) => item.item_id}
        renderItem={({ item, index }) => <ItemCard item={item} rank={shelf.ranked ? index + 1 : undefined} />}
        contentContainerStyle={{ paddingHorizontal: 20, gap: 14 }}
        showsHorizontalScrollIndicator={false}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  art: { width: CARD, height: CARD, borderRadius: radius.md },
  rank: { position: "absolute", top: 6, left: 6, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 1 },
});
