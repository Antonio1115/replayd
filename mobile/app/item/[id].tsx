import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { LinearGradient } from "expo-linear-gradient";
import * as Linking from "expo-linking";
import { Stack, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { PLAYER_BAR_SPACE } from "@/components/PlayerBar";
import ReviewCard from "@/components/ReviewCard";
import { StarInput, Stars } from "@/components/Stars";
import { BrandButton, Card, ErrorText, GhostButton } from "@/components/ui";
import { api, type Item, type Review, type Track } from "@/lib/api";
import { usePlayer } from "@/lib/player";
import { radius, useColors } from "@/lib/theme";

const minutes = (ms: number | null) => (ms ? `${Math.floor(ms / 60000)}:${String(Math.round((ms % 60000) / 1000)).padStart(2, "0")}` : "");

/** An album or song: artwork, details, play the previews, the tracklist, rate it, and read reviews. */
export default function ItemScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const c = useColors();
  const player = usePlayer();
  const [item, setItem] = useState<Item | null>(null);
  const [tracks, setTracks] = useState<Track[] | null>(null);
  const [appleUrl, setAppleUrl] = useState<string | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [sort, setSort] = useState<"recent" | "popular">("recent");
  const [error, setError] = useState("");
  // Writing or editing a review
  const [editing, setEditing] = useState<Review | null>(null);
  const [rating, setRating] = useState(0);
  const [body, setBody] = useState("");
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState("");
  const [saved, setSaved] = useState(false); // on your listen-later list

  const loadReviews = useCallback((order: "recent" | "popular") => api.itemReviews(id, order).then(setReviews), [id]);

  useEffect(() => {
    setItem(null);
    setTracks(null);
    setError("");
    api.item(id).then(setItem).catch((err) => setError(err.message));
    api.tracks(id).then((t) => { setTracks(t.tracks); setAppleUrl(t.apple_url); }).catch(() => setTracks([]));
    loadReviews("recent").catch(() => {});
    api.isListenLater(id).then((r) => setSaved(r.saved)).catch(() => {});
  }, [id, loadReviews]);

  async function toggleSaved() {
    if (!item) return;
    setSaved(!saved);
    try {
      await (saved ? api.unsaveListenLater(id) : api.saveListenLater(item));
    } catch {
      setSaved(saved);
    }
  }

  const playable = (tracks ?? []).filter((t) => t.preview_url);
  const thisPlaying = player.isSource(id) && player.playing;

  function playFrom(index: number) {
    if (!tracks || !item) return;
    const withArt = tracks.map((t) => ({ ...t, artwork_url: t.artwork_url ?? item.artwork_url }));
    player.playQueue(withArt, index, id);
  }

  function playAll() {
    if (player.isSource(id) && player.current) return player.toggle();
    const first = (tracks ?? []).findIndex((t) => t.preview_url);
    if (first >= 0) playFrom(first);
  }

  async function save() {
    if (!item || !rating) return;
    setSaving(true);
    setSaveError("");
    try {
      if (editing) {
        const updated = await api.editReview(editing.id, rating, body);
        setReviews((list) => list.map((r) => (r.id === updated.id ? updated : r)));
      } else {
        const created = await api.submitReview(item, rating, body);
        setReviews((list) => [created, ...list]);
        setSaved(false); // reviewing takes it off your listen-later list
      }
      setEditing(null);
      setRating(0);
      setBody("");
      setItem(await api.item(id)); // the average changed
    } catch (err: any) {
      setSaveError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const startEdit = (review: Review) => {
    setEditing(review);
    setRating(review.rating);
    setBody(review.body);
  };

  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: "", headerTransparent: false, headerStyle: { backgroundColor: c.background }, headerTintColor: c.primary, headerShadowVisible: false }} />
      <ScrollView style={{ backgroundColor: c.background }} contentContainerStyle={{ padding: 20, gap: 20, paddingBottom: PLAYER_BAR_SPACE + 40 }}>
        {error ? <ErrorText>{error}</ErrorText> : !item ? <ActivityIndicator color={c.primary} /> : (
          <>
            {/* Header: artwork, title, rating, play and listen links */}
            <View style={{ alignItems: "center", gap: 10 }}>
              {item.artwork_url ? <Image source={item.artwork_url} style={{ width: 220, height: 220, borderRadius: radius.lg }} /> : <View style={{ width: 220, height: 220, borderRadius: radius.lg, backgroundColor: c.secondary }} />}
              <Text style={{ color: c.muted, fontSize: 12, fontWeight: "700", textTransform: "uppercase", letterSpacing: 1 }}>{item.item_type}</Text>
              <Text style={{ color: c.foreground, fontSize: 24, fontWeight: "900", textAlign: "center", letterSpacing: -0.4 }}>{item.title}</Text>
              <Text style={{ color: c.muted, fontSize: 15 }}>{item.artist}{item.release_date ? ` · ${item.release_date.slice(0, 4)}` : ""}</Text>
              {item.review_count > 0 ? (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                  <Text style={{ color: c.foreground, fontSize: 22, fontWeight: "900" }}>{item.avg_rating?.toFixed(1)}</Text>
                  <Stars value={item.avg_rating} size={18} />
                  <Text style={{ color: c.muted, fontSize: 13 }}>({item.review_count})</Text>
                </View>
              ) : (
                <Text style={{ color: c.muted, fontSize: 13 }}>No ratings yet</Text>
              )}
              <View style={{ flexDirection: "row", gap: 10, alignItems: "center" }}>
                <Pressable onPress={playAll} disabled={!playable.length} accessibilityRole="button" accessibilityLabel={thisPlaying ? "Pause" : "Play preview"}>
                  <LinearGradient colors={[c.primary, c.brand2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 44, paddingHorizontal: 20, borderRadius: radius.pill, opacity: playable.length ? 1 : 0.5 }}>
                    {tracks === null ? <ActivityIndicator color={c.primaryForeground} /> : <Ionicons name={thisPlaying ? "pause" : "play"} size={18} color={c.primaryForeground} />}
                    <Text style={{ color: c.primaryForeground, fontWeight: "700" }}>{thisPlaying ? "Pause" : "Play Preview"}</Text>
                  </LinearGradient>
                </Pressable>
                {!!appleUrl && (
                  <Pressable onPress={() => Linking.openURL(appleUrl)} style={{ flexDirection: "row", alignItems: "center", gap: 4, padding: 8 }}>
                    <Ionicons name="logo-apple" size={16} color={c.foreground} />
                    <Text style={{ color: c.foreground, fontWeight: "600" }}>Music</Text>
                  </Pressable>
                )}
                <Pressable onPress={() => Linking.openURL(`https://open.spotify.com/search/${encodeURIComponent(`${item.title} ${item.artist}`)}`)} style={{ padding: 8 }}>
                  <Text style={{ color: c.foreground, fontWeight: "600" }}>Spotify</Text>
                </Pressable>
                <Pressable onPress={toggleSaved} hitSlop={8} accessibilityRole="button" accessibilityLabel={saved ? "Saved to Listen Later" : "Listen later"} accessibilityState={{ selected: saved }} style={{ padding: 8 }}>
                  <Ionicons name={saved ? "bookmark" : "bookmark-outline"} size={20} color={saved ? c.primary : c.foreground} />
                </Pressable>
              </View>
            </View>

            {/* Tracklist */}
            {!!tracks?.length && item.item_type === "album" && (
              <Card>
                <Text style={{ color: c.foreground, fontSize: 18, fontWeight: "800" }}>Tracklist</Text>
                {tracks.map((t, i) => {
                  const active = player.current?.item_id === t.item_id;
                  return (
                    <Pressable key={t.item_id} onPress={() => t.preview_url && playFrom(i)} style={{ flexDirection: "row", alignItems: "center", gap: 12, opacity: t.preview_url ? 1 : 0.5 }}>
                      <Text style={{ width: 22, color: active ? c.primary : c.muted, textAlign: "right" }}>{active && player.playing ? "♪" : t.track_number ?? i + 1}</Text>
                      <Text numberOfLines={1} style={{ flex: 1, color: active ? c.primary : c.foreground, fontWeight: active ? "700" : "400" }}>{t.title}</Text>
                      <Text style={{ color: c.muted, fontSize: 12 }}>{minutes(t.duration_ms)}</Text>
                    </Pressable>
                  );
                })}
              </Card>
            )}

            {/* Rate / review */}
            <Card>
              <Text style={{ color: c.foreground, fontSize: 18, fontWeight: "800" }}>{editing ? "Edit your review" : `Rate this ${item.item_type}`}</Text>
              <StarInput value={rating} onChange={setRating} />
              <TextInput
                value={body}
                onChangeText={setBody}
                placeholder="Write your thoughts (optional)"
                placeholderTextColor={c.muted}
                multiline
                maxLength={2000}
                style={{ minHeight: 90, borderWidth: 1, borderColor: c.border, borderRadius: radius.md, padding: 12, color: c.foreground, fontSize: 15, textAlignVertical: "top" }}
              />
              {!!saveError && <ErrorText>{saveError}</ErrorText>}
              <BrandButton title={editing ? "Save changes" : "Submit review"} onPress={save} busy={saving} disabled={!rating} />
              {editing && <GhostButton title="Cancel" onPress={() => { setEditing(null); setRating(0); setBody(""); }} />}
            </Card>

            {/* Reviews */}
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
                <Text style={{ color: c.foreground, fontSize: 18, fontWeight: "800" }}>Reviews {reviews.length > 0 && <Text style={{ color: c.muted, fontWeight: "400" }}>{reviews.length}</Text>}</Text>
                {reviews.length > 1 && (
                  <View style={{ flexDirection: "row", backgroundColor: c.secondary, borderRadius: radius.pill, padding: 3 }}>
                    {(["recent", "popular"] as const).map((s) => (
                      <Pressable key={s} onPress={() => { setSort(s); loadReviews(s).catch(() => {}); }} style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: radius.pill, backgroundColor: sort === s ? c.card : "transparent" }}>
                        <Text style={{ color: sort === s ? c.foreground : c.muted, fontWeight: "600", fontSize: 13 }}>{s === "recent" ? "Recent" : "Popular"}</Text>
                      </Pressable>
                    ))}
                  </View>
                )}
              </View>
              {reviews.length === 0 && <Text style={{ color: c.muted }}>No reviews yet. Be the first!</Text>}
              {reviews.map((r) => (
                <ReviewCard key={r.id} review={r} showItem={false} onEdit={startEdit} onDeleted={(rid) => { setReviews((list) => list.filter((x) => x.id !== rid)); api.item(id).then(setItem).catch(() => {}); }} />
              ))}
            </View>
          </>
        )}
      </ScrollView>
    </>
  );
}
