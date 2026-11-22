import * as Device from "expo-device";
import * as SecureStore from "expo-secure-store";
import { Platform } from "react-native";

// Where the Replayd server is. Set EXPO_PUBLIC_API_URL in mobile/.env (see .env.example): on a phone this
// is your computer's address on the Wi-Fi network, e.g. http://192.168.1.20:8000; once deployed, the site.
export const API_URL = (process.env.EXPO_PUBLIC_API_URL || "http://localhost:8000").replace(/\/$/, "");

const TOKEN_KEY = "replayd_session";

// The login token lives in the phone's secure storage (Keychain on iOS, Keystore on Android). The web
// build used for development has no secure storage, so it falls back to the browser's storage there.
export const tokenStore = {
  async get(): Promise<string | null> {
    if (Platform.OS === "web") return globalThis.localStorage?.getItem(TOKEN_KEY) ?? null;
    return SecureStore.getItemAsync(TOKEN_KEY);
  },
  async set(token: string | null) {
    if (Platform.OS === "web") {
      if (token) globalThis.localStorage?.setItem(TOKEN_KEY, token);
      else globalThis.localStorage?.removeItem(TOKEN_KEY);
      return;
    }
    if (token) await SecureStore.setItemAsync(TOKEN_KEY, token);
    else await SecureStore.deleteItemAsync(TOKEN_KEY);
  },
};

/** "iPhone 15 - iOS 18": shown in Settings > Where you're logged in. Plain ASCII (it's an HTTP header). */
function deviceName(): string {
  const model = Device.modelName || (Platform.OS === "web" ? "Browser" : "Phone");
  const system = Device.osName ? `${Device.osName} ${Device.osVersion ?? ""}`.trim() : Platform.OS;
  return `${model} - ${system}`.replace(/[^\x20-\x7E]/g, "").slice(0, 60);
}

export class ApiError extends Error {
  constructor(message: string, public status: number) {
    super(message);
  }
}

function errorMessage(data: any, fallback: string): string {
  const detail = data?.detail;
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail) && detail[0]?.msg) return detail[0].msg;
  return fallback;
}

let token: string | null = null;
export const setSessionToken = (value: string | null) => {
  token = value;
};

export async function request<T = any>(path: string, options: { method?: string; body?: unknown } = {}): Promise<T> {
  const headers: Record<string, string> = {
    // Tells the server this is the app: a long-lived login, no cookie, and our device name.
    "X-Replayd-Client": "app",
    "X-Replayd-Device": deviceName(),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (options.body !== undefined) headers["Content-Type"] = "application/json";
  let response: Response;
  try {
    response = await fetch(`${API_URL}/api${path}`, {
      method: options.method ?? "GET",
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
    });
  } catch {
    throw new ApiError("Can't reach Replayd. Check your connection.", 0);
  }
  const data = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(errorMessage(data, "Something went wrong"), response.status);
  return data as T;
}

/** Absolute URL for things the server returns as paths, like profile pictures. */
export const absolute = (url?: string | null) => (url && url.startsWith("/") ? `${API_URL}${url}` : url ?? undefined);

export type User = { id: number; username: string; is_admin: boolean };
export type Session = { token: string; user: User };
export type Item = {
  item_id: string;
  item_type: "album" | "song";
  title: string;
  artist: string;
  artwork_url: string | null;
  avg_rating: number | null;
  review_count: number;
  release_date?: string | null;
  album_title?: string | null;
  genre?: string | null;
};
export type Shelf = { id: string; title: string; subtitle: string; items: Item[]; ranked: boolean };

export type Track = {
  item_id: string;
  item_type: "song";
  title: string;
  artist: string;
  album_title: string | null;
  artwork_url: string | null;
  track_number: number | null;
  disc_number: number | null;
  duration_ms: number | null;
  preview_url: string | null;
  apple_url: string | null;
};
export type Review = {
  id: number;
  user_id: number;
  username: string;
  avatar_url: string | null;
  item_id: string;
  item_type: "album" | "song";
  title: string;
  artist: string;
  artwork_url: string | null;
  rating: number;
  body: string;
  created_at: string;
  edited_at: string | null;
  hidden: boolean;
  like_count: number;
  liked_by_me: boolean;
};
export type Profile = {
  user_id: number;
  username: string;
  display_name: string;
  bio: string;
  avatar_url: string | null;
  favorite_albums: { item_id: string; title: string; artist: string; artwork_url: string | null }[];
  followers_count: number;
  following_count: number;
  review_count: number;
  friends_count: number;
  is_me: boolean;
  is_following: boolean;
  friendship: "none" | "outgoing" | "incoming" | "friends";
  can_view: boolean;
  blocked?: boolean;
};
export type PersonResult = { user_id: number; username: string; display_name: string; avatar_url: string | null; followers_count: number };

export type Person = { user_id: number; username: string; display_name: string; avatar_url: string | null };
export type Activity = {
  kind: "review" | "top4" | "listen" | "now_playing" | "scrobble";
  id: number | string;
  username: string;
  avatar_url: string | null;
  item_id: string | null;
  item_type: "album" | "song";
  title: string;
  artist: string;
  artwork_url: string | null;
  rating: number | null;
  body: string | null;
  url?: string;
  created_at: string;
};
export type AppNotification = {
  id: number;
  kind: "follow" | "friend_request" | "friend_accept" | "like";
  created_at: string;
  read: boolean;
  actor: { username: string; display_name: string; avatar_url: string | null };
  review: { id: number; item_id: string; title: string } | null;
};

export type Privacy = { private_profile: boolean; share_listening: boolean; discoverable: boolean };
export type TwoFactorStatus = { enabled: boolean; enabled_at: string | null; recovery_codes_left: number };
export type LoginSession = { id: string; device: string; created_at: string; last_seen_at: string; current: boolean };
export type EmailStatus = { email: string | null; verified: boolean; delivers: boolean };
export type BlockedAccount = { user_id: number; username: string; display_name: string; avatar_url: string | null; created_at: string };

const enc = encodeURIComponent;

export const api = {
  login: (username: string, password: string) =>
    request<Session | { two_factor_required: true; challenge: string }>("/auth/login", {
      method: "POST",
      body: { username, password },
    }),
  loginTwoFactor: (challenge: string, code: string) =>
    request<Session>("/auth/login/2fa", { method: "POST", body: { challenge, code } }),
  register: (username: string, password: string) =>
    request<Session>("/auth/register", { method: "POST", body: { username, password, accept_terms: true } }),
  session: () => request<{ user: User | null }>("/auth/session"),
  logout: () => request("/auth/logout", { method: "POST" }),
  home: (type = "all") => request<{ sections: Shelf[] }>(`/catalog/home?type=${type}`),

  search: (term: string, type: "all" | "album" | "song") => request<Item[]>(`/catalog/search?term=${enc(term)}&type=${type}`),
  people: (q: string) => request<PersonResult[]>(`/profiles?q=${enc(q)}`),
  item: (id: string) => request<Item>(`/catalog/items/${enc(id)}`),
  tracks: (id: string) => request<{ tracks: Track[]; apple_url: string | null }>(`/catalog/items/${enc(id)}/tracks`),

  itemReviews: (id: string, sort: "recent" | "popular" = "recent") => request<Review[]>(`/reviews/item/${enc(id)}?sort=${sort}`),
  userReviews: (username: string) => request<Review[]>(`/reviews/user/${enc(username)}`),
  submitReview: (item: Item, rating: number, body: string) =>
    request<Review>("/reviews", {
      method: "POST",
      body: { item_id: item.item_id, item_type: item.item_type, title: item.title, artist: item.artist, artwork_url: item.artwork_url, rating, body },
    }),
  editReview: (id: number, rating: number, body: string) => request<Review>(`/reviews/${id}`, { method: "PUT", body: { rating, body } }),
  deleteReview: (id: number) => request(`/reviews/${id}`, { method: "DELETE" }),
  like: (id: number) => request<{ liked_by_me: boolean; like_count: number }>(`/reviews/${id}/like`, { method: "POST" }),
  unlike: (id: number) => request<{ liked_by_me: boolean; like_count: number }>(`/reviews/${id}/like`, { method: "DELETE" }),

  profile: (username: string) => request<Profile>(`/profiles/${enc(username)}`),
  follow: (username: string) => request<Profile>(`/profiles/${enc(username)}/follow`, { method: "POST" }),
  unfollow: (username: string) => request<Profile>(`/profiles/${enc(username)}/follow`, { method: "DELETE" }),
  addFriend: (username: string) => request<{ status: Profile["friendship"] }>(`/friends/${enc(username)}`, { method: "POST" }),
  removeFriend: (username: string) => request<{ status: Profile["friendship"] }>(`/friends/${enc(username)}`, { method: "DELETE" }),

  friends: () => request<Person[]>("/friends"),
  friendRequests: () => request<{ incoming: Person[]; outgoing: Person[] }>("/friends/requests"),
  friendActivity: () => request<Activity[]>("/friends/activity"),
  acceptFriend: (username: string) => request(`/friends/${enc(username)}/accept`, { method: "POST" }),

  notifications: () => request<AppNotification[]>("/notifications"),
  unreadNotifications: () => request<{ count: number }>("/notifications/unread-count"),
  markNotificationsRead: () => request("/notifications/read", { method: "POST" }),

  listenLater: () => request<Item[]>("/library/listen-later"),
  isListenLater: (id: string) => request<{ saved: boolean }>(`/library/listen-later/${enc(id)}`),
  saveListenLater: (item: Item) =>
    request("/library/listen-later", {
      method: "POST",
      body: { item_id: item.item_id, item_type: item.item_type, title: item.title, artist: item.artist, artwork_url: item.artwork_url },
    }),
  unsaveListenLater: (id: string) => request(`/library/listen-later/${enc(id)}`, { method: "DELETE" }),

  report: (target: { target_type: "review"; review_id: number } | { target_type: "user"; username: string }, reason: string, note: string) =>
    request("/reports", { method: "POST", body: { ...target, reason, note } }),
  block: (username: string) => request(`/blocks/${enc(username)}`, { method: "POST" }),
  unblock: (username: string) => request(`/blocks/${enc(username)}`, { method: "DELETE" }),

  // Settings
  updateProfile: (display_name: string, bio: string, favorite_albums: Profile["favorite_albums"]) =>
    request<Profile>("/profiles/me", { method: "PUT", body: { display_name, bio, favorite_albums } }),
  privacy: () => request<Privacy>("/profiles/me/privacy"),
  setPrivacy: (settings: Privacy) => request<Privacy>("/profiles/me/privacy", { method: "PUT", body: settings }),
  changePassword: (current_password: string, new_password: string) =>
    request<Session>("/auth/password", { method: "PUT", body: { current_password, new_password } }),
  twoFactor: () => request<TwoFactorStatus>("/auth/2fa"),
  startTwoFactor: () => request<{ secret: string; otpauth_uri: string }>("/auth/2fa/setup", { method: "POST" }),
  enableTwoFactor: (code: string) => request<{ recovery_codes: string[] }>("/auth/2fa/enable", { method: "POST", body: { code } }),
  disableTwoFactor: (password: string, code: string) => request("/auth/2fa/disable", { method: "POST", body: { password, code } }),
  newRecoveryCodes: (code: string) => request<{ recovery_codes: string[] }>("/auth/2fa/recovery-codes", { method: "POST", body: { code } }),
  sessions: () => request<LoginSession[]>("/auth/sessions"),
  endSession: (id: string) => request(`/auth/sessions/${enc(id)}`, { method: "DELETE" }),
  email: () => request<EmailStatus>("/account/email"),
  setEmail: (email: string, password: string) => request<EmailStatus>("/account/email", { method: "PUT", body: { email, password } }),
  resendEmail: () => request<EmailStatus>("/account/email/resend", { method: "POST" }),
  blocked: () => request<BlockedAccount[]>("/blocks"),
  exportData: () => request<unknown>("/account/export"),
  deleteAccount: (password: string) => request("/account", { method: "DELETE", body: { password } }),

  recordListen: (track: Track) =>
    request("/activity/listens", {
      method: "POST",
      body: { item_id: track.item_id, item_type: "song", title: track.title, artist: track.artist, album_title: track.album_title, artwork_url: track.artwork_url },
    }),
};
