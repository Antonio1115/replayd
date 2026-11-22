import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { api, setSessionToken, tokenStore, type Session, type User } from "./api";
import { registerForPush, unregisterForPush } from "./push";

type LoginResult = { done: true } | { challenge: string };

type Auth = {
  user: User | null;
  loading: boolean;
  login: (username: string, password: string) => Promise<LoginResult>;
  loginTwoFactor: (challenge: string, code: string) => Promise<void>;
  register: (username: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  /** After a password change: the server ended every session and gave this phone a new one. */
  replaceSession: (session: Session) => Promise<void>;
  /** After deleting the account: the server already ended the session, so just forget it here. */
  forget: () => Promise<void>;
};

const AuthContext = createContext<Auth | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);

  // On launch: load the saved token and ask the server whose it is (it may have been logged out elsewhere).
  useEffect(() => {
    (async () => {
      try {
        const saved = await tokenStore.get();
        if (saved) {
          setSessionToken(saved);
          const { user: current } = await api.session();
          if (current) {
            setUser(current);
            registerForPush();
          } else {
            setSessionToken(null);
            await tokenStore.set(null);
          }
        }
      } catch {
        // Offline at launch: stay logged out for now; the user can retry.
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const value = useMemo<Auth>(() => {
    const start = async (session: Session) => {
      setSessionToken(session.token);
      await tokenStore.set(session.token);
      setUser(session.user);
      registerForPush(); // asks for notification permission once, then registers this phone
    };
    return {
      user,
      loading,
      async login(username, password) {
        const result = await api.login(username, password);
        if ("two_factor_required" in result) return { challenge: result.challenge };
        await start(result);
        return { done: true };
      },
      async loginTwoFactor(challenge, code) {
        await start(await api.loginTwoFactor(challenge, code));
      },
      async register(username, password) {
        await start(await api.register(username, password));
      },
      async logout() {
        await unregisterForPush();
        await api.logout().catch(() => {});
        setSessionToken(null);
        await tokenStore.set(null);
        setUser(null);
      },
      async replaceSession(session) {
        setSessionToken(session.token);
        await tokenStore.set(session.token);
      },
      async forget() {
        setSessionToken(null);
        await tokenStore.set(null);
        setUser(null);
      },
    };
  }, [user, loading]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): Auth {
  const auth = useContext(AuthContext);
  if (!auth) throw new Error("useAuth must be used inside <AuthProvider>");
  return auth;
}
