import { Image } from "expo-image";
import { Text, View } from "react-native";
import { absolute } from "@/lib/api";
import { useColors } from "@/lib/theme";

/** A profile picture, or the first letter of the username in a purple circle. */
export default function Avatar({ name, url, size = 32 }: { name: string; url?: string | null; size?: number }) {
  const c = useColors();
  const style = { width: size, height: size, borderRadius: size / 2 };
  if (url) return <Image source={absolute(url)} style={style} contentFit="cover" accessibilityLabel={`${name}'s picture`} />;
  return (
    <View style={[style, { backgroundColor: c.secondary, alignItems: "center", justifyContent: "center" }]}>
      <Text style={{ color: c.secondaryForeground, fontWeight: "700", fontSize: size * 0.42 }}>{name.charAt(0).toUpperCase()}</Text>
    </View>
  );
}
