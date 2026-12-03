import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  DEFAULT_USER_AVATAR_BG,
  avatarUrl,
  extractOAuthAvatarUrl,
  getDefaultUserAvatarColor,
  resolveUserAvatarUrl,
} from "@/lib/aniraku-avatars";
import { LEVEL_TIERS, getTierForLevel } from "@/lib/user-tier";

describe("Per-user avatar resolution & isolation", () => {
  it("prioritizes each user's custom DB avatar_url over Google OAuth metadata", () => {
    const userA = {
      id: "user-a",
      user_metadata: { avatar_url: "https://lh3.googleusercontent.com/user-a-google.jpg" },
    };
    const profileA = {
      id: "user-a",
      avatar_url: "https://cdn.example.com/custom-a.png",
    };
    expect(resolveUserAvatarUrl(userA, profileA)).toBe("https://cdn.example.com/custom-a.png");
  });

  it("falls back to Google OAuth photo when DB profile has no avatar or only placeholder", () => {
    const userB = {
      id: "user-b",
      identities: [{ identity_data: { picture: "https://lh3.googleusercontent.com/user-b.jpg" } }],
    };
    expect(resolveUserAvatarUrl(userB, { id: "user-b", avatar_url: null })).toBe(
      "https://lh3.googleusercontent.com/user-b.jpg"
    );
    expect(resolveUserAvatarUrl(userB, { id: "user-b", avatar_url: "01.png" })).toBe(
      "https://lh3.googleusercontent.com/user-b.jpg"
    );
  });

  it("returns null (per-user initial fallback, never empty string or App Icon) when a user has no photo", () => {
    const userNoPhoto = { id: "user-no-photo", email: "nophoto@example.com" };
    const profileNoPhoto = { id: "user-no-photo", avatar_url: null };
    expect(resolveUserAvatarUrl(userNoPhoto, profileNoPhoto)).toBeNull();
    expect(avatarUrl("")).toBeNull();
    expect(avatarUrl("   ")).toBeNull();
    expect(extractOAuthAvatarUrl(null)).toBeNull();
  });

  it("prevents stale profile avatar from User A leaking onto User B on account switch", () => {
    const userB = {
      id: "user-b",
      user_metadata: { avatar_url: "https://lh3.googleusercontent.com/user-b.jpg" },
    };
    const staleProfileA = {
      id: "user-a",
      avatar_url: "https://cdn.example.com/custom-a.png",
    };
    expect(resolveUserAvatarUrl(userB, staleProfileA)).toBe(
      "https://lh3.googleusercontent.com/user-b.jpg"
    );
  });

  it("immediately reflects an updated profile avatar URL", () => {
    const testerUser = { id: "00000000-0000-4000-8000-000000000001" };
    const before = { id: testerUser.id, avatar_url: null };
    const after = { id: testerUser.id, avatar_url: "https://cdn.example.com/new-tester-avatar.webp" };
    expect(resolveUserAvatarUrl(testerUser, before)).toBeNull();
    expect(resolveUserAvatarUrl(testerUser, after)).toBe(
      "https://cdn.example.com/new-tester-avatar.webp"
    );
  });

  it("produces deterministic per-user fallback colors and matches Login Tester charcoal (#141418)", () => {
    const colorA = getDefaultUserAvatarColor("user-a");
    const colorA2 = getDefaultUserAvatarColor("user-a");
    expect(colorA).toBe(colorA2);
    expect(colorA).toMatch(/^#[0-9A-F]{6}$/i);

    expect(DEFAULT_USER_AVATAR_BG).toBe("#141418");
    expect(getDefaultUserAvatarColor("00000000-0000-4000-8000-000000000001")).toBe("#141418");
    expect(getDefaultUserAvatarColor("tester")).toBe("#141418");
    expect(getDefaultUserAvatarColor("Tester NimeWave")).toBe("#141418");
  });

  it("enforces white Switch thumb colors on Settings and consistent Tester fallback in Profile & Top Nav", () => {
    const root = path.resolve(__dirname, "..");
    const settingsSrc = fs.readFileSync(path.join(root, "app/settings.tsx"), "utf8");
    const switchMatches = settingsSrc.match(/<Switch\b/g) ?? [];
    const activeThumbMatches = settingsSrc.match(/activeThumbColor:\s*"#FFFFFF"/g) ?? [];
    const thumbMatches = settingsSrc.match(/thumbColor="#FFFFFF"/g) ?? [];
    expect(switchMatches.length).toBeGreaterThan(0);
    expect(activeThumbMatches.length).toBe(switchMatches.length);
    expect(thumbMatches.length).toBe(switchMatches.length);

    const profileSrc = fs.readFileSync(path.join(root, "app/(tabs)/profile.tsx"), "utf8");
    expect(profileSrc).toContain("fallbackColor={avatarFallbackColor}");
    expect(profileSrc).not.toContain("#65A30D");

    const borderAvatarSrc = fs.readFileSync(path.join(root, "components/border-avatar.tsx"), "utf8");
    expect(borderAvatarSrc).toContain('backgroundColor: "#141418"');
  });
});

describe("NimeWave 10-Tier Emblem Progression", () => {
  it("defines 10 unique tiers from Stone (1) to Eternal (10) with distinct colors", () => {
    expect(LEVEL_TIERS).toHaveLength(10);
    const ids = LEVEL_TIERS.map((t) => t.id);
    const names = new Set(LEVEL_TIERS.map((t) => t.name));
    const colors = new Set(LEVEL_TIERS.map((t) => t.color.toUpperCase()));
    expect(ids).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    expect(names.size).toBe(10);
    expect(colors.size).toBe(10);
  });

  it("resolves accurate tiers across all level boundaries", () => {
    expect(getTierForLevel(1).currentTier.name).toBe("Stone");
    expect(getTierForLevel(3).currentTier.name).toBe("Bronze");
    expect(getTierForLevel(5).currentTier.name).toBe("Silver");
    expect(getTierForLevel(12).currentTier.name).toBe("Gold");
    expect(getTierForLevel(25).currentTier.name).toBe("Emerald");
    expect(getTierForLevel(40).currentTier.name).toBe("Sapphire");
    expect(getTierForLevel(60).currentTier.name).toBe("Amethyst");
    expect(getTierForLevel(80).currentTier.name).toBe("Ruby Star");
    expect(getTierForLevel(120).currentTier.name).toBe("Celestial");
    const eternal = getTierForLevel(150);
    expect(eternal.currentTier.name).toBe("Eternal");
    expect(eternal.nextTier).toBeNull();
    expect(eternal.progressPercent).toBe(100);
  });
});
