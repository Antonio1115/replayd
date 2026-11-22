import { LinearGradient } from "expo-linear-gradient";
import type { ReactNode } from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View, type TextInputProps } from "react-native";
import { radius, useColors } from "@/lib/theme";

/** The main button: violet-to-pink gradient pill, like the website's. */
export function BrandButton({ title, onPress, disabled, busy }: { title: string; onPress: () => void; disabled?: boolean; busy?: boolean }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} disabled={disabled || busy} accessibilityRole="button" style={({ pressed }) => ({ opacity: disabled ? 0.5 : pressed ? 0.85 : 1 })}>
      <LinearGradient colors={[c.primary, c.brand2]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={styles.brand}>
        {busy ? <ActivityIndicator color={c.primaryForeground} /> : <Text style={[styles.brandText, { color: c.primaryForeground }]}>{title}</Text>}
      </LinearGradient>
    </Pressable>
  );
}

export function GhostButton({ title, onPress }: { title: string; onPress: () => void }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => [styles.ghost, { opacity: pressed ? 0.6 : 1 }]}>
      <Text style={{ color: c.primary, fontWeight: "600", fontSize: 15 }}>{title}</Text>
    </Pressable>
  );
}

export function Field({ label, style, ...props }: TextInputProps & { label: string }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ color: c.foreground, fontWeight: "600", fontSize: 14 }}>{label}</Text>
      <TextInput
        placeholderTextColor={c.muted}
        autoCapitalize="none"
        autoCorrect={false}
        accessibilityLabel={label}
        {...props}
        style={[styles.input, { backgroundColor: c.card, borderColor: c.border, color: c.foreground }, style]}
      />
    </View>
  );
}

export function Card({ children }: { children: ReactNode }) {
  const c = useColors();
  return <View style={[styles.card, { backgroundColor: c.card, borderColor: c.border }]}>{children}</View>;
}

export function ErrorText({ children }: { children: ReactNode }) {
  const c = useColors();
  return <Text style={{ color: c.danger, fontSize: 14 }}>{children}</Text>;
}

const styles = StyleSheet.create({
  brand: { height: 48, borderRadius: radius.pill, alignItems: "center", justifyContent: "center", paddingHorizontal: 20 },
  brandText: { fontSize: 16, fontWeight: "700" },
  ghost: { height: 44, alignItems: "center", justifyContent: "center" },
  input: { height: 48, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: 14, fontSize: 16 },
  card: { borderWidth: 1, borderRadius: radius.lg, padding: 20, gap: 16 },
});
