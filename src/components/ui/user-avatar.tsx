import { useEffect, useMemo, useState } from "react";
import { cn } from "@/lib/utils";

const GOOGLE_AVATAR_COLORS = [
  "#1A73E8", // Google Blue
  "#D93025", // Google Red
  "#188038", // Google Green
  "#E37400", // Google Amber
  "#9334E6", // Google Purple
  "#00897B", // Teal
  "#C5221F", // Crimson
  "#039BE5", // Sky Blue
  "#7CB342", // Olive Green
  "#8E24AA", // Deep Violet
] as const;

function getFirstNameLetter(name?: string | null, email?: string | null): string {
  const firstWord = name?.trim().split(/\s+/)[0] || "";
  const alphaMatch = firstWord.match(/[A-Za-z0-9]/);
  if (alphaMatch) return alphaMatch[0].toUpperCase();

  const emailChar = email?.trim().match(/[A-Za-z0-9]/);
  if (emailChar) return emailChar[0].toUpperCase();

  return "M";
}

function getAvatarBgColor(seed: string): string {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return GOOGLE_AVATAR_COLORS[hash % GOOGLE_AVATAR_COLORS.length];
}

interface UserAvatarProps {
  photoURL?: string | null;
  name?: string | null;
  email?: string | null;
  className?: string;
  textClassName?: string;
}

/**
 * Renders the user's Google profile picture directly with `no-referrer`
 * (without storing it in the database) and shows an instant Google-style
 * capital first-letter badge with a deterministic background color while
 * loading or when no image is available.
 */
export function UserAvatar({
  photoURL,
  name,
  email,
  className,
  textClassName,
}: UserAvatarProps) {
  const [loaded, setLoaded] = useState(false);
  const [errored, setErrored] = useState(false);

  useEffect(() => {
    setLoaded(false);
    setErrored(false);
  }, [photoURL]);

  const letter = useMemo(() => getFirstNameLetter(name, email), [name, email]);
  const bgColor = useMemo(
    () => getAvatarBgColor((name || email || "markme").trim().toLowerCase()),
    [name, email]
  );

  return (
    <div
      className={cn(
        "relative flex shrink-0 items-center justify-center overflow-hidden rounded-full select-none text-white font-bold",
        className
      )}
      style={{ backgroundColor: bgColor }}
      aria-label={name || email || "User avatar"}
    >
      <span className={cn("leading-none", textClassName)}>{letter}</span>
      {photoURL && !errored && (
        <img
          src={photoURL}
          alt={name || "Profile"}
          referrerPolicy="no-referrer"
          decoding="async"
          loading="eager"
          onLoad={() => setLoaded(true)}
          onError={() => setErrored(true)}
          className={cn(
            "absolute inset-0 h-full w-full object-cover transition-opacity duration-200",
            loaded ? "opacity-100" : "opacity-0"
          )}
        />
      )}
    </div>
  );
}
