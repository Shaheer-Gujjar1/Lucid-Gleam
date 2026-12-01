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
