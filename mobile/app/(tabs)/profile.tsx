import { Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import ProfileView from "@/components/ProfileView";
import { useAuth } from "@/lib/auth";
import { useColors } from "@/lib/theme";

/** Your own profile, with Log out. Settings come in a later update. */
export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const c = useColors();
  if (!user) return null;
  return (
    <SafeAreaView edges={["top"]} style={{ flex: 1, backgroundColor: c.background }}>
      <ProfileView
        username={user.username}
        header={
          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between" }}>
            <Text style={{ fontSize: 28, fontWeight: "900", color: c.foreground, letterSpacing: -0.6 }}>Profile</Text>
            <Pressable onPress={logout} hitSlop={8} accessibilityRole="button">
              <Text style={{ color: c.primary, fontWeight: "700" }}>Log out</Text>
            </Pressable>
          </View>
        }
      />
    </SafeAreaView>
  );
}
