import { Ionicons } from "@expo/vector-icons";
import type { ReactNode } from "react";
import { Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useColors } from "@/lib/theme";

/** Placeholder for tabs that arrive in the next phases. */
export default function ComingSoon({ title, icon, note, children }: { title: string; icon: keyof typeof Ionicons.glyphMap; note: string; children?: ReactNode }) {
  const c = useColors();
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: c.background, padding: 20, gap: 16 }}>
      <Text style={{ fontSize: 28, fontWeight: "900", color: c.foreground, letterSpacing: -0.6 }}>{title}</Text>
      <View style={{ alignItems: "center", gap: 10, paddingVertical: 40 }}>
        <Ionicons name={icon} size={40} color={c.primary} />
        <Text style={{ color: c.muted, textAlign: "center" }}>{note}</Text>
      </View>
      {children}
    </SafeAreaView>
  );
}
