import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
} from "react";
import {
  getAuthToken,
  registerUnauthorizedHandler,
  setAuthToken,
} from "../lib/apiClient";
import { authService } from "../services/authService";
import { adminService } from "../services/adminService";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoading, setIsLoading] = useState(() => Boolean(getAuthToken()));
  const [sessionExpired, setSessionExpired] = useState(false);

  useEffect(() => {
    const unregister = registerUnauthorizedHandler(() => {
      setUser(null);
      setSessionExpired(true);
    });
    return unregister;
  }, []);

  useEffect(() => {
    const token = getAuthToken();
    if (!token) return undefined;

    let cancelled = false;
    authService
      .getMe()
      .then((res) => {
        if (!cancelled && res?.user) {
          setUser(res.user);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setAuthToken(null);
          setUser(null);
        }
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, []);

  const login = useCallback(async (credentials) => {
    const res = await authService.login(credentials);
    if (res?.accessToken) {
      setAuthToken(res.accessToken);
    }
    if (res?.user) {
      setUser(res.user);
    }
    setSessionExpired(false);
    return res;
  }, []);

  const adminLogin = useCallback(async (credentials) => {
    const res = await adminService.login(credentials);
    if (res?.accessToken) {
      setAuthToken(res.accessToken);
    }
    if (res?.user) {
      setUser(res.user);
    }
    setSessionExpired(false);
    return res;
  }, []);

  const signup = useCallback((payload) => authService.signup(payload), []);

  const verifyOtp = useCallback(async ({ email, code, purpose = "signup" }) => {
    const res = await authService.verifyOtp({ email, code, purpose });
    if (res?.accessToken) {
      setAuthToken(res.accessToken);
    }
    if (res?.user) {
      setUser(res.user);
    }
    setSessionExpired(false);
    return res;
  }, []);

  const resendOtp = useCallback(
    ({ email, purpose = "signup" }) => authService.resendOtp({ email, purpose }),
    [],
  );

  const forgotPassword = useCallback(
    ({ email }) => authService.forgotPassword({ email }),
    [],
  );

  const resetPassword = useCallback(
    ({ email, code, newPassword }) =>
      authService.resetPassword({ email, code, newPassword }),
    [],
  );

  const refreshUser = useCallback(async () => {
    const res = await authService.getMe();
    if (res?.user) {
      setUser(res.user);
    }
    return res?.user ?? null;
  }, []);

  const logout = useCallback(async () => {
    try {
      await authService.logout();
    } finally {
      setAuthToken(null);
      setUser(null);
      setSessionExpired(false);
    }
  }, []);

  const value = useMemo(
    () => ({
      user,
      setUser,
      isAuthenticated: Boolean(user),
      isLoading,
      sessionExpired,
      login,
      adminLogin,
      signup,
      verifyOtp,
      resendOtp,
      forgotPassword,
      resetPassword,
      refreshUser,
      logout,
    }),
    [
      user,
      isLoading,
      sessionExpired,
      login,
      adminLogin,
      signup,
      verifyOtp,
      resendOtp,
      forgotPassword,
      resetPassword,
      refreshUser,
      logout,
    ],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return ctx;
}
