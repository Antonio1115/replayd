import Constants from "expo-constants";
import * as Device from "expo-device";
import * as Notifications from "expo-notifications";
import { Platform } from "react-native";
import { request } from "./api";

// Show notifications that arrive while the app is open, too.
if (Platform.OS !== "web") {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
  });
}

let registeredToken: string | null = null;

/** The Expo project this app belongs to. Set by `npx eas init` (see README); until then there are no pushes. */
function projectId(): string | undefined {
  return Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
}

/** Ask for permission and register this phone with the server. Quietly does nothing where pushes can't
 * work: the web version, simulators, Expo Go on Android, or before the Expo project is set up. */
export async function registerForPush(): Promise<void> {
  if (Platform.OS === "web" || !Device.isDevice || !projectId()) return;
  try {
    if (Platform.OS === "android") {
      await Notifications.setNotificationChannelAsync("default", { name: "Replayd", importance: Notifications.AndroidImportance.DEFAULT });
    }
    let { status } = await Notifications.getPermissionsAsync();
    if (status !== "granted") status = (await Notifications.requestPermissionsAsync()).status;
    if (status !== "granted") return;
    const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId: projectId() });
    await request("/notifications/devices", { method: "POST", body: { token, platform: Platform.OS } });
    registeredToken = token;
  } catch {
    // Not available here (e.g. Expo Go on Android); the app works without pushes.
  }
}

/** On log out: stop sending this account's notifications to this phone. */
export async function unregisterForPush(): Promise<void> {
  if (!registeredToken) return;
  await request("/notifications/devices/remove", { method: "POST", body: { token: registeredToken } }).catch(() => {});
  registeredToken = null;
}
