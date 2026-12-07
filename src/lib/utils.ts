import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

const INTERNAL_ERROR_PATTERN =
  /(firebase|firestore|permission-denied|missing or insufficient permissions|auth\/|err_|quotaexceeded|syntaxerror|typeerror|referenceerror|networkerror|failed to fetch)/i;

/**
 * Masks internal SDK, network, or debug error strings with a generic user-facing fallback.
 */
export function getSafeErrorMessage(err: unknown, fallback: string): string {
  if (err instanceof Error && err.message && !INTERNAL_ERROR_PATTERN.test(err.message)) {
    return err.message;
  }
  return fallback;
}

/**
 * Generates a crisp 2-letter uppercase monogram from a class, subject, or institute name.
 */
export function getMonogram(text?: string | null): string {
  const words = (text || "").trim().split(/[\s·-]+/).filter((w) => /[a-zA-Z0-9]/.test(w));
  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  return (words[0]?.slice(0, 2) || "MM").toUpperCase();
}
