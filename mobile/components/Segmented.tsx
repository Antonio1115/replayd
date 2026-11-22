import { Pressable, Text, View } from "react-native";
import { radius, useColors } from "@/lib/theme";

/** A row of pill tabs (e.g. Activity / Friends / Requests). */
export default function Segmented<T extends string>({ options, value, onChange }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: "row", gap: 8 }} accessibilityRole="tablist">
      {options.map((o) => {
        const active = o.value === value;
        return (
          <Pressable
            key={o.value}
            onPress={() => onChange(o.value)}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            style={{ backgroundColor: active ? c.primary : c.secondary, borderRadius: radius.pill, paddingHorizontal: 14, paddingVertical: 7 }}
          >
            <Text style={{ color: active ? c.primaryForeground : c.secondaryForeground, fontWeight: "600" }}>{o.label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}
