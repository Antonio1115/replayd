import { Ionicons } from "@expo/vector-icons";
import { Pressable, View } from "react-native";
import { useColors } from "@/lib/theme";

/** Read-only stars, with halves (an album's average can be 3.5). */
export function Stars({ value, size = 14 }: { value: number | null; size?: number }) {
  const c = useColors();
  const rounded = Math.round((value ?? 0) * 2) / 2;
  return (
    <View style={{ flexDirection: "row", gap: 1 }} accessible accessibilityLabel={`${value ?? 0} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Ionicons
          key={i}
          name={rounded >= i ? "star" : rounded >= i - 0.5 ? "star-half" : "star-outline"}
          size={size}
          color={rounded >= i - 0.5 ? c.star : c.muted}
        />
      ))}
    </View>
  );
}

/** Tap a star to rate 1–5. */
export function StarInput({ value, onChange }: { value: number; onChange: (value: number) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", gap: 6 }} accessibilityRole="adjustable" accessibilityLabel={`Rating: ${value} of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <Pressable key={i} onPress={() => onChange(i)} hitSlop={6} accessibilityRole="button" accessibilityLabel={`${i} star${i > 1 ? "s" : ""}`}>
          <Ionicons name={value >= i ? "star" : "star-outline"} size={34} color={value >= i ? c.star : c.muted} />
        </Pressable>
      ))}
    </View>
  );
}
