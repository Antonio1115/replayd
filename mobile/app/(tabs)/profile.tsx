import { Text } from "react-native";
import ComingSoon from "@/components/ComingSoon";
import { GhostButton } from "@/components/ui";
import { useAuth } from "@/lib/auth";
import { useColors } from "@/lib/theme";

export default function ProfileScreen() {
  const { user, logout } = useAuth();
  const c = useColors();
  return (
    <ComingSoon title="Profile" icon="person-circle" note="Your profile, reviews and settings are coming in a later update.">
      <Text style={{ color: c.foreground, textAlign: "center", fontWeight: "600" }}>Logged in as @{user?.username}</Text>
      <GhostButton title="Log out" onPress={logout} />
    </ComingSoon>
  );
}
