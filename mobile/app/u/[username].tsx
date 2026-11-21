import { Stack, useLocalSearchParams } from "expo-router";
import ProfileView from "@/components/ProfileView";
import { useColors } from "@/lib/theme";

/** Someone's profile, opened from a review, search or a link. */
export default function UserScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  const c = useColors();
  return (
    <>
      <Stack.Screen options={{ headerShown: true, title: `@${username}`, headerStyle: { backgroundColor: c.background }, headerTintColor: c.primary, headerTitleStyle: { color: c.foreground }, headerShadowVisible: false }} />
      <ProfileView username={username} />
    </>
  );
}
