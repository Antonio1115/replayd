import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router, useSegments } from "expo-router";
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { usePlayer } from "@/lib/player";
import { radius, useColors } from "@/lib/theme";

export const PLAYER_BAR_SPACE = 76; // extra bottom padding for lists, so the bar never covers the last item

/** "Now playing" bar floating above the tab bar (or the bottom of the screen on other pages). */
export default function PlayerBar() {
  const c = useColors();
  const p = usePlayer();
  const insets = useSafeAreaInsets();
  const segments = useSegments();
  if (!p.current) return null;
  const onTabs = segments[0] === "(tabs)";
  const bottom = (onTabs ? 49 : 0) + insets.bottom + 8;
  const progress = Math.min(1, p.duration ? p.position / p.duration : 0);

  return (
    <View style={[styles.bar, { bottom, backgroundColor: c.card, borderColor: c.border }]}>
      <Pressable style={styles.row} onPress={() => router.push(`/item/${p.current!.item_id}`)} accessibilityLabel={`Now playing: ${p.current.title}`}>
        {p.current.artwork_url ? <Image source={p.current.artwork_url} style={styles.art} /> : <View style={[styles.art, { backgroundColor: c.secondary }]} />}
        <View style={{ flex: 1 }}>
          <Text numberOfLines={1} style={{ color: c.foreground, fontWeight: "700" }}>{p.current.title}</Text>
          <Text numberOfLines={1} style={{ color: c.muted, fontSize: 12 }}>{p.current.artist} · Preview</Text>
        </View>
        <Pressable onPress={p.previous} hitSlop={8} accessibilityLabel="Previous">
          <Ionicons name="play-skip-back" size={20} color={c.foreground} />
        </Pressable>
        <Pressable onPress={p.toggle} hitSlop={8} accessibilityLabel={p.playing ? "Pause" : "Play"} style={[styles.play, { backgroundColor: c.primary }]}>
          {p.loading ? (
            <ActivityIndicator size="small" color={c.primaryForeground} />
          ) : (
            <Ionicons name={p.playing ? "pause" : "play"} size={20} color={c.primaryForeground} />
          )}
        </Pressable>
        <Pressable onPress={p.next} hitSlop={8} accessibilityLabel="Next">
          <Ionicons name="play-skip-forward" size={20} color={c.foreground} />
        </Pressable>
      </Pressable>
      <View style={[styles.track, { backgroundColor: c.secondary }]}>
        <View style={{ width: `${progress * 100}%`, height: "100%", backgroundColor: c.primary }} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { position: "absolute", left: 10, right: 10, borderWidth: 1, borderRadius: radius.md, overflow: "hidden", elevation: 6, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 10, shadowOffset: { width: 0, height: 4 } },
  row: { flexDirection: "row", alignItems: "center", gap: 12, padding: 8, paddingRight: 14 },
  art: { width: 44, height: 44, borderRadius: radius.sm },
  play: { width: 38, height: 38, borderRadius: 19, alignItems: "center", justifyContent: "center" },
  track: { height: 3 },
});
