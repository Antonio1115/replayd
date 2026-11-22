import { Ionicons } from "@expo/vector-icons";
import { router } from "expo-router";
import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import ProfileView from "@/components/ProfileView";
import { useAuth } from "@/lib/auth";
import { useColors } from "@/lib/theme";

/** Your own profile, with the way into Settings. */
export default function ProfileScreen() {
  const { user } = useAuth();
  const c = useColors();
  if (!user) return null;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: c.background }}>
      <ProfileView
        username={user.username}
        header={
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 28, fontWeight: "900", color: c.foreground, letterSpacing: -0.6 }}>Profile</Text>
            <Pressable onPress={() => router.push("/settings")} hitSlop={10} accessibilityRole="button" accessibilityLabel="Settings">
              <Ionicons name="settings-outline" size={24} color={c.foreground} />
            </Pressable>
          </View>
        }
      />
    </SafeAreaView>
  );
}
