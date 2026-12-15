import {
  signInWithPopup,
  signInWithRedirect,
  getRedirectResult,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  deleteUser,
  GoogleAuthProvider,
  signInWithCredential,
  signInAnonymously,
  User,
} from "firebase/auth";
import { Capacitor } from "@capacitor/core";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { auth, googleProvider } from "./firebase";
import { isSapId } from "./studentUtils";
import { resetTeacherCloudSyncState } from "./teacherCloudSync";

export type UserRole = "teacher" | "student";

export interface AuthProfile {
  uid: string;
  email: string;
  displayName: string;
  photoURL: string | null;
  initials: string;
  role: UserRole;
}

export const ALLOWED_DOMAINS = {
  teacher: "teacher.uol.edu.pk",
  student: "student.uol.edu.pk",
} as const;

export function resolveRoleFromEmail(email: string | null | undefined): UserRole | null {
  if (!email) return null;
  const normalized = email.trim().toLowerCase();

  const atIndex = normalized.lastIndexOf("@");
  if (atIndex === -1) return null;
  const domain = normalized.slice(atIndex + 1);

  if (domain !== "uol.edu.pk" && !domain.endsWith(".uol.edu.pk")) {
    return null;
  }

  const uolIndex = domain.indexOf(".uol");
  const subdomainPart = uolIndex > 0 ? domain.slice(0, uolIndex) : "";
  if (subdomainPart.includes("student")) {
    return "student";
  }
  return "teacher";
}

function getInitials(name: string, email: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) {
    return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  }
  return (parts[0]?.slice(0, 2) || email.slice(0, 2)).toUpperCase();
}

function resolveGoogleDisplayName(user: User, role: UserRole): string {
  const candidates = [
    user.displayName,
    ...(user.providerData?.map((p) => p?.displayName) ?? []),
  ];
  for (const candidate of candidates) {
    const trimmed = candidate?.trim();
    if (trimmed && !isSapId(trimmed)) {
      return trimmed;
    }
  }
  const emailPrefix = user.email?.split("@")[0]?.trim();
  if (emailPrefix && !isSapId(emailPrefix)) {
    return emailPrefix;
  }
  return role === "teacher" ? "Teacher" : "Student";
}

export function buildAuthProfile(user: User): AuthProfile | null {
  const role = resolveRoleFromEmail(user.email);
  if (!role || !user.email) return null;
  const displayName = resolveGoogleDisplayName(user, role);
  return {
    uid: user.uid,
    email: user.email,
    displayName,
    photoURL: user.photoURL,
    initials: getInitials(displayName, user.email),
    role,
  };
}

const SIGNIN_ATTEMPTS_KEY = "markme-signin-rate-limit";
const MAX_SIGNIN_ATTEMPTS = 5;
const SIGNIN_WINDOW_MS = 60_000;
const SIGNIN_COOLDOWN_MS = 30_000;

interface RateLimitState {
  timestamps: number[];
  blockedUntil: number;
}

function readRateLimitState(): RateLimitState {
  try {
    const raw = sessionStorage.getItem(SIGNIN_ATTEMPTS_KEY);
    if (!raw) return { timestamps: [], blockedUntil: 0 };
    const parsed = JSON.parse(raw) as Partial<RateLimitState>;
    return {
      timestamps: Array.isArray(parsed.timestamps) ? parsed.timestamps : [],
      blockedUntil: typeof parsed.blockedUntil === "number" ? parsed.blockedUntil : 0,
    };
  } catch {
    return { timestamps: [], blockedUntil: 0 };
  }
}

function recordFailedSignInAttempt(): void {
  const now = Date.now();
  const state = readRateLimitState();
  const recent = state.timestamps.filter((t) => now - t < SIGNIN_WINDOW_MS);
  recent.push(now);
  const blockedUntil = recent.length >= MAX_SIGNIN_ATTEMPTS ? now + SIGNIN_COOLDOWN_MS : 0;
  try {
    sessionStorage.setItem(SIGNIN_ATTEMPTS_KEY, JSON.stringify({ timestamps: recent, blockedUntil }));
  } catch {
    // Ignore storage errors
  }
}

function clearRateLimitState(): void {
  try {
    sessionStorage.removeItem(SIGNIN_ATTEMPTS_KEY);
  } catch {
    // Ignore
  }
}

export async function signInWithGoogleUOL(): Promise<AuthProfile | null> {
  const now = Date.now();
  const rateState = readRateLimitState();
  if (rateState.blockedUntil > now) {
    const waitSec = Math.ceil((rateState.blockedUntil - now) / 1000);
    throw new Error(`Too many sign-in attempts. Please wait ${waitSec}s and try again.`);
  }

  let signedInUser: User | null = null;
  try {
    if (Capacitor.isNativePlatform()) {
      const nativeResult = await FirebaseAuthentication.signInWithGoogle();
      const idToken = nativeResult.credential?.idToken;
      if (!idToken) {
        throw new Error(
          "Google Sign-In could not complete in the app. Ensure android/app/google-services.json is configured."
        );
      }
      const credential = GoogleAuthProvider.credential(idToken);
      const result = await signInWithCredential(auth, credential);
      signedInUser = result.user;
    } else {
      const result = await signInWithPopup(auth, googleProvider);
      signedInUser = result.user;
    }
  } catch (err) {
    recordFailedSignInAttempt();
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: string }).code)
        : "";
    if (code === "auth/too-many-requests") {
      throw new Error("Too many sign-in attempts. Please wait a minute and try again.");
    }
    if (
      !Capacitor.isNativePlatform() &&
      (code === "auth/popup-blocked" ||
        code === "auth/operation-not-supported-in-this-environment")
    ) {
      await signInWithRedirect(auth, googleProvider);
      return null;
    }
    if (code === "auth/unauthorized-domain") {
      throw new Error("This domain is not authorized for Google Sign-In.");
    }
    if (code === "auth/popup-closed-by-user" || code === "auth/cancelled-popup-request") {
      throw new Error("Sign-in popup was closed before completing.");
    }
    throw err;
  }

  const profile = buildAuthProfile(signedInUser);
  if (!profile) {
    recordFailedSignInAttempt();
    if (Capacitor.isNativePlatform()) {
      await FirebaseAuthentication.signOut().catch(() => {});
    }
    try {
      // Remove unauthorized user record from Firebase Auth immediately
      await deleteUser(signedInUser);
    } catch {
      await firebaseSignOut(auth);
    }
    throw new Error(
      "Access restricted. Please sign in with your @uol.edu.pk or @*.uol.edu.pk Google account."
    );
  }
  clearRateLimitState();
  return profile;
}

export async function signOutUser(): Promise<void> {
  // TEMP_DEV_DEMO: Remove sessionStorage cleanup before production
  try {
    sessionStorage.removeItem(DEMO_STORAGE_KEY);
  } catch {
    // Ignore
  }
  if (Capacitor.isNativePlatform()) {
    await FirebaseAuthentication.signOut().catch(() => {});
  }
  resetTeacherCloudSyncState();
  if (auth.currentUser?.isAnonymous) {
    try {
      await deleteUser(auth.currentUser);
      return;
    } catch {
      // Fall back to signOut if deleteUser requires recent login
    }
  }
  await firebaseSignOut(auth);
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
};

export function getDemoProfile(): AuthProfile | null {
  try {
    const role = sessionStorage.getItem(DEMO_STORAGE_KEY) as UserRole | null;
    return role === "teacher" ? DEMO_PROFILES.teacher : null;
  } catch {
    return null;
  }
}

let lastDemoAuthError: string | null = null;

export function getDemoAuthError(): string | null {
  return lastDemoAuthError;
}

export async function signInAsDemo(role: UserRole): Promise<AuthProfile> {
  if (role !== "teacher") {
    throw new Error("Only Demo Teacher is enabled.");
  }
  try {
    sessionStorage.setItem(DEMO_STORAGE_KEY, "teacher");
  } catch {
    // Ignore storage errors
  }
  lastDemoAuthError = null;
  if (!auth.currentUser) {
    try {
      const cred = await signInAnonymously(auth);
      return { ...DEMO_PROFILES.teacher, uid: cred.user.uid };
    } catch (err) {
      const code =
        err && typeof err === "object" && "code" in err
          ? String((err as { code?: string }).code)
          : err instanceof Error
            ? err.message
            : "unknown";
      lastDemoAuthError = code;
      console.warn("[Demo Auth] Anonymous sign-in failed:", code, err);
    }
  }
  return {
    ...DEMO_PROFILES.teacher,
    uid: auth.currentUser?.uid || DEMO_PROFILES.teacher.uid,
  };
}

export function subscribeToAuth(callback: (profile: AuthProfile | null) => void): () => void {
  void getRedirectResult(auth)
    .then(async (result) => {
      if (!result?.user) return;
      const profile = buildAuthProfile(result.user);
      if (!profile) {
        try {
          await deleteUser(result.user);
        } catch {
          await firebaseSignOut(auth);
        }
      }
    })
    .catch(() => {});

  let restoringDemoAnon = false;

  return onAuthStateChanged(auth, async (user) => {
    if (!user) {
      // TEMP_DEV_DEMO: Remove getDemoProfile() fallback before production
      const demo = getDemoProfile();
      if (demo && !restoringDemoAnon) {
        restoringDemoAnon = true;
        try {
          const cred = await signInAnonymously(auth);
          lastDemoAuthError = null;
          callback({ ...demo, uid: cred.user.uid });
          return;
        } catch (err) {
          const code =
            err && typeof err === "object" && "code" in err
              ? String((err as { code?: string }).code)
              : err instanceof Error
                ? err.message
                : "unknown";
          lastDemoAuthError = code;
          console.warn("[Demo Auth] Anonymous sign-in failed:", code, err);
        }
      }
      callback(demo);
      return;
    }
    if (user.isAnonymous && getDemoProfile()) {
      callback({ ...DEMO_PROFILES.teacher, uid: user.uid });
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
