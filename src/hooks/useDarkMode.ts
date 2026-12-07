import { useCallback, useEffect, useState } from "react";

const THEME_CHANGE_EVENT = "markme-theme-change";

function getInitialDarkMode(): boolean {
  if (typeof document === "undefined") return false;
  return (
    document.documentElement.classList.contains("dark") ||
    localStorage.getItem("darkMode") === "true"
  );
}

function applyDarkMode(next: boolean) {
  document.documentElement.classList.toggle("dark", next);
  localStorage.setItem("darkMode", String(next));
}

/**
 * Shared dark mode hook that synchronizes theme state across AppSidebar,
 * AppLayout, SettingsPage, and cross-tab storage updates.
 */
export function useDarkMode() {
  const [isDark, setIsDark] = useState<boolean>(getInitialDarkMode);

  useEffect(() => {
    const onThemeEvent = (e: Event) => {
      const next = (e as CustomEvent<boolean>).detail;
      setIsDark(Boolean(next));
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === "darkMode") {
        const next = e.newValue === "true";
        document.documentElement.classList.toggle("dark", next);
        setIsDark(next);
      }
    };

    window.addEventListener(THEME_CHANGE_EVENT, onThemeEvent);
    window.addEventListener("storage", onStorage);
    return () => {
      window.removeEventListener(THEME_CHANGE_EVENT, onThemeEvent);
      window.removeEventListener("storage", onStorage);
    };
  }, []);

  const setDarkMode = useCallback((next: boolean) => {
    applyDarkMode(next);
    setIsDark(next);
    window.dispatchEvent(new CustomEvent(THEME_CHANGE_EVENT, { detail: next }));
  }, []);

  const toggleDarkMode = useCallback(() => {
    setDarkMode(!getInitialDarkMode());
  }, [setDarkMode]);

  return { isDark, setDarkMode, toggleDarkMode };
}
