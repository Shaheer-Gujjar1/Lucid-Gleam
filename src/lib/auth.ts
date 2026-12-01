import { signInWithPopup, signOut as firebaseSignOut, onAuthStateChanged, deleteUser, User } from "firebase/auth";
import { auth, googleProvider } from "./firebase";

export type UserRole = "admin" | "teacher" | "student";

export interface AuthProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  initials: string;
  role: UserRole;
}

// Allowlisted admin emails
export const ADMIN_EMAILS: ReadonlyArray<string> = [
  "chaudharyshaheer382@gmail.com",
];

export const ALLOWED_DOMAINS = {
  teacher: "teacher.uol.edu.pk",
  student: "student.uol.edu.pk",
} as const;

export function resolveRoleFromEmail(email: string | null | undefined): UserRole | null {
  if (!email) return null;
  const normalized = email.trim().toLowerCase();
  if (ADMIN_EMAILS.includes(normalized)) return "admin";

  const atIndex = normalized.lastIndexOf("@");
  if (atIndex === -1) return null;
  const domain = normalized.slice(atIndex + 1);

  if (domain === ALLOWED_DOMAINS.teacher) return "teacher";
  if (domain === ALLOWED_DOMAINS.student) return "student";
  return null;
}

function getInitials(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0]?.slice(0, 2) || email.slice(0, 2)).toUpperCase();
}

export function buildAuthProfile(user: User): AuthProfile | null {
  const role = resolveRoleFromEmail(user.email);
  if (!role || !user.email) return null;
  const displayName = user.displayName || user.email.split("@")[0];
  return {
    uid: user.uid,
    email: user.email,
    displayName,
    photoURL: user.photoURL,
    initials: getInitials(displayName, user.email),
    role,
  };
}

export async function signInWithGoogleUOL(): Promise<AuthProfile> {
  const result = await signInWithPopup(auth, googleProvider);
  const profile = buildAuthProfile(result.user);
  if (!profile) {
    try {
      // Remove unauthorized user record from Firebase Auth immediately
      await deleteUser(result.user);
    } catch {
      await firebaseSignOut(auth);
    }
    throw new Error(
      `Access restricted. Please sign in with @${ALLOWED_DOMAINS.student}, @${ALLOWED_DOMAINS.teacher}, or an authorized admin account.`
    );
  }
  return profile;
}

// TEMP_DEV_DEMO: Remove DEMO_STORAGE_KEY, DEMO_PROFILES, getDemoProfile, signInAsDemo before production
const DEMO_STORAGE_KEY = "temp-dev-demo-role";

export const DEMO_PROFILES: Record<UserRole, AuthProfile> = {
  teacher: {
    uid: "demo-teacher",
    email: "demo.teacher@teacher.uol.edu.pk",
    displayName: "Demo Teacher",
    photoURL: null,
    initials: "DT",
    role: "teacher",
  },
  student: {
    uid: "demo-student",
    email: "demo.student@student.uol.edu.pk",
    displayName: "Demo Student",
    photoURL: null,
    initials: "DS",
    role: "student",
  },
  admin: {
    uid: "demo-admin",
    email: "chaudharyshaheer382@gmail.com",
    displayName: "Demo Admin",
    photoURL: null,
    initials: "DA",
    role: "admin",
  },
};

export function getDemoProfile(): AuthProfile | null {
  try {
    const role = sessionStorage.getItem(DEMO_STORAGE_KEY) as UserRole | null;
    return role && DEMO_PROFILES[role] ? DEMO_PROFILES[role] : null;
  } catch {
    return null;
  }
}

export function signInAsDemo(role: UserRole): AuthProfile {
  try {
    sessionStorage.setItem(DEMO_STORAGE_KEY, role);
  } catch {
    // Ignore storage errors
  }
  return DEMO_PROFILES[role];
}

export async function signOutUser(): Promise<void> {
  // TEMP_DEV_DEMO: Remove sessionStorage cleanup before production
  try {
    sessionStorage.removeItem(DEMO_STORAGE_KEY);
  } catch {
    // Ignore
  }
  await firebaseSignOut(auth);
}

export function subscribeToAuth(callback: (profile: AuthProfile | null) => void): () => void {
  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      // TEMP_DEV_DEMO: Remove getDemoProfile() fallback before production
      callback(getDemoProfile());
      return;
    }
    const profile = buildAuthProfile(user);
    if (!profile) {
      await firebaseSignOut(auth);
      callback(null);
      return;
    }
    callback(profile);
  });
}
