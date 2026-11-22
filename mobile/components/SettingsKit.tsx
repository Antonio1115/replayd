import { Ionicons } from "@expo/vector-icons";
import { Stack } from "expo-router";
import type { ReactNode } from "react";
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, Switch, Text, View } from "react-native";
import { PLAYER_BAR_SPACE } from "@/components/PlayerBar";
import { radius, useColors } from "@/lib/theme";

/** A settings page: a header with a back button, and a scrolling column that moves up for the keyboard. */
export function SettingsScreen({ title, children }: { title: string; children: ReactNode }) {
  const c = useColors();
  return (
    <>
      <Stack.Screen
        options={{
          headerShown: true,
          title,
          headerBackTitle: "Back",
          headerStyle: { backgroundColor: c.background },
          headerTintColor: c.primary,
          headerTitleStyle: { color: c.foreground },
          headerShadowVisible: false,
        }}
      />
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: c.background }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
        <ScrollView contentContainerStyle={{ padding: 20, paddingBottom: PLAYER_BAR_SPACE + 40, gap: 24 }} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      </KeyboardAvoidingView>
    </>
  );
}

/** A titled group of rows on one card. */
export function Section({ title, footer, children }: { title?: string; footer?: string; children: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ gap: 8 }}>
      {!!title && (
        <Text style={{ color: c.muted, fontSize: 13, fontWeight: "700", textTransform: "uppercase", letterSpacing: 0.6, paddingHorizontal: 4 }}>{title}</Text>
      )}
      <View style={{ backgroundColor: c.card, borderColor: c.border, borderWidth: 1, borderRadius: radius.lg, overflow: "hidden" }}>{children}</View>
      {!!footer && <Text style={{ color: c.muted, fontSize: 13, paddingHorizontal: 4, lineHeight: 18 }}>{footer}</Text>}
    </View>
  );
}

function RowFrame({ children, last }: { children: ReactNode; last?: boolean }) {
  const c = useColors();
  return (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 12,
        minHeight: 52,
        paddingHorizontal: 16,
        paddingVertical: 10,
        borderBottomWidth: last ? 0 : 1,
        borderBottomColor: c.border,
      }}
    >
      {children}
    </View>
  );
}

/** A row that opens something. `value` shows greyed on the right. */
export function Row({
  icon,
  label,
  value,
  onPress,
  danger,
  last,
}: {
  icon?: keyof typeof Ionicons.glyphMap;
  label: string;
  value?: string;
  onPress: () => void;
  danger?: boolean;
  last?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityRole="button" style={({ pressed }) => ({ backgroundColor: pressed ? c.secondary : "transparent" })}>
      <RowFrame last={last}>
        {icon && <Ionicons name={icon} size={20} color={danger ? c.danger : c.primary} />}
        <Text style={{ color: danger ? c.danger : c.foreground, fontSize: 16, flex: 1 }}>{label}</Text>
        {!!value && (
          <Text numberOfLines={1} style={{ color: c.muted, fontSize: 15, maxWidth: "50%" }}>
            {value}
          </Text>
        )}
        {!danger && <Ionicons name="chevron-forward" size={18} color={c.muted} />}
      </RowFrame>
    </Pressable>
  );
}

/** An on/off setting with a line explaining it. */
export function ToggleRow({
  label,
  detail,
  value,
  onChange,
  disabled,
  last,
}: {
  label: string;
  detail?: string;
  value: boolean;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  last?: boolean;
}) {
  const c = useColors();
  return (
    <RowFrame last={last}>
      <View style={{ flex: 1, gap: 2 }}>
        <Text style={{ color: c.foreground, fontSize: 16 }}>{label}</Text>
        {!!detail && <Text style={{ color: c.muted, fontSize: 13, lineHeight: 18 }}>{detail}</Text>}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={disabled} trackColor={{ true: c.primary, false: c.border }} thumbColor="#FFFFFF" accessibilityLabel={label} />
    </RowFrame>
  );
}

/** Explanatory text at the top of a page. */
export function Note({ children }: { children: ReactNode }) {
  const c = useColors();
  return <Text style={{ color: c.muted, fontSize: 15, lineHeight: 21 }}>{children}</Text>;
}

/** A green confirmation line ("Saved"). */
export function Success({ children }: { children: ReactNode }) {
  return <Text style={{ color: "#12B76A", fontSize: 14, fontWeight: "600" }}>{children}</Text>;
}

/** Ask before doing something drastic. Uses window.confirm on the web build, where Alert has no buttons. */
export function confirm(title: string, message: string, action: string, onYes: () => void) {
  if (Platform.OS === "web") {
    if (globalThis.confirm?.(`${title}\n\n${message}`)) onYes();
    return;
  }
  Alert.alert(title, message, [
    { text: "Cancel", style: "cancel" },
    { text: action, style: "destructive", onPress: onYes },
  ]);
}
