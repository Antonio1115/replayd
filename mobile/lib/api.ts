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
};
export type Shelf = { id: string; title: string; subtitle: string; items: Item[]; ranked: boolean };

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
};
