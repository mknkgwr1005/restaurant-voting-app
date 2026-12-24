import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { authApi, type AuthUser } from "../api/auth";

const allowMock = import.meta.env.DEV &&
  ["localhost", "127.0.0.1", "[::1]"].includes(window.location.hostname);
const mockKey = "auth.mock";
const mockUser: AuthUser = { id: 1, email: "user1@example.com" };

type AuthContextType = {
  user: AuthUser | null;
  authLoading: boolean;
  authError: boolean;
  login: (email: string, password: string) => Promise<void>;
  mockLogin?: () => void;
  logout: () => Promise<void>;
};

const AuthContext = createContext<AuthContextType | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth は AuthProvider 内で使用してください");
  return context;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authLoading, setAuthLoading] = useState(true);
  const [authError, setAuthError] = useState(false);

  useEffect(() => {
    if (allowMock && sessionStorage.getItem(mockKey)) {
      setUser(mockUser);
      setAuthLoading(false);
      return;
    }

    let active = true;
    authApi.getMe()
      .then((profile) => {
        if (active) setUser(profile);
      })
      .catch(() => {
        if (active) setAuthError(true);
      })
      .finally(() => {
        if (active) setAuthLoading(false);
      });
    return () => { active = false; };
  }, []);

  async function login(email: string, password: string) {
    setUser(await authApi.login(email, password));
    setAuthError(false);
  }

  const mockLogin = allowMock ? () => {
    sessionStorage.setItem(mockKey, "1");
    setUser(mockUser);
    setAuthError(false);
  } : undefined;

  async function logout() {
    if (allowMock && sessionStorage.getItem(mockKey)) {
      sessionStorage.removeItem(mockKey);
    } else {
      await authApi.logout();
    }
    setUser(null);
    setAuthError(false);
  }

  return (
    <AuthContext.Provider value={{ user, authLoading, authError, login, mockLogin, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
