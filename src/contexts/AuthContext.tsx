import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { AuthProfile, UserRole, subscribeToAuth, signOutUser, signInAsDemo, getDemoProfile } from "@/lib/auth";

export const TEACHER_INACTIVITY_TIMEOUT_MS = 12 * 60 * 1000;
const LAST_ACTIVITY_KEY = "markme-teacher-last-activity";

interface AuthContextValue {
  profile: AuthProfile | null;
  loading: boolean;
  signOut: () => Promise<void>;
  // TEMP_DEV_DEMO: Remove signInDemo before production
  signInDemo: (role: UserRole) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<AuthProfile | null>(() => getDemoProfile());
  const [loading, setLoading] = useState(true);
  const expiringRef = useRef(false);

  useEffect(() => {
    const unsubscribe = subscribeToAuth((nextProfile) => {
      setProfile(nextProfile);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // TEMP_DEV_DEMO: Remove signInDemo before production
  const signInDemo = async (role: UserRole) => {
    try {
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    } catch {
      // Ignore storage errors
    }
    const demoProfile = await signInAsDemo(role);
    setProfile(demoProfile);
    setLoading(false);
  };

  const handleSignOut = useCallback(async () => {
    try {
      localStorage.removeItem(LAST_ACTIVITY_KEY);
    } catch {
      // Ignore storage errors
    }
    await signOutUser();
    setProfile(null);
  }, []);

  // Auto-expire teacher sessions after 12 minutes of inactivity (students never auto-logout)
  useEffect(() => {
    if (profile?.role !== "teacher") return;
    expiringRef.current = false;

    const getLastActivity = (): number => {
      try {
        const stored = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
        return Number.isFinite(stored) && stored > 0 ? stored : Date.now();
      } catch {
        return Date.now();
      }
    };

    const expireSession = async () => {
      if (expiringRef.current) return;
      expiringRef.current = true;
      await handleSignOut();
      toast.warning("Session expired after 12 minutes of inactivity. Please sign in again.");
    };

    // Check if an existing persisted session already exceeded 12 mins while closed/sleeping
    try {
      const existing = Number(localStorage.getItem(LAST_ACTIVITY_KEY));
      if (Number.isFinite(existing) && existing > 0 && Date.now() - existing >= TEACHER_INACTIVITY_TIMEOUT_MS) {
        void expireSession();
        return;
      }
      localStorage.setItem(LAST_ACTIVITY_KEY, String(Date.now()));
    } catch {
      // Ignore storage errors
    }

    let lastWrite = Date.now();
    const recordActivity = () => {
      const now = Date.now();
      if (now - lastWrite < 5000) return;
      lastWrite = now;
      try {
        localStorage.setItem(LAST_ACTIVITY_KEY, String(now));
      } catch {
        // Ignore storage errors
      }
    };

    const checkInactivity = () => {
      if (Date.now() - getLastActivity() >= TEACHER_INACTIVITY_TIMEOUT_MS) {
        void expireSession();
      }
    };

    const onVisibilityOrFocus = () => {
      if (document.visibilityState === "visible") {
        checkInactivity();
      }
    };

    const events: ReadonlyArray<keyof WindowEventMap> = [
      "pointerdown",
      "keydown",
      "touchstart",
      "scroll",
      "mousemove",
    ];
    events.forEach((evt) => window.addEventListener(evt, recordActivity, { passive: true }));
    document.addEventListener("visibilitychange", onVisibilityOrFocus);
    window.addEventListener("focus", onVisibilityOrFocus);
    const interval = window.setInterval(checkInactivity, 15_000);

    return () => {
      events.forEach((evt) => window.removeEventListener(evt, recordActivity));
      document.removeEventListener("visibilitychange", onVisibilityOrFocus);
      window.removeEventListener("focus", onVisibilityOrFocus);
      window.clearInterval(interval);
    };
  }, [profile?.role, profile?.uid, handleSignOut]);

  return (
    <AuthContext.Provider value={{ profile, loading, signOut: handleSignOut, signInDemo }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used within AuthProvider");
  }
  return ctx;
}
