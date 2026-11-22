import { Ionicons } from "@expo/vector-icons";
import { Image } from "expo-image";
import { router } from "expo-router";
import { useState } from "react";
import { Alert, Platform, Pressable, StyleSheet, Text, View } from "react-native";
import Avatar from "@/components/Avatar";
import ReportSheet from "@/components/ReportSheet";
import { Stars } from "@/components/Stars";
import { api, type Review } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { radius, useColors } from "@/lib/theme";

const date = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

function confirm(message: string, onYes: () => void) {
  if (Platform.OS === "web") {
    if (globalThis.confirm?.(message)) onYes();
    return;
  }
  Alert.alert(message, undefined, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: onYes }]);
}

/** A review: who wrote it (or which album, on a profile), the stars, the text, likes, and edit/delete on your own. */
export default function ReviewCard({
  review,
  showItem = true,
  onEdit,
  onDeleted,
}: {
  review: Review;
  showItem?: boolean;
  onEdit?: (review: Review) => void;
  onDeleted?: (id: number) => void;
}) {
  const c = useColors();
  const { user } = useAuth();
  const [likes, setLikes] = useState({ liked: review.liked_by_me, count: review.like_count });
  const [reporting, setReporting] = useState(false);
  const mine = user?.username === review.username;

  async function toggleLike() {
    const before = likes;
    setLikes({ liked: !likes.liked, count: likes.count + (likes.liked ? -1 : 1) });
    try {
      const result = likes.liked ? await api.unlike(review.id) : await api.like(review.id);
      setLikes({ liked: result.liked_by_me, count: result.like_count });
    } catch {
      setLikes(before);
    }
  }

  return (
    <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border, opacity: review.hidden ? 0.6 : 1 }]}>
      <View style={{ flexDirection: "row", gap: 12 }}>
        {showItem && (
          <Pressable onPress={() => router.push(`/item/${review.item_id}`)}>
            {review.artwork_url ? (
              <Image source={review.artwork_url} style={styles.art} />
            ) : (
              <View style={[styles.art, { backgroundColor: c.secondary }]} />
            )}
          </Pressable>
        )}
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <Pressable onPress={() => router.push(`/u/${review.username}`)} style={{ flexDirection: "row", alignItems: "center", gap: 6, flexShrink: 1 }}>
              <Avatar name={review.username} url={review.avatar_url} size={22} />
              <Text numberOfLines={1} style={{ color: c.foreground, fontWeight: "700" }}>{review.username}</Text>
            </Pressable>
            <Text style={{ color: c.muted, fontSize: 12 }}>
              {date(review.created_at)}
              {review.edited_at ? " · edited" : ""}
            </Text>
          </View>
          {showItem && (
            <Pressable onPress={() => router.push(`/item/${review.item_id}`)}>
              <Text numberOfLines={1} style={{ color: c.foreground }}>
                {review.title} <Text style={{ color: c.muted }}>· {review.artist}</Text>
              </Text>
            </Pressable>
          )}
          <Stars value={review.rating} />
          {!!review.body && <Text style={{ color: c.foreground, lineHeight: 20 }}>{review.body}</Text>}
          {review.hidden && <Text style={{ color: c.muted, fontSize: 12 }}>Hidden by moderators. Only you can see it.</Text>}
          <View style={{ flexDirection: "row", alignItems: "center", gap: 16, marginTop: 2 }}>
            {mine ? (
              likes.count > 0 && (
                <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                  <Ionicons name="heart-outline" size={16} color={c.muted} />
                  <Text style={{ color: c.muted, fontSize: 13 }}>{likes.count}</Text>
                </View>
              )
            ) : (
              <Pressable onPress={toggleLike} hitSlop={8} accessibilityRole="button" accessibilityLabel={likes.liked ? "Unlike" : "Like"} style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
                <Ionicons name={likes.liked ? "heart" : "heart-outline"} size={18} color={likes.liked ? c.brand2 : c.muted} />
                {likes.count > 0 && <Text style={{ color: likes.liked ? c.brand2 : c.muted, fontSize: 13 }}>{likes.count}</Text>}
              </Pressable>
            )}
            {!mine && (
              <Pressable onPress={() => setReporting(true)} hitSlop={8} accessibilityRole="button">
                <Text style={{ color: c.muted, fontSize: 13 }}>Report</Text>
              </Pressable>
            )}
            {mine && onEdit && (
              <Pressable onPress={() => onEdit(review)} hitSlop={8}>
                <Text style={{ color: c.primary, fontWeight: "600", fontSize: 13 }}>Edit</Text>
              </Pressable>
            )}
            {mine && onDeleted && (
              <Pressable
                hitSlop={8}
                onPress={() =>
                  confirm("Delete this review?", async () => {
                    await api.deleteReview(review.id);
                    onDeleted(review.id);
                  })
                }
              >
                <Text style={{ color: c.danger, fontWeight: "600", fontSize: 13 }}>Delete</Text>
              </Pressable>
            )}
          </View>
        </View>
      </View>
      {!mine && <ReportSheet target={{ target_type: "review", review_id: review.id }} what="review" visible={reporting} onClose={() => setReporting(false)} />}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: 14 },
  art: { width: 56, height: 56, borderRadius: radius.sm },
});
