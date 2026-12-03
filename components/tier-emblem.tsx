import { memo } from "react";
import Svg, { Circle, Path, Polygon } from "react-native-svg";

export type TierEmblemProps = {
  tierId: number;
  size?: number;
};

/**
 * Custom 10-Tier vector emblem system for NimeWave.
 * Progression scales in geometry, facets, and visual prestige from Stone (1) to Eternal (10).
 */
export const TierEmblem = memo(function TierEmblem({
  tierId,
  size = 18,
}: TierEmblemProps) {
  switch (tierId) {
    // 1. Stone — Matte beveled hexagon slab
    case 1:
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <Polygon
            points="16,3 27,9.5 27,22.5 16,29 5,22.5 5,9.5"
            fill="#475569"
            stroke="#94A3B8"
            strokeWidth="1.6"
          />
          <Polygon
            points="16,7.5 23,11.5 23,20.5 16,24.5 9,20.5 9,11.5"
            fill="#334155"
            stroke="#CBD5E1"
            strokeWidth="0.9"
            opacity="0.7"
          />
          <Path d="M16 10.5L20 16L16 21.5L12 16Z" fill="#94A3B8" />
        </Svg>
      );

    // 2. Bronze — Riveted bronze heater shield
    case 2:
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <Path
            d="M6 5H26V15.5C26 22 21.5 26.8 16 29C10.5 26.8 6 22 6 15.5V5Z"
            fill="#78350F"
            stroke="#D97706"
            strokeWidth="1.7"
          />
          <Path
            d="M16 7.5V26"
            stroke="#F59E0B"
            strokeWidth="1.3"
            opacity="0.75"
          />
          <Path
            d="M9.5 11.5H22.5L16 21L9.5 11.5Z"
            fill="#B45309"
            stroke="#FBBF24"
            strokeWidth="1"
          />
          <Circle cx="16" cy="14.5" r="2.2" fill="#FDE68A" />
        </Svg>
      );

    // 3. Silver — Winged chevron shield
    case 3:
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <Path
            d="M3 10L8 8V18L4 15L3 10Z M29 10L24 8V18L28 15L29 10Z"
            fill="#64748B"
          />
          <Path
            d="M8 5L16 3L24 5V16C24 22.2 20.4 26.6 16 29C11.6 26.6 8 22.2 8 16V5Z"
            fill="#334155"
            stroke="#CBD5E1"
            strokeWidth="1.7"
          />
          <Path
            d="M11 13L16 8.5L21 13L16 22.5L11 13Z"
            fill="#94A3B8"
            stroke="#F8FAFC"
            strokeWidth="1"
          />
          <Polygon points="16,11.5 18.5,15 16,19 13.5,15" fill="#F1F5F9" />
        </Svg>
      );

    // 4. Gold — Crowned heraldic crest
    case 4:
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <Path
            d="M7 9L10.5 4L16 7.5L21.5 4L25 9H7Z"
            fill="#FBBF24"
            stroke="#FEF08A"
            strokeWidth="1"
          />
          <Path
            d="M7 9.5H25V17C25 22.8 21 27.2 16 29.2C11 27.2 7 22.8 7 17V9.5Z"
            fill="#92400E"
            stroke="#FBBF24"
            strokeWidth="1.7"
          />
          <Polygon
            points="16,12 21,17.5 16,24 11,17.5"
            fill="#F59E0B"
            stroke="#FEF08A"
            strokeWidth="1.1"
          />
          <Polygon points="16,14.5 18.5,17.5 16,20.8 13.5,17.5" fill="#FEF9C3" />
        </Svg>
      );

    // 5. Emerald — Faceted octagonal jewel crest
    case 5:
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <Path
            d="M2.5 13L7 9V21L2.5 17.5V13Z M29.5 13L25 9V21L29.5 17.5V13Z"
            fill="#059669"
          />
          <Polygon
            points="11,3.5 21,3.5 26.5,9 26.5,21 21,27.5 11,27.5 5.5,21 5.5,9"
            fill="#064E3B"
            stroke="#34D399"
            strokeWidth="1.7"
          />
          <Polygon
            points="16,7.5 22,12 20,21.5 16,24 12,21.5 10,12"
            fill="#10B981"
            stroke="#A7F3D0"
            strokeWidth="1"
          />
          <Polygon points="16,10.5 19,14 16,20 13,14" fill="#D1FAE5" />
        </Svg>
      );

    // 6. Sapphire — Royal 6-point sapphire star shield
    case 6:
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <Polygon
            points="16,2 20.2,8.8 28,9.5 23.5,16 28,22.5 20.2,23.2 16,30 11.8,23.2 4,22.5 8.5,16 4,9.5 11.8,8.8"
            fill="#1E3A8A"
            stroke="#38BDF8"
            strokeWidth="1.5"
          />
          <Circle
            cx="16"
            cy="16"
            r="7.5"
            fill="#1D4ED8"
            stroke="#93C5FD"
            strokeWidth="1.1"
          />
          <Polygon
            points="16,10 18.4,14 22.5,16 18.4,18 16,22 13.6,18 9.5,16 13.6,14"
            fill="#E0F2FE"
          />
        </Svg>
      );

    // 7. Amethyst — Arcane lotus & faceted violet gem
    case 7:
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <Path
            d="M4 17C4 11 8.5 7.5 11.5 7.5C9.5 11.5 9.5 17 12.5 22.5C7.5 22 4 20 4 17Z M28 17C28 11 23.5 7.5 20.5 7.5C22.5 11.5 22.5 17 19.5 22.5C24.5 22 28 20 28 17Z"
            fill="#7E22CE"
            stroke="#C084FC"
            strokeWidth="1.1"
          />
          <Polygon
            points="16,3 22.5,11 20.5,24.5 16,29 11.5,24.5 9.5,11"
            fill="#4C1D95"
            stroke="#D8B4FE"
            strokeWidth="1.6"
          />
          <Polygon
            points="16,7.5 20,13.5 16,22.5 12,13.5"
            fill="#A855F7"
            stroke="#F3E8FF"
            strokeWidth="0.9"
          />
          <Circle cx="16" cy="14" r="2.2" fill="#FAF5FF" />
        </Svg>
      );

    // 8. Ruby Star — Radiant crimson starburst emblem
    case 8:
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <Polygon
            points="16,2 19.5,10 28,7.5 22,15 29.5,19 20.5,20.5 22,29 16,23.5 10,29 11.5,20.5 2.5,19 10,15 4,7.5 12.5,10"
            fill="#881337"
            stroke="#F61E4D"
            strokeWidth="1.5"
          />
          <Polygon
            points="16,7.5 21.5,14.5 16,23 10.5,14.5"
            fill="#E11D48"
            stroke="#FDA4AF"
            strokeWidth="1.1"
          />
          <Polygon
            points="16,10.5 18.2,14.5 16,19 13.8,14.5"
            fill="#FFF1F2"
          />
        </Svg>
      );

    // 9. Celestial — Astral solar halo with sweeping wings
    case 9:
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <Path
            d="M2 12L9 9.5L11 16L6 20L2 12Z M30 12L23 9.5L21 16L26 20L30 12Z"
            fill="#EA580C"
            stroke="#FDBA74"
            strokeWidth="1"
          />
          <Circle
            cx="16"
            cy="16"
            r="9.5"
            fill="#7C2D12"
            stroke="#FB923C"
            strokeWidth="1.7"
          />
          <Circle
            cx="16"
            cy="16"
            r="6.2"
            fill="none"
            stroke="#FDE68A"
            strokeWidth="1"
            strokeDasharray="3 2"
          />
          <Polygon
            points="16,6.5 18.2,13.5 25,16 18.2,18.5 16,25.5 13.8,18.5 7,16 13.8,13.5"
            fill="#FEF3C7"
            stroke="#F59E0B"
            strokeWidth="0.9"
          />
        </Svg>
      );

    // 10. Eternal — Supreme imperial winged crown & prismatic diamond sigil
    case 10:
    default:
      return (
        <Svg width={size} height={size} viewBox="0 0 32 32" fill="none">
          <Path
            d="M2 11L7.5 7L10.5 14L5.5 19L2 11Z M30 11L24.5 7L21.5 14L26.5 19L30 11Z"
            fill="#CBD5E1"
            stroke="#F8FAFC"
            strokeWidth="0.9"
          />
          <Path
            d="M9 9.5L12 3.5L16 7L20 3.5L23 9.5H9Z"
            fill="#FBBF24"
            stroke="#FEF9C3"
            strokeWidth="0.9"
          />
          <Polygon
            points="16,8.5 23.5,14 21,25 16,29.5 11,25 8.5,14"
            fill="#0F172A"
            stroke="#F8FAFC"
            strokeWidth="1.7"
          />
          <Polygon
            points="16,11.5 20.5,16 16,24.5 11.5,16"
            fill="#38BDF8"
            stroke="#FEF08A"
            strokeWidth="1.1"
          />
          <Polygon points="16,14 18,16.5 16,20.5 14,16.5" fill="#FFFFFF" />
        </Svg>
      );
  }
});
