import { useEffect, useState } from "react";
import type { ReactNode } from "react";
import { api, TOKEN_KEY } from "../lib/api";
import type { AuthUser, LoginResponse } from "../types/auth";
import { AuthContext } from "./auth-context";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [token, setToken] = useState<string | null>(null);
  const [loading, setLoading] = useState<boolean>(() =>
    Boolean(localStorage.getItem(TOKEN_KEY)),
  );

  useEffect(() => {
    const storedToken = localStorage.getItem(TOKEN_KEY);
    if (!storedToken) {
      return;
    }

    let active = true;

    api
      .get<{ user: AuthUser }>("/api/auth/me")
      .then((res) => {
        if (active) {
          setToken(storedToken);
          setUser(res.data.user);
        }
      })
      .catch(() => {
        if (active) {
          localStorage.removeItem(TOKEN_KEY);
          setToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (active) {
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, []);

  async function login(email: string, password: string): Promise<AuthUser> {
    const res = await api.post<LoginResponse>("/api/auth/login", {
      email,
      password,
    });
    localStorage.setItem(TOKEN_KEY, res.data.token);
    setToken(res.data.token);
    setUser(res.data.user);
    return res.data.user;
  }

  async function logout(): Promise<void> {
    try {
      await api.post("/api/auth/logout");
    } catch {
      // Clear local session even if the token already expired or server is unreachable
    } finally {
      localStorage.removeItem(TOKEN_KEY);
      setToken(null);
      setUser(null);
    }
  }

  return (
    <AuthContext.Provider value={{ user, token, loading, login, logout }}>
      {children}
    </AuthContext.Provider>
  );
}
