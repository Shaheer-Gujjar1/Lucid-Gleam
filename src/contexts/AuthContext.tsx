import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { AuthProfile, UserRole, subscribeToAuth, signOutUser, signInAsDemo, getDemoProfile } from "@/lib/auth";

interface AuthContextValue {
  profile: AuthProfile | null;
  loading: boolean;
  signOut: () => Promise<void>;
  // TEMP_DEV_DEMO: Remove signInDemo before production
  signInDemo: (role: UserRole) => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [profile, setProfile] = useState<AuthProfile | null>(() => getDemoProfile());
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = subscribeToAuth((nextProfile) => {
      setProfile(nextProfile);
      setLoading(false);
    });
    return unsubscribe;
  }, []);

  // TEMP_DEV_DEMO: Remove signInDemo before production
  const signInDemo = (role: UserRole) => {
    setProfile(signInAsDemo(role));
    setLoading(false);
  };

  const handleSignOut = async () => {
    await signOutUser();
    setProfile(null);
  };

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
