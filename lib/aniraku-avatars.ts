import { APP_CONFIG } from "@/lib/app-config";

const supabaseUrl = APP_CONFIG.supabaseUrl || "";
const BUCKET = "Anixen Avatars";

const FILES = [
  "01.png", "02.png", "03.png", "06.png", "07.png",
  "avatar-02.png", "avatar-04.png", "avatar-12.png", "avatar-17.png",
  "avatar-18.png", "avatar-20.png", "avatar-22.png", "avatar-23.png",
  "avatar2-08.png", "avatar2-10.png", "beerus.png", "vegeta.png",
  "File2.jpg", "File4.png", "File6.png", "File9.jpg", "user-00.jpeg",
  "user-01.jpeg", "user-02.jpeg", "user-04.jpeg", "user-07.jpeg", "user-08.jpeg",
] as const;

function storageUrl(name: string) {
  if (!supabaseUrl) return "";
  return `${supabaseUrl}/storage/v1/object/public/${encodeURIComponent(BUCKET)}/${encodeURIComponent(name)}`;
}

export const ANIRAKU_AVATARS = FILES.map((name, id) => ({ id, name, url: storageUrl(name) }));

export type AvatarUserLike = {
  id?: string | null;
  email?: string | null;
  user_metadata?: Record<string, any> | null;
  identities?: Array<{ identity_data?: Record<string, any> | null }> | null;
};

export type AvatarProfileLike = {
  id?: string | null;
  username?: string | null;
  display_name?: string | null;
  avatar_url?: string | null;
};

export const DEFAULT_USER_AVATAR_BG = "#141418";
export const DEFAULT_USER_AVATAR_BORDER = "rgba(255, 255, 255, 0.14)";
const TESTER_ACCOUNT_ID = "00000000-0000-4000-8000-000000000001";

const USER_AVATAR_COLORS = [
  "#2563EB",
  "#7C3AED",
  "#DB2777",
  "#D97706",
  "#0891B2",
  "#4F46E5",
  "#E11D48",
] as const;

export function avatarUrl(pathOrUrl?: string | null): string | null {
  if (!pathOrUrl) return null;
  const trimmed = pathOrUrl.trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith("http://") ||
    trimmed.startsWith("https://") ||
    trimmed.startsWith("data:") ||
    trimmed.startsWith("file:")
  ) {
    return trimmed;
  }
  const resolved = storageUrl(trimmed);
  return resolved ? resolved : null;
}

export function extractOAuthAvatarUrl(user?: AvatarUserLike | null): string | null {
  if (!user) return null;
  const meta = user.user_metadata || {};
  if (typeof meta.avatar_url === "string" && meta.avatar_url.trim()) return meta.avatar_url.trim();
  if (typeof meta.picture === "string" && meta.picture.trim()) return meta.picture.trim();
  const identityData = user.identities?.[0]?.identity_data || {};
  if (typeof identityData.avatar_url === "string" && identityData.avatar_url.trim()) return identityData.avatar_url.trim();
  if (typeof identityData.picture === "string" && identityData.picture.trim()) return identityData.picture.trim();
  return null;
}

export function resolveUserAvatarUrl(
  user?: AvatarUserLike | null,
  profile?: AvatarProfileLike | null,
): string | null {
  // Guard against stale profile from a previous account during account switch
  const matchedProfile =
    profile && (!user?.id || !profile.id || profile.id === user.id) ? profile : null;

  const dbAvatar = matchedProfile?.avatar_url?.trim();
  if (dbAvatar && !isDefaultAvatar(dbAvatar)) {
    const resolved = avatarUrl(dbAvatar);
    if (resolved) return resolved;
  }

  const oauthAvatar = extractOAuthAvatarUrl(user);
  if (oauthAvatar) {
    const resolved = avatarUrl(oauthAvatar);
    if (resolved) return resolved;
  }

  if (dbAvatar) {
    const resolved = avatarUrl(dbAvatar);
    if (resolved) return resolved;
  }

  return null;
}

export function getDefaultUserAvatarColor(seed?: string | null): string {
  const input = (seed || "").trim();
  const normalized = input.toLowerCase();
  // Tester account and unassigned default avatars share the Login Tester NimeWave charcoal surface (#141418).
  if (
    !input ||
    normalized === TESTER_ACCOUNT_ID ||
    normalized === "tester" ||
    normalized === "tester nimewave"
  ) {
    return DEFAULT_USER_AVATAR_BG;
  }
  let hash = 0;
  for (let i = 0; i < input.length; i += 1) {
    hash = (hash * 31 + input.charCodeAt(i)) >>> 0;
  }
  return USER_AVATAR_COLORS[hash % USER_AVATAR_COLORS.length];
}

export function defaultAvatar(seed = 0) {
  return ANIRAKU_AVATARS[Math.abs(seed) % ANIRAKU_AVATARS.length];
}

export function isDefaultAvatar(pathOrUrl?: string | null): boolean {
  if (!pathOrUrl) return true;
  return (
    pathOrUrl.includes("Anixen%20Avatars") ||
    pathOrUrl.includes("Anixen Avatars") ||
    FILES.some((f) => pathOrUrl.endsWith(f) || pathOrUrl.includes(`/${f}`))
  );
}
