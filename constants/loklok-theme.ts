/**
 * Centralized Design System for NimeWave Replica Loklok.
 * Deep neutral cinema dark surfaces paired with refined indigo-violet accents
 * for high contrast, clear hierarchy, and zero harsh neon glare.
 */
export const LOKLOK = {
  // Core surfaces (distinct depth levels)
  bg: "#0B0C10",
  bgElevated: "#11131A",
  surface: "#151822",
  surfaceSoft: "#1B1F2B",
  surfaceInteractive: "#222736",
  tabBarBg: "rgba(13, 15, 21, 0.96)",

  // Brand & interactive accents (Loklok violet-indigo + cinema gold rating)
  accent: "#6C5CE7",
  accentBright: "#7E70F0",
  accentSoft: "rgba(108, 92, 231, 0.16)",
  accentBorder: "rgba(108, 92, 231, 0.42)",
  ratingGold: "#F59E0B",
  liveGreen: "#10B981",
  danger: "#EF4444",

  // Typography
  text: "#F5F7FA",
  textSecondary: "#A3AAB8",
  textMuted: "#6B7280",

  // Hairline borders
  border: "rgba(255, 255, 255, 0.08)",
  borderStrong: "rgba(255, 255, 255, 0.14)",
} as const;
