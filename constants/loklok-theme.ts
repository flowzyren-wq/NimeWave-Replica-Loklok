/**
 * Centralized Design System for NimeWave (Cinema Streaming Edition).
 * Deep obsidian surfaces paired with NimeWave's signature crimson accent
 * for clean hierarchy, cinema-grade contrast, and consistent brand identity.
 */
export const LOKLOK = {
  // Core surfaces (distinct depth levels)
  bg: "#0A0B0F",
  bgElevated: "#101219",
  surface: "#131620",
  surfaceSoft: "#1B1F2D",
  surfaceInteractive: "#242938",
  tabBarBg: "rgba(11, 12, 17, 0.96)",

  // Brand & interactive accents (NimeWave Crimson-Rose)
  accent: "#F61E4D",
  accentBright: "#FF4D73",
  accentSoft: "rgba(246, 30, 77, 0.15)",
  accentBorder: "rgba(246, 30, 77, 0.42)",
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
